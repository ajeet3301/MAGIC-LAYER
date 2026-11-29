import { useCallback, useRef } from 'react'
import { useEditorStore } from '../store/editorStore'
import { decontaminateEdges, dilateMask, inpaintWithLaMaOrFallback } from '../utils/inpaint'
import {
  applyNmsToMasks,
  extractSoftComponents,
  orderMasksByOcclusion,
  type CandidateMask,
} from '../utils/masking'
import {
  buildResidualRaster,
  compositeRasterLayers,
  computeFidelity,
  rasterizeLayersForFidelity,
} from '../utils/fidelity'
import { extractTextRasterDataUrl, verifyTextCandidate } from '../utils/textVerify'
import { classifyLayerSemantic } from '../utils/semanticName'
import type { LayerItem } from '../types'

function generateId(prefix = 'layer') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

interface ComponentBox {
  id: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  area: number
}

/**
 * Preserve soft alpha (never zero out soft paint splashes / glows >= 2).
 */
function refineAlpha(rawAlpha: number): number {
  return rawAlpha < 2 ? 0 : rawAlpha
}

function extractForegroundCandidates(
  fgData: Uint8ClampedArray,
  width: number,
  height: number
): CandidateMask[] {
  const alphaBuffer = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    alphaBuffer[i] = refineAlpha(fgData[i * 4 + 3])
  }
  // Full-resolution soft-alpha component extraction down to 0.02% of image area
  return extractSoftComponents(alphaBuffer, width, height, 2, 0.0002)
}

function candidateMasksToLayers(
  masks: CandidateMask[],
  origData: Uint8ClampedArray,
  isnetAlpha: Uint8ClampedArray | null,
  width: number,
  height: number
): { layers: LayerItem[]; mask: Uint8Array } {
  const ordered = orderMasksByOcclusion(applyNmsToMasks(masks, 0.85))
  const layers: LayerItem[] = []
  const combinedMask = new Uint8Array(width * height)
  const pad = 2

  for (let i = 0; i < ordered.length; i++) {
    const comp = ordered[i]
    const x0 = Math.max(0, comp.minX - pad)
    const y0 = Math.max(0, comp.minY - pad)
    const x1 = Math.min(width - 1, comp.maxX + pad)
    const y1 = Math.min(height - 1, comp.maxY + pad)
    const bw = x1 - x0 + 1
    const bh = y1 - y0 + 1
    if (bw < 4 || bh < 4) continue

    const cropCanvas = document.createElement('canvas')
    cropCanvas.width = bw
    cropCanvas.height = bh
    const cropCtx = cropCanvas.getContext('2d')!
    const cropImg = cropCtx.createImageData(bw, bh)
    const out = cropImg.data

    let hasVisiblePixels = false
    for (let y = 0; y < bh; y++) {
      const oy = y0 + y
      for (let x = 0; x < bw; x++) {
        const ox = x0 + x
        const oi = oy * width + ox
        let alpha = comp.mask[oi]
        if (alpha <= 0) continue

        // Blend SAM boundary with ISNet soft alpha matte if available
        if (comp.source === 'sam' && isnetAlpha) {
          const matte = isnetAlpha[oi * 4 + 3]
          if (matte > 0 && matte < 250) {
            alpha = Math.max(alpha > 128 ? matte : alpha, 16)
          }
        }

        const srcIdx = oi * 4
        const dstIdx = (y * bw + x) * 4
        out[dstIdx] = origData[srcIdx]
        out[dstIdx + 1] = origData[srcIdx + 1]
        out[dstIdx + 2] = origData[srcIdx + 2]
        out[dstIdx + 3] = alpha
        hasVisiblePixels = true
        if (alpha >= 8) combinedMask[oi] = 1
      }
    }

    if (!hasVisiblePixels) continue
    cropCtx.putImageData(decontaminateEdges(cropImg), 0, 0)

    const isSmall = comp.area < width * height * 0.008
    layers.push({
      id: generateId(comp.source),
      name: isSmall ? `Ornament ${i + 1}` : ordered.length === 1 ? 'Subject' : `Subject ${i + 1}`,
      type: 'image',
      visible: true,
      locked: false,
      opacity: 1,
      x: x0,
      y: y0,
      width: bw,
      height: bh,
      rotation: 0,
      imageData: cropCanvas.toDataURL('image/png'),
      source: comp.source,
      confidence: +comp.confidence.toFixed(2),
    })
  }

  return { layers, mask: combinedMask }
}

/**
 * Extract cohesive graphic elements (logos, badges, UI cards) ONLY when they sit
 * on a uniform background (low border color variance), preventing noisy cutouts on photos.
 */
function extractResidualElements(
  origData: Uint8ClampedArray,
  existingMask: Uint8Array,
  width: number,
  height: number
): { layers: LayerItem[]; mask: Uint8Array } {
  const gw = Math.min(220, width)
  const gh = Math.max(16, Math.round((height / width) * gw))

  const gray = new Float32Array(gw * gh)
  const masked = new Uint8Array(gw * gh)
  for (let y = 0; y < gh; y++) {
    const oy = Math.min(height - 1, Math.floor((y / gh) * height))
    for (let x = 0; x < gw; x++) {
      const ox = Math.min(width - 1, Math.floor((x / gw) * width))
      const oi = oy * width + ox
      const p = oi * 4
      gray[y * gw + x] = 0.299 * origData[p] + 0.587 * origData[p + 1] + 0.114 * origData[p + 2]
      masked[y * gw + x] = existingMask[oi]
    }
  }

  const edgeBinary = new Uint8Array(gw * gh)
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x
      if (masked[i] === 1) continue
      const gx =
        -gray[(y - 1) * gw + (x - 1)] + gray[(y - 1) * gw + (x + 1)] -
        2 * gray[y * gw + (x - 1)] + 2 * gray[y * gw + (x + 1)] -
        gray[(y + 1) * gw + (x - 1)] + gray[(y + 1) * gw + (x + 1)]
      const gy =
        -gray[(y - 1) * gw + (x - 1)] - 2 * gray[(y - 1) * gw + x] - gray[(y - 1) * gw + (x + 1)] +
        gray[(y + 1) * gw + (x - 1)] + 2 * gray[(y + 1) * gw + x] + gray[(y + 1) * gw + (x + 1)]
      if (Math.sqrt(gx * gx + gy * gy) > 120) {
        edgeBinary[i] = 1
      }
    }
  }

  const closed = dilateMask(edgeBinary, gw, gh, 2)
  const labels = new Int32Array(gw * gh)
  const candidates: ComponentBox[] = []
  let currentLabel = 0

  const qx = new Int32Array(gw * gh)
  const qy = new Int32Array(gw * gh)

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = y * gw + x
      if (closed[idx] === 1 && labels[idx] === 0 && masked[idx] === 0) {
        currentLabel++
        let head = 0, tail = 0
        qx[tail] = x
        qy[tail] = y
        tail++
        labels[idx] = currentLabel

        let minX = x, minY = y, maxX = x, maxY = y, area = 0
        while (head < tail) {
          const cx = qx[head]
          const cy = qy[head]
          head++
          area++
          if (cx < minX) minX = cx
          if (cy < minY) minY = cy
          if (cx > maxX) maxX = cx
          if (cy > maxY) maxY = cy

          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue
              const nx = cx + dx, ny = cy + dy
              if (nx >= 0 && nx < gw && ny >= 0 && ny < gh) {
                const nIdx = ny * gw + nx
                if (closed[nIdx] === 1 && labels[nIdx] === 0 && masked[nIdx] === 0) {
                  labels[nIdx] = currentLabel
                  qx[tail] = nx
                  qy[tail] = ny
                  tail++
                }
              }
            }
          }
        }

        const boxArea = (maxX - minX + 1) * (maxY - minY + 1)
        const totalArea = gw * gh
        if (boxArea >= totalArea * 0.012 && boxArea <= totalArea * 0.16 && area / boxArea > 0.42) {
          candidates.push({ id: currentLabel, minX, minY, maxX, maxY, area: boxArea })
        }
      }
    }
  }

  candidates.sort((a, b) => b.area - a.area)
  const topCandidates = candidates.slice(0, 3)

  const addedMask = new Uint8Array(existingMask)
  const layers: LayerItem[] = []

  for (let i = 0; i < topCandidates.length; i++) {
    const comp = topCandidates[i]
    const x0 = Math.max(0, Math.floor((comp.minX / gw) * width))
    const y0 = Math.max(0, Math.floor((comp.minY / gh) * height))
    const x1 = Math.min(width - 1, Math.ceil(((comp.maxX + 1) / gw) * width))
    const y1 = Math.min(height - 1, Math.ceil(((comp.maxY + 1) / gh) * height))

    const bw = x1 - x0 + 1
    const bh = y1 - y0 + 1
    if (bw < 24 || bh < 24) continue

    // Compute mean & std-dev of the border pixels to verify uniform background
    let bgR = 0, bgG = 0, bgB = 0, bgCount = 0
    for (let x = x0; x <= x1; x++) {
      for (const y of [y0, y1]) {
        const p = (y * width + x) * 4
        bgR += origData[p]
        bgG += origData[p + 1]
        bgB += origData[p + 2]
        bgCount++
      }
    }
    bgR /= Math.max(1, bgCount)
    bgG /= Math.max(1, bgCount)
    bgB /= Math.max(1, bgCount)

    let varSum = 0
    for (let x = x0; x <= x1; x++) {
      for (const y of [y0, y1]) {
        const p = (y * width + x) * 4
        varSum +=
          (origData[p] - bgR) ** 2 +
          (origData[p + 1] - bgG) ** 2 +
          (origData[p + 2] - bgB) ** 2
      }
    }
    const borderStdDev = Math.sqrt(varSum / Math.max(1, bgCount))
    // Skip textured photographic regions (sky/buildings/trees) so we don't make noisy Swiss-cheese cutouts
    if (borderStdDev > 22) continue

    const cropCanvas = document.createElement('canvas')
    cropCanvas.width = bw
    cropCanvas.height = bh
    const cropCtx = cropCanvas.getContext('2d')!
    const cropImg = cropCtx.createImageData(bw, bh)
    const out = cropImg.data

    let fgPixels = 0
    for (let y = 0; y < bh; y++) {
      const oy = y0 + y
      for (let x = 0; x < bw; x++) {
        const ox = x0 + x
        const oi = oy * width + ox
        if (existingMask[oi] === 1) continue
        const p = oi * 4
        const dist = Math.sqrt(
          (origData[p] - bgR) ** 2 +
          (origData[p + 1] - bgG) ** 2 +
          (origData[p + 2] - bgB) ** 2
        )
        if (dist > 36) {
          const dst = (y * bw + x) * 4
          out[dst] = origData[p]
          out[dst + 1] = origData[p + 1]
          out[dst + 2] = origData[p + 2]
          out[dst + 3] = Math.min(255, Math.round((dist - 36) * 4.5))
          addedMask[oi] = 1
          fgPixels++
        }
      }
    }

    if (fgPixels < bw * bh * 0.15) continue
    cropCtx.putImageData(decontaminateEdges(cropImg), 0, 0)

    layers.push({
      id: generateId('elem'),
      name: `Element ${layers.length + 1}`,
      type: 'image',
      visible: true,
      locked: false,
      opacity: 1,
      x: x0,
      y: y0,
      width: bw,
      height: bh,
      rotation: 0,
      imageData: cropCanvas.toDataURL('image/png'),
    })
  }

  return { layers, mask: addedMask }
}

function analyzeAndMaskText(
  origData: Uint8ClampedArray,
  mask: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { fill: string; isBold: boolean } {
  const cx0 = Math.max(0, Math.floor(x0))
  const cy0 = Math.max(0, Math.floor(y0))
  const cx1 = Math.min(width - 1, Math.ceil(x1))
  const cy1 = Math.min(height - 1, Math.ceil(y1))

  let bgR = 0, bgG = 0, bgB = 0, bgCount = 0
  for (let x = cx0; x <= cx1; x++) {
    for (const y of [cy0, cy1]) {
      const i = (y * width + x) * 4
      bgR += origData[i]
      bgG += origData[i + 1]
      bgB += origData[i + 2]
      bgCount++
    }
  }
  if (bgCount > 0) {
    bgR /= bgCount
    bgG /= bgCount
    bgB /= bgCount
  }

  let bgVar = 0
  for (let x = cx0; x <= cx1; x++) {
    for (const y of [cy0, cy1]) {
      const i = (y * width + x) * 4
      bgVar += (origData[i] - bgR) ** 2 + (origData[i + 1] - bgG) ** 2 + (origData[i + 2] - bgB) ** 2
    }
  }
  const bgStdDev = Math.sqrt(bgVar / Math.max(1, bgCount))

  let maxDist = -1
  let bestR = 0, bestG = 0, bestB = 0
  let inkCount = 0
  const totalPixels = Math.max(1, (cx1 - cx0 + 1) * (cy1 - cy0 + 1))

  const candidateInk: number[] = []
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      const oi = y * width + x
      const i = oi * 4
      const dist = Math.sqrt(
        (origData[i] - bgR) ** 2 +
        (origData[i + 1] - bgG) ** 2 +
        (origData[i + 2] - bgB) ** 2
      )
      if (dist > 40) {
        candidateInk.push(oi)
        inkCount++
      }
      if (dist > maxDist) {
        maxDist = dist
        bestR = origData[i]
        bestG = origData[i + 1]
        bestB = origData[i + 2]
      }
    }
  }

  const inkRatio = inkCount / totalPixels
  if (bgStdDev < 45 && inkRatio >= 0.04 && inkRatio <= 0.65) {
    for (const oi of candidateInk) {
      mask[oi] = 1
    }
  }

  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  return {
    fill: `#${toHex(bestR)}${toHex(bestG)}${toHex(bestB)}`,
    isBold: inkRatio > 0.28,
  }
}

const SAM_MODEL_ID = 'Xenova/slimsam-77-uniform'
let cachedSamModel: any = null
let cachedSamProcessor: any = null

/**
 * Automatic multi-object discovery using SlimSAM grid prompting.
 * Probes a 4x3 grid and extracts distinct non-overlapping objects into separate layers.
 */
async function extractSAMObjects(
  imageUrl: string,
  origData: Uint8ClampedArray,
  existingMask: Uint8Array,
  width: number,
  height: number,
  abortRef: React.MutableRefObject<boolean>
): Promise<{ layers: LayerItem[]; mask: Uint8Array }> {
  const { SamModel, AutoProcessor, RawImage } = await import('@huggingface/transformers')
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator

  if (!cachedSamProcessor) {
    cachedSamProcessor = await AutoProcessor.from_pretrained(SAM_MODEL_ID)
  }
  if (!cachedSamModel) {
    cachedSamModel = await SamModel.from_pretrained(SAM_MODEL_ID, {
      device: hasWebGPU ? 'webgpu' : 'wasm',
      dtype: hasWebGPU ? 'fp16' : 'q8',
    })
  }

  const rawImg = await RawImage.fromURL(imageUrl)
  const processed = await cachedSamProcessor(rawImg)
  const embeddings = await cachedSamModel.get_image_embeddings(processed)

  const samMask = new Uint8Array(existingMask)
  const layers: LayerItem[] = []
  const totalPixels = width * height

  // 5x4 grid points (20 probes) to discover as many distinct objects as possible
  const cols = 5
  const rows = 4
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (abortRef.current || layers.length >= 20) break
      const px = Math.round(((c + 0.5) / cols) * width)
      const py = Math.round(((r + 0.5) / rows) * height)

      // Skip if already covered by a previously extracted object
      if (samMask[py * width + px] === 1) continue

      try {
        const promptInputs = await cachedSamProcessor(rawImg, {
          input_points: [[[px, py]]],
          input_labels: [[1]],
        })
        const outputs = await cachedSamModel({
          ...embeddings,
          input_points: promptInputs.input_points,
          input_labels: promptInputs.input_labels,
        })
        const scores: Float32Array = outputs.iou_scores.data
        let bestIdx = 0
        for (let i = 1; i < scores.length; i++) {
          if (scores[i] > scores[bestIdx]) bestIdx = i
        }
        if (scores[bestIdx] < 0.72) continue

        const masks = await cachedSamProcessor.post_process_masks(
          outputs.pred_masks,
          processed.original_sizes,
          processed.reshaped_input_sizes
        )
        const maskTensor = masks[0][0]
        const maskH = maskTensor.dims[1]
        const maskW = maskTensor.dims[2]
        const maskData: Uint8Array | Float32Array = maskTensor.data
        const offset = bestIdx * maskW * maskH

        const bin = new Uint8Array(totalPixels)
        let area = 0
        let overlap = 0
        let minX = width, minY = height, maxX = 0, maxY = 0

        for (let y = 0; y < height; y++) {
          const my = Math.min(maskH - 1, Math.floor((y / height) * maskH))
          for (let x = 0; x < width; x++) {
            const mx = Math.min(maskW - 1, Math.floor((x / width) * maskW))
            if (maskData[offset + my * maskW + mx] > 0) {
              const oi = y * width + x
              bin[oi] = 1
              area++
              if (samMask[oi] === 1) overlap++
              if (x < minX) minX = x
              if (y < minY) minY = y
              if (x > maxX) maxX = x
              if (y > maxY) maxY = y
            }
          }
        }

        // Keep distinct objects (0.4% .. 55% of image, < 55% overlap)
        if (area < totalPixels * 0.004 || area > totalPixels * 0.55) continue
        if (overlap / area > 0.55) continue
        if (minX >= maxX || minY >= maxY) continue

        const bw = maxX - minX + 1
        const bh = maxY - minY + 1
        const cropCanvas = document.createElement('canvas')
        cropCanvas.width = bw
        cropCanvas.height = bh
        const cropCtx = cropCanvas.getContext('2d')!
        const cropImg = cropCtx.createImageData(bw, bh)

        for (let y = 0; y < bh; y++) {
          for (let x = 0; x < bw; x++) {
            const oi = (minY + y) * width + (minX + x)
            if (bin[oi] === 1) {
              const src = oi * 4
              const dst = (y * bw + x) * 4
              cropImg.data[dst] = origData[src]
              cropImg.data[dst + 1] = origData[src + 1]
              cropImg.data[dst + 2] = origData[src + 2]
              cropImg.data[dst + 3] = origData[src + 3] || 255
              samMask[oi] = 1
            }
          }
        }

        cropCtx.putImageData(decontaminateEdges(cropImg), 0, 0)
        layers.push({
          id: generateId('sam'),
          name: `Object ${layers.length + 1}`,
          type: 'image',
          visible: true,
          locked: false,
          opacity: 1,
          x: minX,
          y: minY,
          width: bw,
          height: bh,
          rotation: 0,
          imageData: cropCanvas.toDataURL('image/png'),
        })
      } catch {
        // Continue to next grid point
      }
    }
  }

  return { layers, mask: samMask }
}

export function useSegmentation() {
  const {
    setProcessing,
    setLayers,
    setSelectedLayerId,
    setCanvasSize,
    setOriginalImageUrl,
    setFidelityReport,
    pushHistory,
  } = useEditorStore()
  const abortRef = useRef(false)

  const segmentImage = useCallback(
    async (file: File, colabUrl?: string): Promise<boolean> => {
      abortRef.current = false

      try {
        setProcessing({
          status: 'loading-model',
          message: 'Magic starting…',
          percentage: 8,
        })

        const imageUrl = URL.createObjectURL(file)
        setOriginalImageUrl(imageUrl)

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image()
          image.onload = () => resolve(image)
          image.onerror = reject
          image.src = imageUrl
        })

        if (abortRef.current) return false

        const width = img.naturalWidth
        const height = img.naturalHeight
        setCanvasSize(width, height)

        // Optional: Use user's live Colab Cloudflare Tunnel URL (Qwen-Image-Layered GPU) if provided
        const cleanColabUrl = colabUrl?.trim().replace(/\/+$/, '')
        if (cleanColabUrl) {
          try {
            setProcessing({
              status: 'processing',
              message: 'Magic happening…',
              percentage: 45,
            })
            const form = new FormData()
            form.append('file', file)
            form.append('layers', '4')
            form.append('resolution', '640')
            const resp = await fetch(`${cleanColabUrl}/api/decompose`, {
              method: 'POST',
              body: form,
            })
            if (resp.ok) {
              const payload = (await resp.json()) as {
                layers: Array<{ name: string; width: number; height: number; dataUrl: string }>
              }
              if (Array.isArray(payload.layers) && payload.layers.length > 0) {
                const qwenLayers: LayerItem[] = payload.layers.map((l, idx) => ({
                  id: generateId(idx === 0 ? 'bg' : 'qwen'),
                  name: l.name || (idx === 0 ? 'Background' : `Layer ${idx}`),
                  type: idx === 0 ? 'background' : 'image',
                  visible: true,
                  locked: idx === 0,
                  opacity: 1,
                  x: 0,
                  y: 0,
                  width,
                  height,
                  rotation: 0,
                  imageData: l.dataUrl,
                  source: idx === 0 ? 'background' : 'sam',
                  confidence: 0.98,
                }))
                pushHistory()
                setLayers(qwenLayers)
                if (qwenLayers[1]) setSelectedLayerId(qwenLayers[1].id)
                setProcessing({
                  status: 'done',
                  message: `Separated ${qwenLayers.length} Qwen layers!`,
                  percentage: 100,
                })
                return true
              }
            }
          } catch (colabErr) {
            console.warn('Colab Cloudflare tunnel unavailable, falling back to local:', colabErr)
          }
        }

        const origCanvas = document.createElement('canvas')
        origCanvas.width = width
        origCanvas.height = height
        const origCtx = origCanvas.getContext('2d')!
        origCtx.drawImage(img, 0, 0)
        const origData = origCtx.getImageData(0, 0, width, height).data

        // Step 1: AI Foreground Segmentation (ISNet)
        let fgData: Uint8ClampedArray | null = null
        try {
          const { removeBackground } = await import('@imgly/background-removal')
          const fgBlob = await removeBackground(file, {
            model: 'isnet_quint8',
            output: { format: 'image/png' },
            progress: (key: string, current: number, total: number) => {
              if (abortRef.current) return
              const pct = total > 0 ? Math.round((current / total) * 100) : 0
              setProcessing({
                status: key.includes('fetch') || key.includes('download') ? 'loading-model' : 'processing',
                message: key.includes('fetch') || key.includes('download') ? 'Magic start…' : 'Magic doing…',
                percentage: Math.min(55, Math.round(10 + pct * 0.45)),
              })
            },
          })

          if (abortRef.current) return false

          const fgUrl = URL.createObjectURL(fgBlob as Blob)
          const fgImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const image = new Image()
            image.onload = () => resolve(image)
            image.onerror = reject
            image.src = fgUrl
          })
          URL.revokeObjectURL(fgUrl)

          const fgCanvas = document.createElement('canvas')
          fgCanvas.width = width
          fgCanvas.height = height
          const fgCtx = fgCanvas.getContext('2d')!
          fgCtx.drawImage(fgImg, 0, 0, width, height)
          fgData = fgCtx.getImageData(0, 0, width, height).data
        } catch (aiErr) {
          console.warn('Local AI segmentation unavailable:', aiErr)
        }

        if (abortRef.current) return false

        // Step 2: Separate salient foreground objects
        setProcessing({
          status: 'processing',
          message: 'Magic happening…',
          percentage: 62,
        })

        let candidateMasks: CandidateMask[] = []
        if (fgData) {
          candidateMasks = extractForegroundCandidates(fgData, width, height)
        }

        // Step 2B: Multi-object SAM discovery merged with ISNet via NMS + occlusion z-order
        setProcessing({
          status: 'processing',
          message: 'Magic happening…',
          percentage: 68,
        })
        let samLayers: LayerItem[] = []
        let samMask: Uint8Array = new Uint8Array(width * height)
        try {
          const samResult = await extractSAMObjects(
            imageUrl,
            origData,
            new Uint8Array(width * height),
            width,
            height,
            abortRef
          )
          samLayers = samResult.layers.map((l) => ({ ...l, source: 'sam' as const }))
          samMask = samResult.mask
        } catch (samErr) {
          console.warn('Multi-object SAM discovery skipped:', samErr)
        }

        const isnetResult = candidateMasksToLayers(candidateMasks, origData, fgData, width, height)
        let objectLayers: LayerItem[] =
          samLayers.length >= isnetResult.layers.length ? samLayers : isnetResult.layers
        let combinedMask: Uint8Array =
          samLayers.length >= isnetResult.layers.length ? samMask : isnetResult.mask

        // Step 3: Residual graphic/shape element extraction (uniform-background badges/logos only)
        const residual = extractResidualElements(origData, combinedMask, width, height)
        const elementLayers = residual.layers
        combinedMask = residual.mask

        // Step 4: OCR Text Extraction + Text Ink Masking
        setProcessing({
          status: 'processing',
          message: 'Magic doing…',
          percentage: 78,
        })

        const textLayers: LayerItem[] = []
        const rasterTextLayers: LayerItem[] = []
        try {
          const { createWorker } = await import('tesseract.js')
          let worker: Awaited<ReturnType<typeof createWorker>>
          try {
            worker = await createWorker('eng+hin', 1)
          } catch {
            worker = await createWorker('eng', 1)
          }
          const { data } = await worker.recognize(imageUrl, {}, { blocks: true })
          await worker.terminate()

          const lines = (data.blocks ?? []).flatMap((b) =>
            b.paragraphs.flatMap((p) => p.lines)
          )

          for (const line of lines) {
            const cleanText = line.text.trim()
            // Lowered threshold (35) so stylized titles are detected, then verified below
            if (!cleanText || line.confidence < 35 || cleanText.length > 80) continue
            if (!/[a-zA-Z0-9]{2,}/.test(cleanText)) continue

            const { x0, y0, x1, y1 } = line.bbox
            const boxW = Math.round(x1 - x0)
            const boxH = Math.round(y1 - y0)
            if (boxW < 12 || boxH < 10) continue
            if (boxW > width * 0.85 && boxH > height * 0.5) continue

            const verification = await verifyTextCandidate(
              cleanText,
              origData,
              width,
              height,
              x0,
              y0,
              x1,
              y1,
              0.42
            )

            // Mark glyph pixels in combinedMask for background reconstruction
            const cx0 = Math.max(0, Math.floor(x0))
            const cy0 = Math.max(0, Math.floor(y0))
            for (let gy = 0; gy < boxH; gy++) {
              for (let gx = 0; gx < boxW; gx++) {
                if (verification.glyphMask[gy * boxW + gx] === 1) {
                  const oy = cy0 + gy
                  const ox = cx0 + gx
                  if (oy < height && ox < width) combinedMask[oy * width + ox] = 1
                }
              }
            }

            if (verification.matched) {
              textLayers.push({
                id: generateId('text'),
                name: `Text: "${cleanText.slice(0, 18)}${cleanText.length > 18 ? '…' : ''}"`,
                type: 'text',
                visible: true,
                locked: false,
                opacity: 1,
                x: Math.round(x0),
                y: Math.round(y0),
                width: Math.max(20, boxW),
                height: Math.max(16, boxH),
                rotation: 0,
                text: cleanText,
                fontSize: Math.max(12, Math.round(boxH * 0.78)),
                fontFamily: verification.bestFont,
                fontWeight: verification.bestWeight,
                fill: verification.inkColor,
                textAlign: 'left',
                letterSpacing: 0,
                source: 'ocr',
                confidence: +(line.confidence / 100).toFixed(2),
                matchScore: verification.matchScore,
              })
            } else {
              // Stylized / ornate script fallback: keep as clean raster layer
              const rasterUrl = extractTextRasterDataUrl(
                origData,
                verification.glyphMask,
                width,
                x0,
                y0,
                boxW,
                boxH
              )
              rasterTextLayers.push({
                id: generateId('textimg'),
                name: `Text (image): ${cleanText.slice(0, 20)}`,
                type: 'image',
                visible: true,
                locked: false,
                opacity: 1,
                x: cx0,
                y: cy0,
                width: boxW,
                height: boxH,
                rotation: 0,
                imageData: rasterUrl,
                source: 'ocr',
                confidence: +(line.confidence / 100).toFixed(2),
                matchScore: verification.matchScore,
              })
            }
          }
        } catch (ocrErr) {
          console.warn('OCR step skipped:', ocrErr)
        }

        if (abortRef.current) return false

        // Step 5: Reconstruct Background behind all objects, elements, and text
        setProcessing({
          status: 'processing',
          message: 'Magic happening…',
          percentage: 92,
        })
        await new Promise((r) => setTimeout(r, 20))

        const dilatedMask = dilateMask(combinedMask, width, height, 3)
        const hasMaskPixels = dilatedMask.some((v) => v === 1)

        const bgCanvas = document.createElement('canvas')
        bgCanvas.width = width
        bgCanvas.height = height
        const bgCtx = bgCanvas.getContext('2d')!

        if (hasMaskPixels && (objectLayers.length > 0 || elementLayers.length > 0 || textLayers.length > 0 || rasterTextLayers.length > 0)) {
          const { imageData: inpainted, warning } = await inpaintWithLaMaOrFallback(
            origData,
            dilatedMask,
            width,
            height
          )
          if (warning) console.info(warning)
          bgCtx.putImageData(inpainted, 0, 0)
        } else {
          bgCtx.drawImage(origCanvas, 0, 0)
        }

        const backgroundLayer: LayerItem = {
          id: generateId('bg'),
          name: 'Background',
          type: 'background',
          visible: true,
          locked: true, // Lock background by default like Canva so objects are easy to drag
          opacity: 1,
          x: 0,
          y: 0,
          width,
          height,
          rotation: 0,
          imageData: bgCanvas.toDataURL('image/png'),
          source: 'background',
          confidence: 1,
        }

        let allLayers: LayerItem[] = [
          backgroundLayer,
          ...elementLayers,
          ...objectLayers,
          ...rasterTextLayers,
          ...textLayers,
        ]

        // Step 5B: Semantic CLIP naming for top object layers (lazy-loaded, non-blocking fallback)
        for (let i = 0; i < Math.min(8, objectLayers.length); i++) {
          if (abortRef.current) break
          const layer = objectLayers[i]
          if (layer.imageData) {
            const sem = await classifyLayerSemantic(layer.imageData, layer.name)
            objectLayers[i] = {
              ...layer,
              name: sem.name !== layer.name ? `${sem.name} ${i + 1}` : layer.name,
              confidence: sem.confidence ?? layer.confidence,
            }
          }
        }

        // Step 6: Partition & Fidelity Verification + Residual Safety Net
        try {
          const rasterLayers = await rasterizeLayersForFidelity(allLayers, width, height)
          let comp = compositeRasterLayers(rasterLayers, width, height)
          let report = computeFidelity(origData, comp, width, height)

          if (!report.passed) {
            const residual = buildResidualRaster(origData, comp, width, height, 4)
            if (residual) {
              const resCanvas = document.createElement('canvas')
              resCanvas.width = residual.width
              resCanvas.height = residual.height
              const resCtx = resCanvas.getContext('2d')!
              resCtx.putImageData(
                new ImageData(new Uint8ClampedArray(residual.data), residual.width, residual.height),
                0,
                0
              )
              const residualLayer: LayerItem = {
                id: generateId('residual'),
                name: 'Residual (Preserved Detail)',
                type: 'image',
                visible: true,
                locked: false,
                opacity: 1,
                x: residual.x,
                y: residual.y,
                width: residual.width,
                height: residual.height,
                rotation: 0,
                imageData: resCanvas.toDataURL('image/png'),
                source: 'residual',
                confidence: 1,
              }
              allLayers = [backgroundLayer, ...elementLayers, ...objectLayers, residualLayer, ...textLayers]
              const nextRasters = await rasterizeLayersForFidelity(allLayers, width, height)
              comp = compositeRasterLayers(nextRasters, width, height)
              report = computeFidelity(origData, comp, width, height)
            }
          }
          setFidelityReport(report)
        } catch (fidErr) {
          console.warn('Fidelity check skipped:', fidErr)
        }

        pushHistory()
        setLayers(allLayers)

        // Auto-select the first foreground object or text layer
        const firstEditable = objectLayers[0] ?? elementLayers[0] ?? textLayers[0]
        if (firstEditable) setSelectedLayerId(firstEditable.id)

        const totalExtracted = objectLayers.length + elementLayers.length
        setProcessing({
          status: 'done',
          message: `Separated ${totalExtracted} layer${totalExtracted !== 1 ? 's' : ''}${
            textLayers.length > 0 ? ` + ${textLayers.length} text` : ''
          }`,
          percentage: 100,
        })

        return true
      } catch (err: unknown) {
        console.error('Segmentation error:', err)
        setProcessing({
          status: 'error',
          message: `Error: ${err instanceof Error ? err.message : 'Segmentation failed'}`,
          percentage: 0,
        })
        return false
      }
    },
    [setProcessing, setLayers, setSelectedLayerId, setCanvasSize, setOriginalImageUrl, pushHistory]
  )

  const cancel = useCallback(() => {
    abortRef.current = true
    setProcessing({ status: 'idle', message: '', percentage: 0 })
  }, [setProcessing])

  return { segmentImage, cancel }
}
