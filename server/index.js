import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { providerRoutes } from './providers.js'
import { ApiError } from './upstream.js'

async function readBody(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > 2 ** 21) throw new ApiError(413, 'body_limit', '请求内容过大。')
    chunks.push(chunk)
  }
  if (!bytes) return undefined
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new ApiError(415, 'content_type', '请求必须使用 JSON。')
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new ApiError(400, 'invalid_json', 'JSON 格式错误。')
  }
}

export function createApi({
  token = process.env.CPBOOKS_ADMIN_TOKEN,
  dir = process.env.CPBOOKS_DATA_DIR || join(homedir(), '.cpbooks'),
  origins = new Set((process.env.CPBOOKS_ALLOWED_ORIGINS ?? '').split(',').filter(Boolean).map(s => new URL(s.trim()).origin)),
} = {}) {
  const expected = Buffer.from('Bearer ' + token)
  const routes = token?.trim() && providerRoutes(dir, origins)
  return createServer({ requestTimeout: 15000 }, async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      if (!routes) throw new ApiError(503, 'disabled', '请先在服务端设置 CPBOOKS_ADMIN_TOKEN。')
      const auth = Buffer.from(req.headers.authorization ?? '')
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
        throw new ApiError(401, 'unauthorized', '请输入正确的管理令牌。')
      }
      const result = await routes(req.method, req.url, await readBody(req))
      res.end(JSON.stringify(result))
    } catch (error) {
      const safe = error instanceof ApiError ? error : new ApiError(500, 'internal', '服务处理失败，请检查本地配置。')
      res.statusCode = safe.status
      res.end(JSON.stringify({ code: safe.code, error: safe.message }))
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.CPBOOKS_API_PORT || 8787)
  createApi().listen(port, '127.0.0.1', () => console.log('CPBooks API: http://127.0.0.1:' + port))
}
