"""Exercise the actual bounded transport with an httpx mock peer."""
import json

import httpx
import pytest

from app import ai


def transport(monkeypatch, handler):
    calls = []
    def peer(request):
        calls.append(request)
        return handler(request)
    monkeypatch.setattr(ai.httpx, 'AsyncHTTPTransport', lambda **kwargs: httpx.MockTransport(peer))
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
    # Replace the transport factory itself. Replacing only AsyncClient still
    # constructs a real, unused TLS transport before entering that test double,
    # which can consume the 80ms budget before the mock peer is reached on CI.
    monkeypatch.setattr(ai.httpx, 'AsyncHTTPTransport', lambda **kwargs: httpx.MockTransport(peer))
    provider = ai.OpenAICompatibleProvider('https://model.example/v1', '', 'test')
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        provider.complete_notice_json('system', 'input', timeout_seconds=0.08)
    assert time.monotonic() - started < 0.6
    assert len(calls) == 1
    if phase == 'body':
        assert closed == [True]


def test_slow_dns_returns_by_deadline_and_reaps_resolver(monkeypatch):
    import asyncio
    import socket
    import time

    real_lookup = socket.getaddrinfo
    def slow_lookup(*args, **kwargs):
        time.sleep(2)
        return real_lookup(*args, **kwargs)
    monkeypatch.setattr(socket, 'getaddrinfo', slow_lookup)
    # Delay the actual child resolver too: the parent must terminate it rather
    # than merely abandon a DNS thread while the sync caller keeps waiting.
    script = getattr(ai, '_NOTICE_DNS_SCRIPT', '')
    monkeypatch.setattr(ai, '_NOTICE_DNS_SCRIPT', 'import time; time.sleep(2);\n' + script,
                        raising=False)
    real_spawn = asyncio.create_subprocess_exec
    processes = []
    async def spawn(*args, **kwargs):
        process = await real_spawn(*args, **kwargs)
        processes.append(process)
        return process
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', spawn)
    # A cold Windows TLS context can consume the entire 150ms before DNS even
    # starts. Construct the real transports before timing this DNS-specific
    # regression, so it always exercises cancellation/reaping of a live child.
    transports = [httpx.AsyncHTTPTransport(retries=0) for _ in range(2)]
    monkeypatch.setattr(ai.httpx, 'AsyncHTTPTransport', lambda **kwargs: transports.pop(0))
    provider = ai.OpenAICompatibleProvider('http://localhost:9/v1', 'private-key', 'test')
    for _ in range(2):
        started = time.monotonic()
        with pytest.raises(TimeoutError):
            provider.complete_notice_json('system', 'private input', timeout_seconds=0.15)
        assert time.monotonic() - started < 0.9
        assert processes and all(process.returncode is not None for process in processes)
    assert len(processes) == 2


def test_cold_transport_setup_consumes_deadline_before_dns(monkeypatch):
    import asyncio
    import time

    real_transport = httpx.AsyncHTTPTransport(retries=0)
    started_dns = []
    def cold_transport(**kwargs):
        time.sleep(0.2)
        return real_transport
    async def unexpected_dns(*args, **kwargs):
        started_dns.append(True)
        pytest.fail('an expired attempt must not start DNS')
    monkeypatch.setattr(ai.httpx, 'AsyncHTTPTransport', cold_transport)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', unexpected_dns)
    provider = ai.OpenAICompatibleProvider('http://localhost:9/v1', '', 'test')
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        provider.complete_notice_json('system', 'input', timeout_seconds=0.15)
    assert time.monotonic() - started < 0.9
    assert started_dns == []


def test_slow_certificate_loading_is_preinitialized_and_reused(monkeypatch):
    import ssl
    import time
    from app.api.notice_candidate_previews import prepare_notice_tls

    monkeypatch.setattr(ai, '_NOTICE_TLS_CONTEXT', None)
    real_create = ssl.create_default_context
    loads, contexts, calls = [], [], []
    def slow_certificates(*args, **kwargs):
        loads.append(True)
        time.sleep(0.3)  # Longer than either preview's whole request budget.
        return real_create(*args, **kwargs)
    monkeypatch.setattr(ssl, 'create_default_context', slow_certificates)
    prepare_notice_tls()
    context = ai._NOTICE_TLS_CONTEXT
    assert context.verify_mode == ssl.CERT_REQUIRED and context.check_hostname
    prepare_notice_tls()
    assert loads == [True]

    real_transport = httpx.AsyncHTTPTransport
    def capture_context(**kwargs):
        contexts.append(kwargs['verify'])
        return real_transport(**kwargs)
    async def peer(self, request):
        calls.append(request)
        return response()
    monkeypatch.setattr(httpx, 'AsyncHTTPTransport', capture_context)
    monkeypatch.setattr(real_transport, 'handle_async_request', peer)
    # Use fresh clients/providers, as the route does. No shared event loop or
    # connection pool is introduced; the certificate context alone is reused.
    for _ in range(2):
        provider = ai.OpenAICompatibleProvider('https://model.example/v1', '', 'test')
        started = time.monotonic()
        assert provider.complete_notice_json('system', 'input', timeout_seconds=0.15) == '{}'
        assert time.monotonic() - started < 0.6
    assert contexts == [context, context] and loads == [True]
    assert len(calls) == 2


def test_failed_tls_preinitialization_never_retries_inside_a_request(monkeypatch):
    import ssl
    from app.api.notice_candidate_previews import prepare_notice_tls

    monkeypatch.setattr(ai, '_NOTICE_TLS_CONTEXT', None)
    loads = []
    def fail(*args, **kwargs):
        loads.append(True)
        raise OSError('private certificate path')
    monkeypatch.setattr(ssl, 'create_default_context', fail)
    monkeypatch.setattr(httpx, 'AsyncClient', lambda **kwargs: pytest.fail('TLS not ready: no client'))
    prepare_notice_tls()  # Startup stays usable for Demo/other features.
    for _ in range(2):
        provider = ai.OpenAICompatibleProvider('https://model.example/v1', '', 'test')
        with pytest.raises(ai.AIUnavailable, match='TLS 未就绪'):
            provider.complete_notice_json('system', 'input', timeout_seconds=0.15)
    assert loads == [True] and ai._NOTICE_TLS_CONTEXT is None


@pytest.mark.parametrize('choices', [[[]], [None], [1], ['private-output']])
def test_malformed_choice_is_invalid_output(monkeypatch, choices):
    provider, calls = transport(monkeypatch, lambda request: httpx.Response(
        200, json={'choices': choices}))
    with pytest.raises(ai.AIInvalidOutput):
        provider.complete_notice_json('system', 'input', timeout_seconds=3)
    assert len(calls) == 1


def test_excessive_envelope_nesting_is_invalid_output(monkeypatch):
    provider, calls = transport(monkeypatch, lambda request: httpx.Response(
        200, content=b'[' * 2000 + b'0' + b']' * 2000))
    with pytest.raises(ai.AIInvalidOutput):
        provider.complete_notice_json('system', 'input', timeout_seconds=3)
    assert len(calls) == 1


def test_real_local_http_resolves_once_and_closes_resolver(monkeypatch):
    import asyncio
    from http.server import BaseHTTPRequestHandler, HTTPServer
    import threading

    requests, processes = [], []
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            requests.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
            body = json.dumps({'choices': [{'finish_reason': 'stop',
                                           'message': {'content': '{}'}}]}).encode()
            self.send_response(200)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self, *args):
            pass

    real_spawn = asyncio.create_subprocess_exec
    async def spawn(*args, **kwargs):
        assert 'private-key' not in repr(args) and 'private input' not in repr(args)
        assert not any(key.upper().startswith('LLM_') for key in kwargs['env'])
        process = await real_spawn(*args, **kwargs)
        processes.append(process)
        return process
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', spawn)
    server = HTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    monkeypatch.setenv('NO_PROXY', 'localhost,127.0.0.1')
    try:
        provider = ai.OpenAICompatibleProvider(
            f'http://localhost:{server.server_port}/v1', 'private-key', 'test-model')
        assert provider.complete_notice_json('system', 'private input', timeout_seconds=3) == '{}'
        assert len(requests) == 1 and requests[0]['model'] == 'test-model'
        assert processes and all(process.returncode == 0 for process in processes)
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def test_dns_failure_is_unavailable_without_retry(monkeypatch):
    monkeypatch.setattr(ai, '_NOTICE_DNS_SCRIPT',
                        'print(\'{"error": [-2, "resolution failed"]}\')')
    monkeypatch.setenv('NO_PROXY', 'localhost,127.0.0.1')
    provider = ai.OpenAICompatibleProvider('http://localhost:9/v1', '', 'test')
    with pytest.raises(ai.AIUnavailable, match='模型连接失败'):
        provider.complete_notice_json('system', 'input', timeout_seconds=3)
