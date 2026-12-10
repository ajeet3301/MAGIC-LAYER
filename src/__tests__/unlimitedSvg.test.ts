import { describe, it, expect } from 'vitest'
import { rasterPixelsToSvg } from '../ai/providers/unlimitedSvg'
import { parseSvgToLayers } from '../utils/svgToLayers'

describe('Unlimited-SVG vectorization & SVG-to-layers parser', () => {
  it('traces raster RGBA pixels into a valid SVG with path elements', () => {
    const w = 16
    const h = 16
    const rgba = new Uint8ClampedArray(w * h * 4)
    for (let y = 4; y < 12; y++) {
      for (let x = 4; x < 12; x++) {
        const p = (y * w + x) * 4
        rgba[p] = 124
        rgba[p + 1] = 58
        rgba[p + 2] = 237
        rgba[p + 3] = 255
      }
    }

    const svg = rasterPixelsToSvg(rgba, w, h, 160, 160)
    expect(svg).toContain('<svg')
    expect(svg).toContain('viewBox="0 0 160 160"')
    expect(svg).toContain('<path fill="#')
  })

  it('parses structured SVG elements into editable shape, text, and svg layers', () => {
    const sampleSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
        <rect x="10" y="10" width="80" height="40" fill="#7c3aed" />
        <circle cx="150" cy="50" r="25" fill="#ec4899" />
        <text x="20" y="120" font-size="24" fill="#111827">Hello</text>
        <path d="M10 150 L190 150" fill="#2563eb" />
      </svg>
    `
    const layers = parseSvgToLayers(sampleSvg, 0, 0, 200, 200)
    expect(layers).toHaveLength(4)
    expect(layers[0].type).toBe('shape')
    expect(layers[0].shapeType).toBe('rect')
    expect(layers[1].shapeType).toBe('circle')
    expect(layers[2].type).toBe('text')
    expect(layers[2].text).toBe('Hello')
    expect(layers[3].type).toBe('svg')
  })
})
