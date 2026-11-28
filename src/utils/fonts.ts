import type { LayerItem } from '../types'

export interface GoogleFontOption {
  name: string
  family: string
  category: 'sans-serif' | 'serif' | 'display' | 'monospace' | 'handwriting'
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

export function getGoogleFontCssUrl(fontNames: string[]): string {
  const unique = Array.from(new Set(fontNames.map(extractFontName).filter(Boolean)))
  const params = unique
    .map((n) => `family=${encodeURIComponent(n)}:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400;1,700`)
    .join('&')
  return `https://fonts.googleapis.com/css2?${params}&display=swap`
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
    let link = document.getElementById(linkId) as HTMLLinkElement | null

    if (!link) {
      link = document.createElement('link')
      link.id = linkId
      link.rel = 'stylesheet'
      link.href = getGoogleFontCssUrl([cleanName])
      const loaded = new Promise<void>((resolve) => {
        link!.addEventListener('load', () => resolve(), { once: true })
        link!.addEventListener('error', () => resolve(), { once: true })
      })
      document.head.appendChild(link)
      await loaded
    }

    if (typeof document !== 'undefined' && 'fonts' in document) {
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
