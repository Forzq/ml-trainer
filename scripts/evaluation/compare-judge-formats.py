"""Compare two live evaluators against archived reviews using the training stream."""

import argparse
import asyncio
import json
import random
import sys
import time
from contextlib import aclosing, asynccontextmanager
from dataclasses import replace
from pathlib import Path

import httpx
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings
from app.integrations.openrouter import current_key_budget
from app.questions.catalog import load_cards
from app.questions.rubric import Evaluation, prepare_card, score_evaluation
from app.training.errors import TrainingError
from app.training.evaluator import _trainer_response, evaluation_request
from app.training.streaming import trainer_stream


EVALS = ROOT / "evals"
MODELS = {
    "deepseek": ("deepseek/deepseek-v4.1-flash-1017", "primeintellect"),
    "gemini": ("google/gemini-3.5-flash-lite", "google-ai-studio"),
}
ASTRA_IDS = {251, 351}
SONNET_IDS = {2, 57, 64, 102, 123, 149, 223, 239, 257, 305, 405, 509}
DECISIONS = {
    "incorrect": ("incorrect", 0),
    "not_answered": ("not_answered", 0),
    "partial_1": ("partial", 1),
    "partial_2": ("partial", 2),
    "partial_3": ("partial", 3),
    "correct": ("correct", 4),
}
REFUSAL = '{"feedback":"","blocked":true,"criterion_results":[]}'


def object_schema(properties):
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


RESPONSE_FORMAT = {
    "type": "json_schema",
    "json_schema": {
        "name": "trainer_evaluation",
        "strict": True,
        "schema": object_schema({
            "feedback": {"type": "string"},
            "blocked": {"type": "boolean"},
            "criterion_results": {
                "type": "array", "minItems": 0, "maxItems": 6,
                "items": object_schema({
                    "id": {"type": "string"},
                    "decision": {"type": "string", "enum": list(DECISIONS)},
                    "evidence": {"type": "string"},
                }),
            },
        }),
    },
}


def read(path):
    return path.read_text(encoding="utf-8-sig")


def load_cases():
    cards = {card["id"]: prepare_card(card) for card in load_cards()}
    dataset = json.loads(read(EVALS / "astra-dev-remaining-input.json"))
    astra_cards = {card["id"]: card for card in dataset["questions"]}
    astra_cases = {case["id"]: case for case in dataset["cases"]}
    astra = EVALS / "astra-reference-dev-remaining-v1.json"
    cases = []
    for label in json.loads(read(astra))["cases"]:
        qid = label["question_id"]
        if qid not in ASTRA_IDS:
            continue
        assert cards[qid]["rubric_version"] == astra_cards[qid]["rubric_version"]
        case = astra_cases[label["case_id"]]
        cases.append({
            "id": case["id"], "source": "astra", "source_file": astra.relative_to(ROOT).as_posix(),
            "kind": case["kind"], "answer": case["answer"], "profile": case["profile"],
            "allowed_scores": label["allowed_scores"], "expected": label["criteria"], "card": cards[qid],
        })
    for path in sorted(EVALS.glob("sonnet-bank-*/results.json")):
        for checked in json.loads(read(path))["cards"]:
            qid = checked["id"]
            if qid not in SONNET_IDS:
                continue
            result = checked["evaluation"]
            assert checked["rubric_version"] == result["rubric_version"] == cards[qid]["rubric_version"]
            assert result["model"].startswith("anthropic/claude-sonnet-")
            cases.append({
                "id": f"sonnet-q{qid}", "source": "sonnet", "source_file": path.relative_to(ROOT).as_posix(),
                "kind": checked["rubric_review"]["answer_verdict"], "answer": checked["blind_answer"],
                "profile": result["profile"], "allowed_scores": [result["score"]], "card": cards[qid],
                "expected": [{"id": row["id"], "status": row["status"], "allowed_credits": [row["credit"]]}
                             for row in result["criterion_results"]],
            })
    assert len(cases) == 28 and len({case["id"] for case in cases}) == 28
    random.Random(1729).shuffle(cases)
    return cases


def structured_request(settings, case, messages):
    prompt = messages[0]["content"].replace('{"blocked": true}', REFUSAL)
    start = prompt.index("status=correct")
    end = prompt.index("evidence —", start)
    prompt = prompt[:start] + (
        "decision=correct — критерий раскрыт корректно и достаточно (4);\n"
        "decision=partial_1, partial_2 или partial_3 — частичное выполнение по credit_rules;\n"
        "decision=incorrect — кандидат высказал неверное объяснение (0);\n"
        "decision=not_answered — кандидат не знает или пропустил пункт (0).\n"
        "Для составного критерия с верными и ошибочными частями выбирай соответствующую partial_N.\n"
    ) + prompt[end:]
    prompt = prompt.replace(
        "с feedback (строка) и criterion_results (список объектов id, status, credit, evidence)",
        "с feedback (строка), blocked=false и criterion_results (объекты id, decision, evidence)",
    ).replace("используя partial,", "используя partial_N,")

    def parse(content):
        data = _trainer_response(content)
        if data.keys() != {"feedback", "blocked", "criterion_results"} or data["blocked"] is not False:
            raise ValueError("Invalid evaluation envelope")
        if not isinstance(data["criterion_results"], list):
            raise ValueError("Criteria must be an array")
        criteria = []
        for row in data["criterion_results"]:
            if not isinstance(row, dict) or row.keys() != {"id", "decision", "evidence"}:
                raise ValueError("Invalid criterion fields")
            if not isinstance(row["decision"], str) or row["decision"] not in DECISIONS:
                raise ValueError("Unknown criterion decision")
            status, credit = DECISIONS[row["decision"]]
            criteria.append(dict(id=row["id"], status=status, credit=credit, evidence=row["evidence"]))
        evaluation = Evaluation.model_validate({"feedback": data["feedback"], "criterion_results": criteria})
        return score_evaluation(case["card"], evaluation, settings.trainer_model_name, case["profile"])

    return [dict(messages[0], content=prompt), *messages[1:]], parse


class ProbeClient:
    def __init__(self, client, provider, mode, trace):
        self.client = client
        self.provider = provider
        self.mode = mode
        self.trace = trace

    @asynccontextmanager
    async def stream(self, *args, **kwargs):
        body = kwargs["json"]
        body["provider"].update(only=[self.provider], allow_fallbacks=False, require_parameters=True)
        body["stream_options"] = {"include_usage": True}
        if self.mode == "structured":
            body["response_format"] = RESPONSE_FORMAT
            system = body["messages"][0]
            system["content"] = system["content"].replace(
                "Для отказа возвращай только JSON с blocked=true.",
                f"Для отказа возвращай только {REFUSAL}.",
            )
        async with self.client.stream(*args, **kwargs) as response:
            original_lines = response.aiter_lines

            async def lines():
                async for line in original_lines():
                    if line.startswith("data:") and line[5:].strip() not in ("[DONE]", ""):
                        chunk = json.loads(line[5:])
                        for key in ("model", "provider", "usage"):
                            if chunk.get(key):
                                self.trace[key] = chunk[key]
                        choices = chunk.get("choices") or []
                        if choices and choices[0].get("finish_reason"):
                            self.trace["finish_reason"] = choices[0]["finish_reason"]
                    yield line

            response.aiter_lines = lines
            yield response


async def evaluate(client, settings, case, model_label, mode):
    slug, provider = MODELS[model_label]
    settings = replace(settings, model=slug)
    messages, parse = evaluation_request(case["card"], case["answer"], settings, case["profile"], "female")
    if mode == "structured":
        messages, parse = structured_request(settings, case, messages)
    trace = {}
    probe = ProbeClient(client, provider, mode, trace)
    first_ms, result, error = None, None, None
    start = time.perf_counter()
    try:
        async with aclosing(trainer_stream(probe, settings, messages, parse, "feedback")) as events:
            async for event in events:
                if event["type"] == "text" and first_ms is None:
                    first_ms = round((time.perf_counter() - start) * 1000)
                if event["type"] == "result":
                    result = event["data"]
    except TrainingError as exc:
        error = f"training_{exc.status_code}"
    except httpx.HTTPStatusError as exc:
        error = f"http_{exc.response.status_code}"
    except ValidationError as exc:
        error = [
            {"field": item["loc"], "type": item["type"], "message": item["msg"]}
            for item in exc.errors(include_input=False, include_context=False)
        ]
    except (httpx.HTTPError, json.JSONDecodeError) as exc:
        error = type(exc).__name__
    except ValueError as exc:
        error = str(exc)
    row = {
        "case_id": case["id"], "model_label": model_label, "variant": mode, "first_ms": first_ms,
        "final_ms": round((time.perf_counter() - start) * 1000), "error": error, **trace,
    }
    if result is not None:
        row.update(score=result["score"], feedback=result["feedback"], criteria=result["criterion_results"])
    return row


async def run(output, limit, budget):
    settings = replace(Settings(), openrouter_provider_sort="latency",
                       openrouter_trainer_reasoning_effort="", openrouter_trainer_temperature=None)
    if not settings.openrouter_key or settings.llm_base_url:
        raise SystemExit("Set the OpenRouter API key and use the OpenRouter endpoint")
    key = current_key_budget(settings)
    if not key.get("available") or (key["limit_remaining"] is not None and key["limit_remaining"] < budget):
        raise SystemExit("OpenRouter key budget could not be verified or is too low")
    cases = load_cases()[:limit]
    variants = [("deepseek", "legacy"), ("gemini", "structured"), ("gemini", "legacy"), ("deepseek", "structured")]
    reserved = 0.0
    async with httpx.AsyncClient(timeout=30, proxy=settings.completion_proxy,
                                 limits=httpx.Limits(keepalive_expiry=60)) as client:
        with output.open("x", encoding="utf-8", newline="\n") as log:
            def record(row):
                log.write(json.dumps(row, ensure_ascii=False) + "\n")
                log.flush()

            record({"event": "plan", "models": MODELS, "budget": budget, "conditions": variants,
                    "cases": [dict({k: v for k, v in case.items() if k != "card"},
                                   question_id=case["card"]["id"], rubric_version=case["card"]["rubric_version"])
                              for case in cases]})
            for index, case in enumerate(cases):
                if reserved + 0.032 > budget:
                    print("Stopped before the next four calls to stay within the spend cap", flush=True)
                    break
                offset = index % len(variants)
                for model, mode in variants[offset:] + variants[:offset]:
                    result = await evaluate(client, settings, case, model, mode)
                    record(result)
                    cost = result.get("usage", {}).get("cost")
                    reserved += cost if isinstance(cost, (int, float)) else 0.008
                    print(case["id"], model, mode, result.get("score", result["error"]),
                          result["final_ms"], flush=True)
                    if result["error"] in ("http_401", "http_402", "http_403", "http_404"):
                        return


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--limit", type=int, default=28, choices=range(1, 29))
    parser.add_argument("--budget", type=float, default=0.30)
    args = parser.parse_args()
    asyncio.run(run(args.out, args.limit, args.budget))
