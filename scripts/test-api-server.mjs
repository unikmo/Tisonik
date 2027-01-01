import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  bindAddress,
  buildQuery,
  compileRoute,
  createApiServer,
  loadApiRoutes,
  matchPath,
  redactForLog,
  sortRoutes,
} from '../server/api-server.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const expectedRoutes = [
  '/api/cron/enquiry-notifications',
  '/api/cron/stays-purge',
  '/api/health',
  '/api/integrations/unikmo/codes',
  '/api/integrations/unikmo/nearby',
  '/api/integrations/unikmo/session',
  '/api/pilot-requests',
  '/api/portal/auth/login',
  '/api/portal/auth/logout',
  '/api/portal/auth/register',
  '/api/portal/auth/resend',
  '/api/portal/auth/verify',
  '/api/portal/configuration',
  '/api/portal/overview',
  '/api/portal/session',
  '/api/portal/stays',
  '/api/v1/aggregates',
  '/api/v1/stays/connect',
  '/api/v1/stays/exchange',
  '/api/v1/stays/logout',
  '/api/v1/stays/portal',
  '/api/v1/stays/session',
  '/api/v1/stays/submit',
]

const dynamic = compileRoute('widgets/[id].mjs')
const caught = compileRoute('files/[...path].mjs')
const optional = compileRoute('docs/[[...slug]].mjs')
const exact = compileRoute('widgets/special.mjs')
const sorted = sortRoutes([caught, optional, dynamic, exact, compileRoute('health.mjs')])
assert.equal(compileRoute('v1/stays/session.mjs').pattern, '/api/v1/stays/session')
assert.equal(compileRoute('integrations/unikmo/codes.mjs').pattern, '/api/integrations/unikmo/codes')
assert.equal(compileRoute('foo/index.mjs').pattern, '/api/foo')
assert.equal(matchPath(sorted, '/api/widgets/special')?.route.pattern, '/api/widgets/special')
assert.deepEqual(matchPath(sorted, '/api/widgets/abc')?.params, { id: 'abc' })
assert.equal(matchPath(sorted, '/api/files/a/b')?.params.path, 'a/b')
assert.equal(matchPath(sorted, '/api/docs')?.params.slug, '')
assert.equal(matchPath(sorted, '/api/docs/a/b')?.params.slug, 'a/b')
assert.equal(matchPath(sorted, '/api/files'), null)
assert.equal(redactForLog('Bearer super-secret-token failed'), 'Bearer [redacted] failed')
assert.doesNotMatch(redactForLog('eyJhbGciOiJIUzI1NiJ9.payload.signature'), /payload/)
const guarded = buildQuery(new URL('/api?note=hi&__proto__=polluted&constructor=nope&prototype=nope', 'http://127.0.0.1'), { id: 'abc' })
assert.equal(guarded.note, 'hi')
assert.equal(guarded.id, 'abc')
assert.equal(guarded.constructor, undefined)
assert.equal(Object.prototype.polluted, undefined)
assert.equal(bindAddress({}).port, 13185)
assert.equal(bindAddress({ HOST: '0.0.0.0' }).host, '0.0.0.0')
assert.equal(bindAddress({ PORT: '0' }).port, 0)

const routes = await loadApiRoutes()
assert.deepEqual(routes.map(route => route.pattern).sort(), expectedRoutes)
assert.ok(routes.every(route => typeof route.handler === 'function' && !route.pattern.includes('/_lib')))

const echo = compileRoute('shim-echo.mjs')
echo.handler = async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = Buffer.concat(chunks).toString('utf8')
  response.status(201).json({ note: request.query.note, length: body.length, echoed: body })
}
const boom = compileRoute('shim-boom.mjs')
boom.handler = () => {
  throw new Error('Bearer super-secret-token eyJhbGciOiJIUzI1NiJ9.payload.signature')
}
const probe = await createApiServer({ routes: [echo, boom] })
await new Promise((resolve, reject) => {
  probe.server.once('error', reject)
  probe.server.listen(0, '127.0.0.1', resolve)
})
try {
  const probePort = probe.server.address().port
  const echoed = await call(probePort, 'POST', '/api/shim-echo?note=hi&note=there&__proto__=polluted', 'hello')
  assert.equal(echoed.status, 201)
  assert.deepEqual(echoed.json, { note: ['hi', 'there'], length: 5, echoed: 'hello' })
  assert.equal(Object.prototype.polluted, undefined)
  const logged = []
  const original = console.error
  console.error = (...args) => logged.push(args.map(String).join(' '))
  try {
    const failed = await call(probePort, 'GET', '/api/shim-boom')
    assert.equal(failed.status, 500)
    assert.deepEqual(failed.json, { error: 'Internal server error' })
    assert.doesNotMatch(failed.text, /super-secret-token|payload/)
  } finally {
    console.error = original
  }
  const logText = logged.join('\n')
  assert.match(logText, /tisonik-api/)
  assert.doesNotMatch(logText, /super-secret-token/)
  assert.doesNotMatch(logText, /payload/)
} finally {
  await closeServer(probe.server)
}

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(pkg.scripts['start:api'], 'node server/api-server.mjs')
assert.match(pkg.scripts.test, /test:api-server/)

const caddy = await readFile(path.join(root, 'deploy/vps/Caddyfile.tisonik'), 'utf8')
const apiUnit = await readFile(path.join(root, 'deploy/vps/tisonik-api.service'), 'utf8')
const purgeUnit = await readFile(path.join(root, 'deploy/vps/tisonik-stays-purge.service'), 'utf8')
const purgeTimer = await readFile(path.join(root, 'deploy/vps/tisonik-stays-purge.timer'), 'utf8')
const enquiryUnit = await readFile(path.join(root, 'deploy/vps/tisonik-enquiry-notifications.service'), 'utf8')
const enquiryTimer = await readFile(path.join(root, 'deploy/vps/tisonik-enquiry-notifications.timer'), 'utf8')
const envExample = await readFile(path.join(root, 'deploy/vps/api.env.example'), 'utf8')
const htaccess = await readFile(path.join(root, 'public/.htaccess'), 'utf8')
const deployWorkflow = await readFile(path.join(root, '.github/workflows/deploy-hosteurope.yml'), 'utf8')
const templates = [caddy, apiUnit, purgeUnit, purgeTimer, enquiryUnit, enquiryTimer, envExample, htaccess, deployWorkflow].join('\n')
assert.match(caddy, /tisonik\.com, www\.tisonik\.com/)
assert.match(caddy, /reverse_proxy 127\.0\.0\.1:13185/)
assert.match(caddy, /file_server/)
assert.match(caddy, /\?Content-Security-Policy/)
assert.match(caddy, /connect-src 'self'/)
assert.doesNotMatch(caddy, /data\.tisonik\.com/)
assert.match(caddy, /api-origin\.tisonik\.com/)
assert.match(caddy, /\/api\/portal\/auth\/login/)
assert.match(envExample, /^DATABASE_URL=$/m)
assert.match(envExample, /^PORTAL_SESSION_SECRET=$/m)
assert.doesNotMatch(envExample, /VITE_/)
assert.match(htaccess, /connect-src 'self'/)
assert.doesNotMatch(htaccess, /data\.tisonik\.com/)
assert.doesNotMatch(deployWorkflow, /VITE_/)
assert.doesNotMatch(deployWorkflow, /data\.tisonik\.com/)
assert.match(caddy, /all-inclusive-resorts/)
assert.match(caddy, /frame-ancestors 'none'/)
assert.match(caddy, /X-Content-Type-Options/)
assert.match(caddy, /\/\.ftp-deploy-sync-state\.json/)
assert.match(apiUnit, /EnvironmentFile=\/etc\/tisonik\/api\.env/)
assert.match(apiUnit, /127\.0\.0\.1/)
assert.match(apiUnit, /13185/)
assert.match(apiUnit, /server\/api-server\.mjs/)
assert.match(purgeUnit, /http:\/\/127\.0\.0\.1:13185\/api\/cron\/stays-purge/)
assert.match(purgeUnit, /Authorization: Bearer \$\{CRON_SECRET\}/)
assert.match(enquiryUnit, /http:\/\/127\.0\.0\.1:13185\/api\/cron\/enquiry-notifications/)
assert.match(enquiryUnit, /Authorization: Bearer \$\{CRON_SECRET\}/)
assert.match(purgeTimer, /03:30:00 UTC/)
assert.match(enquiryTimer, /08:00:00 UTC/)
assert.doesNotMatch(templates, /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)
assert.doesNotMatch(templates, /sb_secret_[A-Za-z0-9]/)
for (const line of envExample.split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
  assert.ok(match, `env example line is not an assignment: ${line}`)
  const documented = {
    TISONIK_PUBLIC_ORIGIN: 'https://tisonik.com',
    MAIL_TRANSPORT: 'smtp',
    SMTP_HOST: 'mail.tisonik.com',
    SMTP_PORT: '465',
    SMTP_USER: 'hello@tisonik.com',
    MAIL_FROM: 'noreply@tisonik.com',
    MAIL_FROM_FALLBACK: 'hello@tisonik.com',
    MAIL_FROM_NAME: 'Tisonik',
    ADMIN_NOTIFY_EMAIL: 'mbanwie@gmail.com',
  }
  if (match[1] in documented) assert.equal(match[2], documented[match[1]], match[1])
  else assert.equal(match[2], '', match[1])
}

const childEnv = { ...process.env, HOST: '127.0.0.1', PORT: '0' }
for (const key of ['DATABASE_URL', 'PORTAL_SESSION_SECRET', 'UNIKMO_API_SECRET', 'CRON_SECRET', 'RESEND_API_KEY', 'MAILGUN_API_KEY', 'MAILGUN_DOMAIN', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PASSWORD', 'MAIL_FROM', 'MAIL_FROM_FALLBACK', 'ADMIN_NOTIFY_EMAIL', 'TISONIK_SMTP_HOST', 'TISONIK_SMTP_USER', 'TISONIK_SMTP_PASSWORD', 'TISONIK_ENQUIRY_FROM']) delete childEnv[key]
const child = spawn(process.execPath, [path.join(root, 'server/api-server.mjs')], {
  cwd: root,
  env: childEnv,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
const listenPort = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`server did not listen\n${output}`)), 8_000)
  const onEarlyExit = code => {
    clearTimeout(timer)
    reject(new Error(`server exited ${code} before listening\n${output}`))
  }
  child.stdout.on('data', chunk => {
    output += chunk
    const match = output.match(/listening on 127\.0\.0\.1:(\d+)/)
    if (!match) return
    clearTimeout(timer)
    child.off('exit', onEarlyExit)
    resolve(Number(match[1]))
  })
  child.stderr.on('data', chunk => { output += chunk })
  child.once('exit', onEarlyExit)
})

try {
  const health = await call(listenPort, 'GET', '/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.json.status, 'ok')
  assert.equal(health.json.service, 'tisonik-control-plane')
  const slashed = await call(listenPort, 'GET', '/api/health/')
  assert.equal(slashed.status, 200)
  const wrongMethod = await call(listenPort, 'POST', '/api/health', '{}')
  assert.equal(wrongMethod.status, 405)
  const deep = await call(listenPort, 'GET', '/api/health?deep=1')
  assert.equal(deep.status, 503)
  assert.equal(deep.json.database, 'unavailable')

  for (const target of ['/api/integrations/unikmo/codes', '/api/integrations/unikmo/session', '/api/integrations/unikmo/nearby']) {
    const rejected = await call(listenPort, 'POST', target, '{}')
    assert.ok(rejected.status === 401 || rejected.status === 503, `${target} returned ${rejected.status}`)
    assert.notEqual(rejected.status, 404)
    assert.equal(typeof rejected.json.error, 'string')
  }

  for (const target of ['/api/cron/stays-purge', '/api/cron/enquiry-notifications']) {
    const cron = await call(listenPort, 'GET', target)
    assert.equal(cron.status, 401, target)
    assert.equal(cron.json.error, 'unauthorised')
  }

  const probes = [
    ['POST', '/api/pilot-requests', 400],
    ['POST', '/api/v1/aggregates', 401],
    ['POST', '/api/v1/stays/connect', 503],
    ['POST', '/api/v1/stays/exchange', 503],
    ['POST', '/api/v1/stays/logout', 200],
    ['POST', '/api/v1/stays/portal', 401],
    ['POST', '/api/v1/stays/session', 503],
    ['POST', '/api/v1/stays/submit', 503],
  ]
  for (const [method, target, status] of probes) {
    const result = await call(listenPort, method, target, '{}')
    assert.equal(result.status, status, `${method} ${target} returned ${result.status} ${result.text}`)
  }

  const missing = await call(listenPort, 'GET', '/api/does-not-exist')
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.json, { error: 'Not found' })
  assert.match(missing.contentType, /application\/json/)
  const outside = await call(listenPort, 'GET', '/hotels/')
  assert.deepEqual(outside.json, { error: 'Not found' })
} finally {
  const exited = new Promise(resolve => child.once('exit', resolve))
  let timer
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => resolve('timeout'), 8_000)
  })
  child.kill('SIGTERM')
  const code = await Promise.race([exited, timeout])
  clearTimeout(timer)
  if (code === 'timeout') {
    child.kill('SIGKILL')
    throw new Error(`server did not shut down\n${output}`)
  }
  assert.equal(code, 0, output)
}

console.log(`API server adapter passed: ${expectedRoutes.length} routes.`)

async function call(port, method, target, body) {
  const response = await fetch(`http://127.0.0.1:${port}${target}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body,
  })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: response.status, json, text, contentType: response.headers.get('content-type') || '' }
}

function closeServer(server) {
  return new Promise(resolve => {
    server.close(() => resolve())
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections()
  })
}
