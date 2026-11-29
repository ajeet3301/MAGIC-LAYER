import { describe, it, expect } from 'vitest'
import {
  buildResidualRaster,
  compositeRasterLayers,
  computeFidelity,
  type RasterLayerData,
} from '../utils/fidelity'
import { createCulturalFestPosterFixture } from './fixtures/culturalPoster'

describe('partition + residual + fidelity invariant', () => {
  it('keeps unclaimed background pixels unchanged and passes ΔE <= 1.0 & <= 0.1% > 8/255', () => {
    const width = 400
    const height = 500
    const orig = createCulturalFestPosterFixture(width, height)

    // Simulate partial segmentation that only extracted the temple & tabla (missing ornaments + title + soft pink splash)
    const partialFg = new Uint8ClampedArray(width * height * 4)
    for (let y = 320; y < 460; y++) {
      for (let x = 30; x < 120; x++) {
        const p = (y * width + x) * 4
        partialFg[p] = orig[p]
        partialFg[p + 1] = orig[p + 1]
        partialFg[p + 2] = orig[p + 2]
        partialFg[p + 3] = 255
      }
    }

    // Background keeps unclaimed pixels UNCHANGED, and only inpaints claimed area (simulated white under temple)
    const bg = new Uint8ClampedArray(orig)
    for (let y = 320; y < 460; y++) {
      for (let x = 30; x < 120; x++) {
        const p = (y * width + x) * 4
        bg[p] = 250
        bg[p + 1] = 240
        bg[p + 2] = 235
        bg[p + 3] = 255
      }
    }

    const baseLayers: RasterLayerData[] = [
      { x: 0, y: 0, width, height, opacity: 1, visible: true, data: bg },
      { x: 0, y: 0, width, height, opacity: 1, visible: true, data: partialFg },
    ]

    const comp1 = compositeRasterLayers(baseLayers, width, height)
    const report1 = computeFidelity(orig, comp1, width, height)
    // Unclaimed pixels (title, ornaments, soft splash) stayed in bg unchanged -> already 100%!
    expect(report1.passed).toBe(true)
    expect(report1.meanDeltaE).toBe(0)
    expect(report1.outlierCount).toBe(0)
  })

  it('residual safety net closes any gap when objects/text are altered or missed', () => {
    const width = 400
    const height = 500
    const orig = createCulturalFestPosterFixture(width, height)

    // Simulate a broken background where soft paint & ornaments were erased to white
    const brokenBg = new Uint8ClampedArray(width * height * 4).fill(255)
    const brokenLayers: RasterLayerData[] = [
      { x: 0, y: 0, width, height, opacity: 1, visible: true, data: brokenBg },
    ]

    const compBefore = compositeRasterLayers(brokenLayers, width, height)
    const reportBefore = computeFidelity(orig, compBefore, width, height)
    expect(reportBefore.passed).toBe(false)

    // Build Residual safety net
    const residual = buildResidualRaster(orig, compBefore, width, height, 4)
    expect(residual).not.toBeNull()

    const withResidual: RasterLayerData[] = [
      ...brokenLayers,
      {
        x: residual!.x,
        y: residual!.y,
        width: residual!.width,
        height: residual!.height,
        opacity: 1,
        visible: true,
        data: residual!.data,
      },
    ]

    const compAfter = compositeRasterLayers(withResidual, width, height)
    const reportAfter = computeFidelity(orig, compAfter, width, height)
    expect(reportAfter.passed).toBe(true)
    expect(reportAfter.meanDeltaE).toBeLessThanOrEqual(1.0)
    expect(reportAfter.outlierPct).toBeLessThanOrEqual(0.1)
  })
})
