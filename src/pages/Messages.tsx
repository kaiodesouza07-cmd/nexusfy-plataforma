import React, { useCallback, useEffect, useState } from 'react'
import { Check, Copy, MessageSquareText, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { get, post, del, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface Message {
  id: number; title: string; channel: string; content: string; created_at: string
}
interface StoreLite { id: number; name: string; slug: string }

export function MessagesPage() {
  const { show } = useToast()
  const [messages, setMessages] = useState<Message[]>([])
  const [stores, setStores] = useState<StoreLite[]>([])
  const [storeId, setStoreId] = useState('')
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      get<{ messages: Message[] }>('/api/messages'),
      get<{ stores: StoreLite[] }>('/api/stores'),
    ])
      .then(([m, s]) => { setMessages(m.messages); setStores(s.stores); if (!storeId && s.stores[0]) setStoreId(String(s.stores[0].id)) })
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [show, storeId])

  useEffect(load, [load])

  const generate = async () => {
    if (!storeId) return
    setGenerating(true)
    try {
      const r = await post<{ messages: Message[] }>('/api/messages/templates', { storeId: Number(storeId) })
      show(`${r.messages.length} scripts gerados com o link da sua loja.`, 'success')
      load()
    } catch (e) { show(errorMessage(e), 'error') } finally { setGenerating(false) }
  }

  const copy = async (m: Message) => {
    try {
      await navigator.clipboard.writeText(m.content)
      setCopied(m.id)
      show('Mensagem copiada!', 'success')
      setTimeout(() => setCopied(null), 2000)
    } catch { show('Não foi possível copiar automaticamente.', 'error') }
  }

  const remove = async (m: Message) => {
    if (!confirm(`Excluir o script \"${m.title}\"?`)) return
    try { await del(`/api/messages/${m.id}`); show('Script excluído.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <>
      <PageHeader
        title="Scripts de mensagem"
        subtitle="Textos prontos para divulgar suas lojas em grupos de WhatsApp e Facebook. Quem publica é você."
        action={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="size-4" />Novo script</button>}
      />

      <div className="card-panel mb-6 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label className="label">Gerar scripts para a loja</label>
          <select className="field" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">Selecione uma loja</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <button className="btn-brand" disabled={!storeId || generating} onClick={generate}>
          {generating ? <Spinner /> : <Sparkles className="size-4" />}Gerar 3 scripts com meu link
        </button>
      </div>

      {loading ? <div className="flex justify-center py-20"><Spinner className="size-8" /></div> : messages.length === 0 ? (
        <EmptyState title="Nenhum script salvo" body="Selecione uma loja acima para gerar mensagens prontas com o link da sua vitrine, ou crie a sua." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {messages.map((m) => (
            <div key={m.id} className="card-panel">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="badge bg-brand-soft text-brand-ink"><MessageSquareText className="size-3" />{m.channel}</span>
                  <h3 className="mt-2 text-lg font-extrabold">{m.title}</h3>
                </div>
                <button className="rounded-full p-2 text-destructive hover:bg-destructive/10" onClick={() => remove(m)} aria-label="Excluir"><Trash2 className="size-4" /></button>
              </div>
              <pre className="mt-3 whitespace-pre-wrap rounded-2xl bg-background p-4 font-sans text-sm leading-relaxed">{m.content}</pre>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{m.created_at.replace('T', ' ')}</span>
                <button className="btn-ghost" onClick={() => copy(m)}>{copied === m.id ? <Check className="size-4" /> : <Copy className="size-4" />}Copiar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && <MessageForm onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load() }} />}
    </>
  )
}

function MessageForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({ title: '', channel: 'WhatsApp', content: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true)
    try { await post('/api/messages', form); show('Script salvo.', 'success'); onSaved() }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-foreground/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-xl font-extrabold">Novo script</h2><button onClick={onClose} className="rounded-full p-1 hover:bg-muted"><X /></button></div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div><label className="label">Título</label><input className="field" required minLength={2} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="label">Canal</label><select className="field" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}><option>WhatsApp</option><option>Facebook</option><option>Instagram</option><option>Telegram</option><option>E-mail</option></select></div>
          <div><label className="label">Mensagem</label><textarea className="field" rows={7} required minLength={5} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></div>
          {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Salvar'}</button></div>
        </form>
      </div>
    </div>
  )
}
