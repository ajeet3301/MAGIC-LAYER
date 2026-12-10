// Baidu Unlimited-SVG provider (remote Colab / HuggingFace) + deterministic in-browser vector tracer fallback

export interface VectorizeResult {
  svg: string
  provider: string
}

const getHfToken = () =>
  typeof import.meta !== 'undefined' ? ((import.meta as any).env?.VITE_HF_TOKEN as string | undefined) : undefined

const getEnvSvgUrl = () =>
  typeof import.meta !== 'undefined'
    ? ((import.meta as any).env?.VITE_UNLIMITED_SVG_URL as string | undefined)
    : undefined

function toHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`
}

/**
 * Pure pixel-buffer raster-to-SVG tracer (works in Browser & Node/Vitest).
 * Quantizes colors into 5-bit buckets and merges horizontal scanlines into clean SVG <path> layers.
 */
export function rasterPixelsToSvg(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  outW = srcW,
  outH = srcH
): string {
  const gw = Math.min(96, Math.max(8, srcW))
  const gh = Math.min(96, Math.max(8, Math.round((srcH / Math.max(1, srcW)) * gw)))
  const sx = outW / gw
  const sy = outH / gh

  // Group horizontal runs by quantized RGB key
  const pathsByColor = new Map<string, string[]>()

  for (let gy = 0; gy < gh; gy++) {
    const oy = Math.min(srcH - 1, Math.floor((gy / gh) * srcH))
    let runStart = -1
    let runColor = ''

    const flushRun = (endX: number) => {
      if (runStart >= 0 && runColor) {
        const x = +(runStart * sx).toFixed(2)
        const y = +(gy * sy).toFixed(2)
        const w = +((endX - runStart) * sx).toFixed(2)
        const h = +(sy + 0.15).toFixed(2)
        const cmds = pathsByColor.get(runColor) ?? []
        cmds.push(`M${x},${y}h${w}v${h}h-${w}Z`)
        pathsByColor.set(runColor, cmds)
      }
      runStart = -1
      runColor = ''
    }

    for (let gx = 0; gx < gw; gx++) {
      const ox = Math.min(srcW - 1, Math.floor((gx / gw) * srcW))
      const p = (oy * srcW + ox) * 4
      const a = rgba[p + 3]
      if (a < 40) {
        flushRun(gx)
        continue
      }
      // Quantize to 32 levels per channel for crisp vector grouping
      const qr = Math.min(255, (rgba[p] >> 3) << 3)
      const qg = Math.min(255, (rgba[p + 1] >> 3) << 3)
      const qb = Math.min(255, (rgba[p + 2] >> 3) << 3)
      const hex = toHex(qr, qg, qb)

      if (hex === runColor) {
        continue
      } else {
        flushRun(gx)
        runStart = gx
        runColor = hex
      }
    }
    flushRun(gw)
  }

  const pathElements = Array.from(pathsByColor.entries()).map(
    ([fill, cmds]) => `<path fill="${fill}" d="${cmds.join('')}"/>`
  )

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">\n${pathElements.join('\n')}\n</svg>`
}

export async function vectorizeWithUnlimitedSvg(
  imageDataUrl: string,
  customEndpointUrl?: string,
  signal?: AbortSignal
): Promise<VectorizeResult> {
  const endpoint = (customEndpointUrl || getEnvSvgUrl() || '').trim().replace(/\/+$/, '')

  // 1. Try Colab / self-hosted Baidu Unlimited-SVG endpoint if configured
  if (endpoint) {
    try {
      const imgResp = await fetch(imageDataUrl, { signal })
      const imgBlob = await imgResp.blob()
      const form = new FormData()
      form.append('file', imgBlob, 'input.png')
      const res = await fetch(`${endpoint}/api/vectorize`, {
        method: 'POST',
        body: form,
        signal,
      })
      if (res.ok) {
        const data = (await res.json()) as { svg?: string }
        if (data.svg && data.svg.includes('<svg')) {
          return { svg: data.svg, provider: 'Unlimited-SVG (GPU)' }
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err
      console.warn('Remote Unlimited-SVG endpoint failed, using local vector tracer:', err)
    }
  }

  // 2. Try Hugging Face baidu/Unlimited-SVG if VITE_HF_TOKEN is provided
  const hfToken = getHfToken()
  if (hfToken) {
    try {
      const imgResp = await fetch(imageDataUrl, { signal })
      const imgBlob = await imgResp.blob()
      const res = await fetch('https://api-inference.huggingface.co/models/baidu/Unlimited-SVG', {
        method: 'POST',
        headers: { Authorization: `Bearer ${hfToken}` },
        body: imgBlob,
        signal,
      })
      if (res.ok) {
        const text = await res.text()
        const match = text.match(/<svg[\s\S]*?<\/svg>/i)
        if (match) {
          return { svg: match[0], provider: 'HuggingFace Unlimited-SVG' }
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err
    }
  }

  // 3. Always-available in-browser fallback vector tracer
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => resolve(el)
    el.onerror = reject
    el.src = imageDataUrl
  })
  const w = img.naturalWidth || 256
  const h = img.naturalHeight || 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  return {
    svg: rasterPixelsToSvg(data, w, h, w, h),
    provider: 'Local Vector Tracer',
  }
}
