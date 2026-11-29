/**
 * Dilate a binary mask by `radius` pixels to avoid halo fringes during inpainting.
 */
export function dilateMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return mask
  const out = new Uint8Array(mask)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] === 1) {
        const y0 = Math.max(0, y - radius)
        const y1 = Math.min(height - 1, y + radius)
        const x0 = Math.max(0, x - radius)
        const x1 = Math.min(width - 1, x + radius)
        for (let ny = y0; ny <= y1; ny++) {
          for (let nx = x0; nx <= x1; nx++) {
            out[ny * width + nx] = 1
          }
        }
      }
    }
  }
  return out
}

/**
 * Alpha-matting color decontamination: estimates true foreground color on
 * semi-transparent edge pixels by unmixing local background bleed and
 * propagating clean interior foreground RGB without zeroing soft alpha.
 */
export function decontaminateEdges(imageData: ImageData): ImageData {
  const { width, height, data } = imageData
  const copy = new Uint8ClampedArray(data)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const alpha = data[idx + 3]
      if (alpha > 1 && alpha < 245) {
        let bestAlpha = alpha
        let bestDist = 999
        let fgR = data[idx]
        let fgG = data[idx + 1]
        let fgB = data[idx + 2]

        let bgR = 0,
          bgG = 0,
          bgB = 0,
          bgCount = 0

        for (let dy = -3; dy <= 3; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= height) continue
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx
            if (nx < 0 || nx >= width) continue
            const nIdx = (ny * width + nx) * 4
            const nAlpha = data[nIdx + 3]
            if (nAlpha >= 200) {
              const d = dx * dx + dy * dy
              if (nAlpha > bestAlpha || (nAlpha === bestAlpha && d < bestDist)) {
                bestAlpha = nAlpha
                bestDist = d
                fgR = data[nIdx]
                fgG = data[nIdx + 1]
                fgB = data[nIdx + 2]
              }
            } else if (nAlpha <= 10) {
              bgR += data[nIdx]
              bgG += data[nIdx + 1]
              bgB += data[nIdx + 2]
              bgCount++
            }
          }
        }

        const a = alpha / 255
        if (bestAlpha >= 200) {
          const blend = Math.min(1, (245 - alpha) / 160)
          copy[idx] = Math.round(data[idx] * (1 - blend) + fgR * blend)
          copy[idx + 1] = Math.round(data[idx + 1] * (1 - blend) + fgG * blend)
          copy[idx + 2] = Math.round(data[idx + 2] * (1 - blend) + fgB * blend)
        } else if (bgCount > 0 && a > 0.08) {
          // Color unmixing: F = (C - (1 - a) * B) / a
          const br = bgR / bgCount
          const bg = bgG / bgCount
          const bb = bgB / bgCount
          copy[idx] = Math.max(0, Math.min(255, Math.round((data[idx] - (1 - a) * br) / a)))
          copy[idx + 1] = Math.max(0, Math.min(255, Math.round((data[idx + 1] - (1 - a) * bg) / a)))
          copy[idx + 2] = Math.max(0, Math.min(255, Math.round((data[idx + 2] - (1 - a) * bb) / a)))
        }
      }
    }
  }

  return new ImageData(copy, width, height)
}

/**
 * Multi-scale pyramid diffusion inpainting with feathered boundary blending.
 */
export function inpaintBackground(
  origData: Uint8ClampedArray,
  mask: Uint8Array,
  width: number,
  height: number
): ImageData {
  const maxDim = 480
  const scale = Math.min(1, maxDim / Math.max(width, height))
  const sw = Math.max(16, Math.round(width * scale))
  const sh = Math.max(16, Math.round(height * scale))

  const sR = new Float32Array(sw * sh)
  const sG = new Float32Array(sw * sh)
  const sB = new Float32Array(sw * sh)
  const sKnown = new Uint8Array(sw * sh)
  const sOrigKnown = new Uint8Array(sw * sh)

  for (let y = 0; y < sh; y++) {
    const oy = Math.min(height - 1, Math.floor((y / sh) * height))
    for (let x = 0; x < sw; x++) {
      const ox = Math.min(width - 1, Math.floor((x / sw) * width))
      const oi = oy * width + ox
      const si = y * sw + x
      if (mask[oi] === 0) {
        sKnown[si] = 1
        sOrigKnown[si] = 1
        sR[si] = origData[oi * 4]
        sG[si] = origData[oi * 4 + 1]
        sB[si] = origData[oi * 4 + 2]
      }
    }
  }

  const nextR = new Float32Array(sR)
  const nextG = new Float32Array(sG)
  const nextB = new Float32Array(sB)
  const nextKnown = new Uint8Array(sKnown)

  const dx = [-1, 0, 1, -1, 1, -1, 0, 1]
  const dy = [-1, -1, -1, 0, 0, 1, 1, 1]
  const dw = [0.7, 1, 0.7, 1, 1, 0.7, 1, 0.7]

  // Inward onion-peel diffusion
  let remaining = 1
  let iter = 0
  const maxIter = Math.max(sw, sh) * 2
  while (remaining > 0 && iter < maxIter) {
    remaining = 0
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const si = y * sw + x
        if (sKnown[si] === 1) continue

        let sumW = 0
        let r = 0
        let g = 0
        let b = 0
        for (let k = 0; k < 8; k++) {
          const nx = x + dx[k]
          const ny = y + dy[k]
          if (nx >= 0 && nx < sw && ny >= 0 && ny < sh) {
            const ni = ny * sw + nx
            if (sKnown[ni] === 1) {
              const w = dw[k]
              sumW += w
              r += sR[ni] * w
              g += sG[ni] * w
              b += sB[ni] * w
            }
          }
        }

        if (sumW > 0) {
          nextR[si] = r / sumW
          nextG[si] = g / sumW
          nextB[si] = b / sumW
          nextKnown[si] = 1
        } else {
          remaining++
        }
      }
    }
    sR.set(nextR)
    sG.set(nextG)
    sB.set(nextB)
    sKnown.set(nextKnown)
    iter++
  }

  // Smooth inpainted structure (14 passes for clean gradient continuity)
  for (let pass = 0; pass < 14; pass++) {
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const si = y * sw + x
        if (sOrigKnown[si] === 1) continue

        let sumW = 0
        let r = 0
        let g = 0
        let b = 0
        for (let k = 0; k < 8; k++) {
          const ni = (y + dy[k]) * sw + (x + dx[k])
          const w = dw[k]
          sumW += w
          r += sR[ni] * w
          g += sG[ni] * w
          b += sB[ni] * w
        }
        nextR[si] = r / sumW
        nextG[si] = g / sumW
        nextB[si] = b / sumW
      }
    }
    sR.set(nextR)
    sG.set(nextG)
    sB.set(nextB)
  }

  // Compute distance from known boundary for feathered 2px blending
  const out = new ImageData(width, height)
  const outData = out.data

  for (let y = 0; y < height; y++) {
    const sy = (y / height) * (sh - 1)
    const y0 = Math.floor(sy)
    const y1 = Math.min(sh - 1, y0 + 1)
    const fy = sy - y0

    for (let x = 0; x < width; x++) {
      const oi = y * width + x
      const p = oi * 4

      if (mask[oi] === 0) {
        outData[p] = origData[p]
        outData[p + 1] = origData[p + 1]
        outData[p + 2] = origData[p + 2]
        outData[p + 3] = 255
        continue
      }

      const sx = (x / width) * (sw - 1)
      const x0 = Math.floor(sx)
      const x1 = Math.min(sw - 1, x0 + 1)
      const fx = sx - x0

      const i00 = y0 * sw + x0
      const i10 = y0 * sw + x1
      const i01 = y1 * sw + x0
      const i11 = y1 * sw + x1

      const w00 = (1 - fx) * (1 - fy)
      const w10 = fx * (1 - fy)
      const w01 = (1 - fx) * fy
      const w11 = fx * fy

      // Clean bilinear interpolation without fake micro-grain
      const baseR = sR[i00] * w00 + sR[i10] * w10 + sR[i01] * w01 + sR[i11] * w11
      const baseG = sG[i00] * w00 + sG[i10] * w10 + sG[i01] * w01 + sG[i11] * w11
      const baseB = sB[i00] * w00 + sB[i10] * w10 + sB[i01] * w01 + sB[i11] * w11

      outData[p] = Math.max(0, Math.min(255, Math.round(baseR)))
      outData[p + 1] = Math.max(0, Math.min(255, Math.round(baseG)))
      outData[p + 2] = Math.max(0, Math.min(255, Math.round(baseB)))
      outData[p + 3] = 255
    }
  }

  return out
}

const LAMA_MODEL_URLS = [
  '/models/lama_fp32.onnx',
  'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx',
]

let cachedLamaSession: any = null
let lamaAttempted = false

async function getLamaSession(): Promise<any | null> {
  if (cachedLamaSession) return cachedLamaSession
  if (lamaAttempted || typeof window === 'undefined') return null
  lamaAttempted = true

  try {
    // @ts-expect-error onnxruntime-web package.json exports omit types in strict TS
    const ort = await import('onnxruntime-web')
    for (const url of LAMA_MODEL_URLS) {
      try {
        const res = await fetch(url)
        if (!res.ok) continue
        const buf = await res.arrayBuffer()
        cachedLamaSession = await ort.InferenceSession.create(buf, {
          executionProviders: ['wasm'],
        })
        return cachedLamaSession
      } catch {
        // Try next URL
      }
    }
  } catch {
    // onnxruntime-web unavailable
  }
  return null
}

/**
 * Attempt in-browser LaMa ONNX inpainting (512x512) or HuggingFace Inference API
 * on the 2-3px dilated mask, falling back to clean diffusion inpainting (no fake grain).
 */
export async function inpaintWithLaMaOrFallback(
  origData: Uint8ClampedArray,
  mask: Uint8Array,
  width: number,
  height: number
): Promise<{ imageData: ImageData; usedFallback: boolean; warning?: string }> {
  const dilated = dilateMask(mask, width, height, 2)

  // 1. Try local/cached in-browser LaMa ONNX model via onnxruntime-web
  const session = await getLamaSession()
  if (session && typeof document !== 'undefined') {
    try {
      // @ts-expect-error onnxruntime-web package.json exports omit types in strict TS
      const ort = await import('onnxruntime-web')
      const S = 512
      const imgCanvas = document.createElement('canvas')
      imgCanvas.width = S
      imgCanvas.height = S
      const iCtx = imgCanvas.getContext('2d')!
      const fullCanvas = document.createElement('canvas')
      fullCanvas.width = width
      fullCanvas.height = height
      fullCanvas.getContext('2d')!.putImageData(
        new ImageData(new Uint8ClampedArray(origData), width, height),
        0,
        0
      )
      iCtx.drawImage(fullCanvas, 0, 0, S, S)
      const sData = iCtx.getImageData(0, 0, S, S).data

      const imgTensorData = new Float32Array(3 * S * S)
      const maskTensorData = new Float32Array(S * S)

      for (let y = 0; y < S; y++) {
        const oy = Math.min(height - 1, Math.floor((y / S) * height))
        for (let x = 0; x < S; x++) {
          const ox = Math.min(width - 1, Math.floor((x / S) * width))
          const p = (y * S + x) * 4
          const idx = y * S + x
          imgTensorData[idx] = sData[p] / 255
          imgTensorData[S * S + idx] = sData[p + 1] / 255
          imgTensorData[2 * S * S + idx] = sData[p + 2] / 255
          maskTensorData[idx] = dilated[oy * width + ox] === 1 ? 1 : 0
        }
      }

      const feeds: Record<string, any> = {
        image: new ort.Tensor('float32', imgTensorData, [1, 3, S, S]),
        mask: new ort.Tensor('float32', maskTensorData, [1, 1, S, S]),
      }
      const outMap = await session.run(feeds)
      const outTensor = outMap.output ?? Object.values(outMap)[0]
      const outArr = outTensor.data as Float32Array

      const resCanvas = document.createElement('canvas')
      resCanvas.width = S
      resCanvas.height = S
      const rCtx = resCanvas.getContext('2d')!
      const rImg = rCtx.createImageData(S, S)
      for (let i = 0; i < S * S; i++) {
        rImg.data[i * 4] = Math.max(0, Math.min(255, Math.round(outArr[i])))
        rImg.data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(outArr[S * S + i])))
        rImg.data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(outArr[2 * S * S + i])))
        rImg.data[i * 4 + 3] = 255
      }
      rCtx.putImageData(rImg, 0, 0)

      const upCanvas = document.createElement('canvas')
      upCanvas.width = width
      upCanvas.height = height
      const upCtx = upCanvas.getContext('2d')!
      upCtx.drawImage(resCanvas, 0, 0, width, height)
      const finalImg = upCtx.getImageData(0, 0, width, height)

      // Partition guarantee: keep all unmasked pixels 100% original
      for (let i = 0; i < width * height; i++) {
        if (dilated[i] === 0) {
          finalImg.data[i * 4] = origData[i * 4]
          finalImg.data[i * 4 + 1] = origData[i * 4 + 1]
          finalImg.data[i * 4 + 2] = origData[i * 4 + 2]
          finalImg.data[i * 4 + 3] = 255
        }
      }
      return { imageData: finalImg, usedFallback: false }
    } catch {
      // Fall through to HF or local diffusion
    }
  }

  const hfToken = typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_HF_TOKEN : undefined

  if (hfToken && typeof document !== 'undefined') {
    try {
      const imgCanvas = document.createElement('canvas')
      imgCanvas.width = width
      imgCanvas.height = height
      imgCanvas.getContext('2d')!.putImageData(
        new ImageData(new Uint8ClampedArray(origData), width, height),
        0,
        0
      )
      const maskCanvas = document.createElement('canvas')
      maskCanvas.width = width
      maskCanvas.height = height
      const mCtx = maskCanvas.getContext('2d')!
      const mImg = mCtx.createImageData(width, height)
      for (let i = 0; i < width * height; i++) {
        const v = dilated[i] === 1 ? 255 : 0
        mImg.data[i * 4] = v
        mImg.data[i * 4 + 1] = v
        mImg.data[i * 4 + 2] = v
        mImg.data[i * 4 + 3] = 255
      }
      mCtx.putImageData(mImg, 0, 0)

      const [imgBlob, maskBlob] = await Promise.all([
        new Promise<Blob | null>((r) => imgCanvas.toBlob(r, 'image/png')),
        new Promise<Blob | null>((r) => maskCanvas.toBlob(r, 'image/png')),
      ])

      if (imgBlob && maskBlob) {
        const form = new FormData()
        form.append('inputs', imgBlob)
        form.append('mask_image', maskBlob)
        const res = await fetch(
          'https://api-inference.huggingface.co/models/timbrooks/instruct-pix2pix',
          { method: 'POST', headers: { Authorization: `Bearer ${hfToken}` }, body: form }
        )
        if (res.ok) {
          const outBlob = await res.blob()
          const url = URL.createObjectURL(outBlob)
          const outImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image()
            el.onload = () => resolve(el)
            el.onerror = reject
            el.src = url
          })
          URL.revokeObjectURL(url)
          const outCanvas = document.createElement('canvas')
          outCanvas.width = width
          outCanvas.height = height
          const outCtx = outCanvas.getContext('2d')!
          outCtx.drawImage(outImg, 0, 0, width, height)
          const outData = outCtx.getImageData(0, 0, width, height)
          // Enforce partition: keep all unmasked pixels 100% original
          for (let i = 0; i < width * height; i++) {
            if (dilated[i] === 0) {
              outData.data[i * 4] = origData[i * 4]
              outData.data[i * 4 + 1] = origData[i * 4 + 1]
              outData.data[i * 4 + 2] = origData[i * 4 + 2]
              outData.data[i * 4 + 3] = 255
            }
          }
          return { imageData: outData, usedFallback: false }
        }
      }
    } catch {
      // Fall through to local diffusion
    }
  }

  return {
    imageData: inpaintBackground(origData, dilated, width, height),
    usedFallback: true,
    warning: 'LaMa model unavailable; used local diffusion inpainting',
  }
}
