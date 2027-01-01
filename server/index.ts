import 'dotenv/config'
import express, { type NextFunction, type Request, type Response } from 'express'
import cookieParser from 'cookie-parser'
import fs from 'node:fs'
import path from 'node:path'
import { db, audit, notify, initDb } from './db.ts'
import { attachUser, hashPassword, HttpError } from './security.ts'
import { authRouter } from './routes/auth.ts'
import { catalogRouter, publicRouter } from './routes/catalog.ts'
import { managementRouter, webhookRouter } from './routes/management.ts'
import { PLANS, PROVIDER_INFO } from '../shared/constants.ts'

const app = express()
const PORT = Number(process.env.PORT || 3001)

app.disable('x-powered-by')
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(attachUser)

// Limite simples contra força bruta em autenticação
const attempts = new Map<string, number[]>()
async function authLimiter(req: Request, _res: Response, next: NextFunction) {
  const key = `${req.ip}:${String(req.body?.email ?? '').toLowerCase()}`
  const now = Date.now()
  const list = (attempts.get(key) ?? []).filter((t) => now - t < 15 * 60_000)
  if (list.length >= 20) return next(new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos.'))
  list.push(now)
  attempts.set(key, list)
  next()
}
app.use('/api/auth/login', authLimiter)
app.use('/api/auth/register', authLimiter)

let bootstrapped: Promise<void> | null = null
async function bootstrap() {
  if (bootstrapped) return bootstrapped
  bootstrapped = (async () => {
    await initDb()
    // Bootstrap de conta administradora quando credenciais são fornecidas por ambiente
    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      const email = process.env.ADMIN_EMAIL.trim().toLowerCase()
      const existing = await db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined
      if (!existing) {
        const info = await db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
          .run('Administrador', email, hashPassword(process.env.ADMIN_PASSWORD), 'admin')
        await notify(Number(info.lastInsertRowid), 'Conta administrativa criada', 'Acesse o painel administrativo em /app/admin.', 'info')
        await audit(Number(info.lastInsertRowid), 'bootstrap_admin', 'users', email)
        console.log(`[avantfy] Conta administrativa criada: ${email}`)
      }
    }
  })()
  return bootstrapped
}

// Ensure DB is ready before handling API requests (important on Vercel/serverless cold start)
app.use('/api', async (_req, _res, next) => {
  try { await bootstrap(); next() } catch (err) { next(err) }
})

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'avantfy', time: new Date().toISOString(), db: db.driver, persistent: db.persistent }))
app.get('/api/config', (_req, res) => {
  res.json({
    plans: PLANS.map((p) => ({ slug: p.slug, name: p.name, storesLimit: p.storesLimit, checkoutUrl: p.checkoutUrl })),
    integrations: Object.fromEntries(
      (Object.keys(PROVIDER_INFO) as Array<keyof typeof PROVIDER_INFO>).map((k) => [
        k,
        {
          name: PROVIDER_INFO[k].name,
          configured: Boolean(process.env[PROVIDER_INFO[k].env.clientId] && process.env[PROVIDER_INFO[k].env.clientSecret]),
          requiredEnv: Object.values(PROVIDER_INFO[k].env),
          docs: PROVIDER_INFO[k].docs,
        },
      ]),
    ),
    localPaymentConfirmation: process.env.ALLOW_LOCAL_PAYMENT_CONFIRM === 'true',
    aiProviderConfigured: Boolean(process.env.AI_API_URL && process.env.AI_API_KEY),
  })
})

app.use('/api/auth', authRouter)
app.use('/api/public', publicRouter)
app.use('/api', catalogRouter)
app.use('/api', managementRouter)
app.use('/api/webhooks', webhookRouter)

// Ativos estáticos da referência (usados no preview e catálogo inicial)
const publicDir = path.resolve(process.cwd(), 'public')
app.use('/assets', express.static(path.join(publicDir, 'assets'), { maxAge: '7d' }))

const distDir = path.resolve(process.cwd(), 'dist')
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir))
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next()
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Endpoint não encontrado.')))

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details })
  }
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : ''
  if (code.startsWith('SQLITE_CONSTRAINT') || code === '23505') {
    return res.status(409).json({ error: 'Registro duplicado ou referência inválida.' })
  }
  console.error('[avantfy:error]', err)
  res.status(500).json({ error: 'Erro interno do servidor. Tente novamente.' })
})

export default app
export { bootstrap }

if (process.env.VERCEL !== '1') {
  bootstrap()
    .then(() => {
      app.listen(PORT, '127.0.0.1', () => {
        console.log(`[avantfy] API em http://127.0.0.1:${PORT} (db: ${db.driver}, persistent: ${db.persistent})`)
      })
    })
    .catch((err) => {
      console.error(err)
      process.exit(1)
    })
}
