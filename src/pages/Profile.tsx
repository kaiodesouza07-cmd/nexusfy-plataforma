import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound, LogOut, UserRound } from 'lucide-react'
import { patch, post, errorMessage } from '../api'
import { useAuth, useToast } from '../context'
import { PageHeader } from '../components/AppShell'
import { Spinner } from '../components/Icons'

export function ProfilePage() {
  const { user, logout, refresh } = useAuth()
  const { show } = useToast()
  const navigate = useNavigate()
  const [name, setName] = useState(user?.name ?? '')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [saving, setSaving] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (user) { setName(user.name); setPhone(user.phone ?? '') }
  }, [user])

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true)
    try {
      await patch('/api/auth/account', { name, phone })
      await refresh()
      show('Dados atualizados.', 'success')
    } catch (err) { setError(errorMessage(err)) } finally { setSaving(false) }
  }

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (newPassword !== confirmPassword) { setError('A confirmação não confere.'); return }
    setChangingPassword(true)
    try {
      await post('/api/auth/password', { current_password: currentPassword, new_password: newPassword })
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
      show('Senha atualizada. Outras sessões foram encerradas.', 'success')
    } catch (err) { setError(errorMessage(err)) } finally { setChangingPassword(false) }
  }

  const signOut = async () => {
    await logout()
    navigate('/')
  }

  const initials = (user?.name ?? 'N').split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

  return (
    <>
      <PageHeader title="Perfil e configurações" subtitle="Seus dados de conta, segurança e sessão." />

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="card-panel">
          <div className="flex items-center gap-4">
            <span className="flex size-16 items-center justify-center rounded-full bg-brand text-2xl font-extrabold">{initials}</span>
            <div>
              <h2 className="text-xl font-extrabold">{user?.name}</h2>
              <p className="text-sm text-muted-foreground">{user?.email}</p>
              <span className="badge mt-1 bg-brand-soft text-brand-ink">{user?.role === 'admin' ? 'Administrador' : 'Conta padrão'}</span>
            </div>
          </div>

          <form onSubmit={saveProfile} className="mt-7 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold"><UserRound className="size-4" />Dados pessoais</div>
            <div><label className="label">Nome</label><input className="field" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></div>
            <div><label className="label">E-mail</label><input className="field" value={user?.email ?? ''} disabled /></div>
            <div><label className="label">WhatsApp</label><input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" /></div>
            <div><label className="label">Membro desde</label><input className="field" value={user?.created_at ?? ''} disabled /></div>
            {error && <p className="text-sm font-medium text-destructive">{error}</p>}
            <button className="btn-primary" disabled={saving}>{saving ? <Spinner /> : 'Salvar alterações'}</button>
          </form>
        </div>

        <div className="space-y-6">
          <form onSubmit={changePassword} className="card-panel space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold"><KeyRound className="size-4" />Alterar senha</div>
            <div><label className="label">Senha atual</label><input className="field" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" /></div>
            <div><label className="label">Nova senha</label><input className="field" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" /></div>
            <div><label className="label">Confirmar nova senha</label><input className="field" type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" /></div>
            <button className="btn-outline" disabled={changingPassword}>{changingPassword ? <Spinner /> : 'Atualizar senha'}</button>
          </form>

          <div className="card-panel">
            <p className="font-extrabold">Sessão</p>
            <p className="mt-1 text-sm text-muted-foreground">Você permanece conectado neste navegador por até 14 dias.</p>
            <button className="btn-danger mt-4" onClick={signOut}><LogOut className="size-4" />Sair da conta</button>
          </div>
        </div>
      </div>
    </>
  )
}
