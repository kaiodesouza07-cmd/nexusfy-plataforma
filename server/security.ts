import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Request, Response, NextFunction } from 'express'
import { db } from './db.ts'

export class HttpError extends Error {
  status: number
  details?: unknown
  constructor(status: number, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.details = details
  }
}

const dataDir = path.resolve(process.cwd(), 'data')
function getAppSecret(): string {
  if (process.env.APP_SECRET) return process.env.APP_SECRET
  const secretPath = path.join(dataDir, '.secret')
  if (!fs.existsSync(secretPath)) {
    fs.writeFileSync(secretPath, crypto.randomBytes(48).toString('hex'), { mode: 0o600 })
  }
  return fs.readFileSync(secretPath, 'utf8').trim()
}
const key = crypto.createHash('sha256').update(getAppSecret()).digest()

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [algo, saltHex, hashHex] = stored.split('$')
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, 'hex')
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length)
  return crypto.timingSafeEqual(expected, actual)
}

export function encrypt(plain: string): string {
  if (!plain) return ''
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return `${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${enc.toString('hex')}`
}

export function decrypt(encoded: string): string {
  if (!encoded) return ''
  const [ivHex, tagHex, dataHex] = encoded.split('.')
  if (!ivHex || !tagHex || !dataHex) return ''
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'))
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
  return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8')
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export interface SessionUser {
  id: number
  name: string
  email: string
  role: 'user' | 'admin'
  phone: string
  avatar_color: string
  created_at: string
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser
    }
  }
}

export const COOKIE_NAME = 'nexusfy_session'
const SESSION_DAYS = 14

export async function createSession(res: Response, userId: number) {
  const token = crypto.randomBytes(32).toString('hex')
  const expires = new Date(Date.now() + SESSION_DAYS * 86400 * 1000)
  await db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    sha256(token),
    expires.toISOString(),
  )
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    expires,
    path: '/',
  })
  return token
}

export function currentTokenHash(req: Request): string {
  const token = req.cookies?.[COOKIE_NAME]
  return token ? sha256(token) : ''
}

export async function destroySession(req: Request, res: Response) {
  const tokenHash = currentTokenHash(req)
  if (tokenHash) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
  res.clearCookie(COOKIE_NAME, { path: '/' })
}

export async function attachUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME]
    if (token) {
      const row = await db.prepare(`
        SELECT u.id, u.name, u.email, u.role, u.phone, u.avatar_color, u.created_at
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
      `).get(sha256(token), new Date().toISOString()) as SessionUser | undefined
      if (row) req.user = { ...row }
    }
    next()
  } catch (err) {
    next(err)
  }
}

export async function authRequired(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Faça login para continuar.'))
  next()
}

export async function adminRequired(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Faça login para continuar.'))
  if (req.user.role !== 'admin') return next(new HttpError(403, 'Acesso restrito ao administrador.'))
  next()
}
