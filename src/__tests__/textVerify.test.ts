import { describe, it, expect } from 'vitest'
import { computeGlyphMaskIoU, kMeansDominantColor } from '../utils/textVerify'

describe('Phase 3 text verification & k-means ink color', () => {
  it('accepts a matching glyph mask and rejects a mismatched font mask', () => {
    const target = new Uint8Array(100)
    const matching = new Uint8Array(100)
    const wrong = new Uint8Array(100)

    for (let i = 10; i < 40; i++) {
      target[i] = 1
      matching[i] = 1
    }
    for (let i = 60; i < 90; i++) {
      wrong[i] = 1
    }

    expect(computeGlyphMaskIoU(target, matching)).toBe(1)
    expect(computeGlyphMaskIoU(target, wrong)).toBe(0)
  })

  it('estimates dominant ink color via k-means on glyph pixels', () => {
    const pixels: [number, number, number][] = [
      [128, 0, 64],
      [130, 2, 62],
      [126, 0, 66],
      [129, 1, 63],
      [250, 240, 235], // minor anti-aliased fringe
    ]
    const hex = kMeansDominantColor(pixels)
    expect(hex.toLowerCase()).toBe('#800140')
  })
})
