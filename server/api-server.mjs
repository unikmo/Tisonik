import { createServer } from 'node:http'
import { realpathSync } from 'node:fs'
import { readdir as readdirAsync } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { closeDatabase } from '../api/_lib/database.mjs'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
export const defaultApiRoot = path.resolve(serverDir, '../api')

const PARAM = /^\[(\.\.\.)?([A-Za-z0-9_]+)\]$/
const OPTIONAL = /^\[\[\.\.\.([A-Za-z0-9_]+)\]\]$/
const SAFE_QUERY_KEY = /^[A-Za-z0-9_]{1,64}$/
const BLOCKED_QUERY_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export async function discoverApiFiles(apiRoot) {
  const files = []
  const walk = async directory => {
    const entries = await readdirAsync(directory, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && entry.name.endsWith('.mjs')) files.push(full)
    }
  }
  await walk(apiRoot)
  return files.sort()
}

export function compileRoute(relativePath) {
  const source = relativePath.split(path.sep).join('/')
  let parts = source.replace(/\.mjs$/, '').split('/').filter(Boolean)
  if (parts.at(-1) === 'index') parts = parts.slice(0, -1)
  const segments = parts.map((part, index) => {
    const optional = part.match(OPTIONAL)
    if (optional) {
      if (index !== parts.length - 1) throw new Error(`Optional catch-all must be the last segment: ${source}`)
      return { type: 'optional', name: optional[1] }
    }
    const param = part.match(PARAM)
    if (param) {
      const rest = Boolean(param[1])
      if (rest && index !== parts.length - 1) throw new Error(`Catch-all must be the last segment: ${source}`)
      return { type: rest ? 'catchall' : 'param', name: param[2] }
    }
    if (part.includes('[') || part.includes(']')) throw new Error(`Unsupported dynamic segment: ${source}`)
    return { type: 'static', value: part }
  })
  return {
    relativePath: source,
    segments,
    pattern: patternFromSegments(segments),
    score: scoreSegments(segments),
  }
}

export function sortRoutes(routes) {
  routes.sort((left, right) => right.score - left.score || right.segments.length - left.segments.length || left.pattern.localeCompare(right.pattern))
  return routes
}

export async function loadApiRoutes(apiRoot = defaultApiRoot) {
  const files = await discoverApiFiles(apiRoot)
  const routes = files.map(file => {
    const relativePath = path.relative(apiRoot, file).split(path.sep).join('/')
    return { ...compileRoute(relativePath), file }
  })
  const seen = new Map()
  for (const route of routes) {
    const previous = seen.get(route.pattern)
    if (previous) throw new Error(`Duplicate API route ${route.pattern}: ${previous} and ${route.relativePath}`)
    seen.set(route.pattern, route.relativePath)
  }
  sortRoutes(routes)
  await Promise.all(routes.map(async route => {
    const loaded = await import(pathToFileURL(route.file).href)
    if (typeof loaded.default !== 'function') throw new Error(`API route ${route.pattern} (${route.relativePath}) must default-export a function`)
    route.handler = loaded.default
  }))
  return routes
}

export function matchPath(routes, pathname) {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] !== 'api') return null
  const remainder = parts.slice(1)
  for (const route of routes) {
    const params = matchSegments(route.segments, remainder)
    if (params) return { route, params }
  }
  return null
}

export function buildQuery(url, params = {}) {
  const store = new Map()
  for (const [key, value] of Object.entries(params)) rememberQuery(store, key, value)
  for (const [key, value] of url.searchParams) rememberQuery(store, key, value)
  return queryView(store)
}

export function redactForLog(value) {
  let text = String(value ?? 'unhandled handler error')
  text = text.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
  text = text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
  text = text.replace(/([?&][A-Za-z0-9_-]*(?:secret|token|key|password)[A-Za-z0-9_-]*=)[^&\s]+/gi, '$1[redacted]')
  text = text.replace(/\b(?:sb_secret|sbp_|service_role)_[A-Za-z0-9_-]+/gi, '[redacted]')
  text = text.replace(/\b[A-Za-z0-9+/_=-]{40,}\b/g, '[redacted]')
  return text.slice(0, 300)
}

export function installShims(request, response, url, params) {
  request.params = { ...params }
  request.query = buildQuery(url, params)
  response.status = code => {
    response.statusCode = Number(code)
    return response
  }
  response.json = body => {
    if (!response.headersSent) response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.end(JSON.stringify(body ?? null))
    return response
  }
}

export async function createApiServer(options = {}) {
  const routes = options.routes ? sortRoutes([...options.routes]) : await loadApiRoutes(options.apiRoot || defaultApiRoot)
  const server = createServer((request, response) => {
    void dispatch(request, response, routes).catch(error => {
      logHandlerError(request.method, String(request.url || '/').split('?')[0], error)
      if (!response.headersSent) sendJson(response, 500, { error: 'Internal server error' })
      else response.destroy()
    })
  })
  return { server, routes }
}

export function enableGracefulShutdown(server, { exit = true, beforeExit } = {}) {
  let closing = false
  const shutdown = signal => {
    if (closing) return
    closing = true
    console.log(`tisonik-api shutting down on ${signal}`)
    const timer = setTimeout(() => {
      console.error('tisonik-api shutdown timed out')
      if (exit) process.exit(1)
    }, 10_000)
    timer.unref()
    server.close(error => {
      clearTimeout(timer)
      const finish = closeError => {
        if (error || closeError) console.error('tisonik-api shutdown failed', redactForLog((closeError || error).message))
        if (exit) process.exit(error || closeError ? 1 : 0)
      }
      if (!beforeExit) return finish()
      Promise.resolve(beforeExit()).then(() => finish(), closeError => finish(closeError))
    })
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections()
  }
  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
  return shutdown
}

export function bindAddress(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  const raw = env.PORT
  if (raw === undefined || raw === '') return { host, port: 13185 }
  if (!/^\d+$/.test(String(raw))) throw new Error('PORT must be an integer from 0 to 65535')
  const port = Number(raw)
  if (port > 65535) throw new Error('PORT must be an integer from 0 to 65535')
  return { host, port }
}

function patternFromSegments(segments) {
  if (!segments.length) return '/api'
  const rendered = segments.map(segment => {
    if (segment.type === 'static') return segment.value
    if (segment.type === 'param') return `:${segment.name}`
    return segment.type === 'optional' ? `*${segment.name}?` : `*${segment.name}`
  })
  return `/api/${rendered.join('/')}`
}

function scoreSegments(segments) {
  return segments.reduce((score, segment) => {
    if (segment.type === 'static') return score + 3
    if (segment.type === 'param') return score + 2
    if (segment.type === 'catchall') return score + 1
    return score
  }, 0)
}

function matchSegments(segments, parts) {
  const params = {}
  let index = 0
  for (let cursor = 0; cursor < segments.length; cursor += 1) {
    const segment = segments[cursor]
    if (segment.type === 'static') {
      if (parts[index] !== segment.value) return null
      index += 1
      continue
    }
    if (segment.type === 'param') {
      if (parts[index] === undefined) return null
      params[segment.name] = parts[index]
      index += 1
      continue
    }
    if (segment.type === 'catchall' && index >= parts.length) return null
    params[segment.name] = parts.slice(index).join('/')
    index = parts.length
  }
  return index === parts.length ? params : null
}

function rememberQuery(store, key, value) {
  if (typeof key !== 'string' || BLOCKED_QUERY_KEYS.has(key) || !SAFE_QUERY_KEY.test(key)) return
  if (!store.has(key)) {
    store.set(key, value)
    return
  }
  const current = store.get(key)
  store.set(key, Array.isArray(current) ? [...current, value] : [current, value])
}

function queryView(store) {
  return new Proxy(Object.create(null), {
    get(_target, prop) {
      return typeof prop === 'string' && store.has(prop) ? store.get(prop) : undefined
    },
    has(_target, prop) {
      return typeof prop === 'string' && store.has(prop)
    },
    ownKeys() {
      return [...store.keys()]
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop !== 'string' || !store.has(prop)) return undefined
      return { configurable: true, enumerable: true, writable: false, value: store.get(prop) }
    },
    set() {
      return false
    },
  })
}

function parseRequestUrl(raw) {
  if (!raw || !raw.startsWith('/')) return { error: 400 }
  let url
  try {
    url = new URL(raw, 'http://127.0.0.1')
  } catch {
    return { error: 400 }
  }
  let pathname
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return { error: 400 }
  }
  if (pathname.includes('\0') || pathname.split('/').some(part => part === '..' || part === '.')) return { error: 400 }
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '')
  return { url, pathname }
}

async function dispatch(request, response, routes) {
  const parsed = parseRequestUrl(request.url)
  if (!parsed || parsed.error) {
    sendJson(response, 400, { error: 'Bad request' })
    return
  }
  const matched = matchPath(routes, parsed.pathname)
  if (!matched) {
    sendJson(response, 404, { error: 'Not found' })
    return
  }
  installShims(request, response, parsed.url, matched.params)
  try {
    await matched.route.handler(request, response)
    if (!response.writableEnded) response.end()
  } catch (error) {
    logHandlerError(request.method, parsed.pathname, error)
    if (response.headersSent) {
      response.destroy()
      return
    }
    sendJson(response, 500, { error: 'Internal server error' })
  }
}

function logHandlerError(method, pathname, error) {
  console.error(JSON.stringify({
    level: 'error',
    source: 'tisonik-api',
    method: method || 'UNKNOWN',
    path: redactForLog(pathname || '/'),
    error: redactForLog(error?.message || error),
  }))
}

function sendJson(response, status, body) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.end(JSON.stringify(body))
}

function isDirectRun() {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isDirectRun()) {
  try {
    const { host, port } = bindAddress()
    const { server, routes } = await createApiServer()
    enableGracefulShutdown(server, { beforeExit: closeDatabase })
    server.on('error', error => {
      console.error('tisonik-api failed to listen', redactForLog(error.message))
      process.exit(1)
    })
    server.listen(port, host, () => {
      const address = server.address()
      console.log(`tisonik-api listening on ${host}:${address.port} (${routes.length} routes)`)
    })
  } catch (error) {
    console.error('tisonik-api failed to start', redactForLog(error.message))
    process.exit(1)
  }
}
