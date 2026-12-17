"""Run and save a stratified audit of the interview bank through OpenRouter Batch."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import random
from statistics import median
import sys
import time
from unittest.mock import patch

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings
from app.evaluation.benchmark import digest
from app.evaluation.question_audit import (
    BLIND_PROMPT, RUBRIC_PROMPT, RubricBatch, WordingBatch, rubric_input, validate_reviews, wording_input,
)
from app.integrations.openrouter import completion_content, completion_payload
from app.questions.catalog import load_cards
from app.questions.rubric import Evaluation, PROMPT_VERSION
from app.training.evaluator import evaluate

MODEL = "anthropic/claude-sonnet-5.5:batch"
BATCH_URL = "https://openrouter.ai/api/v1/batches"
GROUP_SIZE = 5
PILOT_IDS = {1, 6, 16, 20, 78, 108, 119, 200, 210, 235, 550, 302, 330, 384, 415, 449, 479, 520, 533, 559}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def sample_cards(bank, count, seed, excluded):
    groups = defaultdict(list)
    for card in bank:
        groups[card["topic_id"], card["level"]].append(card)
    size = len(bank)
    quotas = {group: len(cards) * count // size for group, cards in groups.items()}
    remainder = sorted(groups, key=lambda group: (-(len(groups[group]) * count % size), group))
    for group in remainder[:count - sum(quotas.values())]:
        quotas[group] += 1
    rng = random.Random(seed)
    selected = []
    for group, cards in sorted(groups.items()):
        available = sorted((card for card in cards if card["id"] not in excluded), key=lambda card: card["id"])
        if quotas[group] > len(available):
            raise ValueError(f"Too few unaudited cards in {group}: need {quotas[group]}, have {len(available)}")
        selected.extend(rng.sample(available, k=quotas[group]))
    rng.shuffle(selected)
    return selected


def structured_body(messages, schema, max_tokens):
    return {"messages": messages, "max_tokens": max_tokens,
            "reasoning": {"effort": "low", "exclude": True},
            "response_format": {"type": "json_schema", "json_schema": {
                "name": schema.__name__, "strict": True, "schema": schema.model_json_schema(),
            }}}


def grouped_jobs(phase, rows, prompt, schema, max_tokens):
    jobs = {}
    for start in range(0, len(rows), GROUP_SIZE):
        group = rows[start:start + GROUP_SIZE]
        messages = [{"role": "system", "content": prompt},
                    {"role": "user", "content": json.dumps(group, ensure_ascii=False)}]

        def parse(content, group=group):
            result = schema.model_validate_json(content)
            validate_reviews(result.reviews, group)
            return {str(row.id): row.model_dump() for row in result.reviews}

        jobs[f"{phase}-{start // GROUP_SIZE + 1:03}"] = (structured_body(messages, schema, max_tokens), parse)
    return jobs


def scoring_jobs(settings, cards, wording):
    jobs = {}

    def capture(settings, messages, *, operation, parse, json_mode):
        body = completion_payload(settings, MODEL, messages, max_tokens=1050, json_mode=json_mode)
        body.update(structured_body(messages, Evaluation, body["max_tokens"]))
        body.pop("model")
        jobs[f"score-{card['id']}"] = (body, parse)

    with patch("app.training.evaluator.chat_completion", capture):
        for card in cards:
            profile = {"candidate_level": "Middle", "specialization": card["topic"]}
            evaluate(card, wording[str(card["id"])]["answer"], settings, profile=profile)
    return jobs


def checked_json(response):
    if not response.is_success:
        try:
            message = response.json().get("error", {}).get("message", "")
        except (ValueError, AttributeError):
            message = ""
        raise RuntimeError(f"OpenRouter HTTP {response.status_code}: {message[:350]}")
    return response.json()


def poll_batch(client, name, batch_id):
    last_progress = None
    visible_deadline = time.monotonic() + 60
    consecutive_errors = 0
    while True:
        try:
            response = client.get(f"{BATCH_URL}/{batch_id}")
        except httpx.TransportError:
            consecutive_errors += 1
            if consecutive_errors == 6:
                raise
            time.sleep(20)
            continue
        if response.status_code in {408, 429, 502, 503, 504}:
            consecutive_errors += 1
            if consecutive_errors == 6:
                checked_json(response)
            time.sleep(20)
            continue
        if response.status_code == 404 and last_progress is None and time.monotonic() < visible_deadline:
            time.sleep(5)
            continue
        batch = checked_json(response)
        consecutive_errors = 0
        status = batch["status"]
        progress = (status, batch.get("request_counts"))
        if progress != last_progress:
            print(f"{name} {batch_id}: {status} {progress[1]}", flush=True)
            last_progress = progress
        if status in {"completed", "failed", "expired", "cancelled"}:
            return batch
        time.sleep(20)


def get_batch(client, state_dir, name, jobs, *, allow_submit):
    result_path = state_dir / f"{name}-result.json"
    if result_path.exists():
        return read_json(result_path)
    requests = [{"custom_id": job_id, "body": body} for job_id, (body, _) in jobs.items()]
    payload = {"endpoint": "/v1/chat/completions", "model": MODEL, "requests": requests}
    payload_hash = digest(payload)
    state_path = state_dir / f"{name}-submitted.json"
    if state_path.exists():
        state = read_json(state_path)
        if state["payload_sha256"] != payload_hash:
            raise RuntimeError(f"{name} request contents differ from the submitted batch")
    else:
        if not allow_submit:
            raise RuntimeError(f"No previously submitted batch for {name}; collection mode cannot submit requests")
        batch = checked_json(client.post(BATCH_URL, json=payload))
        state = {"id": batch["id"], "payload_sha256": payload_hash}
        write_json(state_path, state)
        print(f"{name}: submitted {len(jobs)} jobs as {batch['id']}", flush=True)
    batch = poll_batch(client, name, state["id"])
    write_json(result_path, batch)
    return batch


def parse_batch(batch, jobs):
    if batch["status"] != "completed":
        raise RuntimeError(f"Batch {batch['id']} ended with {batch['status']}: {batch.get('error')}")
    values, failures = {}, {}
    for item in batch["results"]:
        job_id = item["custom_id"]
        _, parse = jobs[job_id]
        if item.get("error"):
            failures[job_id] = item["error"]
            continue
        wrapper = item["response"]
        payload = wrapper["body"]
        try:
            response = httpx.Response(wrapper.get("status_code", 200), json=payload,
                                      request=httpx.Request("GET", BATCH_URL))
            values[job_id] = completion_content(response, "bank_audit", MODEL, parse)
        except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError) as error:
            failures[job_id] = {"type": type(error).__name__, "generation_id": payload.get("id")}
    for job_id in jobs.keys() - values.keys() - failures.keys():
        failures[job_id] = {"type": "missing_result"}
    return values, failures


def run_phase(settings, state_dir, name, jobs, after_initial=None, *, allow_submit=True):
    headers = {"Authorization": f"Bearer {settings.completion_key}"}
    with httpx.Client(timeout=40, headers=headers, proxy=settings.completion_proxy) as client:
        batch = get_batch(client, state_dir, name, jobs, allow_submit=allow_submit)
        results, failures = parse_batch(batch, jobs)
        batches = [batch]
        if failures and (allow_submit or (state_dir / f"{name}-retry-submitted.json").exists()):
            if after_initial is not None:
                after_initial(results)
            retry = {job_id: ({**body, "max_tokens": body["max_tokens"] + 1500}, parse)
                     for job_id, (body, parse) in jobs.items() if job_id in failures}
            write_json(state_dir / f"{name}-initial-errors.json", failures)
            retry_batch = get_batch(client, state_dir, f"{name}-retry", retry, allow_submit=allow_submit)
            recovered, failures = parse_batch(retry_batch, retry)
            results.update(recovered)
            batches.append(retry_batch)
    return results, failures, [{key: item[key] for key in ("id", "status", "model", "provider", "usage", "request_counts")}
                               for item in batches]


def flatten(results):
    return {question_id: row for values in results.values() for question_id, row in values.items()}


def write_report(output, report):
    manifest, cards = report["manifest"], report["cards"]
    cost = sum((batch["usage"] or {}).get("cost", 0) for runs in report["batches"].values() for batch in runs)
    wording = Counter(card["wording_review"]["verdict"] for card in cards)
    flagged = [card for card in cards if (card["rubric_review"] or {}).get("criterion_issues")]
    major = [card for card in cards if (card["rubric_review"] or {}).get("reference_verdict") == "major"]
    scored = [c["evaluation"]["score"] for c in cards if c["evaluation"]]
    sufficient = [c for c in cards if (c["rubric_review"] or {}).get("answer_verdict") == "sufficient" and c["evaluation"]]
    deductions = [c for c in sufficient if c["evaluation"]["score"] < 100]
    matching = []
    for card in deductions:
        missed = {criterion["id"] for criterion in card["evaluation"]["criterion_results"] if criterion["credit"] < 4}
        issues = [issue for issue in card["rubric_review"]["criterion_issues"] if issue["id"] in missed]
        if issues:
            matching.append((card, issues))

    def compact(value):
        return " ".join(value.split())

    sampling_note = ("Проверены все карточки, которые остались после пилота и предыдущих прогонов. "
                     if manifest["sampling"] == "all remaining cards"
                     else "Случайная выборка пропорциональна сочетаниям тем и уровней. ")
    lines = ["# Аудит банка вопросов Mockroom", "",
             f"В выборке {len(cards)} из {manifest['bank_size']} карточек ({len(cards) / manifest['bank_size']:.1%}). {sampling_note}"
             "Sonnet 5.5 Batch сначала видел только формулировку, затем сверял ответ, эталон и критерии. "
             "Балл рассчитан по результатам отдельного запроса к Sonnet с промптом и шкалой приложения.", "",
             f"Стоимость по данным OpenRouter — **${cost:.4f}**. Оценки получены для {len(scored)} карточек.", "",
             "## Результаты", "",
             f"- {wording['clear']} ясных формулировок, {wording['clarify']} стоит уточнить, {wording['rewrite']} предложено переписать.",
             f"- {len(flagged)} карточек с замечаниями к обязательным критериям. "
             f"У {len(major)} эталонов Sonnet отметил существенную проблему.",
             f"- {len(sufficient)} ответов признаны достаточными в редакционной проверке. "
             f"В режиме оценщика {len(deductions)} из них получили меньше 100. "
             f"В {len(matching)} случаях снятие баллов совпало с замечанием к тому же критерию."]
    if scored:
        lines.append(f"- Медиана оценки — {median(scored):g}, максимум 100 получили {scored.count(100)} ответов.")
    if report["failures"]:
        lines.append(f"- Остались ошибки в {len(report['failures'])} запросах. Их ID сохранены в результатах.")
    lines.extend(["", "| Тема | Карточек | Уточнить | Переписать | Замечания к критериям |",
                  "|---|---:|---:|---:|---:|"])
    for topic in sorted({c["topic"] for c in cards}):
        rows = [c for c in cards if c["topic"] == topic]
        counts = Counter(c["wording_review"]["verdict"] for c in rows)
        criteria = sum(bool((c["rubric_review"] or {}).get("criterion_issues")) for c in rows)
        lines.append(f"| {topic} | {len(rows)} | {counts['clarify']} | {counts['rewrite']} | {criteria} |")
    lines.extend(["", "## Вопросы, которым Sonnet предложил уточнение", ""])
    for card in cards:
        review = card["wording_review"]
        if review["verdict"] != "clear":
            action = "переписать" if review["verdict"] == "rewrite" else "уточнить"
            lines.append(f"- **№{card['id']} — {card['title']} ({action}).** {compact(review['ambiguity'])} "
                         f"{compact(review['clarification'])}")
    if not (wording["clarify"] or wording["rewrite"]):
        lines.append("Все формулировки в выборке получили отметку «ясная».")
    if major:
        lines.extend(["", "## Существенные замечания к эталонам", ""])
        for card in major:
            review = card["rubric_review"]
            lines.append(f"- **№{card['id']} — {card['title']}.** {compact(review['reference_issue'])} "
                         f"{compact(review['proposed_edit'])}")
    lines.extend(["", "## Где спорный критерий стоил баллов", ""])
    for card, issues in sorted(matching, key=lambda row: (row[0]["evaluation"]["score"], row[0]["id"])):
        notes = " ".join(f"{issue['id']}. {compact(issue['issue'])}" for issue in issues)
        lines.append(f"- **№{card['id']} — {card['title']}, {card['evaluation']['score']}/100.** {notes}")
    if not matching:
        lines.append("Редакционная проверка и снятие баллов не совпали на одном критерии в этой выборке.")
    lines.extend(["", "Sonnet написал ответы и оценил их в отдельных запросах. "
                  "Эти результаты показывают возможные проблемы карточек и эффект промпта на Sonnet. "
                  "Для выводов о строгих или мягких оценках на реальных ответах нужна отдельная выборка.", "",
                  "[Список карточек и методика выборки](manifest.json) · [Полные вопросы, ответы и оценки](results.json)"])
    (output / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--percent", type=int, default=30, choices=range(1, 101), metavar="1–100")
    selection.add_argument("--remaining", action="store_true", help="Audit all cards outside the pilot and previous manifests")
    parser.add_argument("--seed", type=int, default=20261202)
    parser.add_argument("--exclude-manifest", type=Path, action="append", default=[],
                        help="Skip question IDs from an earlier audit manifest. Can be repeated.")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--serial", action="store_true", help="Finish each batch before submitting the next stage")
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--run", action="store_true", help="Submit and follow paid batch requests")
    actions.add_argument("--collect-only", action="store_true", help="Poll existing batches without submitting or retrying requests")
    actions.add_argument("--report-only", action="store_true", help="Regenerate Markdown from archived results")
    args = parser.parse_args()
    if args.report_only:
        write_report(args.output, read_json(args.output / "results.json"))
        return
    bank = load_cards()
    pilot_ids = PILOT_IDS if args.remaining or args.percent < 75 else set()
    previous_ids = {question_id for path in args.exclude_manifest for question_id in read_json(path)["question_ids"]}
    excluded = pilot_ids | previous_ids
    if args.remaining:
        cards = [card for card in bank if card["id"] not in excluded]
        random.Random(args.seed).shuffle(cards)
    else:
        cards = sample_cards(bank, (len(bank) * args.percent + 99) // 100, args.seed, excluded)
    count = len(cards)
    if not count:
        raise SystemExit("No unaudited cards remain")
    args.output.mkdir(parents=True, exist_ok=True)
    state_dir = ROOT / "logs/bank-audit-batch" / args.output.name
    state_dir.mkdir(parents=True, exist_ok=True)
    wording_jobs = grouped_jobs("wording", [wording_input(c) for c in cards], BLIND_PROMPT, WordingBatch, 3400)
    manifest = {
        "bank_size": len(bank), "requested_percent": None if args.remaining else args.percent, "sample_size": count,
        "seed": args.seed, "sampling": ("all remaining cards" if args.remaining else "proportional largest-remainder by topic and level"),
        "excluded_pilot_ids": sorted(pilot_ids), "question_ids": [card["id"] for card in cards],
        "strata": [{"topic": topic, "level": level, "count": n}
                   for (topic, level), n in sorted(Counter((c["topic_id"], c["level"]) for c in cards).items())],
        "bank_sha256": digest(bank), "sample_sha256": digest(cards), "model_requested": MODEL,
        "prompt_version": PROMPT_VERSION, "audit_prompt_sha256": digest([BLIND_PROMPT, RUBRIC_PROMPT]),
        "planned_jobs": {"wording": len(wording_jobs), "rubric": len(wording_jobs), "scoring": count},
        "provenance": "automated Sonnet audit of synthetic answers; scoring uses the Mockroom prompt with Sonnet",
    }
    if args.exclude_manifest:
        manifest["excluded_previous_ids"] = sorted(previous_ids)
    if args.serial:
        manifest["sequential_batches"] = True
    manifest_path = args.output / "manifest.json"
    if manifest_path.exists() and read_json(manifest_path) != manifest:
        raise SystemExit("The output directory contains another audit plan")
    write_json(manifest_path, manifest)
    print(f"Sample {count}/{len(bank)}, planned jobs {manifest['planned_jobs']}", flush=True)
    if not (args.run or args.collect_only):
        return

    key = os.getenv("openrouter_audit_key") or os.getenv("OPENROUTER_AUDIT_API_KEY")
    if not key:
        raise SystemExit("The dedicated OpenRouter audit key is missing")
    settings = Settings(model=MODEL, openrouter_key=key, llm_base_url="")
    with ThreadPoolExecutor(max_workers=1 if args.serial else 4) as pool:
        review_futures = {"rubric": [], "scoring": []}

        def schedule_reviews(cohort, answers, suffix=""):
            rows = [rubric_input(card, answers[str(card["id"])]["answer"]) for card in cohort]
            jobs = {"rubric": grouped_jobs(f"rubric{suffix}", rows, RUBRIC_PROMPT, RubricBatch, 3650),
                    "scoring": scoring_jobs(settings, cohort, answers)}
            for phase, phase_jobs in jobs.items():
                review_futures[phase].append(pool.submit(run_phase, settings, state_dir, phase + suffix, phase_jobs,
                                                         allow_submit=args.run))

        ready_ids = set()

        def schedule_ready(results):
            answers = flatten(results)
            ready_ids.update(answers)
            if answers:
                schedule_reviews([c for c in cards if str(c["id"]) in answers], answers, "-ready")

        wording_results, wording_failures, wording_batches = run_phase(
            settings, state_dir, "wording", wording_jobs, after_initial=None if args.serial else schedule_ready,
            allow_submit=args.run)
        wording = flatten(wording_results)
        write_json(state_dir / "wording.json", wording)
        if wording_failures:
            raise SystemExit(f"Wording rows failed after retry: {list(wording_failures)}")
        remaining = [c for c in cards if str(c["id"]) not in ready_ids]
        if remaining:
            schedule_reviews(remaining, wording, "-remaining" if ready_ids else "")

        def collect(phase):
            results, failures, batches = {}, {}, []
            for future in review_futures[phase]:
                partial, errors, receipts = future.result()
                results.update(partial)
                failures.update(errors)
                batches.extend(receipts)
            return results, failures, batches

        rubric_results, rubric_failures, rubric_batches = collect("rubric")
        scores, scoring_failures, scoring_batches = collect("scoring")
    rubric = flatten(rubric_results)
    rubric_rows = [rubric_input(card, wording[str(card["id"])]["answer"]) for card in cards]
    records = [{**row, "topic_id": card["topic_id"], "title": card["title"],
                "rubric_version": card["rubric_version"], "wording_review": wording[str(card["id"])],
                "rubric_review": rubric.get(str(card["id"])), "evaluation": scores.get(f"score-{card['id']}")}
               for card, row in zip(cards, rubric_rows, strict=True)]
    batches = {"wording": wording_batches, "rubric": rubric_batches, "scoring": scoring_batches}
    report = {"manifest": manifest, "batches": batches, "failures": {**rubric_failures, **scoring_failures},
              "cards": sorted(records, key=lambda row: row["id"])}
    write_json(args.output / "results.json", report)
    write_report(args.output, report)
    if report["failures"]:
        raise SystemExit(f"Saved partial results. Unresolved jobs: {list(report['failures'])}")
    print(f"Saved {len(records)} complete cards in {args.output / 'results.json'}", flush=True)


if __name__ == "__main__":
    main()
