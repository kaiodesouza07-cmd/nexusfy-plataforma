import React, { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, Copy, ExternalLink, Globe, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { get, patch, post, del, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'
import { formatBRL } from '../../shared/constants'

interface StoreProduct {
  id: number; title: string; image_url: string; price_cents: number; commission_pct: number
  marketplace: string; url: string; affiliateUrl?: string; hasTag?: boolean
}
interface Store {
  id: number; name: string; slug: string; banner_title: string; theme: string
  logo_svg: string; banner_svg: string; status: 'draft' | 'live'
  affiliate_tag_ml: string; affiliate_tag_shopee: string
  product_count?: number; click_count?: number; products?: StoreProduct[]
}

export function StoresPage() {
  const { show } = useToast()
  const [stores, setStores] = useState<Store[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Store | null>(null)
  const [selected, setSelected] = useState<Store | null>(null)
  const [creating, setCreating] = useState(false)
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; localEngine: boolean }>({ configured: false, localEngine: true })

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([get<{ stores: Store[] }>('/api/stores'), get<{ configured: boolean; localEngine: boolean }>('/api/ai/status')])
      .then(([s, a]) => { setStores(s.stores); setAiStatus(a) })
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [show])

  useEffect(load, [load])

  const openStore = async (id: number) => {
    try { const d = await get<{ store: Store }>(`/api/stores/${id}`); setSelected(d.store) }
    catch (e) { show(errorMessage(e), 'error') }
  }

  const togglePublish = async (store: Store) => {
    const next = store.status === 'live' ? 'draft' : 'live'
    try {
      await post(`/api/stores/${store.id}/publish`, { status: next })
      show(next === 'live' ? 'Loja no ar!' : 'Loja retirada do ar.', 'success')
      load(); if (selected?.id === store.id) openStore(store.id)
    } catch (e) { show(errorMessage(e), 'error') }
  }

  const remove = async (store: Store) => {
    if (!confirm(`Excluir a loja "${store.name}"?`)) return
    try { await del(`/api/stores/${store.id}`); show('Loja excluída.', 'success'); setSelected(null); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  const copyLink = async (slug: string) => {
    try { await navigator.clipboard.writeText(`${location.origin}/l/${slug}`); show('Link copiado!', 'success') }
    catch { show('Não foi possível copiar automaticamente.', 'error') }
  }

  return (
    <>
      <PageHeader
        title="Minhas lojas"
        subtitle="Monte sua vitrine, escolha produtos e coloque no ar com um link próprio."
        action={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" />Nova loja</button>}
      />

      <div className="mb-6 rounded-2xl border bg-brand-soft p-4 text-xs text-brand-ink">
        Gerador de logo e banner: {aiStatus.configured
          ? 'provedor de IA externo configurado.'
          : 'renderizador local ativo (configure AI_API_URL e AI_API_KEY para conectar um provedor de IA externo).'}
      </div>

      {loading ? <div className="flex justify-center py-16"><Spinner className="size-8" /></div> : stores.length === 0 ? (
        <EmptyState title="Nenhuma loja criada ainda" body="Dê um nome à sua loja, escolha produtos validados e compartilhe seu link." action={<button className="btn-primary" onClick={() => setCreating(true)}>Criar primeira loja</button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {stores.map((store) => (
            <div key={store.id} className="flex flex-col rounded-3xl border bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                {store.logo_svg ? <div className="size-12 overflow-hidden rounded-2xl" dangerouslySetInnerHTML={{ __html: store.logo_svg }} /> : <div className="size-12 rounded-2xl bg-brand" />}
                <span className={`badge ${store.status === 'live' ? 'bg-live/15' : 'bg-muted text-muted-foreground'}`}>
                  <span className={`size-2 rounded-full ${store.status === 'live' ? 'bg-live' : 'bg-muted-foreground'}`} />
                  {store.status === 'live' ? 'No ar' : 'Rascunho'}
                </span>
              </div>
              <h3 className="mt-3 text-xl font-extrabold">{store.name}</h3>
              <p className="text-xs text-muted-foreground">/l/{store.slug}</p>
              <div className="mt-3 flex gap-3 text-xs text-muted-foreground">
                <span>{store.product_count ?? 0} produtos</span>
                <span>{store.click_count ?? 0} cliques</span>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="btn-ghost flex-1" onClick={() => openStore(store.id)}>Abrir editor</button>
                <button className="rounded-full border p-2 hover:bg-muted" onClick={() => copyLink(store.slug)} title="Copiar link"><Copy className="size-4" /></button>
                <button className="rounded-full border p-2 hover:bg-muted" onClick={() => togglePublish(store)} title={store.status === 'live' ? 'Retirar do ar' : 'Colocar no ar'}><Globe className="size-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(creating || editing) && (
        <StoreForm store={editing ?? undefined} onClose={() => { setCreating(false); setEditing(null) }} onSaved={(id) => { load(); setCreating(false); setEditing(null); void openStore(id) }} />
      )}
      {selected && (
        <StoreEditor store={selected} onClose={() => setSelected(null)} onRefresh={() => { load(); void openStore(selected.id) }} />
      )}
    </>
  )
}

function StoreForm({ store, onClose, onSaved }: { store?: Store; onClose: () => void; onSaved: (id: number) => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    name: store?.name ?? '',
    banner_title: store?.banner_title ?? 'Achados para sua casa',
    theme: store?.theme ?? 'brand',
    affiliate_tag_ml: store?.affiliate_tag_ml ?? '',
    affiliate_tag_shopee: store?.affiliate_tag_shopee ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const res = store
        ? await patch<{ store: Store }>(`/api/stores/${store.id}`, form)
        : await post<{ store: Store }>('/api/stores', form)
      show(store ? 'Loja atualizada.' : 'Loja criada!', 'success')
      onSaved(res.store.id)
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="my-6 w-full max-w-lg rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">{store ? 'Editar loja' : 'Nova loja'}</h2>
          <button onClick={onClose} className="rounded-full p-1 hover:bg-muted" aria-label="Fechar"><X /></button>
        </div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div><label className="label">Nome da loja</label><input className="field" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Casa Esperta" /></div>
          <div><label className="label">Título do banner</label><input className="field" value={form.banner_title} onChange={(e) => setForm({ ...form, banner_title: e.target.value })} placeholder="Achados para sua casa" /></div>
          <div><label className="label">Tema</label>
            <select className="field" value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })}>
              <option value="brand">Amarelo-lima (padrão)</option><option value="soft">Suave</option><option value="dark">Grafite</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Tag Mercado Livre</label><input className="field" value={form.affiliate_tag_ml} onChange={(e) => setForm({ ...form, affiliate_tag_ml: e.target.value })} placeholder="usuario:matt_tool" /></div>
            <div><label className="label">Affiliate ID Shopee</label><input className="field" value={form.affiliate_tag_shopee} onChange={(e) => setForm({ ...form, affiliate_tag_shopee: e.target.value })} placeholder="123456789" /></div>
          </div>
          {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Salvar'}</button></div>
        </form>
      </div>
    </div>
  )
}

function StoreEditor({ store, onClose, onRefresh }: { store: Store; onClose: () => void; onRefresh: () => void }) {
  const { show } = useToast()
  const [products, setProducts] = useState<StoreProduct[]>(store.products ?? [])
  const [catalog, setCatalog] = useState<StoreProduct[]>([])
  const [busyAi, setBusyAi] = useState<'logo' | 'banner' | null>(null)
  const [prompt, setPrompt] = useState('')
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    get<{ products: StoreProduct[] }>('/api/products').then((d) => setCatalog(d.products)).catch(() => {})
  }, [])

  const generate = async (kind: 'logo' | 'banner') => {
    setBusyAi(kind); setNote('')
    try {
      const r = await post<{ svg: string; engine: string; note: string }>(`/api/stores/${store.id}/ai`, { kind, prompt })
      setNote(r.note)
      show(kind === 'logo' ? 'Logo gerado.' : 'Banner gerado.', 'success')
      onRefresh()
    } catch (e) { show(errorMessage(e), 'error') } finally { setBusyAi(null) }
  }

  const addProduct = async (productId: number) => {
    try { await post(`/api/stores/${store.id}/products`, { productId }); show('Produto adicionado.', 'success'); onRefresh() }
    catch (e) { show(errorMessage(e), 'error') }
  }
  const removeProduct = async (productId: number) => {
    try { await del(`/api/stores/${store.id}/products/${productId}`); show('Produto removido.', 'success'); onRefresh() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="my-6 max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-4">
          <div><h2 className="text-2xl font-extrabold">{store.name}</h2><p className="text-xs text-muted-foreground">/l/{store.slug}</p></div>
          <button onClick={onClose} className="rounded-full p-1 hover:bg-muted" aria-label="Fechar"><X /></button>
        </div>

        <div className="mt-5 rounded-2xl bg-brand p-5">
          <div className="flex flex-wrap items-center gap-4">
            {store.logo_svg && <div className="size-16 overflow-hidden rounded-2xl bg-card" dangerouslySetInnerHTML={{ __html: store.logo_svg }} />}
            <div className="flex-1">
              <p className="text-xl font-extrabold">{store.banner_title}</p>
              <p className="text-xs font-medium text-brand-ink">Prévia da vitrine · {store.status === 'live' ? 'No ar' : 'Rascunho'}</p>
            </div>
            <Link to={`/l/${store.slug}`} target="_blank" className="btn-primary"><ExternalLink className="size-4" />Abrir loja</Link>
          </div>
          {store.banner_svg && <div className="mt-4 overflow-hidden rounded-2xl" dangerouslySetInnerHTML={{ __html: store.banner_svg }} />}
        </div>

        <div className="mt-6 rounded-2xl border p-4">
          <div className="flex items-center gap-2"><Sparkles className="size-4" /><h3 className="font-extrabold">Logo e banner</h3></div>
          <input className="field mt-3" placeholder="Estilo opcional (ex.: minimalista, cores quentes)" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-ghost" disabled={!!busyAi} onClick={() => generate('logo')}>{busyAi === 'logo' ? <Spinner /> : <Sparkles className="size-4" />}Gerar logo</button>
            <button className="btn-ghost" disabled={!!busyAi} onClick={() => generate('banner')}>{busyAi === 'banner' ? <Spinner /> : <Sparkles className="size-4" />}Gerar banner</button>
            <button className="btn-ghost ml-auto" onClick={() => setEditing(true)}>Editar dados da loja</button>
          </div>
          {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
        </div>

        <div className="mt-6">
          <h3 className="text-lg font-extrabold">Produtos da loja ({products.length})</h3>
          {products.length ? (
            <div className="mt-3 space-y-2">
              {products.map((p) => (
                <div key={p.id} className="flex items-center gap-3 rounded-2xl border p-2">
                  <img src={p.image_url || '/assets/air-fryer.jpg'} alt="" className="size-12 rounded-xl object-cover" />
                  <div className="flex-1"><p className="text-sm font-bold">{p.title}</p><p className="text-xs text-muted-foreground">{formatBRL(p.price_cents)} · {p.commission_pct}%</p></div>
                  <button className="rounded-full p-2 text-destructive hover:bg-destructive/10" onClick={() => removeProduct(p.id)} aria-label="Remover"><Trash2 className="size-4" /></button>
                </div>
              ))}
            </div>
          ) : <p className="mt-2 text-sm text-muted-foreground">Adicione produtos do catálogo abaixo.</p>}
        </div>

        <div className="mt-6">
          <h3 className="text-lg font-extrabold">Adicionar do catálogo</h3>
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
            {catalog.filter((c) => !products.some((p) => p.id === c.id)).map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-2xl border p-2">
                <img src={c.image_url || '/assets/air-fryer.jpg'} alt="" className="size-10 rounded-lg object-cover" />
                <div className="flex-1"><p className="text-sm font-semibold">{c.title}</p><p className="text-xs text-muted-foreground">{formatBRL(c.price_cents)}</p></div>
                <button className="rounded-full bg-brand p-2 hover:opacity-90" onClick={() => addProduct(c.id)} aria-label="Adicionar"><Plus className="size-4" /></button>
              </div>
            ))}
            {catalog.every((c) => products.some((p) => p.id === c.id)) && <p className="text-sm text-muted-foreground">Todos os produtos disponíveis já estão na loja.</p>}
          </div>
        </div>
      </div>
      {editing && <StoreForm store={store} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onRefresh() }} />}
    </div>
  )
}

export function PublicStorePage() {
  const { slug } = useParams()
  const [data, setData] = useState<{ store: Store; products: StoreProduct[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { show } = useToast()

  useEffect(() => {
    get<{ store: Store; products: StoreProduct[] }>(`/api/public/stores/${slug}`)
      .then(setData).catch((e) => setError(errorMessage(e))).finally(() => setLoading(false))
  }, [slug])

  const buy = async (p: StoreProduct) => {
    try {
      const r = await post<{ url: string; hasTag: boolean }>(`/api/public/stores/${slug}/click`, { productId: p.id })
      if (r.url) window.open(r.url, '_blank', 'noopener,noreferrer')
      else show('Este produto ainda não tem link de fornecedor configurado.', 'error')
    } catch (e) { show(errorMessage(e), 'error') }
  }

  if (loading) return <div className="flex min-h-screen justify-center py-24"><Spinner className="size-8" /></div>
  if (error || !data) return <div className="mx-auto max-w-lg px-4 py-24 text-center"><h1 className="text-2xl font-extrabold">Loja indisponível</h1><p className="mt-2 text-muted-foreground">{error}</p><Link to="/" className="btn-primary mt-6">Voltar ao início</Link></div>

  const { store, products } = data
  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-4xl rounded-[2rem] bg-brand p-6 md:p-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {store.logo_svg && <div className="size-12 overflow-hidden rounded-2xl bg-card" dangerouslySetInnerHTML={{ __html: store.logo_svg }} />}
            <span className="text-xl font-extrabold">{store.name}</span>
          </div>
          <span className="flex items-center gap-1.5 rounded-full bg-live/15 px-2.5 py-1 text-xs font-semibold"><span className="size-2 rounded-full bg-live" />No ar</span>
        </div>
        <div className="mt-5 rounded-2xl bg-brand-soft p-5 text-lg font-bold">{store.banner_title}</div>
      </div>

      <div className="mx-auto mt-6 max-w-4xl">
        {products.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {products.map((p) => (
              <div key={p.id} className="rounded-2xl border bg-card p-3">
                <img src={p.image_url || '/assets/air-fryer.jpg'} alt={p.title} className="aspect-square w-full rounded-xl bg-muted object-cover" />
                <p className="mt-2 text-sm font-semibold">{p.title}</p>
                <p className="text-xs font-bold">{formatBRL(p.price_cents)}</p>
                <button className="mt-2 w-full rounded-full bg-brand py-1.5 text-xs font-bold hover:opacity-90" onClick={() => buy(p)}>
                  <Check className="mr-1 inline size-3" />Comprar
                </button>
              </div>
            ))}
          </div>
        ) : <p className="text-center text-muted-foreground">Esta loja ainda não possui produtos.</p>}
        <p className="mt-10 text-center text-xs text-muted-foreground">Loja criada com <Link to="/" className="font-bold text-foreground"><span className="text-brand">≡N</span>exus<span className="text-brand">fy</span></Link></p>
      </div>
    </div>
  )
}
