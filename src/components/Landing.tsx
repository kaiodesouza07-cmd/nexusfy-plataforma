import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, X } from 'lucide-react'
import { FAQS, FEATURES, PLANS, STEPS, formatBRL } from '../../shared/constants'
import { BrandLogo, CheckIcon, StoreIcon } from './Icons'
import { get } from '../api'
import { useAuth } from '../context'

interface PreviewProduct {
  id: number
  title: string
  price_cents: number
  commission_pct: number
  image_url: string
  url: string
  marketplace: string
  description: string
  category: string
}

const PREVIEW_NAMES = ['Air fryer 4L', 'Garrafa térmica', 'Carregador turbo']
const PREVIEW_IMAGES = ['/assets/air-fryer.jpg', '/assets/bottle.jpg', '/assets/charger.jpg']

export function Landing() {
  const { user } = useAuth()
  const [catalog, setCatalog] = useState<PreviewProduct[]>([])
  const [selected, setSelected] = useState<PreviewProduct | null>(null)

  useEffect(() => {
    get<{ products: PreviewProduct[] }>('/api/products')
      .then((d) => setCatalog(d.products.filter((p) => PREVIEW_NAMES.includes(p.title))))
      .catch(() => {})
  }, [])

  // Ordena conforme o preview da referência
  const preview = PREVIEW_NAMES.map((name) => catalog.find((p) => p.title === name)).filter(Boolean) as PreviewProduct[]

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-3 z-50 px-4">
        <nav className="mx-auto flex max-w-5xl items-center justify-between rounded-full border bg-card/90 px-6 py-2.5 shadow-sm backdrop-blur">
          <Link to="/" className="text-2xl font-extrabold italic tracking-tight">
            <span className="text-brand">≡N</span>exus<span className="text-brand">fy</span>
          </Link>
          <div className="hidden gap-6 text-sm font-medium md:flex">
            <a href="#como">Como funciona</a>
            <a href="#recursos">Recursos</a>
            <a href="#planos">Planos</a>
            <a href="#duvidas">Dúvidas</a>
          </div>
          <div className="flex gap-2">
            <Link to={user ? '/app' : '/auth'} className="rounded-full border border-foreground px-5 py-2 text-sm font-bold">
              {user ? 'Painel' : 'Entrar'}
            </Link>
            <a href="#planos" className="rounded-full bg-foreground px-5 py-2 text-sm font-bold text-background">Assinar</a>
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4">
        <section className="mt-6 grid items-center gap-10 rounded-[2rem] bg-brand p-8 md:grid-cols-[1.2fr_1fr] md:p-16">
          <div>
            <p className="text-xs font-bold tracking-[0.15em]">MERCADO LIVRE + SHOPEE · NUM LUGAR SÓ</p>
            <h1 className="mt-4 text-5xl font-extrabold leading-[0.95] tracking-[-0.05em] md:text-7xl">Venda direto do seu fornecedor.</h1>
            <p className="mt-8 max-w-lg text-lg">Mercado Livre e Shopee na palma da sua mão. Torne-se afiliado, escolha produtos validados, monte sua loja e divulgue com o seu link.</p>
            <a href="#planos" className="mt-8 inline-block rounded-full bg-foreground px-6 py-3 font-bold text-background">Ver planos</a>
            <div className="mt-6 flex flex-wrap items-center gap-2 text-sm font-medium">
              Conecta com
              <span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5">
                <img src="/assets/mercado-livre-logo.jpeg" alt="" width="20" height="20" className="size-5 rounded-full object-contain" />
                Mercado Livre
              </span>
              <span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5">
                <img src="/assets/shopee-logo.webp" alt="" width="20" height="20" className="size-5 object-contain" />
                Shopee
              </span>
            </div>
          </div>

          <div className="rounded-3xl bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="font-bold">Casa Esperta</span>
              <span className="flex items-center gap-1.5 rounded-full bg-live/15 px-2.5 py-1 text-xs font-semibold">
                <span className="size-2 rounded-full bg-live" />No ar
              </span>
            </div>
            <div className="mt-4 rounded-2xl bg-brand-soft p-5 text-lg font-bold">Achados para sua casa</div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {PREVIEW_NAMES.map((name, idx) => {
                const item = catalog.find((p) => p.title === name)
                return (
                  <div key={name} className="rounded-xl border p-2">
                    <img
                      src={item?.image_url || PREVIEW_IMAGES[idx]}
                      alt={name}
                      width="200"
                      height="200"
                      className="aspect-square w-full rounded-lg bg-muted object-cover"
                    />
                    <p className="mt-2 text-xs font-medium">{name}</p>
                    <button
                      className="mt-1.5 w-full rounded-full bg-brand py-1 text-xs font-bold"
                      onClick={() => item && setSelected(item)}
                    >
                      Comprar
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        <section className="py-24">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-ink uppercase">Seu fornecedor</p>
          <h2 className="mt-2 text-4xl font-extrabold tracking-[-0.04em] leading-[1.05] md:text-5xl">Seu fornecedor na<br />palma da sua mão.</h2>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Conecte sua conta do Mercado Livre ou da Shopee, torne-se afiliado e venda produtos que já vendem — sem estoque e sem entrega.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <div className="rounded-3xl border border-t-4 border-t-brand bg-card p-6">
              <img src="/assets/mercado-livre-logo.jpeg" alt="Mercado Livre" width="48" height="48" className="size-12 rounded-full object-contain" />
              <h3 className="mt-3 text-xl font-extrabold">Mercado Livre</h3>
              <p className="mt-2 text-muted-foreground">Conexão oficial e links com a sua tag de afiliado.</p>
            </div>
            <div className="rounded-3xl border border-t-4 border-t-shopee bg-card p-6">
              <img src="/assets/shopee-logo.webp" alt="Shopee" width="48" height="48" className="size-12 object-contain" />
              <h3 className="mt-3 text-xl font-extrabold">Shopee</h3>
              <p className="mt-2 text-muted-foreground">Produtos em alta com o seu link de afiliado.</p>
            </div>
            <div className="rounded-3xl bg-brand p-6">
              <CheckIcon className="lucide lucide-check size-9" />
              <h3 className="mt-3 text-xl font-extrabold">Torne-se afiliado</h3>
              <p className="mt-2">Cadastro gratuito nos programas oficiais. A gente mostra o passo a passo.</p>
            </div>
          </div>
        </section>

        <section id="como" className="scroll-mt-24 pb-24">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-ink uppercase">Como funciona</p>
          <h2 className="mt-2 text-4xl font-extrabold tracking-[-0.04em] leading-[1.05] md:text-5xl">Cinco passos do cadastro<br />à primeira divulgação.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-5">
            {STEPS.map((step, i) => (
              <div key={step.number} className={`rounded-3xl p-6 ${i === 0 ? 'bg-brand' : 'border bg-card'}`}>
                <p className={`text-3xl font-extrabold ${i === 0 ? '' : 'text-brand-ink'}`}>{step.number}</p>
                <h3 className="mt-3 text-lg font-extrabold leading-snug">{step.title}</h3>
                <p className={`mt-3 text-sm leading-relaxed ${i === 0 ? '' : 'text-muted-foreground'}`}>{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="recursos" className="scroll-mt-24 pb-24">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-ink uppercase">Recursos</p>
          <h2 className="mt-2 text-4xl font-extrabold tracking-[-0.04em] leading-[1.05] md:text-5xl">Tudo o que o afiliado precisa,<br />sem planilha e sem print.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className={`rounded-3xl p-8 ${f.brand ? 'bg-brand' : 'border bg-card'} ${f.span === 2 ? 'md:col-span-2' : ''}`}>
                <h3 className="text-xl font-extrabold">{f.title}</h3>
                <p className={`mt-2 ${f.brand ? '' : 'text-muted-foreground'}`}>{f.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <section id="planos" className="scroll-mt-20 overflow-hidden bg-brand pt-20">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-ink uppercase">Planos</p>
          <h2 className="mt-2 text-5xl font-extrabold leading-[1.05] tracking-[-0.04em] md:text-6xl">Dois planos.<br />Sem letra miúda.</h2>
          <p className="mx-auto mt-4 max-w-lg rounded-2xl bg-foreground px-6 py-4 text-sm text-background">Os dois incluem Mercado Livre e Shopee, produtos validados, IA de logo e banner e a comunidade. A diferença está em quantas lojas você coloca no ar.</p>
        </div>

        <div className="mx-auto mt-12 grid max-w-4xl gap-5 px-4 text-left md:grid-cols-2">
          {PLANS.map((plan) => (
            <div key={plan.slug} className={`flex flex-col rounded-3xl bg-card p-6 ${plan.featured ? 'border-2 border-foreground shadow-2xl' : ''}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-extrabold">{plan.name}</h3>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${plan.featured ? 'bg-brand' : 'bg-brand-soft'}`}>{plan.badge}</span>
              </div>
              <p className="mt-6 text-5xl font-extrabold tracking-tight">
                <small className="text-sm">{plan.pricePrefix}</small>{plan.price}{plan.priceSuffix && <small className="text-sm">{plan.priceSuffix}</small>}
              </p>
              <p className="mt-2 h-5 text-sm font-medium">{plan.subline}</p>
              <div className="mt-4 rounded-2xl border bg-background p-3">
                <p className="text-xs"><b>{plan.storesLimit} lojas</b> no ar</p>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {Array.from({ length: plan.storesLimit }).map((_, i) => (
                    <div key={i} className={`flex aspect-square items-center justify-center rounded-lg ${plan.featured ? 'bg-brand' : 'bg-muted'}`}>
                      <StoreIcon />
                    </div>
                  ))}
                  {!plan.featured && (
                    <div className="col-span-2 flex items-center justify-center rounded-lg border border-dashed text-xs">+7 no Vitalício</div>
                  )}
                </div>
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {plan.highlights.map((h) => (
                  <li key={h} className="flex gap-2"><CheckIcon />{h}</li>
                ))}
              </ul>
              <a
                href={plan.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`mt-6 block w-full rounded-full py-3 text-center font-bold ${plan.featured ? 'bg-foreground text-background' : 'border border-foreground'}`}
              >
                {plan.slug === 'mensal' ? 'Assinar mensal' : 'Quero o vitalício'}
              </a>
            </div>
          ))}
        </div>

        <div className="mt-12 flex whitespace-nowrap text-7xl font-extrabold text-brand-ink/15 md:text-8xl" aria-hidden="true">
          <div className="animate-marquee shrink-0">
            {'MENSAL · 3 LOJAS · VITALÍCIO · 10 LOJAS · '.repeat(4)}
          </div>
        </div>
      </section>

      <section id="duvidas" className="mx-auto max-w-3xl scroll-mt-24 px-4 py-24">
        <p className="text-xs font-bold tracking-[0.18em] text-brand-ink uppercase">Dúvidas</p>
        <h2 className="mt-2 text-4xl font-extrabold tracking-[-0.04em] leading-[1.05] md:text-5xl">Perguntas frequentes.</h2>
        <div className="mt-8 space-y-3">
          {FAQS.map((faq) => (
            <details key={faq.q} className="group rounded-2xl border bg-card p-5">
              <summary className="cursor-pointer list-none font-bold">{faq.q}</summary>
              <p className="mt-3 text-muted-foreground">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">© 2026 Nexusfy</footer>

      {selected && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/50 p-4 backdrop-blur-sm" onClick={() => setSelected(null)}>
          <div className="w-full max-w-md rounded-3xl bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand-ink">
                  {selected.marketplace === 'ML' ? 'Mercado Livre' : 'Shopee'} · {selected.category}
                </p>
                <h3 className="mt-1 text-2xl font-extrabold">{selected.title}</h3>
              </div>
              <button className="rounded-full p-1 hover:bg-muted" onClick={() => setSelected(null)} aria-label="Fechar"><X /></button>
            </div>
            <img src={selected.image_url} alt={selected.title} className="mt-4 aspect-[4/3] w-full rounded-2xl bg-muted object-cover" />
            <p className="mt-4 text-sm text-muted-foreground">{selected.description}</p>
            <div className="mt-4 flex items-center justify-between rounded-2xl bg-brand-soft p-4">
              <div>
                <p className="text-xs font-semibold text-brand-ink">Preço de referência</p>
                <p className="text-2xl font-extrabold">{formatBRL(selected.price_cents)}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-brand-ink">Comissão</p>
                <p className="text-2xl font-extrabold">{selected.commission_pct}%</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Catálogo interno de demonstração. Ao criar sua loja e configurar sua tag de afiliado, os links saem com a sua identificação.
            </p>
            <div className="mt-5 flex gap-2">
              <a href={selected.url} target="_blank" rel="noopener noreferrer" className="btn-outline flex-1">
                Ver no fornecedor <ArrowUpRight className="size-4" />
              </a>
              <Link to="/auth?mode=register" className="btn-primary flex-1">Criar minha loja</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
