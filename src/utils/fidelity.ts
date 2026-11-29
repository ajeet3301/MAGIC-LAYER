import type { LayerItem } from '../types'

export interface FidelityReport {
  fidelityScore: number // 0..100 (e.g. 99.8)
  meanDeltaE: number // CIE76 mean ΔE
  outlierCount: number // pixels with any channel diff > 8/255
  outlierPct: number // percentage 0..100
  passed: boolean // meanDeltaE <= 1.0 && outlierPct <= 0.1
}

export interface RasterLayerData {
  x: number
  y: number
  width: number
  height: number
  opacity: number
  visible: boolean
  data: Uint8ClampedArray
}

function srgbToLinear(c: number): number {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

function fLab(t: number): number {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbToLinear(r)
  const gl = srgbToLinear(g)
  const bl = srgbToLinear(b)

  // D65 reference white
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047
  const y = (0.2126729 * rl + 0.7151522 * gl + 0.072175 * bl) / 1.0
  const z = (0.0193339 * rl + 0.119192 * gl + 0.9503041 * bl) / 1.08883

  const fx = fLab(x)
  const fy = fLab(y)
  const fz = fLab(z)

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export function deltaE76(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  if (r1 === r2 && g1 === g2 && b1 === b2) return 0
  const [L1, a1, b1Lab] = rgbToLab(r1, g1, b1)
  const [L2, a2, b2Lab] = rgbToLab(r2, g2, b2)
  const dL = L1 - L2
  const da = a1 - a2
  const db = b1Lab - b2Lab
  return Math.sqrt(dL * dL + da * da + db * db)
}

/**
 * Pure pixel-buffer Porter-Duff source-over compositor (works in both Browser & Node/Vitest).
 */
export function compositeRasterLayers(
  layers: RasterLayerData[],
  width: number,
  height: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4)
  // Base opaque white canvas
  for (let i = 0; i < width * height; i++) {
    const p = i * 4
    out[p] = 255
    out[p + 1] = 255
    out[p + 2] = 255
    out[p + 3] = 255
  }

  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue
    const x0 = Math.max(0, Math.round(layer.x))
    const y0 = Math.max(0, Math.round(layer.y))
    const x1 = Math.min(width, Math.round(layer.x + layer.width))
    const y1 = Math.min(height, Math.round(layer.y + layer.height))

    for (let y = y0; y < y1; y++) {
      const ly = y - Math.round(layer.y)
      if (ly < 0 || ly >= layer.height) continue
      for (let x = x0; x < x1; x++) {
        const lx = x - Math.round(layer.x)
        if (lx < 0 || lx >= layer.width) continue

        const srcIdx = (ly * layer.width + lx) * 4
        const a = (layer.data[srcIdx + 3] / 255) * layer.opacity
        if (a <= 0) continue

        const dstIdx = (y * width + x) * 4
        if (a >= 0.999) {
          out[dstIdx] = layer.data[srcIdx]
          out[dstIdx + 1] = layer.data[srcIdx + 1]
          out[dstIdx + 2] = layer.data[srcIdx + 2]
          out[dstIdx + 3] = 255
        } else {
          const inv = 1 - a
          out[dstIdx] = Math.round(layer.data[srcIdx] * a + out[dstIdx] * inv)
          out[dstIdx + 1] = Math.round(layer.data[srcIdx + 1] * a + out[dstIdx + 1] * inv)
          out[dstIdx + 2] = Math.round(layer.data[srcIdx + 2] * a + out[dstIdx + 2] * inv)
          out[dstIdx + 3] = 255
        }
      }
    }
  }

  return out
}

export function computeFidelity(
  origRgba: Uint8ClampedArray,
  compRgba: Uint8ClampedArray,
  width: number,
  height: number
): FidelityReport {
  const totalPixels = Math.max(1, width * height)
  let sumDeltaE = 0
  let outlierCount = 0

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4
    const r1 = origRgba[p]
    const g1 = origRgba[p + 1]
    const b1 = origRgba[p + 2]
    const r2 = compRgba[p]
    const g2 = compRgba[p + 1]
    const b2 = compRgba[p + 2]

    const maxDiff = Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2))
    if (maxDiff > 8) outlierCount++
    if (maxDiff > 0) {
      sumDeltaE += deltaE76(r1, g1, b1, r2, g2, b2)
    }
  }

  const meanDeltaE = sumDeltaE / totalPixels
  const outlierPct = (outlierCount / totalPixels) * 100
  const fidelityScore = Math.max(0, Math.min(100, +(100 - outlierPct - meanDeltaE * 0.5).toFixed(2)))
  const passed = meanDeltaE <= 1.0 && outlierPct <= 0.1

  return {
    fidelityScore,
    meanDeltaE: +meanDeltaE.toFixed(4),
    outlierCount,
    outlierPct: +outlierPct.toFixed(4),
    passed,
  }
}

/**
 * Extract any pixels where composite differs from original (> threshold) into a
 * tight bounding-box Residual raster buffer so flattening reproduces the source.
 */
export function buildResidualRaster(
  origRgba: Uint8ClampedArray,
  compRgba: Uint8ClampedArray,
  width: number,
  height: number,
  channelThreshold = 4
): { x: number; y: number; width: number; height: number; data: Uint8ClampedArray } | null {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let diffCount = 0

  const diffMask = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const p = i * 4
      const d = Math.max(
        Math.abs(origRgba[p] - compRgba[p]),
        Math.abs(origRgba[p + 1] - compRgba[p + 1]),
        Math.abs(origRgba[p + 2] - compRgba[p + 2])
      )
      if (d > channelThreshold) {
        diffMask[i] = 1
        diffCount++
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }

  if (diffCount === 0 || maxX < minX || maxY < minY) return null

  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  const data = new Uint8ClampedArray(bw * bh * 4)

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const oi = (minY + y) * width + (minX + x)
      if (diffMask[oi] === 1) {
        const src = oi * 4
        const dst = (y * bw + x) * 4
        data[dst] = origRgba[src]
        data[dst + 1] = origRgba[src + 1]
        data[dst + 2] = origRgba[src + 2]
        data[dst + 3] = 255
      }
    }
  }

  return { x: minX, y: minY, width: bw, height: bh, data }
}

/**
 * Browser helper: decode LayerItem[] imageData URLs into RasterLayerData[] for fidelity check.
 */
export async function rasterizeLayersForFidelity(
  layers: LayerItem[],
  width: number,
  height: number
): Promise<RasterLayerData[]> {
  const results: RasterLayerData[] = []

  for (const layer of layers) {
    if (!layer.visible) continue
    if ((layer.type === 'image' || layer.type === 'background') && layer.imageData) {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.crossOrigin = 'anonymous'
        el.onload = () => resolve(el)
        el.onerror = reject
        el.src = layer.imageData!
      })
      const w = Math.max(1, Math.round(layer.width))
      const h = Math.max(1, Math.round(layer.height))
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      results.push({
        x: layer.x,
        y: layer.y,
        width: w,
        height: h,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        data: ctx.getImageData(0, 0, w, h).data,
      })
    } else if (layer.type === 'background') {
      const c = document.createElement('canvas')
      c.width = width
      c.height = height
      const ctx = c.getContext('2d')!
      ctx.fillStyle = layer.backgroundColor ?? '#ffffff'
      ctx.fillRect(0, 0, width, height)
      results.push({
        x: 0,
        y: 0,
        width,
        height,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        data: ctx.getImageData(0, 0, width, height).data,
      })
    }
  }

  return results
}
