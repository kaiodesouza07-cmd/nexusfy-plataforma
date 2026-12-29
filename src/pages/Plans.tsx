import React, { useCallback, useEffect, useState } from 'react'
import { Check, ExternalLink } from 'lucide-react'
import { PLANS, formatBRL } from '../../shared/constants'
import { get, post, errorMessage } from '../api'
import { useToast } from '../context'
import { PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface PlanRow {
  slug: string; name: string; stores_limit: number; price_cents: number; checkout_url: string
}
interface Subscription {
  plan_slug: string; status: string; checkout_reference: string | null; updated_at: string
}

export function PlansPage() {
  const { show } = useToast()
  const [plans, setPlans] = useState<PlanRow[]>([])
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [localConfirm, setLocalConfirm] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [pendingRef, setPendingRef] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      get<{ plans: PlanRow[]; subscription: Subscription | null }>('/api/plans'),
      get<{ localPaymentConfirmation: boolean }>('/api/config'),
    ])
      .then(([p, c]) => { setPlans(p.plans); setSubscription(p.subscription); setLocalConfirm(c.localPaymentConfirmation) })
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [show])

  useEffect(load, [load])

  const selectPlan = async (slug: 'mensal' | 'vitalicio') => {
    setBusy(slug)
    try {
      const r = await post<{ checkoutUrl: string; reference: string }>('/api/subscription/select', { planSlug: slug })
      setPendingRef(r.reference)
      show('Plano selecionado. Abrindo checkout oficial...', 'success')
      window.open(r.checkoutUrl, '_blank', 'noopener,noreferrer')
      load()
    } catch (e) { show(errorMessage(e), 'error') } finally { setBusy(null) }
  }

  const confirmLocal = async () => {
    if (!pendingRef) return
    setBusy('confirm')
    try {
      await post('/api/subscription/confirm', { reference: pendingRef })
      show('Pagamento confirmado localmente.', 'success')
      setPendingRef('')
      load()
    } catch (e) { show(errorMessage(e), 'error') } finally { setBusy(null) }
  }

  const cancel = async () => {
    if (!confirm('Cancelar a assinatura ativa?')) return
    try { await post('/api/subscription/select', { planSlug: 'mensal' }); await fetch('/api/subscription', { method: 'DELETE' }); show('Assinatura cancelada.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  if (loading) return <div className="flex justify-center py-20"><Spinner className="size-8" /></div>

  return (
    <>
      <PageHeader title="Planos e assinatura" subtitle="Escolha quantas lojas você quer colocar no ar. Pagamento pelo checkout oficial." />

      {subscription && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-brand-soft p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-brand-ink">Assinatura atual</p>
            <p className="mt-1 text-lg font-extrabold">{subscription.plan_slug === 'vitalicio' ? 'Vitalício' : 'Mensal'} · {subscription.status}</p>
            {subscription.checkout_reference && <p className="text-xs text-brand-ink">Referência: {subscription.checkout_reference}</p>}
          </div>
          {subscription.status === 'active' && <button className="btn-ghost" onClick={cancel}>Cancelar assinatura</button>}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {PLANS.map((plan) => {
          const row = plans.find((p) => p.slug === plan.slug)
          return (
            <div key={plan.slug} className={`flex flex-col rounded-3xl bg-card p-7 ${plan.featured ? 'border-2 border-foreground shadow-xl' : 'border'}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-extrabold">{plan.name}</h2>
                <span className="badge bg-brand">{plan.badge}</span>
              </div>
              <p className="mt-6 text-5xl font-extrabold tracking-tight"><small className="text-sm">{plan.pricePrefix}</small>{plan.price}<small className="text-sm">{plan.priceSuffix}</small></p>
              <p className="mt-2 text-sm font-medium text-muted-foreground">{plan.subline || 'sem fidelidade'}</p>
              <p className="mt-4 rounded-2xl bg-brand-soft p-3 text-sm font-bold">{plan.storesLimit} lojas no ar</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {plan.highlights.map((h) => <li key={h} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0" />{h}</li>)}
              </ul>
              <div className="mt-6 flex flex-wrap gap-2">
                <button className={`flex-1 py-3 text-sm font-bold ${plan.featured ? 'btn-primary' : 'btn-outline'}`} disabled={!!busy} onClick={() => selectPlan(plan.slug)}>
                  {busy === plan.slug ? <Spinner /> : <>Assinar {plan.name} <ExternalLink className="size-4" /></>}
                </button>
                {row?.checkout_url && <a href={row.checkout_url} target="_blank" rel="noopener noreferrer" className="btn-ghost">Abrir checkout</a>}
              </div>
            </div>
          )
        })}
      </div>

      {localConfirm && pendingRef && (
        <div className="mt-6 rounded-2xl border bg-card p-5">
          <p className="text-sm font-bold">Ambiente de desenvolvimento</p>
          <p className="mt-1 text-xs text-muted-foreground">A confirmação local está habilitada (ALLOW_LOCAL_PAYMENT_CONFIRM=true). Em produção, a ativação ocorre pelo webhook do checkout.</p>
          <button className="btn-primary mt-3" onClick={confirmLocal} disabled={!!busy}>{busy === 'confirm' ? <Spinner /> : 'Confirmar pagamento para teste'}</button>
        </div>
      )}

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Valores e condições observados na página oficial. A ativação depende da confirmação de pagamento no checkout Wiven.
      </p>
    </>
  )
}

export { formatBRL }
