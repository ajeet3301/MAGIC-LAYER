import type { LayerItem } from '../types'

export interface GoogleFontOption {
  name: string
  family: string
  category: 'sans-serif' | 'serif' | 'display' | 'monospace' | 'handwriting'
}

/**
 * Weights that actually exist on Google Fonts for each family we ship.
 * IMPORTANT: the css2 API answers HTTP 400 if you ask for a weight/axis a
 * family doesn't have (e.g. italics for Bebas Neue or weight 300 for Playfair),
 * and then the browser silently falls back to a default font. So only request
 * what exists. Fonts not listed here are requested plainly (always valid).
 */
const FONT_WEIGHTS: Record<string, number[]> = {
  Inter: [400, 500, 600, 700],
  Poppins: [400, 500, 600, 700],
  Montserrat: [400, 500, 600, 700],
  Roboto: [400, 500, 700],
  'Space Grotesk': [400, 500, 600, 700],
  'Playfair Display': [400, 500, 600, 700],
  Merriweather: [400, 700],
  Oswald: [400, 500, 600, 700],
  'Bebas Neue': [400],
  Lobster: [400],
  Pacifico: [400],
  'JetBrains Mono': [400, 500, 600, 700],
}

export const GOOGLE_FONTS: GoogleFontOption[] = [
  { name: 'Inter', family: 'Inter, sans-serif', category: 'sans-serif' },
  { name: 'Poppins', family: 'Poppins, sans-serif', category: 'sans-serif' },
  { name: 'Montserrat', family: 'Montserrat, sans-serif', category: 'sans-serif' },
  { name: 'Roboto', family: 'Roboto, sans-serif', category: 'sans-serif' },
  { name: 'Space Grotesk', family: '"Space Grotesk", sans-serif', category: 'sans-serif' },
  { name: 'Playfair Display', family: '"Playfair Display", serif', category: 'serif' },
  { name: 'Merriweather', family: 'Merriweather, serif', category: 'serif' },
  { name: 'Oswald', family: 'Oswald, sans-serif', category: 'display' },
  { name: 'Bebas Neue', family: '"Bebas Neue", sans-serif', category: 'display' },
  { name: 'Lobster', family: 'Lobster, cursive', category: 'handwriting' },
  { name: 'Pacifico', family: 'Pacifico, cursive', category: 'handwriting' },
  { name: 'JetBrains Mono', family: '"JetBrains Mono", monospace', category: 'monospace' },
]

const pendingLoads = new Map<string, Promise<void>>()

export function extractFontName(fontFamily: string): string {
  return fontFamily.split(',')[0].replace(/['"]/g, '').trim()
}

function familyParam(name: string, plain = false): string {
  const encoded = encodeURIComponent(name).replace(/%20/g, '+')
  const weights = FONT_WEIGHTS[name]
  if (plain || !weights || weights.length === 0 || (weights.length === 1 && weights[0] === 400)) {
    return `family=${encoded}`
  }
  return `family=${encoded}:wght@${weights.join(';')}`
}

/** Build a Google Fonts css2 URL that only asks for weights the font really has. */
export function getGoogleFontCssUrl(fontNames: string[], plain = false): string {
  const unique = Array.from(new Set(fontNames.map(extractFontName).filter(Boolean)))
  return `https://fonts.googleapis.com/css2?${unique.map((n) => familyParam(n, plain)).join('&')}&display=swap`
}

function injectFontLink(id: string, href: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    link.href = href
    link.addEventListener('load', () => resolve(true), { once: true })
    link.addEventListener('error', () => resolve(false), { once: true })
    document.head.appendChild(link)
  })
}

export async function loadGoogleFont(
  fontFamily: string,
  weight = '400',
  style = 'normal'
): Promise<void> {
  if (typeof document === 'undefined') return
  const cleanName = extractFontName(fontFamily)
  if (!cleanName) return

  const key = `${cleanName}:${weight}:${style}`
  const existingPromise = pendingLoads.get(key)
  if (existingPromise) return existingPromise

  const promise = (async () => {
    const linkId = `gf-${cleanName.toLowerCase().replace(/\s+/g, '-')}`
    if (!document.getElementById(linkId)) {
      let ok = await injectFontLink(linkId, getGoogleFontCssUrl([cleanName]))
      if (!ok) {
        // Retry with the plain (400-only) URL, which Google always accepts
        document.getElementById(linkId)?.remove()
        ok = await injectFontLink(linkId, getGoogleFontCssUrl([cleanName], true))
        if (!ok) {
          document.getElementById(linkId)?.remove()
          pendingLoads.delete(key) // allow a later retry (e.g. back online)
          return
        }
      }
    }

    if ('fonts' in document) {
      try {
        await Promise.all([
          document.fonts.load(`${style} ${weight} 16px "${cleanName}"`),
          document.fonts.load(`normal 400 16px "${cleanName}"`),
          document.fonts.load(`normal 700 16px "${cleanName}"`),
        ])
        await document.fonts.ready
      } catch {
        // Ignore font load errors for offline/system fonts
      }
    }
  })()

  pendingLoads.set(key, promise)
  return promise
}

export async function preloadProjectFonts(layers: LayerItem[]): Promise<void> {
  const tasks: Promise<void>[] = []
  for (const layer of layers) {
    if (layer.type === 'text' && layer.fontFamily) {
      tasks.push(loadGoogleFont(layer.fontFamily, layer.fontWeight === 'bold' ? '700' : layer.fontWeight ?? '400'))
    }
  }
  await Promise.all(tasks)
}
