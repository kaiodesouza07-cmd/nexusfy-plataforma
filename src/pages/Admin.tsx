import React, { useCallback, useEffect, useState } from 'react'
import { Shield, Users } from 'lucide-react'
import { get, patch, errorMessage } from '../api'
import { useAuth, useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'
import { formatBRL } from '../../shared/constants'

interface Overview {
  users: number; stores: number; storesLive: number; products: number; clicks: number
  orders: number; salesCents: number; subscriptionsActive: number
}
interface AdminUser { id: number; name: string; email: string; role: string; phone: string; created_at: string }
interface AuditLog { id: number; user_name: string | null; user_email: string | null; action: string; entity: string; entity_id: string; created_at: string }
interface AdminStore { id: number; name: string; slug: string; status: string; owner_name: string; owner_email: string; product_count: number }

type Tab = 'visao' | 'usuarios' | 'lojas' | 'auditoria'

export function AdminPage() {
  const { user } = useAuth()
  const { show } = useToast()
  const [tab, setTab] = useState<Tab>('visao')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [stores, setStores] = useState<AdminStore[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      get<Overview>('/api/admin/overview'),
      get<{ users: AdminUser[] }>('/api/admin/users'),
      get<{ logs: AuditLog[] }>('/api/admin/audit'),
      get<{ stores: AdminStore[] }>('/api/admin/stores'),
    ])
      .then(([o, u, a, s]) => { setOverview(o); setUsers(u.users); setLogs(a.logs); setStores(s.stores) })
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

  const tabs: Array<[Tab, string]> = [['visao', 'Visão geral'], ['usuarios', 'Usuários'], ['lojas', 'Lojas'], ['auditoria', 'Auditoria']]

  return (
    <>
      <PageHeader title="Painel administrativo" subtitle="Indicadores, contas e registro de atividades." action={<span className="badge bg-brand"><Shield className="size-3.5" />Admin</span>} />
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
