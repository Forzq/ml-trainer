"""Extract preview text from a streamed trainer response and validate its final JSON."""
import json
import re
from contextlib import aclosing

from app.integrations.openrouter import completion_deltas


JSON_STRING_PREFIX = re.compile(r'(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*')


async def trainer_stream(client, settings, messages, parse, field):
    instructions = dict(messages[0])
    instructions["content"] += (
        f' Для обычного ответа пиши ключ "{field}" первым, чтобы текст сразу показывался ученику. '
        'Для отказа возвращай только JSON с blocked=true.'
    )
    messages = [instructions, *messages[1:]]
    first_field = re.compile(r'^\s*\{\s*"' + field + r'"\s*:\s*"')
    content = ""
    preview = ""
    async with aclosing(completion_deltas(client, settings, messages, json_mode=True)) as deltas:
        async for part in deltas:
            content += part
            if len(content) > 65_536:
                raise ValueError("Completion exceeded the response size limit")
            start = first_field.match(content)
            if not start:
                continue
            encoded = JSON_STRING_PREFIX.match(content, start.end())[0]
            text = json.loads(f'"{encoded}"').lstrip()
            # A split UTF-16 escape pair can leave one surrogate until the next chunk.
            if text and 0xD800 <= ord(text[-1]) <= 0xDBFF:
                text = text[:-1]
            if len(text) > 6000:
                raise ValueError("Trainer preview exceeded the text size limit")
            if text != preview:
                preview = text
                yield {"type": "text", "text": preview}
    yield {"type": "result", "data": parse(content)}
