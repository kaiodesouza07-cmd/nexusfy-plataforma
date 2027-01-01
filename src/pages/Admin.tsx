import React, { useCallback, useEffect, useState } from 'react'
import { Link2, PackagePlus, Shield, Store, Users } from 'lucide-react'
import { get, patch, post, errorMessage } from '../api'
import { useAuth, useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'
import { CATEGORIES, formatBRL } from '../../shared/constants'

interface Overview {
  users: number; stores: number; storesLive: number; products: number; clicks: number
  orders: number; salesCents: number; subscriptionsActive: number
}
interface AdminUser { id: number; name: string; email: string; role: string; phone: string; created_at: string }
interface AuditLog { id: number; user_name: string | null; user_email: string | null; action: string; entity: string; entity_id: string; created_at: string }
interface AdminStore { id: number; name: string; slug: string; status: string; owner_name: string; owner_email: string; product_count: number }
interface LinkedStore { id: number; name: string; slug: string; status: string; affiliate_tag_ml: string; affiliate_tag_shopee: string; product_count: number }
interface MlLinkedUser { user_id: number; user_name: string; user_email: string; ml_status: string; ml_affiliate_tag: string; ml_updated_at: string; stores: LinkedStore[] }
interface AdminProduct { id: number; title: string; marketplace: 'ML' | 'SHOPEE'; category: string; price_cents: number; commission_pct: number; url: string; image_url: string; validated: number | boolean; store_count: number }

type Tab = 'visao' | 'usuarios' | 'lojas' | 'produtos' | 'auditoria'

export function AdminPage() {
  const { user } = useAuth()
  const { show } = useToast()
  const [tab, setTab] = useState<Tab>('visao')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [stores, setStores] = useState<AdminStore[]>([])
  const [mlLinked, setMlLinked] = useState<MlLinkedUser[]>([])
  const [adminProducts, setAdminProducts] = useState<AdminProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // form produto (admin)
  const [pTitle, setPTitle] = useState('')
  const [pMarketplace, setPMarketplace] = useState<'ML' | 'SHOPEE'>('ML')
  const [pCategory, setPCategory] = useState('Casa e Cozinha')
  const [pPrice, setPPrice] = useState('')
  const [pCommission, setPCommission] = useState('')
  const [pUrl, setPUrl] = useState('')
  const [pImage, setPImage] = useState('')
  const [pDescription, setPDescription] = useState('')
  const [savingProduct, setSavingProduct] = useState(false)
  const [importUrl, setImportUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState('')

  // publicar produto em loja de usuário
  const [publishProductId, setPublishProductId] = useState<number>(0)
  const [publishStoreId, setPublishStoreId] = useState<number>(0)
  const [publishing, setPublishing] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      get<Overview>('/api/admin/overview'),
      get<{ users: AdminUser[] }>('/api/admin/users'),
      get<{ logs: AuditLog[] }>('/api/admin/audit'),
      get<{ stores: AdminStore[] }>('/api/admin/stores'),
      get<{ users: MlLinkedUser[] }>('/api/admin/ml-linked'),
      get<{ products: AdminProduct[] }>('/api/admin/products'),
    ])
      .then(([o, u, a, s, ml, p]) => {
        setOverview(o); setUsers(u.users); setLogs(a.logs); setStores(s.stores)
        setMlLinked(ml.users); setAdminProducts(p.products)
        if (!publishProductId && p.products[0]) setPublishProductId(p.products[0].id)
        const firstStore = ml.users.flatMap(x => x.stores)[0]
        if (!publishStoreId && firstStore) setPublishStoreId(firstStore.id)
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (user?.role === 'admin') load()
  }, [load, user?.role])

  if (user?.role !== 'admin') {
    return <EmptyState title="Acesso restrito" body="Esta área é exclusiva de contas administradoras." />
  }
  if (loading) return <div className="flex justify-center py-20"><Spinner className="size-8" /></div>
  if (error || !overview) return <EmptyState title="Erro ao carregar o painel" body={error || ''} />

  const changeRole = async (target: AdminUser) => {
    const next = target.role === 'admin' ? 'user' : 'admin'
    if (!confirm(`Alterar o acesso de ${target.name} para ${next}?`)) return
    try { await patch(`/api/admin/users/${target.id}/role`, { role: next }); show('Acesso atualizado.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  const cards = [
    ['Usuários', overview.users], ['Lojas (no ar)', `${overview.storesLive} / ${overview.stores}`],
    ['Produtos', overview.products], ['Cliques', overview.clicks],
    ['Pedidos', overview.orders], ['Vendas', formatBRL(overview.salesCents)],
    ['Assinaturas ativas', overview.subscriptionsActive],
  ]

  const importFromMl = async () => {
    if (!importUrl.trim()) return show('Cole o link do anúncio do Mercado Livre.', 'error')
    setImporting(true); setImportMsg('')
    try {
      const r = await post<{ product: any; note?: string }>('/api/products/import-ml', { url: importUrl.trim() })
      const p = r.product
      setPTitle(p.title || '')
      setPMarketplace((p.marketplace as 'ML' | 'SHOPEE') || 'ML')
      setPCategory(p.category || 'Outros')
      setPPrice(p.price_cents ? (p.price_cents / 100).toFixed(2) : '')
      setPUrl(p.url || '')
      setPImage(p.image_url || '')
      setPDescription(p.description || '')
      setImportMsg(r.note || 'Dados importados. Revise e salve.')
    } catch (e) { show(errorMessage(e), 'error') } finally { setImporting(false) }
  }

  const createAdminProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProduct(true)
    try {
      await post('/api/admin/products', {
        title: pTitle,
        marketplace: pMarketplace,
        category: pCategory,
        price_cents: Math.round(Number(pPrice.replace(',', '.')) * 100),
        commission_pct: Number(pCommission.replace(',', '.') || 0),
        url: pUrl,
        image_url: pImage,
        description: pDescription,
        validated: true,
      })
      show('Produto cadastrado no catálogo.', 'success')
      setPTitle(''); setPPrice(''); setPCommission(''); setPUrl(''); setPImage(''); setPDescription('')
      load()
    } catch (e) { show(errorMessage(e), 'error') } finally { setSavingProduct(false) }
  }

  const publishToStore = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!publishProductId || !publishStoreId) return show('Selecione um produto e uma loja.', 'error')
    setPublishing(true)
    try {
      await post(`/api/admin/stores/${publishStoreId}/products`, { productId: publishProductId })
      show('Produto publicado na loja do usuário. O link de afiliado usado será o da loja/conta dele.', 'success')
      load()
    } catch (e) { show(errorMessage(e), 'error') } finally { setPublishing(false) }
  }

  const tabs: Array<[Tab, string]> = [['visao', 'Visão geral'], ['usuarios', 'Usuários'], ['lojas', 'Lojas'], ['produtos', 'Produtos / ML vinculado'], ['auditoria', 'Auditoria']]

  return (
    <>
      <PageHeader title="Painel administrativo" subtitle="Indicadores, contas e publicação de produtos para usuários com ML vinculado." action={<span className="badge bg-brand"><Shield className="size-3.5" />Admin</span>} />
      <div className="mb-6 flex gap-2 overflow-x-auto">
        {tabs.map(([key, label]) => (
          <button key={key} className={tab === key ? 'btn-primary shrink-0' : 'btn-ghost shrink-0'} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'visao' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map(([label, value]) => (
            <div key={String(label)} className="card-panel">
              <p className="text-xs font-bold uppercase text-muted-foreground">{label}</p>
              <p className="mt-2 text-3xl font-extrabold">{value}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'usuarios' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Criado em</th><th className="text-right">Ação</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td className="font-bold">{u.name}</td>
                  <td>{u.email}</td>
                  <td><span className={`badge ${u.role === 'admin' ? 'bg-brand' : 'bg-muted'}`}><Users className="size-3" />{u.role}</span></td>
                  <td className="text-xs text-muted-foreground">{u.created_at}</td>
                  <td className="text-right"><button className="btn-ghost text-xs" onClick={() => changeRole(u)}>Alterar perfil</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'lojas' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>Loja</th><th>Responsável</th><th>Produtos</th><th>Status</th></tr></thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s.id}>
                  <td>{s.id}</td>
                  <td className="font-bold">{s.name}<p className="text-xs text-muted-foreground">/l/{s.slug}</p></td>
                  <td>{s.owner_name}<p className="text-xs text-muted-foreground">{s.owner_email}</p></td>
                  <td>{s.product_count}</td>
                  <td><span className={`badge ${s.status === 'live' ? 'bg-live/15' : 'bg-muted'}`}>{s.status === 'live' ? 'No ar' : 'Rascunho'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'produtos' && (
        <div className="space-y-6">
          <div className="card-panel">
            <div className="flex items-center gap-2">
              <PackagePlus className="size-5 text-brand" />
              <h2 className="text-lg font-extrabold">Cadastrar produto no catálogo (admin)</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">O produto fica disponível no catálogo. Ao publicar na loja de um usuário, o link de divulgação usa a <b>tag de afiliado da loja/usuário</b> (não a do admin).</p>

            <div className="mt-4 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4">
              <label className="label">Importar do Mercado Livre (cole o link do anúncio)</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input className="field" value={importUrl} onChange={e => setImportUrl(e.target.value)} placeholder="https://www.mercadolivre.com.br/..." />
                <button type="button" className="btn-primary shrink-0" onClick={importFromMl} disabled={importing}>{importing ? 'Importando...' : 'Importar anúncio'}</button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Puxa título, preço, imagem, categoria e link do anúncio público. Você revisa antes de salvar.</p>
              {importMsg && <p className="mt-2 text-xs font-semibold text-green-700">{importMsg}</p>}
            </div>

            <form onSubmit={createAdminProduct} className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="label">Título</label>
                <input className="field" value={pTitle} onChange={e => setPTitle(e.target.value)} required minLength={2} placeholder="Ex.: Fone Bluetooth XYZ" />
              </div>
              <div>
                <label className="label">Marketplace</label>
                <select className="field" value={pMarketplace} onChange={e => setPMarketplace(e.target.value as 'ML' | 'SHOPEE')}>
                  <option value="ML">Mercado Livre</option>
                  <option value="SHOPEE">Shopee</option>
                </select>
              </div>
              <div>
                <label className="label">Categoria</label>
                <select className="field" value={pCategory} onChange={e => setPCategory(e.target.value)}>
                  {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Preço (R$)</label>
                <input className="field" type="number" step="0.01" min="0" required value={pPrice} onChange={e => setPPrice(e.target.value)} />
              </div>
              <div>
                <label className="label">Comissão (%)</label>
                <input className="field" type="number" step="0.1" min="0" max="100" value={pCommission} onChange={e => setPCommission(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <label className="label">URL do produto (origem)</label>
                <input className="field" value={pUrl} onChange={e => setPUrl(e.target.value)} placeholder="https://..." />
              </div>
              <div className="md:col-span-2">
                <label className="label">URL da imagem</label>
                <input className="field" value={pImage} onChange={e => setPImage(e.target.value)} placeholder="https://... ou /assets/..." />
              </div>
              <div className="md:col-span-2">
                <label className="label">Descrição</label>
                <textarea className="field" rows={2} value={pDescription} onChange={e => setPDescription(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <button className="btn-primary" type="submit" disabled={savingProduct}>{savingProduct ? 'Salvando...' : 'Cadastrar produto'}</button>
              </div>
            </form>
          </div>

          <div className="card-panel">
            <div className="flex items-center gap-2">
              <Store className="size-5 text-brand" />
              <h2 className="text-lg font-extrabold">Publicar produto na loja de usuário (ML vinculado)</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Selecione um produto do catálogo e a loja do usuário. A vitrine usa a tag de afiliado configurada na <b>loja do usuário</b> (ou a da integração dele) ao gerar o link.</p>
            <form onSubmit={publishToStore} className="mt-4 grid gap-3 md:grid-cols-3">
              <div>
                <label className="label">Produto</label>
                <select className="field" value={publishProductId} onChange={e => setPublishProductId(Number(e.target.value))}>
                  <option value={0}>Selecione...</option>
                  {adminProducts.map(p => <option key={p.id} value={p.id}>#{p.id} · {p.marketplace} · {p.title}</option>)}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="label">Loja destino (usuário)</label>
                <select className="field" value={publishStoreId} onChange={e => setPublishStoreId(Number(e.target.value))}>
                  <option value={0}>Selecione...</option>
                  {mlLinked.flatMap(u => u.stores.map(s => (
                    <option key={s.id} value={s.id}>{u.user_name} ({u.user_email}) — {s.name} (/l/{s.slug}) {s.affiliate_tag_ml ? '· tag ML OK' : '· sem tag ML na loja'}</option>
                  )))}
                </select>
              </div>
              <div className="md:col-span-3">
                <button className="btn-primary" type="submit" disabled={publishing || !publishProductId || !publishStoreId}>{publishing ? 'Publicando...' : 'Publicar na loja do usuário'}</button>
              </div>
            </form>
            {mlLinked.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Nenhum usuário com Mercado Livre conectado no momento.</p>}
          </div>

          <div className="card-panel">
            <h2 className="text-lg font-extrabold">Usuários com Mercado Livre vinculado</h2>
            <div className="mt-3 space-y-3">
              {mlLinked.map(u => (
                <div key={u.user_id} className="rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold">{u.user_name} <span className="text-muted-foreground font-normal">({u.user_email})</span></p>
                      <p className="text-xs text-muted-foreground">ML: {u.ml_status} · tag ML: {u.ml_affiliate_tag || '(não informada)'} · atualizado: {u.ml_updated_at}</p>
                    </div>
                    <span className="badge bg-brand-soft text-brand"><Link2 className="size-3" />ML conectado</span>
                  </div>
                  <div className="mt-2 text-sm">
                    {u.stores.length === 0 ? <p className="text-muted-foreground">Sem lojas.</p> : (
                      <ul className="list-disc pl-5">
                        {u.stores.map(s => <li key={s.id}><b>{s.name}</b> <span className="text-muted-foreground">/l/{s.slug} · {s.status} · {s.product_count} produtos · tag ML loja: {s.affiliate_tag_ml || '(vazia)'}</span></li>)}
                      </ul>
                    )}
                  </div>
                </div>
              ))}
              {mlLinked.length === 0 && <p className="text-sm text-muted-foreground">Nenhum usuário com ML conectado.</p>}
            </div>
          </div>

          <div className="card-panel">
            <h2 className="text-lg font-extrabold">Produtos do catálogo (admin)</h2>
            <div className="table-wrap mt-3">
              <table className="table">
                <thead><tr><th>#</th><th>Produto</th><th>Mkt</th><th>Preço</th><th>Comissão</th><th>Em lojas</th></tr></thead>
                <tbody>
                  {adminProducts.map(p => (
                    <tr key={p.id}>
                      <td>{p.id}</td>
                      <td className="font-bold">{p.title}<p className="text-xs text-muted-foreground truncate max-w-[320px]">{p.url}</p></td>
                      <td><span className={`badge ${p.marketplace === 'ML' ? 'bg-yellow-100 text-yellow-800' : 'bg-orange-100 text-orange-800'}`}>{p.marketplace}</span></td>
                      <td>{formatBRL(p.price_cents)}</td>
                      <td>{p.commission_pct}%</td>
                      <td>{p.store_count}</td>
                    </tr>
                  ))}
                  {adminProducts.length === 0 && <tr><td colSpan={6} className="text-muted-foreground">Nenhum produto global cadastrado pelo admin.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'auditoria' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>Data</th><th>Usuário</th><th>Ação</th><th>Entidade</th><th>ID</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td>{l.id}</td>
                  <td className="text-xs text-muted-foreground">{l.created_at}</td>
                  <td>{l.user_name || 'Sistema'}</td>
                  <td className="font-semibold">{l.action}</td>
                  <td>{l.entity}</td>
                  <td>{l.entity_id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
