import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createApi } from '../server/index.js'
import { cardExamples } from '../src/lessons/cards.js'

async function listen(t, server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}

const secret = 'mock-key-52193'
async function client(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cpbooks-api-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const base = await listen(t, createApi({ dir, token: 'test-token', origins: new Set(), ...options }))
  return async (method, path = '/providers', body, status = 200, token = 'test-token') => {
    const res = await fetch(base + '/api' + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const text = await res.text()
    assert.ok(!text.includes(secret))
    assert.equal(res.status, status, text)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    return JSON.parse(text)
  }
}

test('admin auth, strict data validation and non-public destination policy', async t => {
  const api = await client(t)
  await api('GET', '/providers', undefined, 401, 'wrong')
  await api('POST', '/generate', {}, 401, 'wrong')
  const disabled = await client(t, { token: '' })
  await disabled('GET', '/providers', undefined, 503)
  for (const baseURL of ['file:///tmp', 'http://127.0.0.1:9999/v1', 'https://127.1', 'https://[::1]',
    'https://[::ffff:10.2.3.4]', 'https://169.254.169.254', 'https://example.com#frag', 'https://user:pass@example.com']) {
    await api('POST', '/providers', { name: 'A', baseURL }, 400)
  }
  assert.deepEqual(await api('GET'), { providers: [], defaultModel: null })
})

test('CRUD, selection, persistence, key isolation, disabled and deleted defaults', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cpbooks-config-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const api = await client(t, { dir })
  const { providers: [provider] } = await api('POST', '/providers', {
    name: 'A', baseURL: 'https://Example.com:443/Proxy/v1/', apiKey: secret, customModels: ['a', 'b', 'a'],
  })
  assert.equal(provider.baseURL, 'https://example.com/Proxy/v1')
  assert.deepEqual(provider.enabledModels, ['a', 'b'])
  assert.equal(provider.hasApiKey, true)
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'providers.json')).mode & 0o777, 0o600)
  const path = '/providers/' + provider.id
  const choice = { providerId: provider.id, model: 'a' }
  await api('PUT', '/default-model', choice)
  const reopened = await client(t, { dir })
  assert.deepEqual((await reopened('GET')).defaultModel, choice)
  const patch = body => api('PATCH', path, body)
  assert.equal((await patch({ baseURL: provider.baseURL })).providers[0].hasApiKey, true)
  assert.equal((await patch({ enabledModels: [] })).defaultModel, null)
  await api('PUT', '/default-model', choice, 400)
  await api('POST', '/generate', { ...choice, prompt: 'tree' }, 400)
  assert.equal((await patch({ baseURL: 'https://example.com/proxy/v1' })).providers[0].hasApiKey, false)
  await patch({ enabledModels: ['a'] })
  await api('PUT', '/default-model', choice)
  assert.deepEqual(await api('DELETE', path), { providers: [], defaultModel: null })
})

test('models refresh, provider selection and real AI SDK chat with unsupported-format fallback', async t => {
  const requests = []
  const origin = await listen(t, createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer ' + secret)
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/gateway/v1/models') return res.end(JSON.stringify({ data: [{ id: 'a' }, { id: 'b' }] }))
    assert.equal(req.url, '/gateway/v1/chat/completions')
    let text = ''
    for await (const chunk of req) text += chunk
    const input = JSON.parse(text)
    requests.push(input)
    if (input.response_format) {
      res.statusCode = 400
      return res.end('{"error":"response_format not supported"}')
    }
    const content = '```json\n' + JSON.stringify(cardExamples[0]) + '\n```'
    res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] }))
  }))
  const api = await client(t, { origins: new Set([origin]) })
  const { providers: [{ id }] } = await api('POST', '/providers', { name: 'A', baseURL: origin + '/gateway/v1', apiKey: secret })
  const path = '/providers/' + id
  const refresh = () => api('POST', path + '/models')
  assert.deepEqual((await refresh()).providers[0].enabledModels, ['a', 'b'])
  await api('PATCH', path, { customModels: ['manual'], enabledModels: ['b', 'manual'] })
  assert.deepEqual((await refresh()).providers[0].enabledModels, ['b', 'manual'])
  await api('PUT', '/default-model', { providerId: id, model: 'manual' })
  assert.deepEqual((await api('POST', '/generate', { prompt: '线段树' })).card, cardExamples[0])
  assert.equal(requests.length, 2)
  assert.deepEqual(requests[0].response_format, { type: 'json_object' })
  assert.equal(requests[0].max_tokens, 4000)
  assert.equal(requests[1].max_tokens, 4000)
  assert.equal(requests[1].model, 'manual')
  assert.equal(requests[1].messages[0].role, 'system')
  assert.match(requests[1].messages[0].content, /JSON/)
  assert.equal(requests[1].messages.at(-1).content, '线段树')
})

test('no redirects, no upstream error echoes, bounded responses', async t => {
  let count = 0
  const origin = await listen(t, createServer((_, res) => {
    ++count
    if (count === 1) res.writeHead(302, { location: '/unexpected' })
    else if (count === 2) res.writeHead(401)
    else return res.end('x'.repeat(1100000))
    res.end(secret)
  }))
  const api = await client(t, { origins: new Set([origin]) })
  const { providers: [{ id }] } = await api('POST', '/providers', { name: 'A', baseURL: origin, apiKey: secret })
  const refresh = () => api('POST', '/providers/' + id + '/models', undefined, 502)
  assert.equal((await refresh()).code, 'provider_error')
  assert.equal((await refresh()).code, 'provider_auth')
  await refresh()
  assert.equal(count, 3)
})
