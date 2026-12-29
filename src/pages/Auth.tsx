import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Eye, EyeOff } from 'lucide-react'
import { useAuth, useToast, errorMessage } from '../context'
import { BrandLogo, Spinner } from '../components/Icons'

export function Auth() {
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { login, register } = useAuth()
  const { show } = useToast()
  const navigate = useNavigate()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'login') {
        await login(email, password)
        show('Bem-vindo de volta!', 'success')
      } else {
        await register({ name, email, password, phone })
        show('Conta criada. Vamos montar sua loja!', 'success')
      }
      navigate('/app')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8 md:py-14">
      <header className="mx-auto mb-8 flex max-w-5xl items-center justify-between">
        <Link to="/"><BrandLogo /></Link>
        <Link to="/" className="btn-ghost"><ArrowLeft className="size-4" />Voltar ao início</Link>
      </header>

      <div className="mx-auto grid max-w-5xl items-center gap-8 md:grid-cols-2">
        <div className="rounded-[2rem] bg-brand p-8 md:p-12">
          <p className="text-xs font-bold tracking-[0.15em]">MERCADO LIVRE + SHOPEE · NUM LUGAR SÓ</p>
          <h1 className="mt-4 text-4xl font-extrabold leading-[0.98] tracking-[-0.05em] md:text-5xl">Sua loja começa aqui.</h1>
          <p className="mt-5 text-base">Torne-se afiliado, escolha produtos validados, monte sua loja e divulgue com o seu link.</p>
          <ul className="mt-8 space-y-3 text-sm font-semibold">
            {[
              'Produtos validados com filtros por categoria e comissão',
              'Logo e banner para sua loja em segundos',
              'Scripts prontos para WhatsApp e Facebook',
              'Dashboard de cliques e lojas no ar',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-background"><Check className="size-3" /></span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-3xl border bg-card p-7 shadow-xl md:p-9">
          <div className="flex rounded-full bg-muted p-1">
            <button
              className={`flex-1 rounded-full py-2 text-sm font-bold transition-colors ${mode === 'login' ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}
              onClick={() => { setMode('login'); setError('') }}
            >Entrar</button>
            <button
              className={`flex-1 rounded-full py-2 text-sm font-bold transition-colors ${mode === 'register' ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}
              onClick={() => { setMode('register'); setError('') }}
            >Criar conta</button>
          </div>

          <h2 className="mt-7 text-2xl font-extrabold tracking-tight">{mode === 'login' ? 'Acesse sua conta' : 'Crie sua conta grátis'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === 'login' ? 'Entre para gerenciar suas lojas e produtos.' : 'Comece a montar suas lojas em minutos.'}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="label" htmlFor="name">Nome completo</label>
                <input id="name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Seu nome" required minLength={2} autoComplete="name" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">E-mail</label>
              <input id="email" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" required autoComplete="email" />
            </div>
            {mode === 'register' && (
              <div>
                <label className="label" htmlFor="phone">WhatsApp (opcional)</label>
                <input id="phone" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" autoComplete="tel" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="password">Senha</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="field pr-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Mínimo de 8 caracteres' : 'Sua senha'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                />
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Mostrar senha">
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
                {error}
              </div>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-3">
              {busy ? <Spinner /> : mode === 'login' ? 'Entrar' : 'Criar conta'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Ao continuar você concorda em usar a plataforma de afiliados de Mercado Livre e Shopee conforme os termos oficiais de cada programa.
          </p>
        </div>
      </div>
    </div>
  )
}
