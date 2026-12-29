import crypto from 'node:crypto'

export interface AssetResult {
  svg: string
  engine: 'local' | 'api'
  note: string
}

const PALETTES = [
  ['oklch(91% .19 100)', 'oklch(20.8% .042 265.755)', 'oklch(45% .09 80)'],
  ['oklch(87% .14 95)', 'oklch(24% .05 260)', 'oklch(63% .21 35)'],
  ['oklch(90% .12 120)', 'oklch(18% .04 265)', 'oklch(55% .15 150)'],
  ['oklch(92% .10 85)', 'oklch(22% .06 270)', 'oklch(45% .15 265)'],
]

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function generateLocalAsset(kind: 'logo' | 'banner', name: string, prompt = ''): string {
  const seed = hash(name + prompt)
  const [bg, ink, accent] = PALETTES[seed % PALETTES.length]
  const label = esc((name || 'Minha Loja').slice(0, 28))
  const initials = esc((name || 'ML').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join(''))

  if (kind === 'logo') {
    const shapes = seed % 3
    const emblem = shapes === 0
      ? `<circle cx="80" cy="80" r="54" fill="${ink}"/><text x="80" y="98" text-anchor="middle" font-size="48" font-weight="800" font-family="Plus Jakarta Sans, sans-serif" fill="${bg}">${initials}</text>`
      : shapes === 1
      ? `<rect x="28" y="28" width="104" height="104" rx="30" fill="${ink}"/><text x="80" y="98" text-anchor="middle" font-size="48" font-weight="800" font-family="Plus Jakarta Sans, sans-serif" fill="${bg}">${initials}</text>`
      : `<path d="M80 22 132 52v56L80 138 28 108V52Z" fill="${ink}"/><text x="80" y="98" text-anchor="middle" font-size="44" font-weight="800" font-family="Plus Jakarta Sans, sans-serif" fill="${bg}">${initials}</text>`
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="${label}"><rect width="160" height="160" rx="36" fill="${bg}"/>${emblem}<circle cx="132" cy="32" r="12" fill="${accent}"/></svg>`
  }

  const strip = Array.from({ length: 14 }, (_, i) =>
    `<circle cx="${40 + i * 56}" cy="${i % 2 ? 140 : 48}" r="${8 + ((seed + i) % 10)}" fill="${accent}" opacity="${(0.08 + (i % 4) * 0.04).toFixed(2)}"/>`
  ).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 240" width="800" height="240" role="img" aria-label="Banner ${label}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${accent}" stop-opacity="0.55"/></linearGradient></defs><rect width="800" height="240" rx="28" fill="url(#g)"/>${strip}<rect x="40" y="40" width="48" height="48" rx="14" fill="${ink}"/><text x="64" y="73" text-anchor="middle" font-size="24" font-weight="800" font-family="Plus Jakarta Sans, sans-serif" fill="${bg}">${initials}</text><text x="106" y="74" font-size="28" font-weight="800" font-family="Plus Jakarta Sans, sans-serif" fill="${ink}">${label}</text><text x="42" y="142" font-size="44" font-weight="800" font-family="Plus Jakarta Sans, sans-serif" fill="${ink}">Achados que já vendem</text><text x="42" y="180" font-size="18" font-weight="500" font-family="Plus Jakarta Sans, sans-serif" fill="${ink}" opacity="0.75">Mercado Livre + Shopee · num lugar só</text></svg>`
}

/** Remove qualquer conteúdo executável de um SVG vindo de provedor externo */
export function sanitizeSvg(raw: string): string | null {
  let svg = raw.trim()
  const match = svg.match(/<svg[\s\S]*<\/svg>/i)
  if (!match) return null
  svg = match[0]
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/<image[^>]*href\s*=\s*("[^"]*"|'[^']*')[^>]*>/gi, '')
  return /^<svg[\s>]/i.test(svg) ? svg : null
}

export async function generateAsset(
  kind: 'logo' | 'banner',
  name: string,
  prompt = '',
): Promise<AssetResult> {
  const apiUrl = process.env.AI_API_URL
  const apiKey = process.env.AI_API_KEY
  const model = process.env.AI_MODEL || 'gpt-4o-mini'

  if (apiUrl && apiKey) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20000)
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: 'Você gera apenas SVG estático, seguro, sem script, sem imagem externa, usando viewBox e cores oklch ou hex. Responda somente com o código SVG.',
            },
            {
              role: 'user',
              content: `Crie um ${kind === 'logo' ? 'logo quadrado 160x160' : 'banner 800x240'} para a loja "${name}". Estilo: ${prompt || 'moderno, minimalista, cores amarelo-lima e grafite'}. Use a marca "≡Nexusfy" apenas se pedido; prefira o nome da loja.`,
            },
          ],
          temperature: 0.7,
        }),
      })
      clearTimeout(timer)
      if (response.ok) {
        const json = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
        const content = json.choices?.[0]?.message?.content ?? ''
        const safe = sanitizeSvg(content)
        if (safe) return { svg: safe, engine: 'api', note: 'Gerado pelo provedor de IA configurado.' }
      }
    } catch {
      // fallback local transparente
    }
  }
  return {
    svg: generateLocalAsset(kind, name, prompt),
    engine: 'local',
    note: 'Gerado pelo renderizador local (configure AI_API_URL e AI_API_KEY para usar um provedor de IA externo).',
  }
}

export function tokenId() {
  return crypto.randomBytes(6).toString('hex')
}
