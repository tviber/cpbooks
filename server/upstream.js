import { lookup } from 'node:dns/promises'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { generateText } from 'ai'
import { CARD_SYSTEM_PROMPT, parseCardResponse } from '../src/lessons/cards.js'

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const host = url => url.hostname.replace(/^\[|\]$/g, '')
const blocked = () => new ApiError(400, 'blocked_url', '请使用公网 HTTPS 地址，或在服务端允许这个本地服务。')

function checkAddress(address, trusted) {
  const ip = ipaddr.process(address)
  const range = ip.range()
  if (range === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3))) return
  if (trusted && ['private', 'loopback', 'uniqueLocal'].includes(range)) return
  throw blocked()
}

export function canonicalBase(value, origins) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https?:\/\/[^/]/i.test(value)
    || /[\s\\?#]/.test(value) || !URL.canParse(value)) {
    throw new ApiError(400, 'invalid_url', '请输入完整的 API 地址，例如 https://api.openai.com/v1。')
  }
  const url = new URL(value)
  const trusted = origins.has(url.origin)
  if (url.username || url.password || (url.protocol !== 'https:' && !trusted)) throw blocked()
  if (isIP(host(url))) checkAddress(host(url), trusted)
  return url.href.replace(/\/+$/, '')
}

const unavailable = () => new ApiError(502, 'provider_unavailable', '无法连接模型服务，请检查地址和网络。')
const invalid = () => new ApiError(502, 'invalid_response', '模型服务返回的格式不正确。')

// Pin the vetted result to this socket. Keep the hostname for TLS verification and Host.
async function exchange(provider, path, origins, signal, body) {
  const url = new URL(canonicalBase(provider.baseURL, origins) + path)
  const hostname = host(url)
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true })
  for (const { address } of addresses) checkAddress(address, origins.has(url.origin))
  const [address] = addresses
  if (!address) throw unavailable()
  const send = url.protocol === 'https:' ? https : http
  const headers = { Accept: 'application/json', 'Accept-Encoding': 'identity' }
  if (provider.apiKey) headers.Authorization = 'Bearer ' + provider.apiKey
  if (body) headers['Content-Type'] = 'application/json'
  return new Promise((resolve, reject) => {
    const req = send(url, {
      method: body ? 'POST' : 'GET', signal, headers, agent: false,
      family: address.family, autoSelectFamily: false,
      lookup: (_, __, cb) => cb(null, address.address, address.family),
    }, res => {
      const chunks = []
      let bytes = 0
      res.on('error', reject)
      res.on('data', chunk => {
        bytes += chunk.length
        if (bytes > 1048576) res.destroy(invalid())
        else chunks.push(chunk)
      })
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString() }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

async function call(provider, origins, body) {
  const signal = AbortSignal.timeout(body ? 60000 : 12000)
  const path = body ? '/chat/completions' : '/models'
  const send = payload => exchange(provider, path, origins, signal, payload)
  // The timeout also covers DNS, which does not accept an AbortSignal.
  const timeout = new Promise((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  try {
    const payload = body && JSON.stringify({ ...JSON.parse(body), response_format: { type: 'json_object' } })
    let reply = await Promise.race([send(payload), timeout])
    if (body && [400, 422].includes(reply.status) && /response[_ ]format|json[_ ]object|json mode/i.test(reply.text)) {
      reply = await Promise.race([send(body), timeout])
    }
    if ([401, 403].includes(reply.status)) throw new ApiError(502, 'provider_auth', '模型服务拒绝访问，请检查 API 密钥。')
    if (reply.status === 429) throw new ApiError(429, 'provider_limit', '模型服务请求过多或额度不足。')
    if (reply.status !== 200) throw new ApiError(502, 'provider_error', '模型服务返回 HTTP ' + reply.status + '。')
    const data = JSON.parse(reply.text)
    if (provider.apiKey && JSON.stringify(data).includes(
      provider.apiKey.length < 8 ? JSON.stringify(provider.apiKey) : provider.apiKey
    )) throw invalid()
    return data
  } catch (error) {
    if (signal.aborted) throw new ApiError(504, 'timeout', '模型服务响应超时。')
    if (error instanceof ApiError) throw error
    if (error instanceof SyntaxError) throw invalid()
    throw unavailable()
  }
}

export async function listModels(provider, origins) {
  const reply = await call(provider, origins)
  const rows = Array.isArray(reply) ? reply : reply?.data ?? reply?.models
  if (!Array.isArray(rows)) throw invalid()
  const ids = rows.map(row => typeof row === 'string' ? row : row?.id ?? row?.name)
  if (ids.some(id => typeof id !== 'string' || !id.trim())) throw invalid()
  return ids
}

export async function generateCard(provider, model, prompt, origins) {
  const client = createOpenAICompatible({
    name: 'cpbooks',
    baseURL: provider.baseURL,
    fetch: async (_, init) => Response.json(await call(provider, origins, init.body)),
  })
  let text
  try {
    const result = await generateText({
      model: client.chatModel(model), system: CARD_SYSTEM_PROMPT, prompt, maxOutputTokens: 4000, maxRetries: 0,
    })
    text = result.text
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw invalid()
  }
  try {
    return parseCardResponse(text)
  } catch (error) {
    if (error.code === 'unsupported_topic') {
      throw new ApiError(422, error.code, '这个问题超出了现有模板的范围。可试试区间加法、子区间最小值之和或 Dijkstra 最短路。')
    }
    throw new ApiError(422, 'invalid_card', '模型没有返回有效的演示卡片，请更换模型或修改问题。')
  }
}
