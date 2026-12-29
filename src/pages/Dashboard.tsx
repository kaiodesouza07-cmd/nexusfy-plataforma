import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Boxes, MousePointerClick, Store, TrendingUp, ArrowUpRight } from 'lucide-react'
import { get, errorMessage } from '../api'
import { useAuth, useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'
import { formatBRL } from '../../shared/constants'

interface DashboardData {
  summary: {
    stores: number; storesLive: number; productsSaved: number; clicksTotal: number
    ordersCount: number; salesTotalCents: number; commissionTotalCents: number; unreadNotifications: number
  }
  stores: Array<{ id: number; name: string; slug: string; status: string }>
  clicksByDay: Array<{ day: string; clicks: number }>
  clicksByMarketplace: Array<{ marketplace: string; clicks: number }>
  recentClicks: Array<{ id: number; marketplace: string; created_at: string; product_title: string | null; store_name: string | null }>
  recentOrders: Array<{ id: number; customer_name: string; status: string; total_cents: number; created_at: string }>
  subscription: { plan_slug: string; plan_name: string; stores_limit: number; status: string; checkout_url: string }
  integrations: Array<{ provider: string; status: string; affiliate_tag: string }>
}

export function Dashboard() {
  const { user } = useAuth()
  const { show } = useToast()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    get<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="flex justify-center py-20"><Spinner className="size-8" /></div>
  if (error || !data) return <EmptyState title="Não foi possível carregar o painel" body={error || 'Tente recarregar a página.'} action={<button className="btn-primary" onClick={() => location.reload()}>Tentar novamente</button>} />

  const maxClick = Math.max(1, ...data.clicksByDay.map((d) => d.clicks))
  const s = data.summary
  const cards = [
    { label: 'Lojas no ar', value: `${s.storesLive} / ${s.stores}`, icon: Store, to: '/app/lojas', hint: `Limite do plano: ${data.subscription.stores_limit}` },
    { label: 'Cliques registrados', value: String(s.clicksTotal), icon: MousePointerClick, to: '/app/vendas', hint: 'Nos links das suas lojas' },
    { label: 'Produtos guardados', value: String(s.productsSaved), icon: Boxes, to: '/app/meus-produtos', hint: 'Em Meus produtos' },
    { label: 'Vendas registradas', value: formatBRL(s.salesTotalCents), icon: TrendingUp, to: '/app/vendas', hint: `${s.ordersCount} pedidos` },
  ]

  return (
    <>
      <PageHeader
        title={`Olá, ${user?.name.split(' ')[0]}`}
        subtitle="Acompanhe suas lojas, cliques e resultados num só painel."
        action={<Link to="/app/lojas" className="btn-primary">Criar loja <ArrowUpRight className="size-4" /></Link>}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, to, hint }) => (
          <Link key={label} to={to} className="card-panel transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
              <span className="flex size-9 items-center justify-center rounded-full bg-brand-soft"><Icon className="size-4" /></span>
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="card-panel">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-extrabold">Cliques por dia</h2>
              <p className="text-sm text-muted-foreground">Registro real dos cliques nos links das suas lojas</p>
            </div>
            {s.unreadNotifications > 0 && (
              <Link to="/app/notificacoes" className="badge bg-brand-soft text-brand-ink">
                <Bell className="size-3.5" /> {s.unreadNotifications} novas
              </Link>
            )}
          </div>
          {data.clicksByDay.length ? (
            <div className="mt-8 flex h-48 items-end gap-2">
              {data.clicksByDay.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-2" title={`${d.day}: ${d.clicks} cliques`}>
                  <span className="text-[10px] font-bold text-muted-foreground">{d.clicks}</span>
                  <div className="w-full rounded-t-lg bg-brand transition-all" style={{ height: `${Math.max(8, (d.clicks / maxClick) * 150)}px` }} />
                  <span className="text-[10px] text-muted-foreground">{d.day.slice(5)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Ainda não há cliques registrados. Publique uma loja e compartilhe o link para começar.
            </div>
          )}
        </div>

        <div className="card-panel">
          <h2 className="text-xl font-extrabold">Seu plano</h2>
          <p className="mt-1 text-sm text-muted-foreground">Limites e status da assinatura</p>
          <div className="mt-5 rounded-2xl bg-brand p-5">
            <p className="text-xs font-bold uppercase tracking-widest text-brand-ink">{data.subscription.plan_name}</p>
            <p className="mt-2 text-3xl font-extrabold">{data.subscription.stores_limit} lojas</p>
            <p className="mt-1 text-xs font-semibold">Status: {data.subscription.status === 'active' ? 'Ativo' : data.subscription.status === 'pending' ? 'Aguardando pagamento' : 'Plano padrão (Mensal)'}</p>
          </div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Mercado Livre</span><span className="font-bold">{data.integrations.find((i) => i.provider === 'mercado_livre')?.affiliate_tag ? 'Tag configurada' : 'Sem tag'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Shopee</span><span className="font-bold">{data.integrations.find((i) => i.provider === 'shopee')?.affiliate_tag ? 'Tag configurada' : 'Sem tag'}</span></div>
          </div>
          <Link to="/app/integracoes" className="btn-outline mt-5 w-full">Configurar integrações</Link>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card-panel">
          <h2 className="text-xl font-extrabold">Suas lojas</h2>
          {data.stores.length ? (
            <div className="mt-4 space-y-2">
              {data.stores.slice(0, 5).map((store) => (
                <div key={store.id} className="flex items-center justify-between rounded-2xl border p-3">
                  <div>
                    <p className="font-bold">{store.name}</p>
                    <p className="text-xs text-muted-foreground">/l/{store.slug}</p>
                  </div>
                  <span className={`badge ${store.status === 'live' ? 'bg-live/15 text-foreground' : 'bg-muted text-muted-foreground'}`}>
                    <span className={`size-2 rounded-full ${store.status === 'live' ? 'bg-live' : 'bg-muted-foreground'}`} />
                    {store.status === 'live' ? 'No ar' : 'Rascunho'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">Você ainda não criou nenhuma loja.</p>
          )}
          <Link to="/app/lojas" className="btn-ghost mt-4 w-full">Gerenciar lojas</Link>
        </div>

        <div className="card-panel">
          <h2 className="text-xl font-extrabold">Atividade recente</h2>
          {data.recentClicks.length ? (
            <div className="mt-4 space-y-2">
              {data.recentClicks.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-2xl border p-3 text-sm">
                  <div>
                    <p className="font-semibold">{c.product_title || 'Produto'}</p>
                    <p className="text-xs text-muted-foreground">{c.store_name || 'Loja'} · {c.marketplace}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{c.created_at.slice(0, 16).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">Os cliques nos links das suas lojas aparecerão aqui.</p>
          )}
        </div>
      </div>
    </>
  )
}
