export default async function handler(req: any, res: any) {
  try {
    const mod = await import('../server/index.ts')
    const app = mod.default
    return app(req, res)
  } catch (err: any) {
    console.error('[api/index] boot error', err)
    res.status(500).json({ error: 'boot_error', message: err?.message, stack: String(err?.stack || err).slice(0, 2000) })
  }
}
