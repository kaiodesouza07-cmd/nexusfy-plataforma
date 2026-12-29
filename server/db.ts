import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { SEED_PRODUCTS } from '../shared/constants.ts'

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : process.env.VERCEL === '1'
    ? '/tmp/avantfy-data'
    : path.resolve(process.cwd(), 'data')
fs.mkdirSync(dataDir, { recursive: true })

const rawDb = new DatabaseSync(path.join(dataDir, 'nexusfy.db'))

export interface SqlStmt {
  run(...args: any[]): { changes: number; lastInsertRowid: number | bigint }
  get(...args: any[]): any
  all(...args: any[]): any[]
}
export interface SqliteDb {
  exec(sql: string): void
  prepare(sql: string): SqlStmt
}
export const db: SqliteDb = {
  exec: (sql) => rawDb.exec(sql),
  prepare: (sql) => rawDb.prepare(sql) as unknown as SqlStmt,
}
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
  phone TEXT DEFAULT '',
  avatar_color TEXT DEFAULT 'oklch(80% .175 55)',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  stores_limit INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  checkout_url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_slug TEXT NOT NULL REFERENCES plans(slug),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','canceled','expired')),
  checkout_reference TEXT,
  started_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS store_products (
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (store_id, product_id)
);

CREATE TABLE IF NOT EXISTS click_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  marketplace TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  marketplace TEXT NOT NULL DEFAULT 'ML',
  commission_pct REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo','pausado','bloqueado')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_id INTEGER REFERENCES stores(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_contact TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  status TEXT NOT NULL DEFAULT 'novo' CHECK(status IN ('novo','confirmado','enviado','concluido','cancelado')),
  total_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  store_id INTEGER REFERENCES stores(id) ON DELETE SET NULL,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  marketplace TEXT NOT NULL DEFAULT 'ML',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL DEFAULT 0,
  sold_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS integrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('mercado_livre','shopee')),
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK(status IN ('disconnected','pending','connected','error')),
  affiliate_tag TEXT NOT NULL DEFAULT '',
  access_token_enc TEXT NOT NULL DEFAULT '',
  refresh_token_enc TEXT NOT NULL DEFAULT '',
  expires_at TEXT,
  state TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'info' CHECK(type IN ('info','success','warning')),
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_generations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('logo','banner')),
  prompt TEXT NOT NULL DEFAULT '',
  svg TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`)

// Planos oficiais (valores e limites observados no site de referência)
const planRows = [
  ['mensal', 'Mensal', 3, 19700, 'https://checkout.wiven.com.br/checkout/cmx8fnxo2011j01os3uz45gpx?code=x06co8n&offer=3FYW0YC'],
  ['vitalicio', 'Vitalício', 10, 29700, 'https://checkout.wiven.com.br/checkout/cmx8fnxo2011j01os3uz45gpx?code=x06co8n&offer=FA3PZH9'],
]
for (const row of planRows) {
  db.prepare('INSERT OR IGNORE INTO plans (slug, name, stores_limit, price_cents, checkout_url) VALUES (?, ?, ?, ?, ?)').run(...row)
}

// Remove duplicatas de seeds anteriores e garante unicidade de identificadores externos
db.exec(`DELETE FROM products WHERE external_id <> '' AND id NOT IN (SELECT MIN(id) FROM products WHERE external_id <> '' GROUP BY external_id)`)
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_products_external ON products(external_id) WHERE external_id <> ''`)

// Catálogo inicial: exatamente os 3 produtos exibidos no preview público da referência.
const insertSeed = db.prepare(`
  INSERT OR IGNORE INTO products
    (user_id, marketplace, external_id, title, category, price_cents, commission_pct, image_url, url, rating, sales_count, description, validated)
  VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
`)
for (const p of SEED_PRODUCTS) {
  insertSeed.run(p.marketplace, p.external_id, p.title, p.category, p.price_cents, p.commission_pct, p.image_url, p.url, p.rating, p.sales_count, p.description)
}

export function audit(userId: number | null, action: string, entity: string, entityId: string | number = '') {
  db.prepare('INSERT INTO audit_logs (user_id, action, entity, entity_id) VALUES (?, ?, ?, ?)').run(userId, action, entity, String(entityId))
}

export function notify(userId: number, title: string, body: string, type: 'info' | 'success' | 'warning' = 'info') {
  db.prepare('INSERT INTO notifications (user_id, title, body, type) VALUES (?, ?, ?, ?)').run(userId, title, body, type)
}

export function nowIso() {
  return new Date().toISOString()
}
