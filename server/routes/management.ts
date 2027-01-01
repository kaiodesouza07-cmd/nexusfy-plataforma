import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { db, audit, notify, nowIso } from '../db.ts'
import { adminRequired, authRequired, encrypt, HttpError, sha256 } from '../security.ts'
import { ensureIntegrations, handleZod, idParam, messageTemplates, shopeeSign } from '../lib.ts'
import { PLANS, PROVIDER_INFO, type Provider } from '../../shared/constants.ts'

export const managementRouter = Router()
export const webhookRouter = Router()

const providerEnum = z.enum(['mercado_livre', 'shopee'])

// ---------------- Dashboard ----------------
managementRouter.get('/dashboard', authRequired, async (req, res) => {
  const uid = req.user!.id
  const stores = await db.prepare('SELECT id, name, slug, status FROM stores WHERE user_id = ? ORDER BY id DESC').all(uid) as Array<{ id: number; name: string; slug: string; status: string }>
  const storeIds = stores.map((s) => s.id)
  const placeholders = storeIds.length ? storeIds.map(() => '?').join(',') : '-1'

  const clicksTotal = (await db.prepare(`SELECT COUNT(*) AS c FROM click_events WHERE user_id = ? OR store_id IN (${placeholders})`).get(uid, ...storeIds) as { c: number }).c
  const clicksByDay = await db.prepare(`
    SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS clicks
    FROM click_events WHERE user_id = ? OR store_id IN (${placeholders})
    GROUP BY day ORDER BY day DESC LIMIT 14
  `).all(uid, ...storeIds) as Array<{ day: string; clicks: number }>
  const clicksByMarketplace = await db.prepare(`
    SELECT marketplace, COUNT(*) AS clicks FROM click_events
    WHERE user_id = ? OR store_id IN (${placeholders}) GROUP BY marketplace
  `).all(uid, ...storeIds)

  const productsSaved = (await db.prepare(`SELECT COUNT(*) AS c FROM store_products sp JOIN stores s ON s.id = sp.store_id WHERE s.user_id = ?`).get(uid) as { c: number }).c
  const ordersCount = (await db.prepare('SELECT COUNT(*) AS c FROM orders WHERE user_id = ?').get(uid) as { c: number }).c
  const salesTotal = (await db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS total FROM sales WHERE user_id = ?').get(uid) as { total: number }).total
  const commissionTotal = (await db.prepare('SELECT COALESCE(SUM(commission_cents),0) AS total FROM sales WHERE user_id = ?').get(uid) as { total: number }).total
  const unread = (await db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0').get(uid) as { c: number }).c
  const subscription = await db.prepare(`
    SELECT s.plan_slug, s.status, p.name AS plan_name, p.stores_limit, p.checkout_url
    FROM subscriptions s JOIN plans p ON p.slug = s.plan_slug WHERE s.user_id = ?
  `).get(uid) as Record<string, unknown> | undefined

  const recentClicks = await db.prepare(`
    SELECT c.id, c.marketplace, c.created_at, p.title AS product_title, s.name AS store_name
    FROM click_events c LEFT JOIN products p ON p.id = c.product_id LEFT JOIN stores s ON s.id = c.store_id
    WHERE c.user_id = ? OR c.store_id IN (${placeholders}) ORDER BY c.id DESC LIMIT 6
  `).all(uid, ...storeIds)
  const recentOrders = await db.prepare('SELECT id, customer_name, status, total_cents, created_at FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 5').all(uid)

  res.json({
    summary: {
      stores: stores.length,
      storesLive: stores.filter((s) => s.status === 'live').length,
      productsSaved,
      clicksTotal,
      ordersCount,
      salesTotalCents: salesTotal,
      commissionTotalCents: commissionTotal,
      unreadNotifications: unread,
    },
    stores,
    clicksByDay: clicksByDay.reverse(),
    clicksByMarketplace,
    recentClicks,
    recentOrders,
    subscription: subscription ?? { plan_slug: 'mensal', plan_name: 'Mensal', stores_limit: 3, status: 'none', checkout_url: '' },
    integrations: await db.prepare('SELECT provider, status, affiliate_tag FROM integrations WHERE user_id = ?').all(uid),
  })
})

// ---------------- Fornecedores ----------------
const supplierSchema = z.object({
  name: z.string().trim().min(2).max(100),
  contact_name: z.string().trim().max(100).optional().default(''),
  email: z.union([z.literal(''), z.string().email()]).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  marketplace: z.enum(['ML', 'SHOPEE']).optional().default('ML'),
  commission_pct: z.coerce.number().min(0).max(100).optional().default(0),
  status: z.enum(['ativo', 'pausado', 'bloqueado']).optional().default('ativo'),
  notes: z.string().trim().max(1000).optional().default(''),
})

managementRouter.get('/suppliers', authRequired, async (req, res) => {
  res.json({ suppliers: await db.prepare('SELECT * FROM suppliers WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) })
})

managementRouter.post('/suppliers', authRequired, async (req, res, next) => {
  try {
    const d = handleZod(supplierSchema, req.body)
    const info = await db.prepare(`
      INSERT INTO suppliers (user_id, name, contact_name, email, phone, marketplace, commission_pct, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.user!.id, d.name, d.contact_name, d.email, d.phone, d.marketplace, d.commission_pct, d.status, d.notes)
    const id = Number(info.lastInsertRowid)
    await audit(req.user!.id, 'create_supplier', 'suppliers', id)
    res.status(201).json({ supplier: await db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) })
  } catch (err) { next(err) }
})

managementRouter.patch('/suppliers/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const current = await db.prepare('SELECT * FROM suppliers WHERE id = ? AND user_id = ?').get(id, req.user!.id)
    if (!current) throw new HttpError(404, 'Fornecedor não encontrado.')
    const d = handleZod(supplierSchema.partial(), req.body)
    const m = { ...(current as Record<string, unknown>), ...d }
    await db.prepare(`
      UPDATE suppliers SET name=?, contact_name=?, email=?, phone=?, marketplace=?, commission_pct=?, status=?, notes=?, updated_at=datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(m.name, m.contact_name, m.email, m.phone, m.marketplace, m.commission_pct, m.status, m.notes, id, req.user!.id)
    await audit(req.user!.id, 'update_supplier', 'suppliers', id)
    res.json({ supplier: await db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) })
  } catch (err) { next(err) }
})

managementRouter.delete('/suppliers/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const info = await db.prepare('DELETE FROM suppliers WHERE id = ? AND user_id = ?').run(id, req.user!.id)
    if (!info.changes) throw new HttpError(404, 'Fornecedor não encontrado.')
    await audit(req.user!.id, 'delete_supplier', 'suppliers', id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---------------- Pedidos ----------------
const orderItemSchema = z.object({
  productId: z.coerce.number().int().positive().nullable().optional(),
  title: z.string().trim().min(1).max(140),
  quantity: z.coerce.number().int().min(1).max(1000).default(1),
  unit_price_cents: z.coerce.number().int().min(0).default(0),
})

const orderSchema = z.object({
  store_id: z.coerce.number().int().positive().nullable().optional(),
  customer_name: z.string().trim().min(2).max(120),
  customer_contact: z.string().trim().max(120).optional().default(''),
  channel: z.string().trim().max(60).optional().default('WhatsApp'),
  status: z.enum(['novo', 'confirmado', 'enviado', 'concluido', 'cancelado']).optional().default('novo'),
  notes: z.string().trim().max(1000).optional().default(''),
  items: z.array(orderItemSchema).min(1, 'Adicione ao menos um item.').default([]),
})

async function loadOrder(id: number, userId: number, isAdmin: boolean) {
  const row = await db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!row) throw new HttpError(404, 'Pedido não encontrado.')
  if (row.user_id !== userId && !isAdmin) throw new HttpError(403, 'Pedido não encontrado.')
  const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id)
  return { ...row, items }
}

managementRouter.get('/orders', authRequired, async (req, res) => {
  const rows = await db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) as Array<{ id: number }>
  const orders = []
  for (const r of rows) orders.push(await loadOrder(r.id, req.user!.id, false))
  res.json({ orders })
})

managementRouter.post('/orders', authRequired, async (req, res, next) => {
  try {
    const d = handleZod(orderSchema, req.body)
    if (d.store_id) {
      const s = await db.prepare('SELECT id FROM stores WHERE id = ? AND user_id = ?').get(d.store_id, req.user!.id)
      if (!s) throw new HttpError(400, 'Loja inválida.')
    }
    const total = d.items.reduce((acc, i) => acc + i.quantity * i.unit_price_cents, 0)
    const info = await db.prepare(`
      INSERT INTO orders (user_id, store_id, customer_name, customer_contact, channel, status, total_cents, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.user!.id, d.store_id ?? null, d.customer_name, d.customer_contact, d.channel, d.status, total, d.notes)
    const id = Number(info.lastInsertRowid)
    for (const item of d.items) {
      await db.prepare('INSERT INTO order_items (order_id, product_id, title, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)')
        .run(id, item.productId ?? null, item.title, item.quantity, item.unit_price_cents)
    }
    if (d.status === 'concluido' && total > 0) {
      await db.prepare('INSERT INTO sales (user_id, order_id, store_id, marketplace, amount_cents, commission_cents) VALUES (?, ?, ?, ?, ?, ?)')
        .run(req.user!.id, id, d.store_id ?? null, 'ML', total, 0)
    }
    await audit(req.user!.id, 'create_order', 'orders', id)
    res.status(201).json({ order: await loadOrder(id, req.user!.id, false) })
  } catch (err) { next(err) }
})

managementRouter.patch('/orders/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const current = await loadOrder(id, req.user!.id, req.user!.role === 'admin') as Record<string, unknown>
    const d = handleZod(orderSchema.partial(), req.body)
    const status = d.status ?? String(current.status)
    const items = d.items ?? (await db.prepare('SELECT product_id, title, quantity, unit_price_cents FROM order_items WHERE order_id = ?').all(id) as Array<{ product_id: number | null; title: string; quantity: number; unit_price_cents: number }>).map((i) => ({ productId: i.product_id, title: i.title, quantity: i.quantity, unit_price_cents: i.unit_price_cents }))
    const total = items.reduce((acc, i) => acc + i.quantity * i.unit_price_cents, 0)
    await db.prepare(`
      UPDATE orders SET store_id=?, customer_name=?, customer_contact=?, channel=?, status=?, total_cents=?, notes=?, updated_at=datetime('now')
      WHERE id = ?
    `).run(
      d.store_id !== undefined ? d.store_id : current.store_id,
      d.customer_name ?? current.customer_name,
      d.customer_contact ?? current.customer_contact,
      d.channel ?? current.channel,
      status, total, d.notes ?? current.notes, id,
    )
    if (d.items) {
      await db.prepare('DELETE FROM order_items WHERE order_id = ?').run(id)
      for (const item of d.items) {
        await db.prepare('INSERT INTO order_items (order_id, product_id, title, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)')
          .run(id, item.productId ?? null, item.title, item.quantity, item.unit_price_cents)
      }
    }
    if (status === 'concluido' && current.status !== 'concluido' && total > 0) {
      const exists = await db.prepare('SELECT id FROM sales WHERE order_id = ?').get(id)
      if (!exists) {
        await db.prepare('INSERT INTO sales (user_id, order_id, store_id, marketplace, amount_cents, commission_cents) VALUES (?, ?, ?, ?, ?, ?)')
          .run(req.user!.id, id, (d.store_id ?? current.store_id) as number | null, 'ML', total, 0)
      }
    }
    await audit(req.user!.id, 'update_order', 'orders', id)
    res.json({ order: await loadOrder(id, req.user!.id, req.user!.role === 'admin') })
  } catch (err) { next(err) }
})

managementRouter.delete('/orders/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const info = await db.prepare('DELETE FROM orders WHERE id = ? AND user_id = ?').run(id, req.user!.id)
    if (!info.changes) throw new HttpError(404, 'Pedido não encontrado.')
    await audit(req.user!.id, 'delete_order', 'orders', id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---------------- Vendas e relatórios ----------------
managementRouter.get('/sales', authRequired, async (req, res) => {
  const uid = req.user!.id
  const sales = await db.prepare(`
    SELECT s.*, p.title AS product_title, st.name AS store_name
    FROM sales s LEFT JOIN products p ON p.id = s.product_id LEFT JOIN stores st ON st.id = s.store_id
    WHERE s.user_id = ? ORDER BY s.sold_at DESC, s.id DESC
  `).all(uid) as Array<{ amount_cents: number; commission_cents: number; marketplace: string; sold_at: string }>
  const byDay = (await db.prepare(`
    SELECT substr(sold_at, 1, 10) AS day, COUNT(*) AS sales, COALESCE(SUM(amount_cents),0) AS total_cents
    FROM sales WHERE user_id = ? GROUP BY day ORDER BY day DESC LIMIT 14
  `).all(uid) as any[]).reverse()
  const byMarketplace = await db.prepare('SELECT marketplace, COUNT(*) AS sales, COALESCE(SUM(amount_cents),0) AS total_cents FROM sales WHERE user_id = ? GROUP BY marketplace').all(uid)
  res.json({
    sales,
    byDay,
    byMarketplace,
    totals: {
      amount_cents: sales.reduce((a, s) => a + s.amount_cents, 0),
      commission_cents: sales.reduce((a, s) => a + s.commission_cents, 0),
      count: sales.length,
    },
  })
})

managementRouter.post('/sales', authRequired, async (req, res, next) => {
  try {
    const d = handleZod(z.object({
      product_id: z.coerce.number().int().positive().nullable().optional(),
      store_id: z.coerce.number().int().positive().nullable().optional(),
      marketplace: z.enum(['ML', 'SHOPEE']).default('ML'),
      amount_cents: z.coerce.number().int().min(0),
      commission_cents: z.coerce.number().int().min(0).default(0),
      sold_at: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional(),
    }), req.body)
    const info = await db.prepare(`
      INSERT INTO sales (user_id, store_id, product_id, marketplace, amount_cents, commission_cents, sold_at)
      VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
    `).run(req.user!.id, d.store_id ?? null, d.product_id ?? null, d.marketplace, d.amount_cents, d.commission_cents, d.sold_at ?? null)
    await audit(req.user!.id, 'create_sale', 'sales', Number(info.lastInsertRowid))
    res.status(201).json({ id: Number(info.lastInsertRowid) })
  } catch (err) { next(err) }
})

managementRouter.get('/sales/export.csv', authRequired, async (req, res) => {
  const rows = await db.prepare('SELECT sold_at, marketplace, amount_cents, commission_cents FROM sales WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) as Array<Record<string, unknown>>
  const csv = ['data,marketplace,valor_brl,comissao_brl', ...rows.map((r) =>
    `${r.sold_at},${r.marketplace},${((r.amount_cents as number) / 100).toFixed(2)},${((r.commission_cents as number) / 100).toFixed(2)}`,
  )].join('\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="avantfy-vendas.csv"')
  res.send(csv)
})

// ---------------- Notificações ----------------
managementRouter.get('/notifications', authRequired, async (req, res) => {
  res.json({ notifications: await db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(req.user!.id) })
})

managementRouter.patch('/notifications/:id/read', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    await db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

managementRouter.patch('/notifications/read-all', authRequired, async (req, res) => {
  await db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user!.id)
  res.json({ ok: true })
})

// ---------------- Scripts de mensagem ----------------
managementRouter.get('/messages', authRequired, async (req, res) => {
  res.json({ messages: await db.prepare('SELECT * FROM messages WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) })
})

managementRouter.post('/messages', authRequired, async (req, res, next) => {
  try {
    const d = handleZod(z.object({
      title: z.string().trim().min(2).max(100),
      channel: z.string().trim().max(40).default('WhatsApp'),
      content: z.string().trim().min(5).max(4000),
    }), req.body)
    const info = await db.prepare('INSERT INTO messages (user_id, title, channel, content) VALUES (?, ?, ?, ?)')
      .run(req.user!.id, d.title, d.channel, d.content)
    await audit(req.user!.id, 'create_message', 'messages', Number(info.lastInsertRowid))
    res.status(201).json({ message: await db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(info.lastInsertRowid)) })
  } catch (err) { next(err) }
})

managementRouter.post('/messages/templates', authRequired, async (req, res, next) => {
  try {
    const { storeId } = handleZod(z.object({ storeId: z.coerce.number().int().positive() }), req.body)
    const store = await db.prepare('SELECT * FROM stores WHERE id = ? AND user_id = ?').get(storeId, req.user!.id) as Record<string, unknown> | undefined
    if (!store) throw new HttpError(404, 'Loja não encontrada.')
    const origin = `${req.protocol}://${req.get('host')}`
    const url = `${origin}/l/${store.slug}`
    const created = []
    for (const t of messageTemplates(String(store.name), url)) {
      const info = await db.prepare('INSERT INTO messages (user_id, title, channel, content) VALUES (?, ?, ?, ?)')
        .run(req.user!.id, t.title, t.channel, t.content)
      created.push(await db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(info.lastInsertRowid)))
    }
    await audit(req.user!.id, 'generate_templates', 'messages', storeId)
    res.status(201).json({ messages: created })
  } catch (err) { next(err) }
})

managementRouter.delete('/messages/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    await db.prepare('DELETE FROM messages WHERE id = ? AND user_id = ?').run(id, req.user!.id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---------------- Integrações oficiais ----------------
async function providerConfigured(provider: Provider) {
  const info = PROVIDER_INFO[provider]
  const clientId = process.env[info.env.clientId]
  const secret = process.env[info.env.clientSecret]
  return Boolean(clientId && secret)
}

managementRouter.get('/integrations', authRequired, async (req, res) => {
  await ensureIntegrations(req.user!.id)
  const rows = await db.prepare('SELECT * FROM integrations WHERE user_id = ?').all(req.user!.id) as Array<Record<string, unknown>>
  res.json({
    integrations: rows.map((r) => {
      const provider = r.provider as Provider
      return {
        ...r,
        access_token_enc: undefined,
        refresh_token_enc: undefined,
        state: undefined,
        hasTokens: !!r.access_token_enc,
        configured: providerConfigured(provider),
        requiredEnv: [PROVIDER_INFO[provider].env.clientId, PROVIDER_INFO[provider].env.clientSecret, PROVIDER_INFO[provider].env.redirectUri],
        info: PROVIDER_INFO[provider],
      }
    }),
  })
})

managementRouter.post('/integrations/:provider/authorize', authRequired, async (req, res, next) => {
  try {
    const provider = handleZod(providerEnum, req.params.provider)
    await ensureIntegrations(req.user!.id, provider)
    if (!providerConfigured(provider)) {
      const info = PROVIDER_INFO[provider]
      throw new HttpError(
        503,
        `Integração ${info.name} não configurada neste ambiente. Defina ${info.env.clientId}, ${info.env.clientSecret} e ${info.env.redirectUri} com credenciais oficiais do programa de parceiros.`,
        { requiredEnv: [info.env.clientId, info.env.clientSecret, info.env.redirectUri], docs: info.docs },
      )
    }
    const info = PROVIDER_INFO[provider]
    const origin = `${req.protocol}://${req.get('host')}`
    const redirectUri = process.env[info.env.redirectUri] || `${origin}/api/integrations/${provider}/callback`
    const state = crypto.randomBytes(24).toString('hex')
    await db.prepare('UPDATE integrations SET state = ?, status = ?, last_error = \'\' WHERE user_id = ? AND provider = ?')
      .run(state, 'pending', req.user!.id, provider)

    let url: string
    if (provider === 'mercado_livre') {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: process.env[info.env.clientId]!,
        redirect_uri: redirectUri,
        state,
      })
      url = `${info.authUrl}?${params.toString()}`
    } else {
      const partnerId = process.env[info.env.clientId]!
      const partnerKey = process.env[info.env.clientSecret]!
      const timestamp = Math.floor(Date.now() / 1000)
      const path = '/api/v2/shop/auth_partner'
      const sign = shopeeSign(partnerKey, partnerId, path, timestamp)
      const params = new URLSearchParams({
        partner_id: partnerId,
        timestamp: String(timestamp),
        sign,
        redirect: redirectUri,
      })
      url = `https://partner.shopeemobile.com${path}?${params.toString()}`
    }
    res.json({ url, state, redirectUri })
  } catch (err) { next(err) }
})

managementRouter.get('/integrations/:provider/callback', async (req, res, next) => {
  try {
    const provider = handleZod(providerEnum, req.params.provider)
    const code = String(req.query.code ?? '')
    const state = String(req.query.state ?? '')
    await ensureIntegrations(req.user!.id, provider)
    const row = await db.prepare('SELECT state FROM integrations WHERE user_id = ? AND provider = ?').get(req.user!.id, provider) as { state: string | null } | undefined
    if (!code || !state || !row?.state || row.state !== state) {
      throw new HttpError(400, 'Estado OAuth inválido ou expirado. Inicie a conexão novamente.')
    }
    const info = PROVIDER_INFO[provider]
    const origin = `${req.protocol}://${req.get('host')}`
    const redirectUri = process.env[info.env.redirectUri] || `${origin}/api/integrations/${provider}/callback`
    const clientId = process.env[info.env.clientId]!
    const clientSecret = process.env[info.env.clientSecret]!

    let tokenResponse: Response
    let body: Record<string, unknown>
    if (provider === 'mercado_livre') {
      tokenResponse = await fetch(info.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
      })
      body = await tokenResponse.json() as Record<string, unknown>
    } else {
      const shopId = String(req.query.shop_id ?? '')
      const timestamp = Math.floor(Date.now() / 1000)
      const path = '/api/v2/access_token'
      const signBody = { partner_id: Number(clientId), shop_id: Number(shopId), code, partner_key: clientSecret }
      const sign = crypto.createHmac('sha256', clientSecret).update(clientId + path + timestamp + JSON.stringify(signBody)).digest('hex')
      tokenResponse = await fetch(`https://partner.shopeemobile.com${path}?partner_id=${clientId}&timestamp=${timestamp}&sign=${sign}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(signBody),
      })
      body = await tokenResponse.json() as Record<string, unknown>
    }

    if (!tokenResponse.ok || body.error) {
      const msg = String(body.error || body.message || `HTTP ${tokenResponse.status}`)
      await db.prepare("UPDATE integrations SET status = 'error', state = NULL, last_error = ? WHERE user_id = ? AND provider = ?").run(msg, req.user!.id, provider)
      throw new HttpError(502, `Falha ao trocar o código de autorização: ${msg}`)
    }

    const access = String(body.access_token ?? '')
    const refresh = String(body.refresh_token ?? '')
    const expiresIn = Number(body.expires_in ?? 0)
    const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null
    await db.prepare(`
      UPDATE integrations SET status='connected', access_token_enc=?, refresh_token_enc=?, expires_at=?, state=NULL, last_error='', updated_at=datetime('now')
      WHERE user_id = ? AND provider = ?
    `).run(encrypt(access), encrypt(refresh), expiresAt, req.user!.id, provider)
    await audit(req.user!.id, 'connect_integration', 'integrations', provider)
    await notify(req.user!.id, `${info.name} conectado`, 'Autorização OAuth concluída. Agora configure sua etiqueta de afiliado para gerar links com a sua identificação.', 'success')
    res.redirect('/app/integracoes?connected=' + provider)
  } catch (err) { next(err) }
})

managementRouter.patch('/integrations/:provider', authRequired, async (req, res, next) => {
  try {
    const provider = handleZod(providerEnum, req.params.provider)
    await ensureIntegrations(req.user!.id, provider)
    const { affiliate_tag } = handleZod(z.object({ affiliate_tag: z.string().trim().max(300) }), req.body)
    if (affiliate_tag && provider === 'mercado_livre' && !affiliate_tag.startsWith('http') && !/^[^:\s|]+[:|,]\d+/.test(affiliate_tag)) {
      throw new HttpError(400, 'Para o Mercado Livre informe a etiqueta no formato usuario:matt_tool ou o link completo gerado no painel de afiliados.')
    }
    if (affiliate_tag && provider === 'shopee' && !affiliate_tag.startsWith('http') && !/^\d{6,}$/.test(affiliate_tag)) {
      throw new HttpError(400, 'Para a Shopee informe o affiliate_id numérico ou o link oficial de afiliado.')
    }
    await db.prepare('UPDATE integrations SET affiliate_tag = ?, updated_at = datetime(\'now\') WHERE user_id = ? AND provider = ?')
      .run(affiliate_tag, req.user!.id, provider)
    await audit(req.user!.id, 'update_affiliate_tag', 'integrations', provider)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

managementRouter.post('/integrations/:provider/disconnect', authRequired, async (req, res, next) => {
  try {
    const provider = handleZod(providerEnum, req.params.provider)
    await db.prepare(`
      UPDATE integrations SET status='disconnected', access_token_enc='', refresh_token_enc='', expires_at=NULL, state=NULL, last_error='', updated_at=datetime('now')
      WHERE user_id = ? AND provider = ?
    `).run(req.user!.id, provider)
    await audit(req.user!.id, 'disconnect_integration', 'integrations', provider)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---------------- Planos e assinatura ----------------
managementRouter.get('/plans', async (req, res) => {
  const plans = await db.prepare('SELECT * FROM plans ORDER BY stores_limit ASC').all()
  const subscription = req.user
    ? await db.prepare('SELECT plan_slug, status, checkout_reference, updated_at FROM subscriptions WHERE user_id = ?').get(req.user.id)
    : null
  res.json({ plans, subscription: subscription ?? null, copy: PLANS })
})

managementRouter.post('/subscription/select', authRequired, async (req, res, next) => {
  try {
    const { planSlug } = handleZod(z.object({ planSlug: z.enum(['mensal', 'vitalicio']) }), req.body)
    const plan = await db.prepare('SELECT * FROM plans WHERE slug = ?').get(planSlug) as { slug: string; checkout_url: string; name: string }
    const reference = crypto.randomUUID()
    await db.prepare(`
      INSERT INTO subscriptions (user_id, plan_slug, status, checkout_reference, started_at, updated_at)
      VALUES (?, ?, 'pending', ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET plan_slug=excluded.plan_slug, status='pending',
        checkout_reference=excluded.checkout_reference, updated_at=datetime('now')
    `).run(req.user!.id, plan.slug, reference, nowIso())
    await audit(req.user!.id, 'select_plan', 'subscriptions', plan.slug)
    res.json({ checkoutUrl: plan.checkout_url, reference, planSlug: plan.slug })
  } catch (err) { next(err) }
})

managementRouter.post('/subscription/confirm', authRequired, async (req, res, next) => {
  try {
    const allowed = process.env.ALLOW_LOCAL_PAYMENT_CONFIRM === 'true' || req.user!.role === 'admin'
    if (!allowed) {
      throw new HttpError(403, 'A confirmação de pagamento é feita pelo checkout oficial ou webhook. Para testes locais, defina ALLOW_LOCAL_PAYMENT_CONFIRM=true.')
    }
    const { reference } = handleZod(z.object({ reference: z.string().min(8).max(80) }), req.body)
    const sub = await db.prepare('SELECT * FROM subscriptions WHERE user_id = ? AND checkout_reference = ?').get(req.user!.id, reference)
    if (!sub) throw new HttpError(404, 'Referência de checkout não encontrada.')
    await db.prepare("UPDATE subscriptions SET status='active', started_at=?, updated_at=datetime('now') WHERE user_id = ?").run(nowIso(), req.user!.id)
    await notify(req.user!.id, 'Assinatura ativada', 'Seu plano está ativo e os limites de lojas foram atualizados.', 'success')
    await audit(req.user!.id, 'confirm_subscription', 'subscriptions', reference)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

managementRouter.delete('/subscription', authRequired, async (req, res, next) => {
  try {
    await db.prepare("UPDATE subscriptions SET status='canceled', updated_at=datetime('now') WHERE user_id = ?").run(req.user!.id)
    await audit(req.user!.id, 'cancel_subscription', 'subscriptions', req.user!.id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

webhookRouter.post('/wiven', async (req, res, next) => {
  try {
    const secret = process.env.WIVEN_WEBHOOK_SECRET
    if (secret && req.get('x-webhook-secret') !== secret) throw new HttpError(401, 'Assinatura do webhook inválida.')
    const d = handleZod(z.object({
      email: z.string().email().optional(),
      checkout_reference: z.string().optional(),
      status: z.enum(['approved', 'pending', 'rejected', 'canceled']),
    }), req.body)
    let sub: { user_id: number } | undefined
    if (d.checkout_reference) {
      sub = await db.prepare('SELECT user_id FROM subscriptions WHERE checkout_reference = ?').get(d.checkout_reference) as { user_id: number } | undefined
    } else if (d.email) {
      const u = await db.prepare('SELECT id FROM users WHERE email = ?').get(d.email) as { id: number } | undefined
      if (u) sub = await db.prepare('SELECT user_id FROM subscriptions WHERE user_id = ?').get(u.id) as { user_id: number } | undefined
    }
    if (!sub) throw new HttpError(404, 'Assinatura correspondente não encontrada.')
    const status = d.status === 'approved' ? 'active' : d.status === 'pending' ? 'pending' : 'canceled'
    await db.prepare("UPDATE subscriptions SET status=?, updated_at=datetime('now') WHERE user_id = ?").run(status, sub.user_id)
    if (status === 'active') await notify(sub.user_id, 'Pagamento aprovado', 'Sua assinatura está ativa.', 'success')
    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---------------- Painel administrativo ----------------
managementRouter.get('/admin/overview', adminRequired, async (_req, res) => {
  const count = async (table: string) => Number(((await db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get()) as { c: number | string }).c || 0)
  res.json({
    users: await count('users'),
    stores: await count('stores'),
    storesLive: Number(((await db.prepare("SELECT COUNT(*) AS c FROM stores WHERE status='live'").get()) as { c: number | string }).c || 0),
    products: await count('products'),
    clicks: await count('click_events'),
    orders: await count('orders'),
    salesCents: Number(((await db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS t FROM sales').get()) as { t: number | string }).t || 0),
    subscriptionsActive: Number(((await db.prepare("SELECT COUNT(*) AS c FROM subscriptions WHERE status='active'").get()) as { c: number | string }).c || 0),
  })
})

managementRouter.get('/admin/users', adminRequired, async (req, res) => {
  res.json({ users: await db.prepare('SELECT id, name, email, role, phone, created_at FROM users ORDER BY id DESC').all() })
})

managementRouter.patch('/admin/users/:id/role', adminRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const { role } = handleZod(z.object({ role: z.enum(['user', 'admin']) }), req.body)
    if (id === req.user!.id && role !== 'admin') throw new HttpError(400, 'Você não pode remover o próprio acesso de administrador.')
    const info = await db.prepare('UPDATE users SET role = ?, updated_at = datetime(\'now\') WHERE id = ?').run(role, id)
    if (!info.changes) throw new HttpError(404, 'Usuário não encontrado.')
    await audit(req.user!.id, 'change_role', 'users', id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

managementRouter.get('/admin/audit', adminRequired, async (req, res) => {
  const logs = await db.prepare(`
    SELECT a.*, u.name AS user_name, u.email AS user_email
    FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
    ORDER BY a.id DESC LIMIT 100
  `).all()
  res.json({ logs })
})

managementRouter.get('/admin/stores', adminRequired, async (_req, res) => {
  const stores = await db.prepare(`
    SELECT s.*, u.name AS owner_name, u.email AS owner_email,
      (SELECT COUNT(*) FROM store_products sp WHERE sp.store_id = s.id) AS product_count
    FROM stores s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC
  `).all()
  res.json({ stores })
})

// Usuários com Mercado Livre vinculado (status connected) + lojas (para admin publicar produtos com o link de afiliado da própria loja/usuário)
managementRouter.get('/admin/ml-linked', adminRequired, async (_req, res) => {
  const rows = await db.prepare(`
    SELECT u.id AS user_id, u.name AS user_name, u.email AS user_email,
           i.status AS ml_status, i.affiliate_tag AS ml_affiliate_tag, i.updated_at AS ml_updated_at
    FROM integrations i
    JOIN users u ON u.id = i.user_id
    WHERE i.provider = 'mercado_livre' AND i.status = 'connected'
    ORDER BY u.id DESC
  `).all() as Array<Record<string, unknown>>
  const users = [] as Array<Record<string, unknown>>
  for (const r of rows) {
    const stores = await db.prepare(`
      SELECT id, name, slug, status, affiliate_tag_ml, affiliate_tag_shopee,
        (SELECT COUNT(*) FROM store_products sp WHERE sp.store_id = stores.id) AS product_count
      FROM stores WHERE user_id = ? ORDER BY id DESC
    `).all(r.user_id)
    users.push({ ...r, stores })
  }
  res.json({ users })
})

// Produtos globais (catálogo) para o admin gerenciar/publicar
managementRouter.get('/admin/products', adminRequired, async (_req, res) => {
  const products = await db.prepare(`
    SELECT p.*, (SELECT COUNT(*) FROM store_products sp WHERE sp.product_id = p.id) AS store_count
    FROM products p
    WHERE p.user_id IS NULL
    ORDER BY p.id DESC
  `).all()
  res.json({ products })
})

const adminProductSchema = z.object({
  title: z.string().trim().min(2).max(140),
  marketplace: z.enum(['ML', 'SHOPEE']),
  category: z.string().trim().min(2).max(60).default('Outros'),
  price_cents: z.coerce.number().int().min(0).max(100_000_000),
  commission_pct: z.coerce.number().min(0).max(100).default(0),
  image_url: z.string().trim().max(1000).optional().default(''),
  url: z.string().trim().max(1000).optional().default(''),
  rating: z.coerce.number().min(0).max(5).optional().default(0),
  sales_count: z.coerce.number().int().min(0).optional().default(0),
  description: z.string().trim().max(2000).optional().default(''),
  validated: z.boolean().optional().default(true),
})

// Admin cadastra produto global (disponível para usuários; eles publicam na loja com o próprio link de afiliado)
managementRouter.post('/admin/products', adminRequired, async (req, res, next) => {
  try {
    const data = handleZod(adminProductSchema, req.body)
    const info = await db.prepare(`
      INSERT INTO products (user_id, marketplace, external_id, title, category, price_cents, commission_pct, image_url, url, rating, sales_count, description, validated)
      VALUES (NULL, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.marketplace, data.title, data.category, data.price_cents, data.commission_pct,
      data.image_url, data.url, data.rating, data.sales_count, data.description, data.validated ? 1 : 0,
    )
    const id = Number(info.lastInsertRowid)
    await audit(req.user!.id, 'admin_create_product', 'products', id)
    const product = await db.prepare('SELECT * FROM products WHERE id = ?').get(id)
    res.status(201).json({ product })
  } catch (err) { next(err) }
})

// Admin publica produto no catálogo de uma loja de usuário (o link de afiliado usado é o da loja/usuário ao divulgar)
managementRouter.post('/admin/stores/:id/products', adminRequired, async (req, res, next) => {
  try {
    const storeId = idParam(req.params.id)
    const { productId } = handleZod(z.object({ productId: z.coerce.number().int().positive() }), req.body)
    const store = await db.prepare('SELECT id, user_id, name FROM stores WHERE id = ?').get(storeId) as { id: number; user_id: number; name: string } | undefined
    if (!store) throw new HttpError(404, 'Loja não encontrada.')
    const product = await db.prepare('SELECT id, title FROM products WHERE id = ?').get(productId) as { id: number; title: string } | undefined
    if (!product) throw new HttpError(404, 'Produto não encontrado.')
    await db.prepare('INSERT OR IGNORE INTO store_products (store_id, product_id) VALUES (?, ?)').run(storeId, productId)
    await audit(req.user!.id, 'admin_add_store_product', 'stores', `${storeId}:${productId}`)
    await notify(store.user_id, 'Produto adicionado pelo administrador', `"${product.title}" foi adicionado à sua loja "${store.name}". O link de afiliado usado na divulgação é o da sua loja.`, 'success')
    res.json({ ok: true })
  } catch (err) { next(err) }
})
