export interface CandidateMask {
  id: string
  mask: Uint8Array
  area: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  confidence: number
  source: 'sam' | 'isnet'
}

export function computeMaskIoU(a: Uint8Array, b: Uint8Array): number {
  let inter = 0
  let union = 0
  for (let i = 0; i < a.length; i++) {
    const va = a[i] > 0
    const vb = b[i] > 0
    if (va && vb) inter++
    if (va || vb) union++
  }
  return union === 0 ? 0 : inter / union
}

/**
 * Non-Maximum Suppression across candidate masks (IoU >= threshold).
 * Keeps higher-confidence masks and suppresses near-duplicates.
 */
export function applyNmsToMasks(
  candidates: CandidateMask[],
  iouThreshold = 0.85
): CandidateMask[] {
  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence || b.area - a.area)
  const kept: CandidateMask[] = []

  for (const cand of sorted) {
    const isDuplicate = kept.some((k) => computeMaskIoU(k.mask, cand.mask) >= iouThreshold)
    if (!isDuplicate) {
      kept.push(cand)
    }
  }
  return kept
}

/**
 * Order layers by real stacking (occlusion analysis):
 * Larger / enclosing layers sit lower (earlier in array), smaller / foreground
 * overlapping layers sit higher (later in array).
 */
export function orderMasksByOcclusion(masks: CandidateMask[]): CandidateMask[] {
  return [...masks].sort((a, b) => {
    const aContainsB =
      a.minX <= b.minX && a.minY <= b.minY && a.maxX >= b.maxX && a.maxY >= b.maxY
    const bContainsA =
      b.minX <= a.minX && b.minY <= a.minY && b.maxX >= a.maxX && b.maxY >= a.maxY
    if (aContainsB && !bContainsA) return -1
    if (bContainsA && !aContainsB) return 1
    // Larger area generally sits behind smaller foreground details
    return b.area - a.area
  })
}

/**
 * Full-resolution connected-component extraction on soft alpha buffer.
 * Preserves soft alpha (>= minAlpha, default 2) and keeps small ornaments down to 0.02% of area.
 */
export function extractSoftComponents(
  alphaBuffer: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  minAlpha = 2,
  minAreaRatio = 0.0002
): CandidateMask[] {
  const total = width * height
  const minArea = Math.max(4, Math.floor(total * minAreaRatio))
  const labels = new Int32Array(total)
  const qx = new Int32Array(total)
  const qy = new Int32Array(total)
  const results: CandidateMask[] = []
  let currentLabel = 0

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (alphaBuffer[idx] >= minAlpha && labels[idx] === 0) {
        currentLabel++
        let head = 0
        let tail = 0
        qx[tail] = x
        qy[tail] = y
        tail++
        labels[idx] = currentLabel

        let minX = x,
          minY = y,
          maxX = x,
          maxY = y,
          area = 0,
          alphaSum = 0

        while (head < tail) {
          const cx = qx[head]
          const cy = qy[head]
          head++
          const ci = cy * width + cx
          area++
          alphaSum += alphaBuffer[ci]
          if (cx < minX) minX = cx
          if (cy < minY) minY = cy
          if (cx > maxX) maxX = cx
          if (cy > maxY) maxY = cy

          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy
            if (ny < 0 || ny >= height) continue
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue
              const nx = cx + dx
              if (nx < 0 || nx >= width) continue
              const ni = ny * width + nx
              if (alphaBuffer[ni] >= minAlpha && labels[ni] === 0) {
                labels[ni] = currentLabel
                qx[tail] = nx
                qy[tail] = ny
                tail++
              }
            }
          }
        }

        if (area >= minArea) {
          const mask = new Uint8Array(total)
          for (let py = minY; py <= maxY; py++) {
            for (let px = minX; px <= maxX; px++) {
              const pi = py * width + px
              if (labels[pi] === currentLabel) {
                mask[pi] = alphaBuffer[pi]
              }
            }
          }
          results.push({
            id: `comp-${currentLabel}`,
            mask,
            area,
            minX,
            minY,
            maxX,
            maxY,
            confidence: Math.min(1, alphaSum / (area * 255) + 0.35),
            source: 'isnet',
          })
        }
      }
    }
  }

  return results
}
