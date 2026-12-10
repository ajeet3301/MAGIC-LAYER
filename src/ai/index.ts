import { executeWithFallback, getCachedResult, setCachedResult } from './core'
import { pollinationsImageProvider, pollinationsTextProvider } from './providers/pollinations'
import { huggingFaceImageProvider, upscaleViaHuggingFace } from './providers/huggingface'
import { groqTextProvider } from './providers/groq'
import { geminiTextProvider } from './providers/gemini'
import { openRouterTextProvider } from './providers/openrouter'
import { searchStockPhotos, searchIcons } from './providers/stock'
import { vectorizeWithUnlimitedSvg } from './providers/unlimitedSvg'
import type { LayerItem } from '../types'

let workerInstance: Worker | null = null
function getImageWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/imageWorker.ts', import.meta.url), {
      type: 'module',
    })
  }
  return workerInstance
}

function runWorkerTask<T>(payload: any): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = getImageWorker()
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const onMessage = (e: MessageEvent) => {
      if (e.data?.id === id) {
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
        resolve(e.data as T)
      }
    }
    const onError = (err: ErrorEvent) => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      reject(new Error(err.message))
    }
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.postMessage({ ...payload, id })
  })
}

export async function generateAIImage(
  prompt: string,
  width = 1024,
  height = 1024,
  signal?: AbortSignal
): Promise<{ dataUrl: string; provider: string }> {
  const cacheKey = `img_${prompt}_${width}x${height}`
  const cached = getCachedResult<{ dataUrl: string; provider: string }>(cacheKey)
  if (cached) return cached

  const { result, provider } = await executeWithFallback(
    [pollinationsImageProvider, huggingFaceImageProvider],
    (p) => p.generateImage({ prompt, width, height, signal }),
    signal
  )
  const output = { dataUrl: result, provider }
  setCachedResult(cacheKey, output)
  return output
}

export async function generateAICopywriting(
  topic: string,
  tone = 'punchy',
  signal?: AbortSignal
): Promise<{ headline: string; subtext: string; provider: string }> {
  const cacheKey = `copy_${topic}_${tone}`
  const cached = getCachedResult<{ headline: string; subtext: string; provider: string }>(cacheKey)
  if (cached) return cached

  const { result, provider } = await executeWithFallback(
    [groqTextProvider, geminiTextProvider, openRouterTextProvider, pollinationsTextProvider],
    (p) =>
      p.generateText({
        systemPrompt:
          'You are a creative copywriter. Return ONLY valid JSON: {"headline": "...", "subtext": "..."}. Keep headline under 7 words and subtext under 15 words.',
        prompt: `Write a ${tone} design headline and caption for: ${topic}`,
        jsonMode: true,
        signal,
      }),
    signal
  )

  let headline = topic
  let subtext = 'Crafted with Magic Layer'
  try {
    const clean = result.replace(/```json|```/g, '').trim()
    const parsed = JSON.parse(clean)
    if (parsed.headline) headline = String(parsed.headline)
    if (parsed.subtext) subtext = String(parsed.subtext)
  } catch {
    const lines = result.split('\n').filter(Boolean)
    if (lines[0]) headline = lines[0].slice(0, 60)
    if (lines[1]) subtext = lines[1].slice(0, 110)
  }

  const output = { headline, subtext, provider }
  setCachedResult(cacheKey, output)
  return output
}

export async function generateAIAutoLayout(
  prompt: string,
  canvasWidth: number,
  canvasHeight: number,
  signal?: AbortSignal
): Promise<{ layers: LayerItem[]; provider: string }> {
  const { result, provider } = await executeWithFallback(
    [groqTextProvider, geminiTextProvider, openRouterTextProvider, pollinationsTextProvider],
    (p) =>
      p.generateText({
        systemPrompt: `You are a graphic designer. Return ONLY valid JSON: {"background":"#hex","elements":[{"type":"shape"|"text","x":number,"y":number,"width":number,"height":number,"shapeType":"rect"|"circle","fill":"#hex","text":"string","fontSize":number}]}. Canvas is ${canvasWidth}x${canvasHeight}.`,
        prompt: `Create a clean, modern layout for: ${prompt}`,
        jsonMode: true,
        signal,
      }),
    signal
  )

  const clean = result.replace(/```json|```/g, '').trim()
  const parsed = JSON.parse(clean) as {
    background?: string
    elements?: Array<{
      type: 'shape' | 'text'
      x: number
      y: number
      width: number
      height: number
      shapeType?: 'rect' | 'circle'
      fill?: string
      text?: string
      fontSize?: number
    }>
  }

  const layers: LayerItem[] = [
    {
      id: `bg-${Date.now()}`,
      name: 'AI Background',
      type: 'background',
      visible: true,
      locked: true,
      opacity: 1,
      x: 0,
      y: 0,
      width: canvasWidth,
      height: canvasHeight,
      rotation: 0,
      backgroundColor: parsed.background || '#f8fafc',
    },
  ]

  for (let i = 0; i < (parsed.elements?.length ?? 0); i++) {
    const el = parsed.elements![i]
    if (el.type === 'shape') {
      layers.push({
        id: `ai-shape-${Date.now()}-${i}`,
        name: `AI Shape ${i + 1}`,
        type: 'shape',
        shapeType: el.shapeType === 'circle' ? 'circle' : 'rect',
        shapeFill: el.fill || '#7c3aed',
        visible: true,
        locked: false,
        opacity: 1,
        x: Math.max(0, Math.min(canvasWidth - 40, el.x || 60)),
        y: Math.max(0, Math.min(canvasHeight - 40, el.y || 60)),
        width: Math.max(40, el.width || 200),
        height: Math.max(40, el.height || 200),
        rotation: 0,
      })
    } else if (el.type === 'text' && el.text) {
      layers.push({
        id: `ai-text-${Date.now()}-${i}`,
        name: `AI Text ${i + 1}`,
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        x: Math.max(0, Math.min(canvasWidth - 60, el.x || 80)),
        y: Math.max(0, Math.min(canvasHeight - 40, el.y || 80)),
        width: Math.max(120, el.width || Math.round(canvasWidth * 0.7)),
        height: Math.max(30, el.height || 60),
        rotation: 0,
        text: el.text,
        fontSize: el.fontSize || 42,
        fontFamily: 'Poppins, sans-serif',
        fontWeight: 'bold',
        fill: el.fill || '#0f172a',
        textAlign: 'left',
        lineHeight: 1.2,
      })
    }
  }

  return { layers, provider }
}

export async function upscaleImageLayer(
  imageDataUrl: string,
  scale: 2 | 4,
  signal?: AbortSignal
): Promise<{ dataUrl: string; provider: string }> {
  // Try HuggingFace Real-ESRGAN/Swin2SR if token is configured
  if (import.meta.env.VITE_HF_TOKEN && scale === 2) {
    try {
      const hfOut = await upscaleViaHuggingFace(imageDataUrl, signal)
      return { dataUrl: hfOut, provider: 'HuggingFace Swin2SR' }
    } catch {
      // Fall through to Web Worker local upscaler
    }
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => resolve(el)
    el.onerror = reject
    el.src = imageDataUrl
  })

  const targetW = Math.min(4096, img.naturalWidth * scale)
  const targetH = Math.min(4096, img.naturalHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, targetW, targetH)

  const imgData = ctx.getImageData(0, 0, targetW, targetH)
  const res = await runWorkerTask<{ pixels: Uint8ClampedArray }>({
    type: 'sharpen',
    pixels: imgData.data,
    width: targetW,
    height: targetH,
    amount: 0.45,
  })

  ctx.putImageData(new ImageData(new Uint8ClampedArray(res.pixels), targetW, targetH), 0, 0)
  return { dataUrl: canvas.toDataURL('image/png'), provider: 'Local WebWorker 2x/4x' }
}

export async function extractColorPalette(imageDataUrl: string, count = 6): Promise<string[]> {
  const cacheKey = `palette_${imageDataUrl.slice(0, 64)}_${count}`
  const cached = getCachedResult<string[]>(cacheKey)
  if (cached) return cached

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => resolve(el)
    el.onerror = reject
    el.src = imageDataUrl
  })

  const w = 120
  const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  const res = await runWorkerTask<{ colors: string[] }>({
    type: 'palette',
    pixels: data,
    count,
  })
  setCachedResult(cacheKey, res.colors)
  return res.colors
}

export { searchStockPhotos, searchIcons, vectorizeWithUnlimitedSvg }
