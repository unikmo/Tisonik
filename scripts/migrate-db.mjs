import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import pg from 'pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')
const checksum = createHash('sha256').update(sql).digest('hex')
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 })
const client = await pool.connect()

try {
  await client.query(`create table if not exists public.schema_migrations (
    id text primary key,
    checksum text not null,
    applied_at timestamptz not null default now()
  )`)
  const existing = await client.query(`select checksum from public.schema_migrations where id = 'baseline'`)
  if (existing.rows[0]?.checksum === checksum) {
    console.log('database schema already applied')
  } else {
    await client.query('begin')
    try {
      await client.query(sql)
      await client.query(
        `insert into public.schema_migrations (id, checksum) values ('baseline', $1)
         on conflict (id) do update set checksum = excluded.checksum, applied_at = now()`,
        [checksum],
      )
      await client.query('commit')
      console.log(existing.rowCount ? 'database schema updated' : 'database schema applied')
    } catch (error) {
      await client.query('rollback')
      throw error
    }
  }
} catch (error) {
  console.error('database migration failed')
  console.error(error.message)
  process.exitCode = 1
} finally {
  client.release()
  await pool.end()
}
