import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, get, post } from './api'

export interface User {
  id: number
  name: string
  email: string
  role: 'user' | 'admin'
  phone: string
  avatar_color: string
  created_at: string
}

interface AuthValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (data: { name: string; email: string; password: string; phone?: string }) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const data = await get<{ user: User | null }>('/api/auth/me')
      setUser(data.user)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const login = useCallback(async (email: string, password: string) => {
    const data = await post<{ user: User }>('/api/auth/login', { email, password })
    setUser(data.user)
  }, [])

  const register = useCallback(async (payload: { name: string; email: string; password: string; phone?: string }) => {
    const data = await post<{ user: User }>('/api/auth/register', payload)
    setUser(data.user)
  }, [])

  const logout = useCallback(async () => {
    await post('/api/auth/logout')
    setUser(null)
  }, [])

  return <AuthContext.Provider value={{ user, loading, login, register, logout, refresh }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth precisa estar dentro de AuthProvider')
  return ctx
}

type ToastKind = 'success' | 'error' | 'info'
interface ToastItem { id: number; message: string; kind: ToastKind }
interface ToastValue { show: (message: string, kind?: ToastKind) => void }
const ToastContext = createContext<ToastValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const show = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev, { id, message, kind }])
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4500)
  }, [])
  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex max-w-sm flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-2xl px-5 py-3 text-sm font-semibold shadow-lg ${
              t.kind === 'error' ? 'bg-destructive text-destructive-foreground'
                : t.kind === 'success' ? 'bg-foreground text-background'
                : 'border bg-card text-foreground'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast precisa estar dentro de ToastProvider')
  return ctx
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Ocorreu um erro. Tente novamente.'
}

export async function withApi<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof Error && 'status' in err && (err as { status: number }).status === 401) {
      // sessão expirada
    }
    throw err
  }
}

export { api }
