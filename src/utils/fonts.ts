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

const loadedFonts = new Set<string>(['Inter'])

export function loadGoogleFont(fontName: string): void {
  const cleanName = fontName.split(',')[0].replace(/['"]/g, '').trim()
  if (!cleanName || loadedFonts.has(cleanName)) return
  loadedFonts.add(cleanName)

  const linkId = `gf-${cleanName.toLowerCase().replace(/\s+/g, '-')}`
  if (document.getElementById(linkId)) return

  const link = document.createElement('link')
  link.id = linkId
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(cleanName)}:wght@400;600;700&display=swap`
  document.head.appendChild(link)
}
