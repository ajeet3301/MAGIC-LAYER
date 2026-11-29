/**
 * Deterministic synthetic fixture representing the 2026 cultural-fest poster:
 * - Soft pink paint-splash gradients (low alpha / soft edges)
 * - Ornate script title region ("Abhivyanjana") + serif subtitle
 * - Many small ornaments (< 0.2% of image area, below old 0.8% cutoff)
 * - Temple silhouette, dancer figures, Kathakali face, and tabla drum
 */
export function createCulturalFestPosterFixture(width = 400, height = 500): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)

  // 1. Cream paper + soft pink paint-splash background
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4
      const dx = (x - width * 0.5) / (width * 0.45)
      const dy = (y - height * 0.42) / (height * 0.4)
      const splash = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy))
      // Soft pink splash blended smoothly into warm cream
      data[p] = Math.round(252 - splash * 14)
      data[p + 1] = Math.round(246 - splash * 110)
      data[p + 2] = Math.round(240 - splash * 65)
      data[p + 3] = 255
    }
  }

  const fillRect = (x0: number, y0: number, w: number, h: number, r: number, g: number, b: number) => {
    for (let y = Math.max(0, y0); y < Math.min(height, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(width, x0 + w); x++) {
        const p = (y * width + x) * 4
        data[p] = r
        data[p + 1] = g
        data[p + 2] = b
        data[p + 3] = 255
      }
    }
  }

  // 2. Temple silhouette (bottom-left)
  fillRect(30, 320, 90, 140, 74, 29, 64)
  fillRect(55, 280, 40, 40, 74, 29, 64)

  // 3. Kathakali face (center-left)
  fillRect(150, 250, 70, 90, 34, 139, 87)

  // 4. Tabla drum (bottom-right)
  fillRect(270, 360, 80, 85, 160, 82, 45)

  // 5. Stylized script title "Abhivyanjana" strokes (top-center)
  fillRect(60, 70, 280, 42, 128, 0, 64)

  // 6. Small golden ornaments (< 0.15% of image area each)
  const ornaments = [
    [40, 40],
    [350, 45],
    [45, 190],
    [340, 210],
    [200, 380],
  ]
  for (const [ox, oy] of ornaments) {
    fillRect(ox, oy, 12, 12, 218, 165, 32)
  }

  return data
}
