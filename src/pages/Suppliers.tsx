import React, { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { del, get, patch, post, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface Supplier {
  id: number; name: string; contact_name: string; email: string; phone: string
  marketplace: 'ML' | 'SHOPEE'; commission_pct: number; status: string; notes: string
}

const blank = { name: '', contact_name: '', email: '', phone: '', marketplace: 'ML', commission_pct: '0', status: 'ativo', notes: '' }

export function SuppliersPage() {
  const { show } = useToast()
  const [items, setItems] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [ editing, setEditing] = useState<Supplier | null | undefined>(undefined)

  const load = useCallback(() => {
    setLoading(true)
    get<{ suppliers: Supplier[] }>('/api/suppliers').then((d) => setItems(d.suppliers))
      .catch((e) => show(errorMessage(e), 'error')).finally(() => setLoading(false))
  }, [show])
  useEffect(load, [load])

  const remove = async (s: Supplier) => {
    if (!confirm(`Excluir fornecedor "${s.name}"?`)) return
    try { await del(`/api/suppliers/${s.id}`); show('Fornecedor excluído.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <>
      <PageHeader title="Fornecedores" subtitle="Cadastre e acompanhe seus contatos de fornecimento e comissões."
        action={<button className="btn-primary" onClick={() => setEditing(null)}><Plus className="size-4" />Novo fornecedor</button>} />
      {loading ? <div className="flex justify-center py-16"><Spinner className="size-8" /></div> : items.length === 0 ? (
        <EmptyState title="Nenhum fornecedor cadastrado" body="Adicione seus fornecedores para organizar contatos, comissões e status." action={<button className="btn-primary" onClick={() => setEditing(null)}>Cadastrar fornecedor</button>} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nome</th><th>Contato</th><th>Fornecedor</th><th>Comissão</th><th>Status</th><th className="text-right">Ações</th></tr></thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td className="font-bold">{s.name}</td>
                  <td><p className="text-xs">{s.email || s.phone || '—'}</p>{s.contact_name && <p className="text-xs text-muted-foreground">{s.contact_name}</p>}</td>
                  <td>{s.marketplace === 'ML' ? 'Mercado Livre' : 'Shopee'}</td>
                  <td>{s.commission_pct}%</td>
                  <td><span className={`badge ${s.status === 'ativo' ? 'bg-live/15' : 'bg-muted'}`}>{s.status}</span></td>
                  <td className="text-right">
                    <button className="rounded-full p-2 hover:bg-muted" onClick={() => setEditing(s)} aria-label="Editar"><Pencil className="size-4" /></button>
                    <button className="rounded-full p-2 text-destructive hover:bg-destructive/10" onClick={() => remove(s)} aria-label="Excluir"><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing !== undefined && <SupplierForm supplier={editing ?? undefined} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); load() }} />}
    </>
  )
}

function SupplierForm({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState(supplier
    ? { name: supplier.name, contact_name: supplier.contact_name, email: supplier.email, phone: supplier.phone, marketplace: supplier.marketplace, commission_pct: String(supplier.commission_pct), status: supplier.status, notes: supplier.notes }
    : blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try {
      const payload = { ...form, commission_pct: Number(form.commission_pct.replace(',', '.')) }
      if (supplier) await patch(`/api/suppliers/${supplier.id}`, payload)
      else await post('/api/suppliers', payload)
      show('Fornecedor salvo.', 'success'); onSaved()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="my-6 w-full max-w-lg rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-xl font-extrabold">{supplier ? 'Editar fornecedor' : 'Novo fornecedor'}</h2><button onClick={onClose} className="rounded-full p-1 hover:bg-muted"><X /></button></div>
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Nome</label><input className="field" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Nome do contato</label><input className="field" value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></div>
          <div><label className="label">Telefone</label><input className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">E-mail</label><input className="field" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><label className="label">Fornecedor</label><select className="field" value={form.marketplace} onChange={(e) => setForm({ ...form, marketplace: e.target.value })}><option value="ML">Mercado Livre</option><option value="SHOPEE">Shopee</option></select></div>
          <div><label className="label">Comissão (%)</label><input className="field" type="number" step="0.1" min="0" max="100" value={form.commission_pct} onChange={(e) => setForm({ ...form, commission_pct: e.target.value })} /></div>
          <div><label className="label">Status</label><select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="bloqueado">Bloqueado</option></select></div>
          <div className="sm:col-span-2"><label className="label">Observações</label><textarea className="field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          {error && <p className="text-sm font-medium text-destructive sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Salvar'}</button></div>
        </form>
      </div>
    </div>
  )
}
