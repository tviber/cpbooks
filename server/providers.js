import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { ApiError, canonicalBase, generateCard, listModels } from './upstream.js'

const label = z.string().trim().min(1).max(256).regex(/^[^\p{Cc}]+$/u)
const unique = items => [...new Set(items)]
const names = z.array(label).max(4096).transform(unique)
const fields = z.strictObject({
  name: label.max(80),
  baseURL: z.string().trim(),
  apiKey: z.string().trim().max(4096).regex(/^[!-~]*$/).optional(),
  customModels: names.optional(),
  enabledModels: z.array(label).max(8192).transform(unique).optional(),
})
const choice = z.strictObject({ providerId: z.uuid(), model: label })
const prompt = z.string().trim().min(1).max(8000)
const generation = z.union([z.strictObject({ prompt }), choice.extend({ prompt })])

function parse(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) throw new ApiError(400, 'invalid_input', '请检查服务名称、地址、密钥和模型名称。')
  return result.data
}

function available(providers, selection) {
  return providers.find(p => p.id === selection?.providerId && p.enabledModels.includes(selection.model))
}

function edit(previous, body, origins) {
  const patch = parse(previous ? fields.partial() : fields, body)
  const baseURL = canonicalBase(patch.baseURL ?? previous?.baseURL, origins)
  const changed = previous && baseURL !== previous.baseURL
  const models = changed ? [] : previous?.models ?? []
  const customModels = patch.customModels ?? previous?.customModels ?? []
  const allowed = new Set([...models, ...customModels])
  const enabledModels = patch.enabledModels ?? previous?.enabledModels ?? customModels
  if (!changed && patch.enabledModels?.some(id => !allowed.has(id))) {
    throw new ApiError(400, 'unknown_model', '请先读取模型列表或添加自定义模型。')
  }
  return {
    id: previous?.id ?? randomUUID(),
    name: patch.name ?? previous?.name,
    baseURL,
    apiKey: patch.apiKey ?? (changed ? '' : previous?.apiKey ?? ''),
    models, customModels,
    enabledModels: enabledModels.filter(id => allowed.has(id)),
  }
}

export function providerRoutes(dir, origins) {
  mkdirSync(dir, { mode: 0o700, recursive: true })
  if (!lstatSync(dir).isDirectory() || (process.platform !== 'win32' && (lstatSync(dir).mode & 0o077))) {
    throw new Error('请为 CPBOOKS_DATA_DIR 指定独立的私有目录（权限 0700）。')
  }
  const file = join(dir, 'providers.json')
  let state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { providers: [], defaultModel: null }

  function view() {
    return {
      providers: state.providers.map(({ apiKey, ...provider }) => ({ ...provider, hasApiKey: !!apiKey })),
      defaultModel: state.defaultModel,
    }
  }

  function save(providers, selection = state.defaultModel) {
    const next = { providers, defaultModel: available(providers, selection) ? selection : null }
    const temp = file + '.' + randomUUID()
    writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
    renameSync(temp, file)
    state = next
    return view()
  }

  return async (method, path, body) => {
    const { providers, defaultModel } = state
    if (path === '/api/providers') {
      if (method === 'GET') return view()
      if (method === 'POST') {
        if (providers.length >= 64) throw new ApiError(400, 'provider_limit', '最多可添加 64 个服务。')
        return save([...providers, edit(null, body, origins)])
      }
    }
    if (path === '/api/default-model' && method === 'PUT') {
      const selection = parse(choice.nullable(), body)
      if (selection && !available(providers, selection)) throw new ApiError(400, 'disabled_model', '请选择已启用的模型。')
      return save(providers, selection)
    }
    if (path === '/api/generate' && method === 'POST') {
      const input = parse(generation, body)
      const selection = input.providerId ? input : defaultModel
      const provider = available(providers, selection)
      if (!provider) throw new ApiError(400, 'disabled_model', '请先选择已启用的模型。')
      return { card: await generateCard(provider, selection.model, input.prompt, origins) }
    }
    const match = path.match(/^\/api\/providers\/([^/]+)(\/models)?$/)
    const current = providers.find(p => p.id === match?.[1])
    if (current) {
      const replace = updated => {
        // A changed endpoint should not receive later prompts without an explicit choice.
        const clear = state.defaultModel?.providerId === current.id && updated.baseURL !== current.baseURL
        return save(state.providers.map(p => p === current ? updated : p), clear ? null : state.defaultModel)
      }
      if (!match[2] && method === 'DELETE') return save(providers.filter(p => p !== current))
      if (!match[2] && method === 'PATCH') return replace(edit(current, body, origins))
      if (match[2] && method === 'POST') {
        const result = names.safeParse(await listModels(current, origins))
        if (!result.success) throw new ApiError(502, 'invalid_response', '服务商返回的模型列表格式不正确或过长。')
        const models = result.data
        if (!state.providers.includes(current)) throw new ApiError(409, 'stale', '服务配置已修改，请重新读取。')
        const allowed = new Set([...models, ...current.customModels])
        const first = !current.models.length && !current.customModels.length
        const enabledModels = first ? models : current.enabledModels.filter(id => allowed.has(id))
        return replace({ ...current, models, enabledModels })
      }
    }
    throw new ApiError(404, 'not_found', '服务或接口不存在。')
  }
}
