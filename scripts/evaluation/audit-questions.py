"""Audit question wording and run the actual evaluator on the resulting short answers."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
import json
import os
from pathlib import Path
import sys
from unittest.mock import patch

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings
from app.evaluation.benchmark import digest
from app.evaluation.question_audit import (
    BLIND_PROMPT, RUBRIC_PROMPT, RubricBatch, WordingBatch, rubric_input, validate_reviews, wording_input,
)
from app.integrations.openrouter import completion_content, completion_payload, current_key_budget, log_model_failure
from app.questions.catalog import load_cards
from app.questions.rubric import PROMPT_VERSION
from app.training.errors import TrainingError
from app.training.evaluator import evaluate

SONNET = "anthropic/claude-sonnet-5.5"
PILOT_IDS = (1, 6, 16, 20, 78, 108, 119, 200, 210, 235, 550, 302, 330, 384, 415, 449, 479, 520, 533, 559)
GROUP_SIZE = 5
WORKERS = 4


def write_json(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def select_cards(ids):
    bank = {card["id"]: card for card in load_cards()}
    unknown = set(ids) - bank.keys()
    if unknown or len(set(ids)) != len(ids):
        raise SystemExit(f"Expected distinct known question IDs. Unknown: {sorted(unknown)}")
    return [bank[question_id] for question_id in ids]


def sonnet_review(settings, prompt, schema, rows, max_tokens):
    payload = {
        "model": SONNET,
        "messages": [{"role": "system", "content": prompt},
                     {"role": "user", "content": json.dumps(rows, ensure_ascii=False)}],
        "reasoning": {"effort": "low", "exclude": True},
        "max_tokens": max_tokens,
        "response_format": {"type": "json_schema", "json_schema": {
            "name": schema.__name__, "strict": True, "schema": schema.model_json_schema(),
        }},
        "provider": {"require_parameters": True},
    }
    with httpx.Client(timeout=100, proxy=settings.completion_proxy) as client:
        response = client.post(settings.completion_url,
                               headers={"Authorization": f"Bearer {settings.completion_key}"}, json=payload)
    result = completion_content(response, "audit", SONNET, schema.model_validate_json)
    validate_reviews(result.reviews, rows)
    raw = response.json()
    return {"generation_id": raw.get("id"), "provider": raw.get("provider"), "usage": raw.get("usage", {}),
            "reviews": [review.model_dump() for review in result.reviews]}


def cached(path, operation):
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    result = operation()
    write_json(path, result)
    print(f"Saved {path.name}", flush=True)
    return result


def run_sonnet(settings, output, pass_name, prompt, schema, rows, max_tokens):
    groups = [rows[start:start + GROUP_SIZE] for start in range(0, len(rows), GROUP_SIZE)]

    def run(group):
        path = output / f"{pass_name}-{group[0]['id']}.json"
        return cached(path, lambda: sonnet_review(settings, prompt, schema, group, max_tokens))

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        return list(pool.map(run, groups))


def index_reviews(batches):
    return {review["id"]: review for batch in batches for review in batch["reviews"]}


def run_evaluator(settings, output, cards, wording, *, diagnostics=False):
    def run(card):
        question_id = card["id"]
        answer = wording[question_id]["answer"]
        profile = {"candidate_level": "Middle", "specialization": card["topic"]}
        path = output / f"evaluator-{question_id}.json"
        errors = output / f"evaluator-errors-{question_id}.jsonl"
        if diagnostics and not path.exists() and errors.exists():
            return {"error": json.loads(errors.read_text(encoding="utf-8").splitlines()[-1])}
        try:
            return cached(path, lambda: evaluate(card, answer, settings, profile))
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TrainingError) as error:
            log_model_failure("audit_evaluate", settings.trainer_model_name, question_id, error)
            failure = {"type": type(error).__name__,
                       "http_status": getattr(getattr(error, "response", None), "status_code", None)}
            with errors.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps(failure) + "\n")
            return {"error": failure}

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        return dict(zip((card["id"] for card in cards), pool.map(run, cards)))


def run_diagnostics(settings, output, cards, wording, unscored):
    def lower_effort(*args, **kwargs):
        return {**completion_payload(*args, **kwargs), "reasoning": {"effort": "low"}}

    folder = output / "reasoning-low"
    folder.mkdir(exist_ok=True)
    missing_cards = [card for card in cards if card["id"] in unscored]
    with patch("app.integrations.openrouter.completion_payload", lower_effort):
        return run_evaluator(settings, folder, missing_cards, wording)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ids", type=int, nargs="+", default=PILOT_IDS)
    parser.add_argument("--output", type=Path, default=ROOT / "logs/question-audit/sonnet-pilot")
    parser.add_argument("--run", action="store_true", help="Send the selected cards and synthetic answers to OpenRouter")
    parser.add_argument("--diagnose-truncation", action="store_true", help="Retry recorded parse failures with low reasoning")
    args = parser.parse_args()
    cards = select_cards(args.ids)
    settings = Settings()
    plan = {"question_ids": list(args.ids), "audit_model": SONNET, "evaluator_model": settings.model,
            "evaluator_prompt_version": PROMPT_VERSION, "configured_evaluator_uses_openrouter": not settings.llm_base_url,
            "audit_prompt_sha256": digest([BLIND_PROMPT, RUBRIC_PROMPT]), "cards_sha256": digest(cards),
            "sonnet_calls": 2 * ((len(cards) + GROUP_SIZE - 1) // GROUP_SIZE), "evaluator_calls": len(cards)}
    print(json.dumps(plan, ensure_ascii=False), flush=True)
    if not args.run:
        return

    key = os.getenv("openrouter_audit_key") or os.getenv("OPENROUTER_AUDIT_API_KEY")
    if not key or not settings.model or settings.llm_base_url:
        raise SystemExit("The audit needs the dedicated OpenRouter key and an OpenRouter evaluator model")
    settings = replace(settings, openrouter_key=key)
    args.output.mkdir(parents=True, exist_ok=True)
    manifest_path = args.output / "manifest.json"
    if manifest_path.exists() and json.loads(manifest_path.read_text(encoding="utf-8")) != plan:
        raise SystemExit("Output already contains a different audit plan")
    write_json(manifest_path, plan)
    before = cached(args.output / "key-before.json", lambda: current_key_budget(settings))

    wording_batches = run_sonnet(settings, args.output, "wording", BLIND_PROMPT, WordingBatch,
                                 [wording_input(card) for card in cards], max_tokens=3400)
    wording = index_reviews(wording_batches)
    rubric_batches = run_sonnet(settings, args.output, "rubric", RUBRIC_PROMPT, RubricBatch,
                                 [rubric_input(card, wording[card["id"]]["answer"]) for card in cards], max_tokens=4200)
    rubric = index_reviews(rubric_batches)
    evaluations = run_evaluator(settings, args.output, cards, wording, diagnostics=args.diagnose_truncation)
    unscored = [question_id for question_id, result in evaluations.items() if "error" in result]
    parse_failures = [question_id for question_id in unscored
                      if evaluations[question_id]["error"]["type"] in {"JSONDecodeError", "ValueError"}]
    diagnostic_evaluations = (run_diagnostics(settings, args.output, cards, wording, parse_failures)
                              if args.diagnose_truncation and parse_failures else {})
    after = current_key_budget(settings)
    write_json(args.output / "report.json", {
        "plan": plan,
        "unscored_ids": unscored,
        "usage": {"key_before": before, "key_after": after,
                  "sonnet": [batch["usage"] for batch in wording_batches + rubric_batches]},
        "cards": [{**rubric_input(card, wording[card["id"]]["answer"]),
                   "wording_review": wording[card["id"]], "rubric_review": rubric[card["id"]],
                   "evaluation": evaluations[card["id"]],
                   "diagnostic_evaluation_low_reasoning": diagnostic_evaluations.get(card["id"])} for card in cards],
    })
    print(f"Report: {args.output / 'report.json'}", flush=True)
    unresolved = [question_id for question_id in unscored
                  if "score" not in diagnostic_evaluations.get(question_id, {})]
    if unresolved:
        raise SystemExit(f"Evaluator results missing for question IDs {unresolved}; rerun to retry only those IDs")


if __name__ == "__main__":
    main()
