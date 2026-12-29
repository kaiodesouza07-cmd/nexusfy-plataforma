import React, { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { formatBRL } from '../../shared/constants'
import { del, get, patch, post, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface OrderItem { id?: number; productId?: number | null; title: string; quantity: number; unit_price_cents: number }
interface Order {
  id: number; customer_name: string; customer_contact: string; channel: string
  status: string; total_cents: number; notes: string; created_at: string; items: OrderItem[]
  store_id?: number | null
}
interface StoreLite { id: number; name: string }

const STATUSES = ['novo', 'confirmado', 'enviado', 'concluido', 'cancelado'] as const

export function OrdersPage() {
  const { show } = useToast()
  const [orders, setOrders] = useState<Order[]>([])
  const [stores, setStores] = useState<StoreLite[]>([])
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Order | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([get<{ orders: Order[] }>('/api/orders'), get<{ stores: StoreLite[] }>('/api/stores')])
      .then(([o, s]) => { setOrders(o.orders); setStores(s.stores) })
      .catch((e) => show(errorMessage(e), 'error')).finally(() => setLoading(false))
  }, [show])
  useEffect(load, [load])

  const statusChange = async (order: Order, status: string) => {
    try { await patch(`/api/orders/${order.id}`, { status }); show('Status atualizado.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }
  const remove = async (order: Order) => {
    if (!confirm(`Excluir pedido #${order.id}?`)) return
    try { await del(`/api/orders/${order.id}`); show('Pedido excluído.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <>
      <PageHeader title="Pedidos" subtitle="Gerencie pedidos registrados e acompanhe o status de cada um."
        action={<button className="btn-primary" onClick={() => { setEditing(null); setFormOpen(true) }}><Plus className="size-4" />Novo pedido</button>} />
      {loading ? <div className="flex justify-center py-16"><Spinner className="size-8" /></div> : orders.length === 0 ? (
        <EmptyState title="Nenhum pedido ainda" body="Registre pedidos manualmente quando receber solicitações pelos seus canais de divulgação." action={<button className="btn-primary" onClick={() => { setEditing(null); setFormOpen(true) }}>Registrar pedido</button>} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>Cliente</th><th>Canal</th><th>Itens</th><th>Total</th><th>Status</th><th className="text-right">Ações</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="font-bold">#{o.id}</td>
                  <td><p className="font-semibold">{o.customer_name}</p><p className="text-xs text-muted-foreground">{o.customer_contact || '—'}</p></td>
                  <td>{o.channel}</td>
                  <td className="text-xs">{o.items.length} item(ns)</td>
                  <td className="font-bold">{formatBRL(o.total_cents)}</td>
                  <td>
                    <select className="rounded-full border bg-card px-3 py-1 text-xs font-semibold" value={o.status} onChange={(e) => statusChange(o, e.target.value)}>
                      {STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </td>
                  <td className="text-right">
                    <button className="rounded-full border px-3 py-1 text-xs font-semibold hover:bg-muted" onClick={() => { setEditing(o); setFormOpen(true) }}>Editar</button>{' '}
                    <button className="rounded-full p-2 text-destructive hover:bg-destructive/10" onClick={() => remove(o)} aria-label="Excluir"><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {formOpen && <OrderForm order={editing ?? undefined} stores={stores} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); load() }} />}
    </>
  )
}

function OrderForm({ order, stores, onClose, onSaved }: { order?: Order; stores: StoreLite[]; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    customer_name: order?.customer_name ?? '',
    customer_contact: order?.customer_contact ?? '',
    channel: order?.channel ?? 'WhatsApp',
    store_id: order?.store_id ? String(order.store_id) : '',
    status: order?.status ?? 'novo',
    notes: order?.notes ?? '',
  })
  const [items, setItems] = useState<OrderItem[]>(order?.items ?? [{ title: '', quantity: 1, unit_price_cents: 0 }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const total = items.reduce((a, i) => a + i.quantity * i.unit_price_cents, 0)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const payload = { ...form, store_id: form.store_id ? Number(form.store_id) : null, items }
      if (order) await patch(`/api/orders/${order.id}`, payload)
      else await post('/api/orders', payload)
      show('Pedido salvo.', 'success'); onSaved()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="my-6 w-full max-w-2xl rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-xl font-extrabold">{order ? `Editar pedido #${order.id}` : 'Novo pedido'}</h2><button onClick={onClose} className="rounded-full p-1 hover:bg-muted"><X /></button></div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Cliente</label><input className="field" required minLength={2} value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} /></div>
            <div><label className="label">Contato</label><input className="field" value={form.customer_contact} onChange={(e) => setForm({ ...form, customer_contact: e.target.value })} placeholder="WhatsApp / e-mail" /></div>
            <div><label className="label">Canal</label><select className="field" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}><option>WhatsApp</option><option>Facebook</option><option>Instagram</option><option>Loja</option><option>Outros</option></select></div>
            <div><label className="label">Loja (opcional)</label><select className="field" value={form.store_id} onChange={(e) => setForm({ ...form, store_id: e.target.value })}><option value="">Nenhuma</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div><label className="label">Status</label><select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between"><label className="label mb-0">Itens</label><button type="button" className="btn-ghost py-1 text-xs" onClick={() => setItems((v) => [...v, { title: '', quantity: 1, unit_price_cents: 0 }])}><Plus className="size-3" />Adicionar item</button></div>
            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_70px_110px_32px] gap-2">
                  <input className="field" placeholder="Produto" required value={item.title} onChange={(e) => setItems((v) => v.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} />
                  <input className="field" type="number" min="1" value={item.quantity} onChange={(e) => setItems((v) => v.map((x, i) => i === idx ? { ...x, quantity: Number(e.target.value) } : x))} />
                  <input className="field" type="number" min="0" step="0.01" placeholder="R$" value={item.unit_price_cents ? (item.unit_price_cents / 100).toFixed(2) : ''} onChange={(e) => setItems((v) => v.map((x, i) => i === idx ? { ...x, unit_price_cents: Math.round(Number(e.target.value) * 100) } : x))} />
                  <button type="button" className="rounded-full p-1.5 text-destructive hover:bg-destructive/10" onClick={() => setItems((v) => v.length > 1 ? v.filter((_, i) => i !== idx) : v)} aria-label="Remover item"><X className="size-4" /></button>
                </div>
              ))}
            </div>
          </div>
          <div><label className="label">Observações</label><textarea className="field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex items-center justify-between rounded-2xl bg-brand-soft p-4"><span className="text-xs font-bold uppercase text-brand-ink">Total</span><span className="text-2xl font-extrabold">{formatBRL(total)}</span></div>
          {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Salvar pedido'}</button></div>
        </form>
      </div>
    </div>
  )
}
