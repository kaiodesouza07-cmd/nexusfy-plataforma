import fs from 'node:fs'
import path from 'node:path'
import { SEED_PRODUCTS } from '../shared/constants.ts'

/**
 * Banco persistente (Opção B aprovada: Postgres gerenciado/Neon na Vercel).
 * - DATABASE_URL / POSTGRES_URL / POSTGRES_PRISMA_URL / POSTGRES_URL_NON_POOLING => Postgres (Neon), persistente.
 * - Caso contrário => SQLite local (dev) em data/nexusfy.db (ou /tmp na Vercel - EFÊMERO, só fallback).
 */
export interface RunResult { changes: number; lastInsertRowid: number | bigint }
export interface SqlStmt {
  run(...args: any[]): Promise<RunResult>
  get<T = any>(...args: any[]): Promise<T | undefined>
  all<T = any>(...args: any[]): Promise<T[]>
}
export interface Db {
  exec(sql: string): Promise<void>
  prepare(sql: string): SqlStmt
  readonly persistent: boolean
  readonly driver: 'postgres' | 'sqlite'
}

const PG_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL_NON_POOLING || ''

function convertPlaceholders(sql: string): string {
  let i = 0
  return sql.replace(/\?/g, () => `$${++i}`)
}

function adaptSqlForPg(sql: string): string {
  let s = sql
  if (/^\s*PRAGMA\b/i.test(s)) return ''
  s = s.replace(/datetime\(\s*'now'\s*\)/gi, "to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')")
  s = s.replace(/\s+COLLATE\s+NOCASE/gi, '')
  if (/\bINSERT\s+OR\s+IGNORE\b/i.test(s) && !/ON CONFLICT/i.test(s)) {
    s = s.replace(/\bINSERT\s+OR\s+IGNORE\b/i, 'INSERT')
    if (!/ON\s+CONFLICT\s+DO\s+NOTHING/i.test(s)) s = s.trimEnd().replace(/;$/, '') + ' ON CONFLICT DO NOTHING'
  }
  s = s.replace(/\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b/gi, 'SERIAL PRIMARY KEY')
  s = s.replace(/\bAUTOINCREMENT\b/gi, '')
  // Postgres COUNT/SUM can return bigint/numeric as strings; cast for predictable JS numbers.
  s = s.replace(/\bCOUNT\(\*\)\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*)\b/g, 'COUNT(*)::int AS $1')
  s = s.replace(/COALESCE\(SUM\(([^)]+)\),\s*0\)\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*)\b/g, 'COALESCE(SUM($1),0)::bigint AS $2')
  return s
}

function splitStatements(sql: string): string[] {
  const out: string[] = []
  let cur = ''
  let inSingle = false
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (ch === "'") { inSingle = !inSingle; cur += ch; continue }
    if (ch === ';' && !inSingle) { const t = cur.trim(); if (t) out.push(t); cur = ''; continue }
    cur += ch
  }
  const t = cur.trim(); if (t) out.push(t)
  return out
}

function makePostgresDb(url: string): Db {
  let sqlFn: ((q: string, params: any[]) => Promise<any[]>) | null = null
  const getSql = async () => {
    if (!sqlFn) {
      const mod = await import('@neondatabase/serverless')
      try { (mod.neonConfig as any).fetchConnectionCache = true } catch {}
      const fn = mod.neon(url)
      sqlFn = async (q: string, params: any[]) => await (fn as any)(q, params)
    }
    return sqlFn
  }
  const prepare = (raw: string): SqlStmt => {
    const isInsert = /^\s*INSERT\b/i.test(raw)
    const isUpdateOrDelete = /^\s*(UPDATE|DELETE)\b/i.test(raw)
    const hasReturning = /\bRETURNING\b/i.test(raw)
    const base = adaptSqlForPg(raw)
    const needsReturning = (isInsert || isUpdateOrDelete) && !hasReturning
    const pg = convertPlaceholders(needsReturning ? base + ' RETURNING id' : base)
    const pgRead = convertPlaceholders(base)
    return {
      async run(...args: any[]): Promise<RunResult> {
        if (!pg.trim()) return { changes: 0, lastInsertRowid: 0 }
        const rows = await (await getSql())(pg, args)
        const row = Array.isArray(rows) ? rows[0] : undefined
        const lastInsertRowid = row && row.id != null ? Number(row.id) : 0
        // For INSERT/UPDATE/DELETE with RETURNING, row count == affected rows.
        // For statements without RETURNING (e.g. ON CONFLICT DO NOTHING that fell through), fallback.
        const changes = Array.isArray(rows) ? rows.length : 0
        return { changes, lastInsertRowid }
      },
      async get<T = any>(...args: any[]): Promise<T | undefined> {
        if (!pgRead.trim()) return undefined
        const rows = await (await getSql())(pgRead, args)
        return Array.isArray(rows) ? (rows[0] as T) : undefined
      },
      async all<T = any>(...args: any[]): Promise<T[]> {
        if (!pgRead.trim()) return []
        const rows = await (await getSql())(pgRead, args)
        return Array.isArray(rows) ? (rows as T[]) : []
      },
    }
  }
  return {
    driver: 'postgres',
    persistent: true,
    prepare,
    async exec(raw: string) {
      for (const part of splitStatements(raw)) {
        const pg = convertPlaceholders(adaptSqlForPg(part))
        if (!pg.trim()) continue
        await (await getSql())(pg, [])
      }
    },
  }
}

function makeSqliteDb(): Db {
  let rawDb: any = null
  const getDb = async () => {
    if (!rawDb) {
      const { DatabaseSync } = await import('node:sqlite')
      const dataDir = process.env.DATA_DIR
        ? path.resolve(process.env.DATA_DIR)
        : process.env.VERCEL === '1'
          ? '/tmp/avantfy-data'
          : path.resolve(process.cwd(), 'data')
      fs.mkdirSync(dataDir, { recursive: true })
      rawDb = new DatabaseSync(path.join(dataDir, 'nexusfy.db'))
    }
    return rawDb
  }
  // Eagerly init for local dev to fail fast; on Vercel this runs on first query anyway.
  const prepare = (raw: string): SqlStmt => {
    let stmt: any = null
    const getStmt = async () => {
      if (!stmt) { const db = await getDb(); stmt = db.prepare(raw) }
      return stmt
    }
    return {
      async run(...args: any[]) { return (await getStmt()).run(...args) as RunResult },
      async get<T = any>(...args: any[]) { return (await getStmt()).get(...args) as T | undefined },
      async all<T = any>(...args: any[]) { return (await getStmt()).all(...args) as T[] },
    }
  }
  return {
    driver: 'sqlite',
    persistent: process.env.VERCEL !== '1',
    prepare,
    async exec(sqlText: string) { (await getDb()).exec(sqlText) },
  }
}

export const db: Db = PG_URL ? makePostgresDb(PG_URL) : makeSqliteDb()

export async function initDb() {
  if (db.driver === 'sqlite') {
    await db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  }

  const serial = db.driver === 'postgres' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT'
  // Use TEXT for timestamps in both drivers so existing substr()/ISO comparisons work identically.
  const now = db.driver === 'postgres' ? "TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'))" : "TEXT NOT NULL DEFAULT (datetime('now'))"
  const nowNullable = db.driver === 'postgres' ? "TEXT DEFAULT (to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'))" : "TEXT"
  const nocase = db.driver === 'postgres' ? '' : ' COLLATE NOCASE'

  await db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id ${serial},
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE${nocase},
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
  phone TEXT DEFAULT '',
  avatar_color TEXT DEFAULT 'oklch(80% .175 55)',
  created_at ${now},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS sessions (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at ${db.driver === 'postgres' ? 'TEXT NOT NULL' : 'TEXT NOT NULL'},
  created_at ${now}
);

CREATE TABLE IF NOT EXISTS plans (
  id ${serial},
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  stores_limit INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  checkout_url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id ${serial},
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_slug TEXT NOT NULL REFERENCES plans(slug),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','canceled','expired')),
  checkout_reference TEXT,
  started_at ${db.driver === 'postgres' ? 'TEXT' : 'TEXT'},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS products (
  id ${serial},
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL CHECK(marketplace IN ('ML','SHOPEE')),
  external_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Outros',
  price_cents INTEGER NOT NULL DEFAULT 0,
  commission_pct REAL NOT NULL DEFAULT 0,
  image_url TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  rating REAL NOT NULL DEFAULT 0,
  sales_count INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  validated INTEGER NOT NULL DEFAULT 0,
  created_at ${now},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS stores (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  banner_title TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT 'brand',
  logo_svg TEXT NOT NULL DEFAULT '',
  banner_svg TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','live')),
  affiliate_tag_ml TEXT NOT NULL DEFAULT '',
  affiliate_tag_shopee TEXT NOT NULL DEFAULT '',
  created_at ${now},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS store_products (
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at ${now},
  PRIMARY KEY (store_id, product_id)
);

CREATE TABLE IF NOT EXISTS click_events (
  id ${serial},
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  marketplace TEXT NOT NULL,
  created_at ${now}
);

CREATE TABLE IF NOT EXISTS suppliers (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  marketplace TEXT NOT NULL DEFAULT 'ML',
  commission_pct REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','pausado','bloqueado')),
  notes TEXT NOT NULL DEFAULT '',
  created_at ${now},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS orders (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_id INTEGER REFERENCES stores(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_contact TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  status TEXT NOT NULL DEFAULT 'novo' CHECK(status IN ('novo','confirmado','enviado','concluido','cancelado')),
  total_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at ${now},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS order_items (
  id ${serial},
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sales (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  store_id INTEGER REFERENCES stores(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  marketplace TEXT NOT NULL DEFAULT 'ML',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL DEFAULT 0,
  sold_at ${now}
);

CREATE TABLE IF NOT EXISTS integrations (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('mercado_livre','shopee')),
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK(status IN ('disconnected','pending','connected','error')),
  affiliate_tag TEXT NOT NULL DEFAULT '',
  access_token_enc TEXT NOT NULL DEFAULT '',
  refresh_token_enc TEXT NOT NULL DEFAULT '',
  expires_at ${db.driver === 'postgres' ? 'TEXT' : 'TEXT'},
  state TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  updated_at ${now},
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS notifications (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'info' CHECK(type IN ('info','success','warning')),
  read INTEGER NOT NULL DEFAULT 0,
  created_at ${now}
);

CREATE TABLE IF NOT EXISTS messages (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  content TEXT NOT NULL,
  created_at ${now},
  updated_at ${now}
);

CREATE TABLE IF NOT EXISTS ai_generations (
  id ${serial},
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('logo','banner')),
  prompt TEXT NOT NULL DEFAULT '',
  svg TEXT NOT NULL,
  created_at ${now}
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id ${serial},
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  created_at ${now}
);
`)

  const planRows = [
    ['mensal', 'Mensal', 3, 19700, 'https://checkout.wiven.com.br/checkout/cmx8fnxo2011j01os3uz45gpx?code=x06co8n&offer=3FYW0YC'],
    ['vitalicio', 'Vitalício', 10, 29700, 'https://checkout.wiven.com.br/checkout/cmx8fnxo2011j01os3uz45gpx?code=x06co8n&offer=FA3PZH9'],
  ]
  for (const row of planRows) {
    await db.prepare('INSERT OR IGNORE INTO plans (slug, name, stores_limit, price_cents, checkout_url) VALUES (?, ?, ?, ?, ?)').run(...row)
  }

  await db.exec(`DELETE FROM products WHERE external_id <> '' AND id NOT IN (SELECT MIN(id) FROM products WHERE external_id <> '' GROUP BY external_id)`)
  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_products_external ON products(external_id) WHERE external_id <> ''`)

  const insertSeed = db.prepare(`
    INSERT OR IGNORE INTO products
      (user_id, marketplace, external_id, title, category, price_cents, commission_pct, image_url, url, rating, sales_count, description, validated)
    VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `)
  for (const p of SEED_PRODUCTS) {
    await insertSeed.run(p.marketplace, p.external_id, p.title, p.category, p.price_cents, p.commission_pct, p.image_url, p.url, p.rating, p.sales_count, p.description)
  }
}

export async function audit(userId: number | null, action: string, entity: string, entityId: string | number = '') {
  await db.prepare('INSERT INTO audit_logs (user_id, action, entity, entity_id) VALUES (?, ?, ?, ?)').run(userId, action, entity, String(entityId))
}

export async function notify(userId: number, title: string, body: string, type: 'info' | 'success' | 'warning' = 'info') {
  await db.prepare('INSERT INTO notifications (user_id, title, body, type) VALUES (?, ?, ?, ?)').run(userId, title, body, type)
}

export function nowIso() {
  return new Date().toISOString()
}
