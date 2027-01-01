export default async function handler(req: any, res: any) {
  try {
    const mod = await import('../server/index.ts')
    const app = (mod as any).default ?? mod
    return app(req, res)
  } catch (err: any) {
    console.error('[avantfy] boot error', err)
    res.statusCode = 500
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({
      error: 'Function boot error',
      message: err?.message || String(err),
      stack: String(err?.stack || err).slice(0, 4000),
      node: process.version,
    }))
  }
}
