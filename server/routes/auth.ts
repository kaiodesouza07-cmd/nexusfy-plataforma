import { Router } from 'express'
import { z } from 'zod'
import { db, audit, notify } from '../db.ts'
import {
  HttpError,
  authRequired,
  createSession,
  currentTokenHash,
  destroySession,
  hashPassword,
  verifyPassword,
} from '../security.ts'
import { handleZod, ensureIntegrations } from '../lib.ts'

export const authRouter = Router()

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  email: z.string().trim().email('Informe um e-mail válido.').max(160),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(128),
  phone: z.string().trim().max(30).optional().default(''),
})

const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe sua senha.'),
})

async function userPayload(id: number) {
  return await db.prepare('SELECT id, name, email, role, phone, avatar_color, created_at FROM users WHERE id = ?').get(id)
}

authRouter.post('/register', async (req, res, next) => {
  try {
    const data = handleZod(registerSchema, req.body)
    const exists = await db.prepare('SELECT id FROM users WHERE email = ?').get(data.email)
    if (exists) throw new HttpError(409, 'Este e-mail já está cadastrado.')

    const info = await db.prepare('INSERT INTO users (name, email, password_hash, phone) VALUES (?, ?, ?, ?)')
      .run(data.name, data.email.toLowerCase(), hashPassword(data.password), data.phone)
    const userId = Number(info.lastInsertRowid)
    await ensureIntegrations(userId)
    await notify(userId, 'Bem-vindo à Avantfy', 'Conecte seus fornecedores, escolha produtos validados e monte sua primeira loja.', 'success')
    await notify(userId, 'Passo 1: conecte os fornecedores', 'Acesse Integrações para configurar sua tag de afiliado do Mercado Livre e da Shopee.', 'info')
    await audit(userId, 'register', 'users', userId)

    await createSession(res, userId)
    res.status(201).json({ user: await userPayload(userId) })
  } catch (err) { next(err) }
})

authRouter.post('/login', async (req, res, next) => {
  try {
    const data = handleZod(loginSchema, req.body)
    const row = await db.prepare('SELECT id, email, password_hash FROM users WHERE email = ?').get(data.email) as
      | { id: number; email: string; password_hash: string }
      | undefined
    if (!row || !verifyPassword(data.password, row.password_hash)) {
      throw new HttpError(401, 'E-mail ou senha incorretos.')
    }
    await createSession(res, row.id)
    await audit(row.id, 'login', 'users', row.id)
    res.json({ user: await userPayload(row.id) })
  } catch (err) { next(err) }
})

authRouter.post('/logout', async (req, res, next) => {
  try {
    if (req.user) await audit(req.user.id, 'logout', 'users', req.user.id)
    await destroySession(req, res)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

authRouter.get('/me', async (req, res) => {
  res.json({ user: req.user ?? null })
})

authRouter.patch('/account', authRequired, async (req, res, next) => {
  try {
    const data = handleZod(z.object({
      name: z.string().trim().min(2).max(80).optional(),
      phone: z.string().trim().max(30).optional(),
      avatar_color: z.string().trim().max(60).optional(),
    }), req.body)
    const current = await userPayload(req.user!.id) as Record<string, unknown>
    await db.prepare('UPDATE users SET name = ?, phone = ?, avatar_color = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
      data.name ?? current.name,
      data.phone ?? current.phone,
      data.avatar_color ?? current.avatar_color,
      req.user!.id,
    )
    await audit(req.user!.id, 'update_account', 'users', req.user!.id)
    res.json({ user: await userPayload(req.user!.id) })
  } catch (err) { next(err) }
})

authRouter.post('/password', authRequired, async (req, res, next) => {
  try {
    const data = handleZod(z.object({
      current_password: z.string().min(1),
      new_password: z.string().min(8, 'A nova senha precisa ter pelo menos 8 caracteres.').max(128),
    }), req.body)
    const row = await db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string }
    if (!verifyPassword(data.current_password, row.password_hash)) {
      throw new HttpError(400, 'Senha atual incorreta.')
    }
    await db.prepare('UPDATE users SET password_hash = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(hashPassword(data.new_password), req.user!.id)
    // invalida outras sessões, mantendo a atual ativa
    await db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user!.id, currentTokenHash(req))
    await audit(req.user!.id, 'change_password', 'users', req.user!.id)
    res.json({ ok: true })
  } catch (err) { next(err) }
})
