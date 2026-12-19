import pg from 'pg'

const IDENT = /^[a-z_][a-z0-9_]*$/
const JSON_COLUMNS = new Set(['discover_items', 'crew_items', 'activity_items', 'payload', 'metadata'])
const COMPARISONS = { eq: '=', neq: '<>', lt: '<', lte: '<=', gt: '>', gte: '>=' }
const RPCS = {
  stay_rate_limit_hit: [
    ['p_bucket', 'text'],
    ['p_window_seconds', 'integer'],
    ['p_limit', 'integer'],
  ],
  stay_rate_limit_blocked: [
    ['p_bucket', 'text'],
    ['p_window_seconds', 'integer'],
    ['p_limit', 'integer'],
  ],
  purge_expired_hotel_stays: [['retention_days', 'integer']],
}

let pool

export function parseDate(value) {
  return value == null ? null : String(value).slice(0, 10)
}

export function parseTimestamptz(value) {
  if (value == null) return null
  let text = String(value).trim().replace(' ', 'T')
  text = text.replace(/([+-]\d{2})$/, '$1:00')
  text = text.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toISOString()
}

export function parseNumeric(value) {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : value
}

export function parseBigint(value) {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : String(value)
}

export function parseChar(value) {
  return value == null ? null : String(value).trimEnd()
}

const parsers = {
  1082: parseDate,
  1114: parseTimestamptz,
  1184: parseTimestamptz,
  1700: parseNumeric,
  20: parseBigint,
  1042: parseChar,
}

for (const [oid, parser] of Object.entries(parsers)) pg.types.setTypeParser(Number(oid), parser)

export const postgresTypes = {
  getTypeParser(oid, format) {
    if (format === 'text' && parsers[oid]) return parsers[oid]
    return pg.types.getTypeParser(oid, format)
  },
}

export function createDatabase(executor) {
  return {
    from(table) {
      return new Query(executor, table)
    },
    rpc(name, args = {}) {
      return callRpc(executor, name, args)
    },
  }
}

export function adminDatabase() {
  if (!process.env.DATABASE_URL) {
    const error = new Error('DATABASE_NOT_CONFIGURED')
    error.code = 'DATABASE_NOT_CONFIGURED'
    throw error
  }
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      types: postgresTypes,
    })
    pool.on('error', error => {
      console.error('tisonik-database-pool', error.message)
    })
  }
  return createDatabase(pool)
}

export async function closeDatabase() {
  if (!pool) return
  const current = pool
  pool = null
  await current.end()
}

class Query {
  constructor(executor, table) {
    this.executor = executor
    this.table = table
    this.operation = 'select'
    this.columns = null
    this.filters = []
    this.orders = []
    this.rowLimit = null
    this.payload = null
    this.onConflict = null
    this.returning = null
    this.cardinality = 'many'
    this.head = false
    this.pending = null
  }

  select(columns, options = {}) {
    if (this.operation === 'select') this.columns = columns
    else this.returning = columns
    this.head = Boolean(options.head)
    return this
  }

  insert(payload) {
    this.operation = 'insert'
    this.payload = payload
    return this
  }

  update(payload) {
    this.operation = 'update'
    this.payload = payload
    return this
  }

  upsert(payload, options = {}) {
    this.operation = 'upsert'
    this.payload = payload
    this.onConflict = options.onConflict || null
    return this
  }

  delete() {
    this.operation = 'delete'
    return this
  }

  eq(column, value) { return this.filter('eq', column, value) }
  neq(column, value) { return this.filter('neq', column, value) }
  lt(column, value) { return this.filter('lt', column, value) }
  lte(column, value) { return this.filter('lte', column, value) }
  gt(column, value) { return this.filter('gt', column, value) }
  gte(column, value) { return this.filter('gte', column, value) }
  in(column, value) { return this.filter('in', column, value) }

  order(column, options = {}) {
    this.orders.push({ column, ascending: options.ascending !== false })
    return this
  }

  limit(value) {
    this.rowLimit = value
    return this
  }

  maybeSingle() {
    this.cardinality = 'maybe'
    return this.execute()
  }

  single() {
    this.cardinality = 'single'
    return this.execute()
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject)
  }

  filter(op, column, value) {
    this.filters.push({ op, column, value })
    return this
  }

  execute() {
    if (!this.pending) this.pending = this.run()
    return this.pending
  }

  async run() {
    try {
      const { sql, params } = this.compile()
      const result = await this.executor.query(sql, params)
      return shape(result, this)
    } catch (error) {
      return asError(error)
    }
  }

  compile() {
    ident(this.table, 'table')
    if (this.operation === 'select') return this.compileSelect()
    if (this.operation === 'insert' || this.operation === 'upsert') return this.compileInsert()
    if (this.operation === 'update') return this.compileUpdate()
    if (this.operation === 'delete') return this.compileDelete()
    throw coded('unsupported_operation', 'UNSUPPORTED')
  }

  compileSelect() {
    const params = []
    const sql = [
      this.head
        ? `select count(*)::integer as count from public.${quote(this.table)}`
        : `select ${columnList(this.columns || '*')} from public.${quote(this.table)}`,
      whereSql(this.filters, params),
      this.head ? '' : orderSql(this.orders),
      this.head ? '' : limitSql(this.rowLimit, params),
    ].join('')
    return { sql, params }
  }

  compileInsert() {
    const rows = Array.isArray(this.payload) ? this.payload : [this.payload]
    if (!rows.length || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw coded('invalid_insert', 'INVALID_INSERT')
    }
    const columns = []
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!columns.includes(key)) columns.push(key)
      }
    }
    if (!columns.length) throw coded('invalid_insert', 'INVALID_INSERT')
    const params = []
    const tuples = rows.map(row => `(${columns.map(column => {
      params.push(bindValue(column, row[column]))
      return `$${params.length}`
    }).join(', ')})`)
    let sql = `insert into public.${quote(this.table)} (${columns.map(column => quote(column)).join(', ')}) values ${tuples.join(', ')}`
    if (this.operation === 'upsert') {
      const conflict = String(this.onConflict || '').split(',').map(part => part.trim()).filter(Boolean)
      if (!conflict.length) throw coded('on_conflict_required', 'ON_CONFLICT_REQUIRED')
      const assignments = columns.map(column => `${quote(column)} = excluded.${quote(column)}`).join(', ')
      sql += ` on conflict (${conflict.map(column => quote(column)).join(', ')}) do update set ${assignments}`
    }
    if (this.returning) sql += ` returning ${columnList(this.returning)}`
    return { sql, params }
  }

  compileUpdate() {
    if (!this.filters.length) throw coded('filter_required', 'FILTER_REQUIRED')
    const columns = Object.keys(this.payload || {})
    if (!columns.length) throw coded('invalid_update', 'INVALID_UPDATE')
    const params = []
    const assignments = columns.map(column => {
      params.push(bindValue(column, this.payload[column]))
      return `${quote(column)} = $${params.length}`
    })
    let sql = `update public.${quote(this.table)} set ${assignments.join(', ')}${whereSql(this.filters, params)}`
    if (this.returning) sql += ` returning ${columnList(this.returning)}`
    return { sql, params }
  }

  compileDelete() {
    if (!this.filters.length) throw coded('filter_required', 'FILTER_REQUIRED')
    const params = []
    let sql = `delete from public.${quote(this.table)}${whereSql(this.filters, params)}`
    if (this.returning) sql += ` returning ${columnList(this.returning)}`
    return { sql, params }
  }
}

async function callRpc(executor, name, args) {
  const spec = RPCS[name]
  if (!spec) return { data: null, error: { message: 'unknown_rpc', code: 'PGRST202', details: null, hint: null } }
  try {
    const params = spec.map(([key]) => args[key])
    const placeholders = spec.map(([, type], index) => `$${index + 1}::${type}`).join(', ')
    const result = await executor.query(`select public.${quote(name)}(${placeholders}) as result`, params)
    return { data: result.rows[0]?.result ?? null, error: null }
  } catch (error) {
    return asError(error)
  }
}

function shape(result, query) {
  if (query.head) return { data: null, count: result.rows[0]?.count ?? 0, error: null }
  const rows = result.rows || []
  if (query.cardinality === 'many' && !query.returning && query.operation !== 'select') {
    return { data: null, error: null, count: result.rowCount ?? null }
  }
  if (query.cardinality === 'single') {
    if (rows.length !== 1) {
      return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: null, hint: null }, count: null }
    }
    return { data: rows[0], error: null, count: null }
  }
  if (query.cardinality === 'maybe') {
    if (rows.length > 1) {
      return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: null, hint: null }, count: null }
    }
    return { data: rows[0] || null, error: null, count: null }
  }
  return { data: rows, error: null, count: null }
}

function asError(error) {
  return {
    data: null,
    error: {
      message: error?.message || 'database_error',
      code: error?.code || null,
      details: error?.detail || null,
      hint: error?.hint || null,
    },
    count: null,
  }
}

function whereSql(filters, params) {
  if (!filters.length) return ''
  const clauses = filters.map(filter => {
    const column = quote(filter.column)
    if (filter.op === 'in') {
      const values = Array.isArray(filter.value) ? filter.value : null
      if (!values) throw coded('invalid_in', 'INVALID_IN')
      if (!values.length) return 'false'
      params.push(values.map(value => value == null ? null : String(value)))
      return `${column}::text = any($${params.length}::text[])`
    }
    const operator = COMPARISONS[filter.op]
    if (!operator) throw coded('invalid_filter', 'INVALID_FILTER')
    if (filter.value === null && (filter.op === 'eq' || filter.op === 'neq')) {
      return filter.op === 'eq' ? `${column} is null` : `${column} is not null`
    }
    params.push(filter.value)
    return `${column} ${operator} $${params.length}`
  })
  return ` where ${clauses.join(' and ')}`
}

function orderSql(orders) {
  if (!orders.length) return ''
  return ` order by ${orders.map(order => `${quote(order.column)} ${order.ascending ? 'asc' : 'desc'}`).join(', ')}`
}

function limitSql(value, params) {
  if (value == null) return ''
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 0 || limit > 10_000) throw coded('invalid_limit', 'INVALID_LIMIT')
  params.push(limit)
  return ` limit $${params.length}`
}

function columnList(input) {
  if (input === '*') return '*'
  const parts = String(input).split(',').map(part => part.trim()).filter(Boolean)
  if (!parts.length) throw coded('invalid_columns', 'INVALID_COLUMNS')
  return parts.map(part => quote(part)).join(', ')
}

function bindValue(column, value) {
  if (value === undefined) return null
  if (value === null) return null
  if (JSON_COLUMNS.has(column)) return typeof value === 'string' ? value : JSON.stringify(value)
  if (Array.isArray(value)) {
    if (value.some(item => item !== null && typeof item === 'object')) return JSON.stringify(value)
    return value
  }
  if (typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) return JSON.stringify(value)
  return value
}

function quote(value) {
  ident(value, 'identifier')
  return `"${value}"`
}

function ident(value, label) {
  if (typeof value !== 'string' || !IDENT.test(value)) throw coded(`invalid_${label}`, 'INVALID_IDENTIFIER')
  return value
}

function coded(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}
