import type { IconResult, StockPhotoResult } from './types'

const getPexelsKey = () => import.meta.env.VITE_PEXELS_API_KEY as string | undefined
const getUnsplashKey = () => import.meta.env.VITE_UNSPLASH_ACCESS_KEY as string | undefined

export async function searchStockPhotos(query: string, signal?: AbortSignal): Promise<StockPhotoResult[]> {
  const q = query.trim() || 'nature'
  const pexelsKey = getPexelsKey()
  if (pexelsKey) {
    try {
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=12`,
        { headers: { Authorization: pexelsKey }, signal }
      )
      if (res.ok) {
        const data = await res.json()
        return (data.photos ?? []).map((p: any) => ({
          id: String(p.id),
          url: p.src.large2x || p.src.large,
          thumbUrl: p.src.medium,
          alt: p.alt || q,
          photographer: p.photographer || 'Pexels',
          width: p.width || 1000,
          height: p.height || 800,
        }))
      }
    } catch {
      // Fall through to Unsplash / LoremFlickr
    }
  }

  const unsplashKey = getUnsplashKey()
  if (unsplashKey) {
    try {
      const res = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=12`,
        { headers: { Authorization: `Client-ID ${unsplashKey}` }, signal }
      )
      if (res.ok) {
        const data = await res.json()
        return (data.results ?? []).map((p: any) => ({
          id: String(p.id),
          url: p.urls.regular,
          thumbUrl: p.urls.small,
          alt: p.alt_description || q,
          photographer: p.user?.name || 'Unsplash',
          width: p.width || 1000,
          height: p.height || 800,
        }))
      }
    } catch {
      // Fall through to keyless Picsum/LoremFlickr
    }
  }

  // Keyless open fallback so Stock Photos always works out-of-the-box
  return Array.from({ length: 8 }, (_, idx) => {
    const seed = `${encodeURIComponent(q)}-${idx + 1}`
    return {
      id: `picsum-${seed}`,
      url: `https://picsum.photos/seed/${seed}/1000/800`,
      thumbUrl: `https://picsum.photos/seed/${seed}/320/240`,
      alt: `${q} photo ${idx + 1}`,
      photographer: 'Picsum',
      width: 1000,
      height: 800,
    }
  })
}

const BUILTIN_ICONS: IconResult[] = [
  {
    id: 'star',
    name: 'Star',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
  },
  {
    id: 'heart',
    name: 'Heart',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  },
  {
    id: 'bolt',
    name: 'Bolt',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
  },
  {
    id: 'sparkles',
    name: 'Sparkles',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z"/></svg>',
  },
  {
    id: 'check',
    name: 'Check Badge',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1010 10A10 10 0 0012 2zm-1.5 14.5l-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4z"/></svg>',
  },
  {
    id: 'arrow-right',
    name: 'Arrow',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M5 12h12.17l-4.58-4.59L14 6l7 7-7 7-1.41-1.41L17.17 13H5z"/></svg>',
  },
]

export async function searchIcons(query: string, signal?: AbortSignal): Promise<IconResult[]> {
  const q = query.trim()
  if (!q) return BUILTIN_ICONS

  try {
    const res = await fetch(
      `https://api.iconify.design/search?query=${encodeURIComponent(q)}&limit=12`,
      { signal }
    )
    if (!res.ok) return BUILTIN_ICONS
    const data = await res.json()
    const iconNames: string[] = data.icons ?? []
    if (iconNames.length === 0) return BUILTIN_ICONS

    const fetched = await Promise.all(
      iconNames.slice(0, 12).map(async (fullName) => {
        const [prefix, name] = fullName.split(':')
        const svgRes = await fetch(`https://api.iconify.design/${prefix}/${name}.svg`, { signal })
        const svg = await svgRes.text()
        return { id: fullName, name, svg }
      })
    )
    return fetched.filter((i) => i.svg.includes('<svg'))
  } catch {
    return BUILTIN_ICONS
  }
}
