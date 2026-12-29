import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, ToastProvider, useAuth } from './context'
import { Landing } from './components/Landing'
import { AppShell } from './components/AppShell'
import { Spinner } from './components/Icons'
import { Auth } from './pages/Auth'
import { Dashboard } from './pages/Dashboard'
import { CatalogPage, ProductDetail } from './pages/Products'
import { PublicStorePage, StoresPage } from './pages/Stores'
import { SuppliersPage } from './pages/Suppliers'
import { OrdersPage } from './pages/Orders'
import { SalesPage } from './pages/Sales'
import { IntegrationsPage } from './pages/Integrations'
import { PlansPage } from './pages/Plans'
import { NotificationsPage } from './pages/Notifications'
import { MessagesPage } from './pages/Messages'
import { ProfilePage } from './pages/Profile'
import { AdminPage } from './pages/Admin'
import './styles.css'

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="flex min-h-screen items-center justify-center"><Spinner className="size-8" /></div>
  if (!user) return <Navigate to="/auth" replace />
  return <AppShell>{children}</AppShell>
}

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/l/:slug" element={<PublicStorePage />} />
            <Route path="/app" element={<Protected><Dashboard /></Protected>} />
            <Route path="/app/produtos" element={<Protected><CatalogPage /></Protected>} />
            <Route path="/app/produtos/:id" element={<Protected><ProductDetail /></Protected>} />
            <Route path="/app/meus-produtos" element={<Protected><CatalogPage mine /></Protected>} />
            <Route path="/app/lojas" element={<Protected><StoresPage /></Protected>} />
            <Route path="/app/fornecedores" element={<Protected><SuppliersPage /></Protected>} />
            <Route path="/app/pedidos" element={<Protected><OrdersPage /></Protected>} />
            <Route path="/app/vendas" element={<Protected><SalesPage /></Protected>} />
            <Route path="/app/integracoes" element={<Protected><IntegrationsPage /></Protected>} />
            <Route path="/app/mensagens" element={<Protected><MessagesPage /></Protected>} />
            <Route path="/app/planos" element={<Protected><PlansPage /></Protected>} />
            <Route path="/app/notificacoes" element={<Protected><NotificationsPage /></Protected>} />
            <Route path="/app/perfil" element={<Protected><ProfilePage /></Protected>} />
            <Route path="/app/admin" element={<Protected><AdminPage /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
)
