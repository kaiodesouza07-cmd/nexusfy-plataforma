import React, { useCallback, useEffect, useState } from 'react'
import { Download, Plus, X } from 'lucide-react'
import { formatBRL, CATEGORIES } from '../../shared/constants'
import { get, post, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface Sale {
  id: number; sold_at: string; marketplace: string; amount_cents: number; commission_cents: number
  product_title: string | null; store_name: string | null
}
interface SalesData {
  sales: Sale[]
  byDay: Array<{ day: string; sales: number; total_cents: number }>
  byMarketplace: Array<{ marketplace: string; sales: number; total_cents: number }>
  totals: { amount_cents: number; commission_cents: number; count: number }
}
interface StoreLite { id: number; name: string }
interface ProductLite { id: number; title: string }

export function SalesPage() {
  const { show } = useToast()
  const [data, setData] = useState<SalesData | null>(null)
  const [stores, setStores] = useState<StoreLite[]>([])
  const [products, setProducts] = useState<ProductLite[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      get<SalesData>('/api/sales'),
      get<{ stores: StoreLite[] }>('/api/stores'),
      get<{ products: ProductLite[] }>('/api/products'),
    ])
      .then(([s, st, p]) => { setData(s); setStores(st.stores); setProducts(p.products) })
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [show])

  useEffect(load, [load])

  if (loading) return <div className="flex justify-center py-20"><Spinner className="size-8" /></div>
  if (!data) return <EmptyState title="Não foi possível carregar as vendas" body="Tente novamente." />

  const maxDay = Math.max(1, ...data.byDay.map((d) => d.total_cents))

  return (
    <>
      <PageHeader
        title="Vendas"
        subtitle="Registre vendas e acompanhe o total e a comissão por canal."
        action={
          <div className="flex gap-2">
            <a href="/api/sales/export.csv" className="btn-ghost"><Download className="size-4" />Exportar CSV</a>
            <button className="btn-primary" onClick={() => setOpen(true)}><Plus className="size-4" />Registrar venda</button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-panel"><p className="text-xs font-bold uppercase text-muted-foreground">Total vendido</p><p className="mt-2 text-3xl font-extrabold">{formatBRL(data.totals.amount_cents)}</p></div>
        <div className="card-panel"><p className="text-xs font-bold uppercase text-muted-foreground">Comissão registrada</p><p className="mt-2 text-3xl font-extrabold">{formatBRL(data.totals.commission_cents)}</p></div>
        <div className="card-panel"><p className="text-xs font-bold uppercase text-muted-foreground">Vendas registradas</p><p className="mt-2 text-3xl font-extrabold">{data.totals.count}</p></div>
      </div>

      {data.byDay.length > 0 && (
        <div className="card-panel mt-6">
          <h2 className="text-xl font-extrabold">Vendas por dia</h2>
          <div className="mt-6 flex h-44 items-end gap-2">
            {data.byDay.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-2" title={`${d.day}: ${formatBRL(d.total_cents)}`}>
                <span className="text-[10px] font-bold text-muted-foreground">{d.sales}</span>
                <div className="w-full rounded-t-lg bg-brand" style={{ height: `${Math.max(8, (d.total_cents / maxDay) * 130)}px` }} />
                <span className="text-[10px] text-muted-foreground">{d.day.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6">
        <h2 className="mb-3 text-xl font-extrabold">Histórico</h2>
        {data.sales.length === 0 ? (
          <EmptyState title="Nenhuma venda registrada" body="As vendas são registradas manualmente ou ao concluir um pedido com valor. Nenhum dado de marketplace é inventado automaticamente." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Data</th><th>Produto</th><th>Loja</th><th>Canal</th><th>Valor</th><th>Comissão</th></tr></thead>
              <tbody>
                {data.sales.map((s) => (
                  <tr key={s.id}>
                    <td className="text-xs text-muted-foreground">{s.sold_at.slice(0, 16).replace('T', ' ')}</td>
                    <td className="font-semibold">{s.product_title || '—'}</td>
                    <td>{s.store_name || '—'}</td>
                    <td>{s.marketplace === 'ML' ? 'Mercado Livre' : 'Shopee'}</td>
                    <td className="font-bold">{formatBRL(s.amount_cents)}</td>
                    <td>{formatBRL(s.commission_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && <SaleForm stores={stores} products={products} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load() }} />}
    </>
  )
}

function SaleForm({ stores, products, onClose, onSaved }: { stores: StoreLite[]; products: ProductLite[]; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({ marketplace: 'ML', store_id: '', product_id: '', amount: '', commission: '', sold_at: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      await post('/api/sales', {
        marketplace: form.marketplace,
        store_id: form.store_id ? Number(form.store_id) : null,
        product_id: form.product_id ? Number(form.product_id) : null,
        amount_cents: Math.round(Number(form.amount.replace(',', '.')) * 100),
        commission_cents: Math.round(Number((form.commission || '0').replace(',', '.')) * 100),
        sold_at: form.sold_at || undefined,
      })
      show('Venda registrada.', 'success'); onSaved()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="my-6 w-full max-w-lg rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-xl font-extrabold">Registrar venda</h2><button onClick={onClose} className="rounded-full p-1 hover:bg-muted"><X /></button></div>
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><label className="label">Canal</label><select className="field" value={form.marketplace} onChange={(e) => setForm({ ...form, marketplace: e.target.value })}><option value="ML">Mercado Livre</option><option value="SHOPEE">Shopee</option></select></div>
          <div><label className="label">Data (opcional)</label><input className="field" type="date" value={form.sold_at} onChange={(e) => setForm({ ...form, sold_at: e.target.value })} /></div>
          <div><label className="label">Loja (opcional)</label><select className="field" value={form.store_id} onChange={(e) => setForm({ ...form, store_id: e.target.value })}><option value="">Nenhuma</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div><label className="label">Produto (opcional)</label><select className="field" value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })}><option value="">Nenhum</option>{products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
          <div><label className="label">Valor (R$)</label><input className="field" type="number" step="0.01" min="0" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div><label className="label">Comissão recebida (R$)</label><input className="field" type="number" step="0.01" min="0" value={form.commission} onChange={(e) => setForm({ ...form, commission: e.target.value })} /></div>
          {error && <p className="text-sm font-medium text-destructive sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Salvar'}</button></div>
        </form>
      </div>
    </div>
  )
}

export { CATEGORIES }
