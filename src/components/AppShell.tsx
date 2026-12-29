import React, { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, Boxes, ClipboardList, CreditCard, Home, LayoutDashboard, Menu,
  MessageSquareText, Plug, Settings, Shield, Store, TrendingUp, Truck, Users, X,
} from 'lucide-react'
import { BrandLogo } from './Icons'
import { useAuth, useToast } from '../context'
import { get } from '../api'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/produtos', label: 'Produtos', icon: Boxes },
  { to: '/app/meus-produtos', label: 'Meus produtos', icon: Store },
  { to: '/app/lojas', label: 'Minhas lojas', icon: Home },
  { to: '/app/fornecedores', label: 'Fornecedores', icon: Truck },
  { to: '/app/pedidos', label: 'Pedidos', icon: ClipboardList },
  { to: '/app/vendas', label: 'Vendas', icon: TrendingUp },
  { to: '/app/integracoes', label: 'Integrações', icon: Plug },
  { to: '/app/mensagens', label: 'Scripts', icon: MessageSquareText },
  { to: '/app/planos', label: 'Planos', icon: CreditCard },
  { to: '/app/notificacoes', label: 'Notificações', icon: Bell },
  { to: '/app/perfil', label: 'Perfil', icon: Settings },
]

const PRIMARY = NAV.slice(0, 7)

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth()
  const { show } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [menu, setMenu] = useState(false)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    get<{ notifications: Array<{ read: number }> }>('/api/notifications')
      .then((d) => setUnread(d.notifications.filter((n) => !n.read).length))
      .catch(() => {})
  }, [location.pathname])

  const handleLogout = async () => {
    try {
      await logout()
      navigate('/')
    } catch (err) {
      show(err instanceof Error ? err.message : 'Erro ao sair.', 'error')
    }
  }

  const initials = (user?.name ?? 'N').split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-3 z-50 px-4">
        <nav className="mx-auto flex max-w-6xl items-center justify-between rounded-full border bg-card/90 px-4 py-2 shadow-sm backdrop-blur md:px-6">
          <Link to="/" className="shrink-0 text-xl font-extrabold italic tracking-tight md:text-2xl">
            <span className="text-brand">≡N</span>exus<span className="text-brand">fy</span>
          </Link>
          <div className="hidden items-center gap-1 lg:flex">
            {PRIMARY.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors ${isActive ? 'bg-brand text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`
                }
              >
                <Icon className="size-3.5" />
                {label}
              </NavLink>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Link to="/app/notificacoes" className="relative rounded-full p-2 hover:bg-muted" aria-label="Notificações">
              <Bell className="size-4" />
              {unread > 0 && <span className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-brand text-[10px] font-extrabold">{unread}</span>}
            </Link>
            <Link to="/app/perfil" className="flex size-8 items-center justify-center rounded-full bg-foreground text-xs font-extrabold text-background" title={user?.name}>
              {initials}
            </Link>
            <button className="rounded-full p-2 hover:bg-muted lg:hidden" onClick={() => setMenu((v) => !v)} aria-label="Abrir menu">
              {menu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </nav>

        {menu && (
          <div className="mx-auto mt-2 max-w-6xl rounded-3xl border bg-card p-4 shadow-lg lg:hidden">
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMenu(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${isActive ? 'bg-brand' : 'hover:bg-muted'}`
                  }
                >
                  <Icon className="size-4" />
                  {label}
                </NavLink>
              ))}
              {user?.role === 'admin' && (
                <NavLink to="/app/admin" onClick={() => setMenu(false)} className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-muted">
                  <Shield className="size-4" /> Admin
                </NavLink>
              )}
              <button onClick={handleLogout} className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-destructive hover:bg-muted">
                Sair
              </button>
            </div>
          </div>
        )}
      </header>

      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6">
        <aside className="mb-6 hidden gap-1.5 overflow-x-auto rounded-2xl border bg-card p-2 lg:flex">
          {NAV.slice(7).map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${isActive ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`
              }
            >
              <Icon className="size-3.5" />{label}
            </NavLink>
          ))}
          {user?.role === 'admin' && (
            <NavLink to="/app/admin" className={({ isActive }) =>
              `flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${isActive ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted'}`
            }>
              <Shield className="size-3.5" />Admin
            </NavLink>
          )}
          <button onClick={handleLogout} className="ml-auto shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted">Sair</button>
        </aside>

        {children}
      </div>
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-extrabold tracking-[-0.04em] md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed bg-card p-10 text-center">
      <p className="text-lg font-extrabold">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export { Users, BrandLogo }
