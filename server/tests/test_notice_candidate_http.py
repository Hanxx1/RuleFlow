"""HTTP boundary with real authenticated uploads; no external model calls."""
import json

import pytest

from app import auth
from app.api import notice_candidate_previews as api
from app.ai import AIInvalidOutput, AIUnavailable, DisabledProvider
from app.services.notice_candidate_generation import GenerationRequest
from app.services.notice_candidate_validation import CandidateValidationError
from helpers import account, client, head
from test_notice_candidate_generation import Model


@pytest.fixture
def notice(monkeypatch):
    monkeypatch.setenv('NOTICE_CANDIDATE_PREVIEW_ENABLED', '1')
    monkeypatch.setenv('APP_ENV', 'development')
    owner = account('preview-http@example.com')
    batch = client.post('/api/v1/import-batches', headers=head(owner), json={}).json()['data']['id']
    response = client.post(f'/api/v1/import-batches/{batch}/sources/files', headers=head(owner),
        data={'consent': 'true'}, files={'files': ('notice.txt',
            '请填写奖学金申请表。\n请提交助学金证明。'.encode(), 'text/plain')})
    assert response.status_code == 200
    with auth.conn() as connection:
        revision = connection.execute('SELECT revision FROM import_batches WHERE id=?', (batch,)).fetchone()[0]
        sources = [row[0] for row in connection.execute('SELECT id FROM import_sources WHERE batch_id=?', (batch,))]
    model = Model()

    class Provider:
        def complete_notice_json(self, instructions, content, *, timeout_seconds):
            assert not auth.conn().in_transaction
            assert 0 < timeout_seconds <= 25
            phase = 'partition' if 'ref' in json.loads(content)['blocks'][0] else 'content'
            return model(GenerationRequest(phase, instructions, content))

    monkeypatch.setattr(api, 'configured_provider', lambda: Provider())
    return owner, batch, {'expected_revision': revision, 'source_ids': sources, 'consent': True}, model


def post(notice, **patch):
    owner, batch, body, _ = notice
    return client.post(f'/api/v1/import-batches/{batch}/candidate-previews',
                       headers=head(owner), json=body | patch)


def test_authenticated_preview_has_real_quotes_without_any_database_writes(notice):
    before = list(auth.conn().iterdump())
    response = post(notice)
    assert response.status_code == 200, response.text
    result = response.json()['data']
    assert result['persisted'] is False and len(result['candidates']) == 2
    assert all(item['eligibility'] == 'UNKNOWN' and item['source_refs'][0]['line_id']
               for item in result['candidates'])
    assert len(notice[3].requests) == 3
    assert response.headers['cache-control'] == 'no-store'
    assert list(auth.conn().iterdump()) == before
    assert 'notice.txt' not in response.text
    assert notice[0]['user']['id'] not in response.text


def test_missing_auth_and_cross_owner_do_not_call_model(notice):
    _, batch, body, model = notice
    url = f'/api/v1/import-batches/{batch}/candidate-previews'
    response = client.post(url, json=body)
    assert response.status_code == 401 and response.headers['cache-control'] == 'no-store'
    other = account('preview-other@example.com')
    response = client.post(url, headers=head(other), json=body)
    assert response.status_code == 404 and response.headers['cache-control'] == 'no-store'
    assert model.requests == []


@pytest.mark.parametrize('patch', [
    {'consent': False}, {'consent': 'true'}, {'expected_revision': True},
    {'source_ids': []}, {'source_ids': ['missing']}, {'owner_id': 'private-input'},
    {'source_ids': ['same', 'same']}, {'source_ids': [1]},
])
def test_invalid_inputs_do_not_echo_input_or_call_model(notice, patch):
    response = post(notice, **patch)
    assert response.status_code == 422
    assert response.headers['cache-control'] == 'no-store'
    assert 'private-input' not in response.text
    assert notice[3].requests == []


def test_stale_revision_rejected_before_model(notice):
    response = post(notice, expected_revision=notice[2]['expected_revision'] + 1)
    assert response.status_code == 409
    assert notice[3].requests == []


@pytest.mark.parametrize('env', ['', 'production'])
def test_disabled_and_production_gate(notice, monkeypatch, env):
    if env:
        monkeypatch.setenv('APP_ENV', env)
    else:
        monkeypatch.delenv('NOTICE_CANDIDATE_PREVIEW_ENABLED')
    response = post(notice)
    assert response.status_code == 503
    assert notice[3].requests == []


@pytest.mark.parametrize('error,status,code', [
    (TimeoutError('private-response'), 504, 'CANDIDATE_DEADLINE_EXCEEDED'),
    (AIUnavailable('private-response'), 503, 'CANDIDATE_ANALYSIS_UNAVAILABLE'),
    (AIInvalidOutput('private-response'), 502, 'CANDIDATE_OUTPUT_INVALID'),
    (RuntimeError('private-response'), 500, 'CANDIDATE_PREVIEW_FAILED'),
])
def test_model_failures_are_safe_and_zero_write(notice, monkeypatch, error, status, code):
    class Provider:
        def complete_notice_json(self, *args, **kwargs):
            raise error
    monkeypatch.setattr(api, 'configured_provider', lambda: Provider())
    before = list(auth.conn().iterdump())
    response = post(notice)
    assert response.status_code == status and response.json()['detail']['code'] == code
    assert response.headers['cache-control'] == 'no-store'
    assert 'private-response' not in response.text and list(auth.conn().iterdump()) == before


def test_empty_result_and_course_capability_are_not_demo_fallbacks(notice):
    notice[3].partition = {'requires_course_context': False, 'candidates': []}
    response = post(notice)
    assert response.status_code == 200 and response.json()['data']['candidates'] == []
    notice[3].partition = {'requires_course_context': True, 'candidates': []}
    response = post(notice)
    assert response.status_code == 422
    assert response.json()['detail']['code'] == 'CANDIDATE_CAPABILITY_UNAVAILABLE'


def test_unconfigured_model_reports_unavailable(notice, monkeypatch):
    monkeypatch.setattr(api, 'configured_provider', DisabledProvider)
    assert post(notice).status_code == 503


def test_changed_source_during_model_call_rejects_whole_result(notice, monkeypatch):
    original = api.configured_provider()
    class Provider:
        def complete_notice_json(self, *args, **kwargs):
            result = original.complete_notice_json(*args, **kwargs)
            with auth.conn() as connection:
                connection.execute('UPDATE import_batches SET revision=revision+1 WHERE id=?', (notice[1],))
            return result
    monkeypatch.setattr(api, 'configured_provider', lambda: Provider())
    response = post(notice)
    assert response.status_code == 409
    assert auth.conn().execute('SELECT count(*) FROM cases').fetchone()[0] == 0


@pytest.mark.parametrize('env', [None, '', 'unknown', ' production ', ' PROD ', 'staging'])
def test_environment_default_deny(notice, monkeypatch, env):
    if env is None:
        monkeypatch.delenv('APP_ENV', raising=False)
    else:
        monkeypatch.setenv('APP_ENV', env)
    assert post(notice).status_code == 503
    assert notice[3].requests == []


@pytest.mark.parametrize('env', [' Development ', 'DEV', 'test', ' Integration '])
def test_explicit_environment_allowlist(notice, monkeypatch, env):
    monkeypatch.setenv('APP_ENV', env)
    assert post(notice).status_code == 200


@pytest.mark.parametrize('raw', [b'{"choices":[[]]}', b'{"choices":[null]}',
                                b'null', b'{"choices":{"0":{}}}', b'not json'])
def test_malformed_transport_output_uses_documented_502(notice, monkeypatch, raw):
    import httpx
    from app.ai import OpenAICompatibleProvider
    from test_notice_candidate_transport import transport

    provider, calls = transport(monkeypatch, lambda request: httpx.Response(200, content=raw))
    assert isinstance(provider, OpenAICompatibleProvider)
    monkeypatch.setattr(api, 'configured_provider', lambda: provider)
    before = list(auth.conn().iterdump())
    response = post(notice)
    assert response.status_code == 502
    assert response.json()['detail']['code'] == 'CANDIDATE_OUTPUT_INVALID'
    api.NoticePreviewError.model_validate(response.json())
    assert response.headers['cache-control'] == 'no-store'
    assert list(auth.conn().iterdump()) == before and len(calls) == 1


def test_tls_not_ready_is_safe_503_without_affecting_health(notice, monkeypatch):
    from app import ai

    monkeypatch.setattr(ai, '_NOTICE_TLS_CONTEXT', None)
    monkeypatch.setattr(api, 'configured_provider',
        lambda: ai.OpenAICompatibleProvider('https://model.example/v1', '', 'test'))
    monkeypatch.setattr(ai.httpx, 'AsyncClient', lambda **kwargs: pytest.fail('must not initialize a client'))
    before = list(auth.conn().iterdump())
    response = post(notice)
    assert response.status_code == 503
    assert response.json()['detail']['code'] == 'CANDIDATE_ANALYSIS_UNAVAILABLE'
    assert response.headers['cache-control'] == 'no-store'
    assert list(auth.conn().iterdump()) == before
    assert client.get('/health').status_code == 200


def test_openapi_describes_actual_success_and_error_envelopes(notice):
    from app.main import app

    api.NoticePreviewEnvelope.model_validate(post(notice).json())
    schema = app.openapi()
    responses = schema['paths']['/api/v1/import-batches/{batch_id}/candidate-previews']['post']['responses']
    expected = {'200': 'NoticePreviewEnvelope', '401': 'NoticePreviewAuthError',
                **{str(status): 'NoticePreviewError'
                   for status in (404, 409, 422, 429, 500, 502, 503, 504)}}
    assert set(responses) == set(expected)
    for status, model in expected.items():
        assert responses[status]['content']['application/json']['schema']['$ref'] == f'#/components/schemas/{model}'
        assert responses[status]['headers']['Cache-Control']['schema']['const'] == 'no-store'
    missing_auth = client.post(f'/api/v1/import-batches/{notice[1]}/candidate-previews', json=notice[2])
    api.NoticePreviewAuthError.model_validate(missing_auth.json())
    api.NoticePreviewError.model_validate(post(notice, consent=False).json())
