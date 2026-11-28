// Web Worker for CPU-intensive pixel operations (color palette extraction & unsharp-mask upscaling)

export type WorkerRequest =
  | { id: string; type: 'palette'; pixels: Uint8ClampedArray; count: number }
  | { id: string; type: 'sharpen'; pixels: Uint8ClampedArray; width: number; height: number; amount: number }

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data
  if (msg.type === 'palette') {
    const { pixels, count } = msg
    // Quantize to 5-bit buckets and pick top distinct vibrant colors
    const buckets = new Map<number, { r: number; g: number; b: number; n: number }>()
    for (let i = 0; i < pixels.length; i += 16) {
      if (pixels[i + 3] < 128) continue
      const r = pixels[i]
      const g = pixels[i + 1]
      const b = pixels[i + 2]
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      const existing = buckets.get(key)
      if (existing) {
        existing.r += r
        existing.g += g
        existing.b += b
        existing.n++
      } else {
        buckets.set(key, { r, g, b, n: 1 })
      }
    }

    const sorted = Array.from(buckets.values())
      .map((b) => ({
        r: Math.round(b.r / b.n),
        g: Math.round(b.g / b.n),
        b: Math.round(b.b / b.n),
        n: b.n,
      }))
      .sort((a, b) => b.n - a.n)

    const picked: { r: number; g: number; b: number }[] = []
    for (const c of sorted) {
      const tooClose = picked.some(
        (p) => Math.abs(p.r - c.r) + Math.abs(p.g - c.g) + Math.abs(p.b - c.b) < 65
      )
      if (!tooClose) {
        picked.push(c)
        if (picked.length >= count) break
      }
    }

    const hexColors = picked.map(
      (c) =>
        `#${c.r.toString(16).padStart(2, '0')}${c.g.toString(16).padStart(2, '0')}${c.b
          .toString(16)
          .padStart(2, '0')}`
    )

    self.postMessage({ id: msg.id, colors: hexColors })
    return
  }

  if (msg.type === 'sharpen') {
    const { pixels, width, height, amount } = msg
    const out = new Uint8ClampedArray(pixels)
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4
        for (let c = 0; c < 3; c++) {
          const center = pixels[idx + c]
          const blur =
            (pixels[((y - 1) * width + x) * 4 + c] +
              pixels[((y + 1) * width + x) * 4 + c] +
              pixels[(y * width + x - 1) * 4 + c] +
              pixels[(y * width + x + 1) * 4 + c]) *
            0.25
          const sharpened = center + (center - blur) * amount
          out[idx + c] = Math.max(0, Math.min(255, Math.round(sharpened)))
        }
      }
    }
    self.postMessage({ id: msg.id, pixels: out }, { transfer: [out.buffer] })
  }
}
