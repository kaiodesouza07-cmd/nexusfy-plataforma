export default async function handler(_req: any, res: any) {
  try {
    const mod = await import('../server/db.ts')
    res.json({ ok: true, driver: mod.db.driver, persistent: mod.db.persistent, node: process.version })
  } catch (err: any) {
    res.status(500).json({ error: err?.message, stack: String(err?.stack || err).slice(0, 1500), node: process.version })
  }
}
