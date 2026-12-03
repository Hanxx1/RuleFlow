"""Exercise the actual bounded transport with an httpx mock peer."""
import json

import httpx
import pytest

from app import ai


def transport(monkeypatch, handler):
    real_client = httpx.AsyncClient
    calls = []
    def peer(request):
        calls.append(request)
        return handler(request)
    monkeypatch.setattr(ai.httpx, 'AsyncClient', lambda **kwargs: real_client(
        timeout=kwargs['timeout'], transport=httpx.MockTransport(peer)))
    return ai.OpenAICompatibleProvider('https://model.example/v1', 'private-key', 'test-model'), calls


def response(content='{}', finish='stop'):
    return httpx.Response(200, json={'choices': [{'finish_reason': finish, 'message': {'content': content}}]})


def test_single_attempt_uses_configured_model_and_token_limit(monkeypatch):
    provider, calls = transport(monkeypatch, lambda request: response())
    assert provider.complete_notice_json('system', 'redacted input', timeout_seconds=3) == '{}'
    payload = json.loads(calls[0].content)
    assert len(calls) == 1 and payload['model'] == 'test-model'
    assert payload['max_tokens'] == 4096
    assert payload['messages'][1]['content'] == 'redacted input'


@pytest.mark.parametrize('reply', [response(finish='length'), response(finish='tool_calls'),
    response(content=[]), response(content='x' * 120001), httpx.Response(200, content=b'x' * 1_048_577),
    httpx.Response(200, content=b'not json')])
def test_invalid_truncated_or_oversized_response_never_retries(monkeypatch, reply):
    provider, calls = transport(monkeypatch, lambda request: reply)
    with pytest.raises(ai.AIInvalidOutput):
        provider.complete_notice_json('system', 'input', timeout_seconds=3)
    assert len(calls) == 1


@pytest.mark.parametrize('timeout', [True, False])
def test_connection_and_timeout_errors_never_retry(monkeypatch, timeout):
    def fail(request):
        raise httpx.ReadTimeout('secret') if timeout else httpx.ConnectError('secret')
    provider, calls = transport(monkeypatch, fail)
    with pytest.raises(TimeoutError if timeout else ai.AIUnavailable):
        provider.complete_notice_json('system', 'input', timeout_seconds=3)
    assert len(calls) == 1


def test_total_input_limit_precedes_network(monkeypatch):
    provider, calls = transport(monkeypatch, lambda request: response())
    with pytest.raises(ai.AIUnavailable):
        provider.complete_notice_json('x' * 80000, 'one more', timeout_seconds=3)
    assert calls == []


@pytest.mark.parametrize('phase', ['headers', 'body'])
def test_absolute_deadline_cancels_slow_peer(monkeypatch, phase):
    import asyncio
    import time
    closed = []
    calls = []
    class Trickle(httpx.AsyncByteStream):
        async def __aiter__(self):
            for _ in range(100):
                await asyncio.sleep(0.01)
                yield b' '
        async def aclose(self):
            closed.append(True)
    async def peer(request):
        calls.append(request)
        if phase == 'headers':
            await asyncio.sleep(1)
        return httpx.Response(200, stream=Trickle())
    real_client = httpx.AsyncClient
    monkeypatch.setattr(ai.httpx, 'AsyncClient', lambda **kwargs: real_client(
        timeout=kwargs['timeout'], transport=httpx.MockTransport(peer)))
    provider = ai.OpenAICompatibleProvider('https://model.example/v1', '', 'test')
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        provider.complete_notice_json('system', 'input', timeout_seconds=0.08)
    assert time.monotonic() - started < 0.6
    assert len(calls) == 1
    if phase == 'body':
        assert closed == [True]
