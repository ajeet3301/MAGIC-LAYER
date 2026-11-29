import { GOOGLE_FONTS, loadGoogleFont } from './fonts'

export interface TextVerificationResult {
  matched: boolean
  bestFont: string
  bestWeight: '400' | 'bold'
  matchScore: number
  inkColor: string
  glyphMask: Uint8Array
}

/**
 * Compute binary glyph mask from a crop (RGBA) by contrasting against the
 * median border color, and estimate dominant ink color via 2-means clustering
 * on the foreground glyph pixels (never the box border).
 */
export function extractGlyphMaskAndInk(
  origData: Uint8ClampedArray,
  imgWidth: number,
  imgHeight: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { glyphMask: Uint8Array; bw: number; bh: number; inkColor: string; inkRatio: number } {
  const cx0 = Math.max(0, Math.floor(x0))
  const cy0 = Math.max(0, Math.floor(y0))
  const cx1 = Math.min(imgWidth - 1, Math.ceil(x1))
  const cy1 = Math.min(imgHeight - 1, Math.ceil(y1))
  const bw = Math.max(1, cx1 - cx0 + 1)
  const bh = Math.max(1, cy1 - cy0 + 1)

  // Sample border pixels to estimate local background
  let bgR = 0,
    bgG = 0,
    bgB = 0,
    bgCount = 0
  for (let x = cx0; x <= cx1; x++) {
    for (const y of [cy0, cy1]) {
      const i = (y * imgWidth + x) * 4
      bgR += origData[i]
      bgG += origData[i + 1]
      bgB += origData[i + 2]
      bgCount++
    }
  }
  bgR /= Math.max(1, bgCount)
  bgG /= Math.max(1, bgCount)
  bgB /= Math.max(1, bgCount)

  const glyphMask = new Uint8Array(bw * bh)
  const inkPixels: [number, number, number][] = []

  for (let y = 0; y < bh; y++) {
    const oy = cy0 + y
    for (let x = 0; x < bw; x++) {
      const ox = cx0 + x
      const i = (oy * imgWidth + ox) * 4
      const r = origData[i]
      const g = origData[i + 1]
      const b = origData[i + 2]
      const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2)
      if (dist > 34) {
        glyphMask[y * bw + x] = 1
        inkPixels.push([r, g, b])
      }
    }
  }

  const inkColor = kMeansDominantColor(inkPixels)
  const inkRatio = inkPixels.length / Math.max(1, bw * bh)

  return { glyphMask, bw, bh, inkColor, inkRatio }
}

/**
 * 2-cluster k-means on glyph pixels to find the true dominant ink color.
 */
export function kMeansDominantColor(pixels: [number, number, number][]): string {
  if (pixels.length === 0) return '#000000'
  let c1: [number, number, number] = [...pixels[0]]
  let c2: [number, number, number] = [...pixels[pixels.length - 1]]

  for (let iter = 0; iter < 6; iter++) {
    let s1 = [0, 0, 0],
      n1 = 0
    let s2 = [0, 0, 0],
      n2 = 0
    for (const [r, g, b] of pixels) {
      const d1 = (r - c1[0]) ** 2 + (g - c1[1]) ** 2 + (b - c1[2]) ** 2
      const d2 = (r - c2[0]) ** 2 + (g - c2[1]) ** 2 + (b - c2[2]) ** 2
      if (d1 <= d2) {
        s1[0] += r
        s1[1] += g
        s1[2] += b
        n1++
      } else {
        s2[0] += r
        s2[1] += g
        s2[2] += b
        n2++
      }
    }
    if (n1 > 0) c1 = [s1[0] / n1, s1[1] / n1, s1[2] / n1]
    if (n2 > 0) c2 = [s2[0] / n2, s2[1] / n2, s2[2] / n2]
  }

  // Pick larger / higher-contrast cluster
  let count1 = 0
  let count2 = 0
  for (const [r, g, b] of pixels) {
    const d1 = (r - c1[0]) ** 2 + (g - c1[1]) ** 2 + (b - c1[2]) ** 2
    const d2 = (r - c2[0]) ** 2 + (g - c2[1]) ** 2 + (b - c2[2]) ** 2
    if (d1 <= d2) count1++
    else count2++
  }

  const best = count1 >= count2 ? c1 : c2
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${toHex(best[0])}${toHex(best[1])}${toHex(best[2])}`
}

/**
 * Compute Intersection-over-Union between two binary glyph masks.
 */
export function computeGlyphMaskIoU(maskA: Uint8Array, maskB: Uint8Array): number {
  const len = Math.min(maskA.length, maskB.length)
  let inter = 0
  let union = 0
  for (let i = 0; i < len; i++) {
    const a = maskA[i] > 0
    const b = maskB[i] > 0
    if (a && b) inter++
    if (a || b) union++
  }
  return union === 0 ? 0 : inter / union
}

/**
 * Render candidate text across our Google Fonts library and compare against the
 * source glyph mask. Rejects stylized/ornate scripts below `threshold` so they
 * fall back to a clean raster layer instead of wrong editable text.
 */
export async function verifyTextCandidate(
  text: string,
  origData: Uint8ClampedArray,
  imgWidth: number,
  imgHeight: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  threshold = 0.42
): Promise<TextVerificationResult> {
  const { glyphMask, bw, bh, inkColor, inkRatio } = extractGlyphMaskAndInk(
    origData,
    imgWidth,
    imgHeight,
    x0,
    y0,
    x1,
    y1
  )

  let bestFont = GOOGLE_FONTS[0].family
  let bestWeight: '400' | 'bold' = inkRatio > 0.28 ? 'bold' : '400'
  let bestScore = 0

  if (typeof document !== 'undefined' && bw >= 8 && bh >= 8) {
    const canvas = document.createElement('canvas')
    canvas.width = bw
    canvas.height = bh
    const ctx = canvas.getContext('2d')!
    const fontSize = Math.max(10, Math.round(bh * 0.78))

    for (const fontOpt of GOOGLE_FONTS) {
      for (const weight of ['400', 'bold'] as const) {
        await loadGoogleFont(fontOpt.family, weight === 'bold' ? '700' : '400')
        ctx.clearRect(0, 0, bw, bh)
        ctx.font = `${weight === 'bold' ? 'bold' : 'normal'} ${fontSize}px ${fontOpt.family}`
        ctx.fillStyle = '#000000'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, 0, bh / 2, bw)

        const rendered = ctx.getImageData(0, 0, bw, bh).data
        const renderedMask = new Uint8Array(bw * bh)
        for (let i = 0; i < bw * bh; i++) {
          if (rendered[i * 4 + 3] > 64) renderedMask[i] = 1
        }

        const iou = computeGlyphMaskIoU(glyphMask, renderedMask)
        if (iou > bestScore) {
          bestScore = iou
          bestFont = fontOpt.family
          bestWeight = weight
        }
      }
    }
  }

  return {
    matched: bestScore >= threshold,
    bestFont,
    bestWeight,
    matchScore: +bestScore.toFixed(3),
    inkColor,
    glyphMask,
  }
}

/**
 * Create a clean transparent PNG crop of the text glyphs for raster fallback
 * ("Text (image): Abhivyanjana") when stylized script fails font verification.
 */
export function extractTextRasterDataUrl(
  origData: Uint8ClampedArray,
  glyphMask: Uint8Array,
  imgWidth: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number
): string {
  const cx0 = Math.max(0, Math.floor(x0))
  const cy0 = Math.max(0, Math.floor(y0))
  const canvas = document.createElement('canvas')
  canvas.width = bw
  canvas.height = bh
  const ctx = canvas.getContext('2d')!
  const out = ctx.createImageData(bw, bh)

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (glyphMask[y * bw + x] === 1) {
        const src = ((cy0 + y) * imgWidth + (cx0 + x)) * 4
        const dst = (y * bw + x) * 4
        out.data[dst] = origData[src]
        out.data[dst + 1] = origData[src + 1]
        out.data[dst + 2] = origData[src + 2]
        out.data[dst + 3] = 255
      }
    }
  }
  ctx.putImageData(out, 0, 0)
  return canvas.toDataURL('image/png')
}
