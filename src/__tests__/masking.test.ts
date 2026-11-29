import { describe, it, expect } from 'vitest'
import {
  applyNmsToMasks,
  extractSoftComponents,
  orderMasksByOcclusion,
  type CandidateMask,
} from '../utils/masking'

describe('Phase 2 masking: soft alpha, small ornaments, NMS, and occlusion order', () => {
  it('keeps small elements below 0.8% of image area (down to 0.02%) and preserves soft alpha < 24', () => {
    const w = 200
    const h = 200 // 40,000 pixels; 0.8% = 320px, 0.02% = 8px
    const alpha = new Uint8Array(w * h)

    // Small ornament of 5x5 = 25px (0.0625% < 0.8%) with soft alpha = 15 (< 24)
    for (let y = 10; y < 15; y++) {
      for (let x = 10; x < 15; x++) {
        alpha[y * w + x] = 15
      }
    }

    const comps = extractSoftComponents(alpha, w, h, 2, 0.0002)
    expect(comps).toHaveLength(1)
    expect(comps[0].area).toBe(25)
    expect(comps[0].mask[12 * w + 12]).toBe(15)
  })

  it('merges overlapping masks with IoU >= 0.85 via NMS', () => {
    const total = 100
    const m1 = new Uint8Array(total)
    const m2 = new Uint8Array(total)
    const m3 = new Uint8Array(total)

    for (let i = 0; i < 20; i++) m1[i] = 255
    for (let i = 0; i < 19; i++) m2[i] = 255 // IoU = 19/20 = 0.95 >= 0.85
    for (let i = 50; i < 70; i++) m3[i] = 255 // Disjoint

    const candidates: CandidateMask[] = [
      { id: '1', mask: m1, area: 20, minX: 0, minY: 0, maxX: 9, maxY: 1, confidence: 0.9, source: 'sam' },
      { id: '2', mask: m2, area: 19, minX: 0, minY: 0, maxX: 9, maxY: 1, confidence: 0.8, source: 'sam' },
      { id: '3', mask: m3, area: 20, minX: 0, minY: 5, maxX: 9, maxY: 6, confidence: 0.85, source: 'sam' },
    ]

    const kept = applyNmsToMasks(candidates, 0.85)
    expect(kept.map((k) => k.id)).toEqual(['1', '3'])
  })

  it('orders layers by real occlusion/containment instead of left-to-right', () => {
    const outer: CandidateMask = {
      id: 'outer',
      mask: new Uint8Array(100),
      area: 900,
      minX: 0,
      minY: 0,
      maxX: 100,
      maxY: 100,
      confidence: 0.9,
      source: 'sam',
    }
    const inner: CandidateMask = {
      id: 'inner',
      mask: new Uint8Array(100),
      area: 100,
      minX: 20,
      minY: 20,
      maxX: 40,
      maxY: 40,
      confidence: 0.95,
      source: 'sam',
    }

    const ordered = orderMasksByOcclusion([inner, outer])
    expect(ordered.map((m) => m.id)).toEqual(['outer', 'inner'])
  })
})
