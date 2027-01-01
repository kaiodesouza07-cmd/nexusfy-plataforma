/**
 * Teste de isolamento entre usuários (sem dados fictícios apresentados como reais).
 * Roda contra um banco SQLite temporário local.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avantfy-test-'))
const dbDir = path.join(tmp, 'data')
fs.mkdirSync(dbDir, { recursive: true })
const port = 4101 + Math.floor(Math.random() * 500)
const base = `http://127.0.0.1:${port}`

function wait(ms) { return new Promise(r => setTimeout(r, ms)) }
async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return } catch {}
    await wait(250)
  }
  throw new Error('server did not start')
}

async function req(method, p, body, cookie) {
  const res = await fetch(base + p, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json; try { json = JSON.parse(text) } catch { json = text }
  const set = res.headers.get('set-cookie')
  const c = set ? set.split(';')[0] : cookie
  return { status: res.status, json, cookie: c || cookie }
}

let child
test.before(async () => {
  child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), DATA_DIR: dbDir, APP_SECRET: 'test-secret-1234567890', NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let err = ''
  child.stderr.on('data', d => { err += d.toString() })
  child.stdout.on('data', () => {})
  await waitForServer(`${base}/api/health`)
  test._err = err
})

test.after(async () => {
  if (child) child.kill('SIGTERM')
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('isola lojas/produtos entre usuarios', async () => {
  const a = await req('POST', '/api/auth/register', { name: 'User A', email: 'a@test.local', password: 'Senha12345' })
  assert.equal(a.status, 201)
  const b = await req('POST', '/api/auth/register', { name: 'User B', email: 'b@test.local', password: 'Senha12345' })
  assert.equal(b.status, 201)

  // user A cria loja
  const store = await req('POST', '/api/stores', { name: 'Loja A' }, a.cookie)
  assert.equal(store.status, 201)
  const storeId = store.json.store.id

  // user B não lista loja de A
  const listB = await req('GET', '/api/stores', null, b.cookie)
  assert.equal(listB.status, 200)
  assert.equal(listB.json.stores.some(s => s.id === storeId), false)

  // user B não lê loja de A por id
  const getB = await req('GET', `/api/stores/${storeId}`, null, b.cookie)
  assert.ok(getB.status === 403 || getB.status === 404)

  // user B não atualiza loja de A
  const patchB = await req('PATCH', `/api/stores/${storeId}`, { name: 'Hack' }, b.cookie)
  assert.ok(patchB.status === 403 || patchB.status === 404)

  // user B não deleta loja de A
  const delB = await req('DELETE', `/api/stores/${storeId}`, null, b.cookie)
  assert.ok(delB.status === 403 || delB.status === 404)

  // user A ainda vê sua loja
  const listA = await req('GET', '/api/stores', null, a.cookie)
  assert.equal(listA.json.stores.some(s => s.id === storeId), true)

  // produto privado de A não aparece para B como "meu" nem é editável
  const prod = await req('POST', '/api/products', { title: 'Produto A', marketplace: 'ML', category: 'Outros', price_cents: 1000, url: 'https://www.mercadolivre.com.br/' }, a.cookie)
  assert.equal(prod.status, 201)
  const prodId = prod.json.product.id
  const patchProdB = await req('PATCH', `/api/products/${prodId}`, { title: 'X' }, b.cookie)
  assert.ok(patchProdB.status === 403 || patchProdB.status === 404)
  const delProdB = await req('DELETE', `/api/products/${prodId}`, null, b.cookie)
  assert.ok(delProdB.status === 403 || delProdB.status === 404)
})
