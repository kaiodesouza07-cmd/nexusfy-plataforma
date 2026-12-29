import React, { useCallback, useEffect, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { get, patch, errorMessage } from '../api'
import { useToast } from '../context'
import { EmptyState, PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface Notification {
  id: number; title: string; body: string; type: string; read: number; created_at: string
}

export function NotificationsPage() {
  const { show } = useToast()
  const [items, setItems] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    get<{ notifications: Notification[] }>('/api/notifications')
      .then((d) => setItems(d.notifications))
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [show])
  useEffect(load, [load])

  const markRead = async (id: number) => {
    try { await patch(`/api/notifications/${id}/read`); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }
  const markAll = async () => {
    try { await patch('/api/notifications/read-all'); show('Todas marcadas como lidas.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  return (
    <>
      <PageHeader
        title="Notificações"
        subtitle="Avisos da sua conta e das suas lojas."
        action={items.some((i) => !i.read) ? <button className="btn-ghost" onClick={markAll}><CheckCheck className="size-4" />Marcar todas como lidas</button> : undefined}
      />
      {loading ? <div className="flex justify-center py-20"><Spinner className="size-8" /></div> : items.length === 0 ? (
        <EmptyState title="Nenhuma notificação" body="Avisos sobre sua conta, lojas e integrações aparecerão aqui." />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div key={n.id} className={`flex items-start gap-4 rounded-2xl border p-5 ${n.read ? 'bg-card' : 'bg-brand-soft'}`}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card"><Bell className="size-4" /></span>
              <div className="flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold">{n.title}</p>
                  <span className="text-xs text-muted-foreground">{n.created_at.replace('T', ' ')}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>
              </div>
              {!n.read && <button className="btn-ghost shrink-0 text-xs" onClick={() => markRead(n.id)}>Marcar lida</button>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
