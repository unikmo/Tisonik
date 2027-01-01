import { adminDatabase, closeDatabase } from '../api/_lib/database.mjs'
import { hashPassword } from '../api/_lib/portal-auth.mjs'

const roles = new Set(['tisonik_admin', 'operator_admin', 'operator_analyst', 'operator_viewer', 'front_desk'])
const args = process.argv.slice(2)

if (args.includes('--help')) {
  console.log('Usage: PORTAL_USER_PASSWORD=... node scripts/manage-portal-user.mjs --email name@example.com --tenant slug --role operator_admin')
  console.log('Repeat --tenant and --role once per membership. Password is read from PORTAL_USER_PASSWORD or stdin, never from the command line.')
  process.exit(0)
}

if (args.some(arg => arg === '--password' || arg.startsWith('--password='))) {
  console.error('Refusing a password on the command line. Set PORTAL_USER_PASSWORD or pipe it on stdin.')
  process.exit(1)
}

const emailFlag = valueAfter(args, '--email')
const memberships = pairs(args, '--tenant', '--role')
if (!emailFlag || !memberships.length || memberships.some(item => !item.tenant || !item.role)) {
  console.error('Required: --email, and one or more --tenant <slug-or-uuid> --role <role> pairs.')
  process.exit(1)
}

const email = emailFlag.trim().toLowerCase()
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
  console.error('Email is not usable.')
  process.exit(1)
}
if (memberships.some(item => !roles.has(item.role))) {
  console.error('Role must be tisonik_admin, operator_admin, operator_analyst, operator_viewer, or front_desk.')
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const password = await readPassword()
if (password) {
  const strong = password.length >= 12 && password.length <= 200 && /[A-Za-z]/.test(password) && /\d/.test(password)
  if (!strong) {
    console.error('Password must be 12 to 200 characters and include a letter and a number.')
    process.exit(1)
  }
}

const database = adminDatabase()
try {
  const userId = await upsertUser(database, email, password)
  for (const membership of memberships) {
    const tenant = await findTenant(database, membership.tenant)
    if (!tenant) {
      console.error(`Tenant not found: ${membership.tenant}`)
      process.exitCode = 1
      break
    }
    const { error } = await database.from('memberships').upsert({
      tenant_id: tenant.id,
      user_id: userId,
      role: membership.role,
    }, { onConflict: 'tenant_id,user_id' })
    if (error) throw error
    console.log(`membership ${tenant.slug} ${membership.role}`)
  }
  if (!process.exitCode) console.log(`portal user ready ${email}`)
} catch (error) {
  console.error('portal user update failed')
  console.error(error.message)
  process.exitCode = 1
} finally {
  await closeDatabase()
}

async function upsertUser(database, address, nextPassword) {
  if (!nextPassword) {
    const { data, error } = await database.from('users').select('id').eq('email', address).maybeSingle()
    if (error) throw error
    if (!data) throw new Error('User does not exist. Set PORTAL_USER_PASSWORD to create one.')
    return data.id
  }
  const passwordHash = await hashPassword(nextPassword)
  const { data: existing, error: existingError } = await database.from('users').select('id, email_verified_at').eq('email', address).maybeSingle()
  if (existingError) throw existingError
  const { data, error } = await database.from('users').upsert({
    email: address,
    password_hash: passwordHash,
    ...(existing?.email_verified_at ? {} : { email_verified_at: null }),
  }, { onConflict: 'email' }).select('id').single()
  if (error) throw error
  if (!existing?.email_verified_at) {
    console.log(`portal user pending verification ${address}`)
  }
  return data.id
}

async function findTenant(database, token) {
  const column = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token) ? 'id' : 'slug'
  const { data, error } = await database.from('tenants').select('id, slug').eq(column, token).maybeSingle()
  if (error) throw error
  return data
}

function valueAfter(list, flag) {
  const index = list.indexOf(flag)
  return index >= 0 ? list[index + 1] : ''
}

function pairs(list, leftFlag, rightFlag) {
  const found = []
  for (let index = 0; index < list.length; index += 1) {
    if (list[index] !== leftFlag) continue
    const tenant = list[index + 1]
    const roleIndex = list.indexOf(rightFlag, index + 2)
    found.push({ tenant, role: roleIndex >= 0 ? list[roleIndex + 1] : '' })
  }
  return found
}

async function readPassword() {
  if (process.env.PORTAL_USER_PASSWORD) return process.env.PORTAL_USER_PASSWORD
  if (process.stdin.isTTY) return ''
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '')
}
