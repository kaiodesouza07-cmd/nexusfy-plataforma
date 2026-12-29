import React, { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ExternalLink, KeyRound, Link2, Unplug } from 'lucide-react'
import type { Provider } from '../../shared/constants'
import { get, patch, post, errorMessage } from '../api'
import { useToast } from '../context'
import { PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

interface Integration {
  provider: Provider
  status: string
  affiliate_tag: string
  hasTokens: boolean
  configured: boolean
  requiredEnv: string[]
  last_error: string
  info: {
    name: string
    logo: string
    docs: string
    affiliateDocs: string
    env: { clientId: string; clientSecret: string; redirectUri: string }
  }
}

export function IntegrationsPage() {
  const { show } = useToast()
  const [params] = useSearchParams()
  const [items, setItems] = useState<Integration[]>([])
  const [loading, setLoading] = useState(true)
  const [tags, setTags] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    get<{ integrations: Integration[] }>('/api/integrations')
      .then((d) => {
        setItems(d.integrations)
        setTags(Object.fromEntries(d.integrations.map((i) => [i.provider, i.affiliate_tag])))
      })
      .catch((e) => show(errorMessage(e), 'error'))
      .finally(() => setLoading(false))
  }, [show])

  useEffect(load, [load])

  useEffect(() => {
    const connected = params.get('connected')
    if (connected) {
      show('Autorização OAuth concluída. Configure sua etiqueta de afiliado.', 'success')
      load()
    }
  }, [params, show, load])

  const authorize = async (provider: Provider) => {
    setBusy(provider); setMessage('')
    try {
      const r = await post<{ url: string }>(`/api/integrations/${provider}/authorize`)
      window.location.href = r.url
    } catch (e) {
      setMessage(errorMessage(e))
      show(errorMessage(e), 'error')
    } finally { setBusy(null) }
  }

  const saveTag = async (provider: Provider) => {
    setBusy(`tag-${provider}`); setMessage('')
    try {
      await patch(`/api/integrations/${provider}`, { affiliate_tag: tags[provider] ?? '' })
      show('Etiqueta de afiliado salva. Os links passam a usar sua identificação.', 'success')
      load()
    } catch (e) { setMessage(errorMessage(e)); show(errorMessage(e), 'error') }
    finally { setBusy(null) }
  }

  const disconnect = async (provider: Provider) => {
    if (!confirm('Desconectar esta integração?')) return
    try { await post(`/api/integrations/${provider}/disconnect`); show('Integração desconectada.', 'success'); load() }
    catch (e) { show(errorMessage(e), 'error') }
  }

  if (loading) return <div className="flex justify-center py-20"><Spinner className="size-8" /></div>

  return (
    <>
      <PageHeader
        title="Integrações"
        subtitle="Conecte Mercado Livre e Shopee pelas APIs oficiais e configure sua etiqueta de afiliado."
      />

      <div className="mb-6 rounded-2xl border border-foreground/10 bg-brand-soft p-5 text-sm">
        <p className="font-extrabold">Como funciona a conexão oficial</p>
        <p className="mt-1 text-brand-ink">
          O botão <b>Conectar</b> inicia o fluxo OAuth documentado pelo parceiro e só funciona quando as credenciais do seu próprio aplicativo estão configuradas no ambiente. Enquanto isso, você já pode salvar sua etiqueta de afiliado para gerar links com a sua identificação. Nenhuma conexão é simulada.
        </p>
      </div>

      {message && (
        <div role="alert" className="mb-5 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4 shrink-0" />{message}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {items.map((item) => {
          const isML = item.provider === 'mercado_livre'
          return (
            <div key={item.provider} className="card-panel">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <img src={item.info.logo} alt={item.info.name} className="size-12 rounded-full object-contain" />
                  <div>
                    <h2 className="text-xl font-extrabold">{item.info.name}</h2>
                    <p className="text-xs text-muted-foreground">{isML ? 'Programa de Afiliados e API oficial' : 'Shopee Open Platform'}</p>
                  </div>
                </div>
                <span className={`badge ${item.status === 'connected' ? 'bg-live/15' : item.status === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'}`}>
                  {item.status === 'connected' ? <><CheckCircle2 className="size-3.5" />Conectado</> : item.status === 'error' ? 'Erro' : 'Não conectado'}
                </span>
              </div>

              <div className="mt-5 rounded-2xl border p-4">
                <div className="flex items-center gap-2 text-sm font-bold"><KeyRound className="size-4" />Credenciais do ambiente</div>
                {item.configured ? (
                  <p className="mt-1 text-xs text-foreground">Credenciais configuradas. Você pode iniciar a autorização OAuth.</p>
                ) : (
                  <div className="mt-2 text-xs text-muted-foreground">
                    <p>Configuração necessária para ativar o OAuth:</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.requiredEnv.map((env) => <code key={env} className="rounded-lg bg-muted px-2 py-1 text-[11px]">{env}</code>)}
                    </div>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-primary" disabled={!!busy} onClick={() => authorize(item.provider)}>
                    {busy === item.provider ? <Spinner /> : <Link2 className="size-4" />}
                    {item.status === 'connected' ? 'Reconectar' : 'Conectar'}
                  </button>
                  {item.hasTokens && <button className="btn-ghost" onClick={() => disconnect(item.provider)}><Unplug className="size-4" />Desconectar</button>}
                  <a href={item.info.docs} target="_blank" rel="noopener noreferrer" className="btn-ghost">Documentação <ExternalLink className="size-3.5" /></a>
                </div>
                {item.last_error && <p className="mt-3 text-xs font-medium text-destructive">{item.last_error}</p>}
              </div>

              <div className="mt-4 rounded-2xl bg-brand-soft p-4">
                <div className="flex items-center gap-2 text-sm font-bold"><Link2 className="size-4" />Sua etiqueta de afiliado</div>
                <p className="mt-1 text-xs text-brand-ink">
                  {isML
                    ? 'No painel de afiliados do Mercado Livre, use o formato usuario:matt_tool ou cole o link completo gerado pelo Gerador de Links.'
                    : 'No Portal do Afiliado Shopee, copie o seu affiliate_id numérico ou o link oficial de afiliado.'}
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    className="field bg-card"
                    value={tags[item.provider] ?? ''}
                    onChange={(e) => setTags((t) => ({ ...t, [item.provider]: e.target.value }))}
                    placeholder={isML ? 'seu_usuario:123456789' : '123456789'}
                  />
                  <button className="btn-primary shrink-0" disabled={!!busy} onClick={() => saveTag(item.provider)}>
                    {busy === `tag-${item.provider}` ? <Spinner /> : 'Salvar'}
                  </button>
                </div>
                <a href={item.info.affiliateDocs} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold underline">
                  Como conseguir minha etiqueta <ExternalLink className="size-3" />
                </a>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
