import { Router } from 'express'
import { z } from 'zod'
import { db, audit, notify } from '../db.ts'
import { authRequired, HttpError } from '../security.ts'
import {
  assertStoreLimit,
  buildAffiliateUrl,
  ensureIntegrations,
  handleZod,
  idParam,
  strParam,
  uniqueSlug,
} from '../lib.ts'
import { generateAsset, generateLocalAsset } from '../ai.ts'

export const catalogRouter = Router()

const safeUrl = z.string().trim().max(1000).refine((v) => {
  if (!v) return true
  if (v.startsWith('/') && !v.startsWith('//')) return true
  try { return ['http:', 'https:'].includes(new URL(v).protocol) } catch { return false }
}, 'Use um endereço http(s) válido.')

const productSchema = z.object({
  title: z.string().trim().min(2, 'Informe o título.').max(140),
  marketplace: z.enum(['ML', 'SHOPEE']),
  category: z.string().trim().min(2).max(60).default('Outros'),
  price_cents: z.coerce.number().int().min(0).max(100_000_000),
  commission_pct: z.coerce.number().min(0).max(100).default(0),
  image_url: safeUrl.optional().default(''),
  url: safeUrl.optional().default(''),
  rating: z.coerce.number().min(0).max(5).optional().default(0),
  sales_count: z.coerce.number().int().min(0).optional().default(0),
  description: z.string().trim().max(2000).optional().default(''),
  validated: z.boolean().optional().default(false),
})

async function productWithMeta(row: Record<string, unknown>, userId?: number, storeId?: number) {
  let saved = false
  if (userId && storeId) {
    saved = !!await db.prepare('SELECT 1 FROM store_products WHERE store_id = ? AND product_id = ?').get(storeId, row.id)
  } else if (userId) {
    saved = !!await db.prepare(`
      SELECT 1 FROM store_products sp JOIN stores s ON s.id = sp.store_id
      WHERE s.user_id = ? AND sp.product_id = ? LIMIT 1
    `).get(userId, row.id)
  }
  return { ...row, validated: !!row.validated, saved }
}

catalogRouter.get('/products', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim()
    const category = String(req.query.category ?? '').trim()
    const marketplace = String(req.query.marketplace ?? '').trim()
    const minPrice = Number(req.query.minPrice ?? 0)
    const maxPrice = Number(req.query.maxPrice ?? 0)
    const minCommission = Number(req.query.minCommission ?? 0)
    const mine = req.query.mine === '1'
    const validated = req.query.validated === '1'

    const where: string[] = ['(p.user_id IS NULL OR p.user_id = ? OR ? = 1)']
    const args: unknown[] = [req.user?.id ?? -1, req.user?.role === 'admin' ? 1 : 0]
    if (q) { where.push('(p.title LIKE ? OR p.description LIKE ? OR p.category LIKE ?)'); const like = `%${q}%`; args.push(like, like, like) }
    if (category) { where.push('p.category = ?'); args.push(category) }
    if (marketplace) { where.push('p.marketplace = ?'); args.push(marketplace) }
    if (minPrice > 0) { where.push('p.price_cents >= ?'); args.push(Math.round(minPrice * 100)) }
    if (maxPrice > 0) { where.push('p.price_cents <= ?'); args.push(Math.round(maxPrice * 100)) }
    if (minCommission > 0) { where.push('p.commission_pct >= ?'); args.push(minCommission) }
    if (validated) where.push('p.validated = 1')
    if (mine) {
      where.push(`EXISTS (SELECT 1 FROM store_products sp JOIN stores s ON s.id = sp.store_id WHERE s.user_id = ? AND sp.product_id = p.id)`)
      args.push(req.user?.id ?? -1)
    }

    const rows = await db.prepare(`SELECT p.* FROM products p WHERE ${where.join(' AND ')} ORDER BY p.validated DESC, p.id DESC`).all(...args) as Record<string, unknown>[]
    res.json({ products: await Promise.all(rows.map((r) => productWithMeta(r, req.user?.id))) })
  } catch (err) { next(err) }
})

catalogRouter.get('/products/:id', async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const row = await db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!row) throw new HttpError(404, 'Produto não encontrado.')
    if (row.user_id && row.user_id !== req.user?.id && req.user?.role !== 'admin') {
      throw new HttpError(403, 'Este produto não está disponível.')
    }
    const tags = req.user
      ? (await db.prepare('SELECT provider, affiliate_tag FROM integrations WHERE user_id = ?').all(req.user.id) as Array<{ provider: string; affiliate_tag: string }>)
      : []
    const mlTag = tags.find((t) => t.provider === 'mercado_livre')?.affiliate_tag ?? ''
    const shopeeTag = tags.find((t) => t.provider === 'shopee')?.affiliate_tag ?? ''
    const provider = row.marketplace === 'ML' ? 'mercado_livre' : 'shopee'
    res.json({
      product: await productWithMeta(row, req.user?.id),
      affiliateUrl: buildAffiliateUrl(provider, String(row.url ?? ''), provider === 'mercado_livre' ? mlTag : shopeeTag),
      hasAffiliateTag: !!(provider === 'mercado_livre' ? mlTag : shopeeTag),
    })
  } catch (err) { next(err) }
})

const ML_HOST_RE = /(^|\.)mercadolivre\.com(\.|$)|(^|\.)mercadolibre\.com(\.|$)|(^|\.)mlstatic\.com($|\.)/i

function extractMlId(input: string): string | null {
  const m = String(input).toUpperCase().match(/ML[A-Z]{1,2}-?\d{6,15}/)
  if (!m) return null
  const prefix = m[0].match(/ML[A-Z]{1,2}/)?.[0] || 'MLB'
  const digits = m[0].replace(/\D/g, '')
  return digits ? `${prefix}${digits}` : null
}

catalogRouter.post('/products/import-ml', authRequired, async (req, res, next) => {
  try {
    const { url } = handleZod(z.object({ url: z.string().trim().min(8).max(1200) }), req.body)
    let target = url
    // If it's a short/redirect ML url, try to resolve it (only mercadolivre domains) to find MLB id.
    let parsed: URL | null = null
    try { parsed = new URL(url) } catch {}
    if (parsed && ML_HOST_RE.test(parsed.hostname)) {
      // follow redirects manually (limited) only within ML domains
      let current = url
      for (let i = 0; i < 3; i++) {
        const id = extractMlId(current)
        if (id) { target = id; break }
        const resp = await fetch(current, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0' } })
        const loc = resp.headers.get('location')
        if (resp.status >= 300 && resp.status < 400 && loc) {
          const nextUrl = new URL(loc, current).toString()
          const u = new URL(nextUrl)
          if (!ML_HOST_RE.test(u.hostname)) break
          current = nextUrl
          continue
        }
        // try to read body for MLB id (small)
        const text = await resp.text().catch(() => '')
        const found = extractMlId(current) || extractMlId(text)
        if (found) { target = found }
        break
      }
    }
    const mlId = extractMlId(target) || extractMlId(url)
    if (!mlId) throw new HttpError(400, 'Não foi possível identificar o ID do anúncio do Mercado Livre nesse link. Cole um link de anúncio do ML (contendo MLB...).')

    const itemRes = await fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(mlId)}`, {
      headers: { 'accept': 'application/json' },
    })
    if (!itemRes.ok) {
      throw new HttpError(400, 'Não foi possível ler o anúncio no Mercado Livre. Confira o link e tente novamente.')
    }
    const item = await itemRes.json() as any
    const title = String(item?.title ?? '').trim()
    if (!title) throw new HttpError(400, 'Não foi possível ler os dados do anúncio.')
    const price = Number(item?.price ?? 0)
    const priceCents = Number.isFinite(price) && price > 0 ? Math.round(price * 100) : 0
    const pictures = Array.isArray(item?.pictures) ? item.pictures : []
    const imageUrl = String(pictures[0]?.secure_url || pictures[0]?.url || item?.thumbnail || item?.secure_thumbnail || '').trim()
    const permalink = String(item?.permalink || url).trim()
    // category name (best effort)
    let category = 'Outros'
    const categoryId = String(item?.category_id || '').trim()
    if (categoryId) {
      try {
        const catRes = await fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(categoryId)}`)
        if (catRes.ok) {
          const cat = await catRes.json() as any
          const name = String(cat?.name || '').trim()
          if (name) category = name.slice(0, 60)
        }
      } catch { /* ignore */ }
    }
    const description = String(item?.plain_text_description || '').trim().slice(0, 1000)

    res.json({
      product: {
        title: title.slice(0, 140),
        marketplace: 'ML',
        category,
        price_cents: priceCents,
        commission_pct: 0,
        image_url: imageUrl,
        url: permalink,
        rating: 0,
        sales_count: Number(item?.sold_quantity || 0) || 0,
        description,
        validated: false,
      },
      source: { provider: 'mercado_livre', item_id: mlId },
      note: 'Dados importados do anúncio público do Mercado Livre. Revise antes de salvar.',
    })
  } catch (err) { next(err) }
})

catalogRouter.post('/products', authRequired, async (req, res, next) => {
  try {
    const data = handleZod(productSchema, req.body)
    const info = await db.prepare(`
      INSERT INTO products (user_id, marketplace, external_id, title, category, price_cents, commission_pct, image_url, url, rating, sales_count, description, validated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user!.id, data.marketplace, '', data.title, data.category, data.price_cents,
      data.commission_pct, data.image_url, data.url, data.rating, data.sales_count,
      data.description, data.validated ? 1 : 0,
    )
    const id = Number(info.lastInsertRowid)
    await audit(req.user!.id, 'create_product', 'products', id)
    const row = await db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>
    res.status(201).json({ product: await productWithMeta(row, req.user!.id) })
  } catch (err) { next(err) }
})

catalogRouter.patch('/products/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const row = await db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!row) throw new HttpError(404, 'Produto não encontrado.')
    if (row.user_id !== req.user!.id && req.user!.role !== 'admin') {
      throw new HttpError(403, 'Você só pode editar produtos cadastrados por você.')
    }
    const data = handleZod(productSchema.partial(), req.body)
    const merged = { ...row, ...data }
    await db.prepare(`
      UPDATE products SET marketplace=?, title=?, category=?, price_cents=?, commission_pct=?,
        image_url=?, url=?, rating=?, sales_count=?, description=?, validated=?, updated_at=datetime('now')
      WHERE id = ?
    `).run(
      merged.marketplace, merged.title, merged.category, merged.price_cents, merged.commission_pct,
      merged.image_url, merged.url, merged.rating, merged.sales_count, merged.description,
      merged.validated ? 1 : 0, id,
    )
    await audit(req.user!.id, 'update_product', 'products', id)
    res.json({ product: await productWithMeta(await db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>, req.user!.id) })
  } catch (err) { next(err) }
})

catalogRouter.delete('/products/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const row = await db.prepare('SELECT user_id FROM products WHERE id = ?').get(id) as { user_id: number | null } | undefined
    if (!row) throw new HttpError(404, 'Produto não encontrado.')
    if (row.user_id !== req.user!.id && req.user!.role !== 'admin') {
      throw new HttpError(403, 'Você só pode excluir produtos cadastrados por você.')
    }
    await db.prepare('DELETE FROM products WHERE id = ?').run(id)
    await audit(req.user!.id, 'delete_product', 'products', id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

const storeSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome da loja.').max(60),
  banner_title: z.string().trim().max(100).optional().default(''),
  theme: z.enum(['brand', 'dark', 'soft']).optional().default('brand'),
  affiliate_tag_ml: z.string().trim().max(300).optional().default(''),
  affiliate_tag_shopee: z.string().trim().max(300).optional().default(''),
})

async function loadStore(id: number, userId: number, isAdmin: boolean): Promise<Record<string, unknown> & { products: Record<string, unknown>[] }> {
  const row = await db.prepare('SELECT * FROM stores WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!row) throw new HttpError(404, 'Loja não encontrada.')
  if (row.user_id !== userId && !isAdmin) throw new HttpError(403, 'Esta loja não pertence à sua conta.')
  const products = await db.prepare(`
    SELECT p.* FROM store_products sp JOIN products p ON p.id = sp.product_id
    WHERE sp.store_id = ? ORDER BY sp.created_at DESC
  `).all(id) as Record<string, unknown>[]
  return { ...row, products: products.map((p) => ({ ...p, validated: !!p.validated, saved: true })) }
}

catalogRouter.get('/stores', authRequired, async (req, res) => {
  const rows = await db.prepare(`
    SELECT s.*, (SELECT COUNT(*) FROM store_products sp WHERE sp.store_id = s.id) AS product_count,
      (SELECT COUNT(*) FROM click_events c WHERE c.store_id = s.id) AS click_count
    FROM stores s WHERE s.user_id = ? ORDER BY s.id DESC
  `).all(req.user!.id)
  res.json({ stores: rows })
})

catalogRouter.post('/stores', authRequired, async (req, res, next) => {
  try {
    await assertStoreLimit(req.user!.id)
    const data = handleZod(storeSchema, req.body)
    const slug = await uniqueSlug(data.name)
    const info = await db.prepare(`
      INSERT INTO stores (user_id, name, slug, banner_title, theme, logo_svg, banner_svg, affiliate_tag_ml, affiliate_tag_shopee)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user!.id, data.name, slug, data.banner_title || 'Achados para sua casa', data.theme,
      generateLocalAsset('logo', data.name),
      generateLocalAsset('banner', data.name, data.banner_title),
      data.affiliate_tag_ml, data.affiliate_tag_shopee,
    )
    const id = Number(info.lastInsertRowid)
    await audit(req.user!.id, 'create_store', 'stores', id)
    await notify(req.user!.id, 'Loja criada', `"${data.name}" foi criada. Adicione produtos e coloque no ar.`, 'success')
    res.status(201).json({ store: await loadStore(id, req.user!.id, false) })
  } catch (err) { next(err) }
})

catalogRouter.get('/stores/:id', authRequired, async (req, res, next) => {
  try {
    res.json({ store: await loadStore(idParam(req.params.id), req.user!.id, req.user!.role === 'admin') })
  } catch (err) { next(err) }
})

catalogRouter.patch('/stores/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    await loadStore(id, req.user!.id, req.user!.role === 'admin')
    const data = handleZod(storeSchema.partial(), req.body)
    const current = await db.prepare('SELECT * FROM stores WHERE id = ?').get(id) as Record<string, unknown>
    await db.prepare(`
      UPDATE stores SET name=?, banner_title=?, theme=?, affiliate_tag_ml=?, affiliate_tag_shopee=?, updated_at=datetime('now')
      WHERE id = ?
    `).run(
      data.name ?? current.name,
      data.banner_title ?? current.banner_title,
      data.theme ?? current.theme,
      data.affiliate_tag_ml ?? current.affiliate_tag_ml,
      data.affiliate_tag_shopee ?? current.affiliate_tag_shopee,
      id,
    )
    await audit(req.user!.id, 'update_store', 'stores', id)
    res.json({ store: await loadStore(id, req.user!.id, req.user!.role === 'admin') })
  } catch (err) { next(err) }
})

catalogRouter.delete('/stores/:id', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    await loadStore(id, req.user!.id, req.user!.role === 'admin')
    await db.prepare('DELETE FROM stores WHERE id = ?').run(id)
    await audit(req.user!.id, 'delete_store', 'stores', id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

catalogRouter.post('/stores/:id/publish', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const store = await loadStore(id, req.user!.id, req.user!.role === 'admin')
    const status = handleZod(z.object({ status: z.enum(['draft', 'live']) }), req.body).status
    if (status === 'live') {
      if (!store.products.length) throw new HttpError(400, 'Adicione pelo menos um produto antes de colocar a loja no ar.')
      if (!store.banner_title) throw new HttpError(400, 'Defina um título para o banner da loja.')
    }
    await db.prepare('UPDATE stores SET status = ?, updated_at = datetime(\'now\') WHERE id = ?').run(status, id)
    await audit(req.user!.id, status === 'live' ? 'publish_store' : 'unpublish_store', 'stores', id)
    if (status === 'live') await notify(req.user!.id, 'Loja no ar', `"${store.name}" está pronta para divulgar: /l/${store.slug}`, 'success')
    res.json({ store: await loadStore(id, req.user!.id, req.user!.role === 'admin') })
  } catch (err) { next(err) }
})

catalogRouter.post('/stores/:id/products', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    await loadStore(id, req.user!.id, req.user!.role === 'admin')
    const { productId } = handleZod(z.object({ productId: z.coerce.number().int().positive() }), req.body)
    const product = await db.prepare('SELECT id FROM products WHERE id = ?').get(productId)
    if (!product) throw new HttpError(404, 'Produto não encontrado.')
    await db.prepare('INSERT OR IGNORE INTO store_products (store_id, product_id) VALUES (?, ?)').run(id, productId)
    await audit(req.user!.id, 'add_store_product', 'stores', id)
    res.json({ store: await loadStore(id, req.user!.id, req.user!.role === 'admin') })
  } catch (err) { next(err) }
})

catalogRouter.delete('/stores/:id/products/:productId', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    await loadStore(id, req.user!.id, req.user!.role === 'admin')
    await db.prepare('DELETE FROM store_products WHERE store_id = ? AND product_id = ?').run(id, idParam(req.params.productId))
    await audit(req.user!.id, 'remove_store_product', 'stores', id)
    res.json({ store: await loadStore(id, req.user!.id, req.user!.role === 'admin') })
  } catch (err) { next(err) }
})

catalogRouter.post('/stores/:id/ai', authRequired, async (req, res, next) => {
  try {
    const id = idParam(req.params.id)
    const store = await loadStore(id, req.user!.id, req.user!.role === 'admin')
    const data = handleZod(z.object({
      kind: z.enum(['logo', 'banner']),
      prompt: z.string().trim().max(300).optional().default(''),
    }), req.body)
    const result = await generateAsset(data.kind, String(store.name), data.prompt)
    const column = data.kind === 'logo' ? 'logo_svg' : 'banner_svg'
    await db.prepare(`UPDATE stores SET ${column} = ?, updated_at = datetime('now') WHERE id = ?`).run(result.svg, id)
    await db.prepare('INSERT INTO ai_generations (user_id, store_id, kind, prompt, svg) VALUES (?, ?, ?, ?, ?)')
      .run(req.user!.id, id, data.kind, data.prompt, result.svg)
    await audit(req.user!.id, `generate_${data.kind}`, 'stores', id)
    res.json({ svg: result.svg, engine: result.engine, note: result.note })
  } catch (err) { next(err) }
})

catalogRouter.get('/ai/status', async (_req, res) => {
  res.json({ configured: !!(process.env.AI_API_URL && process.env.AI_API_KEY), localEngine: true })
})

// ---- Vitrine pública (link próprio da loja) ----
export const publicRouter = Router()

async function getTagsForStore(store: Record<string, unknown>) {
  const ml = String(store.affiliate_tag_ml || '')
  const shopee = String(store.affiliate_tag_shopee || '')
  return { ml, shopee }
}

publicRouter.get('/stores/:slug', async (req, res, next) => {
  try {
    const store = await db.prepare("SELECT * FROM stores WHERE slug = ? AND status = 'live'").get(strParam(req.params.slug)) as Record<string, unknown> | undefined
    if (!store) throw new HttpError(404, 'Loja não encontrada ou fora do ar.')
    const products = await db.prepare(`
      SELECT p.* FROM store_products sp JOIN products p ON p.id = sp.product_id
      WHERE sp.store_id = ? ORDER BY sp.created_at DESC
    `).all(store.id) as Record<string, unknown>[]
    const tags = await getTagsForStore(store)
    res.json({
      store: {
        id: store.id, name: store.name, slug: store.slug, banner_title: store.banner_title,
        theme: store.theme, logo_svg: store.logo_svg, banner_svg: store.banner_svg,
      },
      products: products.map((p) => {
        const provider = p.marketplace === 'ML' ? 'mercado_livre' : 'shopee'
        return {
          ...p,
          validated: !!p.validated,
          affiliateUrl: buildAffiliateUrl(provider, String(p.url ?? ''), provider === 'mercado_livre' ? tags.ml : tags.shopee),
          hasTag: !!(provider === 'mercado_livre' ? tags.ml : tags.shopee),
        }
      }),
    })
  } catch (err) { next(err) }
})

publicRouter.post('/stores/:slug/click', async (req, res, next) => {
  try {
    const store = await db.prepare("SELECT * FROM stores WHERE slug = ? AND status = 'live'").get(strParam(req.params.slug)) as Record<string, unknown> | undefined
    if (!store) throw new HttpError(404, 'Loja não encontrada ou fora do ar.')
    const { productId } = handleZod(z.object({ productId: z.coerce.number().int().positive() }), req.body)
    const product = await db.prepare(`
      SELECT p.* FROM store_products sp JOIN products p ON p.id = sp.product_id
      WHERE sp.store_id = ? AND p.id = ?
    `).get(store.id, productId) as Record<string, unknown> | undefined
    if (!product) throw new HttpError(404, 'Produto não encontrado nesta loja.')
    await db.prepare('INSERT INTO click_events (user_id, store_id, product_id, marketplace) VALUES (?, ?, ?, ?)')
      .run(store.user_id, store.id, product.id, product.marketplace)
    const tags = await getTagsForStore(store)
    const provider = product.marketplace === 'ML' ? 'mercado_livre' : 'shopee'
    const url = buildAffiliateUrl(provider, String(product.url ?? ''), provider === 'mercado_livre' ? tags.ml : tags.shopee)
    res.json({ url, hasTag: !!(provider === 'mercado_livre' ? tags.ml : tags.shopee) })
  } catch (err) { next(err) }
})
