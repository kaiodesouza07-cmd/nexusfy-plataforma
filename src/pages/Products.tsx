import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Bookmark, BookmarkCheck, ExternalLink, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { CATEGORIES, formatBRL } from '../../shared/constants'
import { api, del, get, patch, post, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

export interface Product {
  id: number
  user_id: number | null
  marketplace: 'ML' | 'SHOPEE'
  title: string
  category: string
  price_cents: number
  commission_pct: number
  image_url: string
  url: string
  rating: number
  sales_count: number
  description: string
  validated: boolean
  saved: boolean
}

interface StoreLite { id: number; name: string }

function ProductForm({ product, onClose, onSaved }: { product?: Product; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    title: product?.title ?? '',
    marketplace: product?.marketplace ?? ('ML' as 'ML' | 'SHOPEE'),
    category: product?.category ?? 'Casa e Cozinha',
    price: product ? (product.price_cents / 100).toFixed(2) : '',
    commission_pct: product ? String(product.commission_pct) : '',
    image_url: product?.image_url ?? '',
    url: product?.url ?? '',
    rating: product ? String(product.rating) : '0',
    sales_count: product ? String(product.sales_count) : '0',
    description: product?.description ?? '',
    validated: product?.validated ?? false,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [importUrl, setImportUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState('')

  const importFromMl = async () => {
    if (!importUrl.trim()) return setError('Cole o link do anúncio do Mercado Livre.')
    setError(''); setImportMsg(''); setImporting(true)
    try {
      const r = await post<{ product: any; note?: string }>('/api/products/import-ml', { url: importUrl.trim() })
      const p = r.product
      setForm((f) => ({
        ...f,
        title: p.title || f.title,
        marketplace: p.marketplace || 'ML',
        category: p.category || f.category,
        price: p.price_cents ? (p.price_cents / 100).toFixed(2) : f.price,
        image_url: p.image_url || f.image_url,
        url: p.url || f.url,
        sales_count: String(p.sales_count ?? f.sales_count),
        description: p.description || f.description,
      }))
      setImportMsg(r.note || 'Dados importados. Revise e salve.')
    } catch (err) { setError(errorMessage(err)) } finally { setImporting(false) }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const payload = {
        ...form,
        price_cents: Math.round(Number(form.price.replace(',', '.')) * 100),
        commission_pct: Number(form.commission_pct.replace(',', '.')),
        rating: Number(form.rating.replace(',', '.')),
        sales_count: Number(form.sales_count),
      }
      if (product) await patch(`/api/products/${product.id}`, payload)
      else await post('/api/products', payload)
      show(product ? 'Produto atualizado.' : 'Produto cadastrado.', 'success')
      onSaved()
      onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  const set = (key: keyof typeof form, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="my-6 w-full max-w-xl rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">{product ? 'Editar produto' : 'Cadastrar produto'}</h2>
          <button onClick={onClose} className="rounded-full p-1 hover:bg-muted" aria-label="Fechar"><X /></button>
        </div>
        {!product && (
          <div className="mt-4 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4">
            <label className="label">Importar do Mercado Livre (cole o link do anúncio)</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input className="field" value={importUrl} onChange={(e) => setImportUrl(e.target.value)} placeholder="https://www.mercadolivre.com.br/..." />
              <button type="button" className="btn-primary shrink-0" onClick={importFromMl} disabled={importing}>{importing ? <Spinner /> : 'Importar anúncio'}</button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Puxa título, preço, imagem, categoria e link do anúncio. Você revisa antes de salvar.</p>
            {importMsg && <p className="mt-2 text-xs font-semibold text-green-700">{importMsg}</p>}
          </div>
        )}
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Título</label>
            <input className="field" required minLength={2} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Air fryer 4L" />
          </div>
          <div>
            <label className="label">Fornecedor</label>
            <select className="field" value={form.marketplace} onChange={(e) => set('marketplace', e.target.value)}>
              <option value="ML">Mercado Livre</option>
              <option value="SHOPEE">Shopee</option>
            </select>
          </div>
          <div>
            <label className="label">Categoria</label>
            <select className="field" value={form.category} onChange={(e) => set('category', e.target.value)}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Preço (R$)</label>
            <input className="field" type="number" step="0.01" min="0" required value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="389.90" />
          </div>
          <div>
            <label className="label">Comissão (%)</label>
            <input className="field" type="number" step="0.1" min="0" max="100" required value={form.commission_pct} onChange={(e) => set('commission_pct', e.target.value)} placeholder="8.5" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">URL do produto no fornecedor</label>
            <input className="field" type="url" value={form.url} onChange={(e) => set('url', e.target.value)} placeholder="https://www.mercadolivre.com.br/..." />
          </div>
          <div className="sm:col-span-2">
            <label className="label">URL da imagem</label>
            <input className="field" type="text" value={form.image_url} onChange={(e) => set('image_url', e.target.value)} placeholder="https://... ou /assets/air-fryer.jpg" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Descrição</label>
            <textarea className="field" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
            <input type="checkbox" checked={form.validated} onChange={(e) => set('validated', e.target.checked)} className="size-4" />
            Marcar como produto validado
          </label>
          {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Salvar'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function SaveToStoreModal({ product, stores, onClose, onSaved }: { product: Product; stores: StoreLite[]; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [storeId, setStoreId] = useState(stores[0]?.id ?? 0)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!storeId) return
    setBusy(true)
    try {
      await post(`/api/stores/${storeId}/products`, { productId: product.id })
      show('Produto guardado na loja.', 'success')
      onSaved(); onClose()
    } catch (err) { show(errorMessage(err), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-extrabold">Guardar em Meus produtos</h2>
        <p className="mt-1 text-sm text-muted-foreground">Escolha em qual loja esse produto aparecerá.</p>
        {stores.length ? (
          <>
            <select className="field mt-5" value={storeId} onChange={(e) => setStoreId(Number(e.target.value))}>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" onClick={onClose}>Cancelar</button>
              <button className="btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : 'Guardar'}</button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 rounded-2xl bg-brand-soft p-4 text-sm">Crie uma loja antes de guardar produtos.</p>
            <Link to="/app/lojas" className="btn-primary mt-4 w-full" onClick={onClose}>Criar loja</Link>
          </>
        )}
      </div>
    </div>
  )
}

export function CatalogPage({ mine = false }: { mine?: boolean }) {
  const { show } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [stores, setStores] = useState<StoreLite[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [marketplace, setMarketplace] = useState('')
  const [minCommission, setMinCommission] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [editing, setEditing] = useState<Product | undefined>()
  const [creating, setCreating] = useState(false)
  const [savingProduct, setSavingProduct] = useState<Product | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (category) params.set('category', category)
    if (marketplace) params.set('marketplace', marketplace)
    if (minCommission) params.set('minCommission', minCommission)
    if (maxPrice) params.set('maxPrice', maxPrice)
    if (mine) params.set('mine', '1')
    Promise.all([
      get<{ products: Product[] }>(`/api/products?${params}`),
      get<{ stores: StoreLite[] }>('/api/stores'),
    ])
      .then(([p, s]) => { setProducts(p.products); setStores(s.stores) })
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [q, category, marketplace, minCommission, maxPrice, mine, show])

  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t) }, [load])

  const remove = async (p: Product) => {
    if (!confirm(`Excluir "${p.title}"?`)) return
    try { await del(`/api/products/${p.id}`); show('Produto excluído.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <>
      <PageHeader
        title={mine ? 'Meus produtos' : 'Catálogo de produtos'}
        subtitle={mine ? 'Produtos guardados nas suas lojas.' : 'Itens validados com filtros por categoria, preço e comissão.'}
        action={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" />Cadastrar produto</button>}
      />

      <div className="card-panel mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input className="field pl-10" placeholder="Buscar produto..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Todas categorias</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="field" value={marketplace} onChange={(e) => setMarketplace(e.target.value)}>
          <option value="">Mercado Livre + Shopee</option>
          <option value="ML">Mercado Livre</option>
          <option value="SHOPEE">Shopee</option>
        </select>
        <div className="flex gap-2">
          <input className="field" type="number" min="0" placeholder="Comissão %" value={minCommission} onChange={(e) => setMinCommission(e.target.value)} />
          <input className="field" type="number" min="0" placeholder="Preço máx." value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
        </div>
      </div>

      {loading ? <div className="flex justify-center py-16"><Spinner className="size-8" /></div> : products.length === 0 ? (
        <EmptyState title="Nenhum produto encontrado" body="Ajuste os filtros ou cadastre um produto próprio para começar." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <div key={p.id} className="flex flex-col rounded-3xl border bg-card p-3">
              <Link to={`/app/produtos/${p.id}`} className="relative block">
                <img src={p.image_url || '/assets/air-fryer.jpg'} alt={p.title} className="aspect-[4/3] w-full rounded-2xl bg-muted object-cover" />
                <span className={`badge absolute left-2 top-2 bg-card ${p.marketplace === 'ML' ? 'text-ml' : 'text-shopee'}`}>
                  {p.marketplace === 'ML' ? 'Mercado Livre' : 'Shopee'}
                </span>
                {p.validated && <span className="badge absolute right-2 top-2 bg-brand text-foreground">Validado</span>}
              </Link>
              <div className="flex flex-1 flex-col p-2">
                <Link to={`/app/produtos/${p.id}`} className="font-extrabold leading-snug hover:underline">{p.title}</Link>
                <p className="mt-1 text-xs text-muted-foreground">{p.category}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xl font-extrabold">{formatBRL(p.price_cents)}</span>
                  <span className="badge bg-brand-soft text-brand-ink">{p.commission_pct}% comissão</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 pt-1">
                  <button
                    className={`flex-1 rounded-full px-3 py-1.5 text-xs font-bold ${p.saved ? 'bg-live/15' : 'bg-brand'} hover:opacity-90`}
                    onClick={() => setSavingProduct(p)}
                  >
                    {p.saved ? <><BookmarkCheck className="mr-1 inline size-3.5" />Guardado</> : <><Bookmark className="mr-1 inline size-3.5" />Guardar</>}
                  </button>
                  {p.user_id && (
                    <>
                      <button className="rounded-full border p-1.5 hover:bg-muted" onClick={() => setEditing(p)} aria-label="Editar"><Pencil className="size-3.5" /></button>
                      <button className="rounded-full border p-1.5 text-destructive hover:bg-destructive/10" onClick={() => remove(p)} aria-label="Excluir"><Trash2 className="size-3.5" /></button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {(creating || editing) && <ProductForm product={editing} onClose={() => { setCreating(false); setEditing(undefined) }} onSaved={load} />}
      {savingProduct && <SaveToStoreModal product={savingProduct} stores={stores} onClose={() => setSavingProduct(null)} onSaved={load} />}
    </>
  )
}

export function ProductDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { show } = useToast()
  const [data, setData] = useState<{ product: Product; affiliateUrl: string; hasAffiliateTag: boolean } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [stores, setStores] = useState<StoreLite[]>([])

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([get<{ product: Product; affiliateUrl: string; hasAffiliateTag: boolean }>(`/api/products/${id}`), get<{ stores: StoreLite[] }>('/api/stores')])
      .then(([d, s]) => { setData(d); setStores(s.stores) })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(load, [load])
  if (loading) return <div className="flex justify-center py-20"><Spinner className="size-8" /></div>
  if (error || !data) return <EmptyState title="Produto não encontrado" body={error} action={<Link to="/app/produtos" className="btn-primary">Voltar ao catálogo</Link>} />

  const p = data.product
  const remove = async () => {
    if (!confirm(`Excluir "${p.title}"?`)) return
    try { await del(`/api/products/${p.id}`); show('Produto excluído.', 'success'); navigate('/app/produtos') }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <>
      <Link to="/app/produtos" className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Voltar ao catálogo</Link>
      <div className="grid gap-8 md:grid-cols-2">
        <img src={p.image_url || '/assets/air-fryer.jpg'} alt={p.title} className="aspect-square w-full rounded-3xl bg-muted object-cover" />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${p.marketplace === 'ML' ? 'text-ml' : 'text-shopee'}`}>{p.marketplace === 'ML' ? 'Mercado Livre' : 'Shopee'}</span>
            <span className="badge bg-muted">{p.category}</span>
            {p.validated && <span className="badge bg-brand">Validado</span>}
          </div>
          <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.04em]">{p.title}</h1>
          <p className="mt-3 text-muted-foreground">{p.description || 'Sem descrição cadastrada.'}</p>
          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Preço</p><p className="mt-1 text-xl font-extrabold">{formatBRL(p.price_cents)}</p></div>
            <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Comissão</p><p className="mt-1 text-xl font-extrabold">{p.commission_pct}%</p></div>
            <div className="rounded-2xl border p-4"><p className="text-xs text-muted-foreground">Avaliação</p><p className="mt-1 text-xl font-extrabold">{p.rating || '—'}</p></div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <a href={data.affiliateUrl || p.url || '#'} target="_blank" rel="noopener noreferrer" className="btn-primary">
              {data.hasAffiliateTag ? 'Abrir com minha tag' : 'Ver no fornecedor'} <ExternalLink className="size-4" />
            </a>
            {stores.length > 0 && <SaveToStoreModalTrigger product={p} stores={stores} onSaved={load} />}
            {p.user_id && <button className="btn-ghost" onClick={() => setEditing(true)}><Pencil className="size-4" />Editar</button>}
            {p.user_id && <button className="btn-danger" onClick={remove}><Trash2 className="size-4" />Excluir</button>}
          </div>
          {!data.hasAffiliateTag && (
            <p className="mt-4 rounded-2xl bg-brand-soft p-4 text-xs">
              Configure sua tag de afiliado em <Link to="/app/integracoes" className="font-bold underline">Integrações</Link> para que os links saiam com a sua identificação.
            </p>
          )}
        </div>
      </div>
      {editing && <ProductForm product={p} onClose={() => setEditing(false)} onSaved={load} />}
    </>
  )
}

function SaveToStoreModalTrigger({ product, stores, onSaved }: { product: Product; stores: StoreLite[]; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="btn-brand" onClick={() => setOpen(true)}><Bookmark className="size-4" />Guardar em uma loja</button>
      {open && <SaveToStoreModal product={product} stores={stores} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </>
  )
}

export { api }
