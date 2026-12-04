import asyncio
import json

import httpx
import pytest

from app.core.config import Settings
from app.training.streaming import trainer_stream


def event(content, finish=None):
    return "data: " + json.dumps({"choices": [{"delta": {"content": content}, "finish_reason": finish}]}) + "\n\n"


@pytest.mark.parametrize("failure", [False, True])
def test_trainer_stream_previews_text_and_requires_a_complete_model_response(failure):
    settings = Settings(model="test-model", openrouter_key="test-key", llm_base_url="",
                        openrouter_proxy_url="", openrouter_provider_sort="latency")
    received = []
    drained = False

    class ResponseStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            nonlocal drained
            yield (
                ": processing\n\n" + event('{"feed') + event('back":"Привет \\uD83D')
                + event('\\uDE00", "criterion_results":[]}') + event("", "stop")
            ).encode()
            if not failure:
                yield b"data: [DONE]\n\n"
            drained = True

    def respond(request):
        payload = json.loads(request.content)
        assert payload["stream"]
        assert payload["provider"] == {"sort": "latency", "allow_fallbacks": True}
        return httpx.Response(200, stream=ResponseStream())

    async def read():
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            async for message in trainer_stream(
                client, settings, [{"role": "system", "content": "Return JSON."}], json.loads, "feedback",
            ):
                received.append(message)
            assert not client.is_closed

    if failure:
        with pytest.raises(ValueError, match="Incomplete completion stream"):
            asyncio.run(read())
    else:
        asyncio.run(read())
    assert drained
    assert received[:2] == [{"type": "text", "text": "Привет "}, {"type": "text", "text": "Привет 😀"}]
    assert received[2:] == ([] if failure else [
        {"type": "result", "data": {"feedback": "Привет 😀", "criterion_results": []}},
    ])
