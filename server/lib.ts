import crypto from 'node:crypto'
import { z } from 'zod'
import { db } from './db.ts'
import { HttpError } from './security.ts'
import type { Provider } from '../shared/constants.ts'

export const idParam = (raw: string | string[] | undefined): number => {
  const n = Number(Array.isArray(raw) ? raw[0] : raw)
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Identificador inválido.')
  return n
}

export const strParam = (raw: string | string[] | undefined): string =>
  Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')

export function handleZod<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new HttpError(400, 'Dados inválidos.', result.error.flatten())
  }
  return result.data
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

export async function uniqueSlug(base: string, excludeId?: number): Promise<string> {
  const root = slugify(base) || 'loja'
  let candidate = root
  let i = 2
  while (true) {
    const found = await db.prepare('SELECT id FROM stores WHERE slug = ?').get(candidate) as { id: number } | undefined
    if (!found || found.id === excludeId) return candidate
    candidate = `${root}-${i++}`
  }
}

export async function ensureIntegrations(userId: number, provider?: Provider) {
  const providers: Provider[] = provider ? [provider] : ['mercado_livre', 'shopee']
  for (const p of providers) {
    await db.prepare('INSERT OR IGNORE INTO integrations (user_id, provider) VALUES (?, ?)').run(userId, p)
  }
}

export async function activePlan(userId: number) {
  const row = await db.prepare(`
    SELECT s.*, p.stores_limit, p.name AS plan_name, p.checkout_url
    FROM subscriptions s JOIN plans p ON p.slug = s.plan_slug
    WHERE s.user_id = ? AND s.status = 'active'
  `).get(userId) as
    | { plan_slug: string; plan_name: string; stores_limit: number; checkout_url: string; status: string }
    | undefined
  return row ?? { plan_slug: 'mensal', plan_name: 'Mensal', stores_limit: 3, checkout_url: '', status: 'none' }
}

export async function assertStoreLimit(userId: number) {
  const plan = await activePlan(userId)
  const { c } = await db.prepare('SELECT COUNT(*) AS c FROM stores WHERE user_id = ?').get(userId) as { c: number }
  if (c >= plan.stores_limit) {
    throw new HttpError(403, `Seu plano ${plan.plan_name} permite até ${plan.stores_limit} lojas. Faça upgrade para criar mais.`)
  }
}

/**
 * Monta o link de afiliado respeitando os formatos documentados:
 * - Mercado Livre: matt_word + matt_tool (Gerador de links / Central de afiliados)
 * - Shopee: s.shopee.com.br/an_redir?origin_link=<url codificada>&affiliate_id=<id>
 * Se não houver tag configurada, retorna a URL original sem inventar parâmetros.
 */
export function buildAffiliateUrl(provider: Provider, productUrl: string, tag: string): string {
  if (!productUrl) return ''
  if (!tag) return productUrl
  try {
    const url = new URL(productUrl)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    if (provider === 'mercado_livre') {
      // Aceita "usuario:123456" ou "usuario,123456" ou link gerado completo
      if (/^https?:\/\//i.test(tag)) return tag
      const [word, tool] = tag.split(/[:|,]/).map((s) => s.trim())
      if (word) url.searchParams.set('matt_word', word)
      if (tool) url.searchParams.set('matt_tool', tool)
      return url.toString()
    }
    const id = tag.replace(/[^0-9]/g, '')
    if (!id) return productUrl
    return `https://s.shopee.com.br/an_redir?origin_link=${encodeURIComponent(url.toString())}&affiliate_id=${id}`
  } catch {
    return productUrl
  }
}

export function shopeeSign(partnerKey: string, partnerId: string, path: string, timestamp: number): string {
  return crypto.createHmac('sha256', partnerKey).update(partnerId + path + timestamp).digest('hex')
}

export const messageTemplates = (storeName: string, storeUrl: string) => [
  {
    title: 'Divulgação geral — WhatsApp',
    channel: 'WhatsApp',
    content: `🔥 *${storeName}* está no ar!\n\nSeparei achadinhos que já vendem muito, direto do Mercado Livre e da Shopee, sem você precisar ter estoque.\n\n👉 Confira a loja: ${storeUrl}\n\nAproveita e manda pra quem ama uma boa oferta!`,
  },
  {
    title: 'Achadinhos do dia — Facebook',
    channel: 'Facebook',
    content: `Achadinhos do dia na ${storeName} ✨\n\nProdutos selecionados, com link direto para Mercado Livre e Shopee.\n\nVeja a vitrine completa: ${storeUrl}\n\nComente qual você mais gostou! 👇`,
  },
  {
    title: 'Oferta individual — Grupo',
    channel: 'WhatsApp',
    content: `Olha esse achado que separamos na ${storeName} 😍\n\nAcesse a loja e confira o preço e a comissão antes de comprar:\n${storeUrl}\n\nLink oficial do fornecedor, compra 100% segura.`,
  },
]
