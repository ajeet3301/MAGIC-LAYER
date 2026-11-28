import type { LayerItem } from '../types'

const thumbCache = new Map<string, { sig: string; url: string; ts: number }>()
const THROTTLE_MS = 250

function getSignature(layer: LayerItem): string {
  return [
    layer.type,
    layer.imageData?.slice(0, 48) ?? '',
    layer.backgroundColor ?? '',
    layer.text ?? '',
    layer.fill ?? '',
    layer.fontFamily ?? '',
    layer.shapeType ?? '',
    layer.shapeFill ?? '',
    layer.svgData?.slice(0, 48) ?? '',
    layer.svgFill ?? '',
  ].join('|')
}

export function getLayerThumbnail(layer: LayerItem): string | null {
  if ((layer.type === 'image' || layer.type === 'background') && layer.imageData) {
    return layer.imageData
  }

  const sig = getSignature(layer)
  const cached = thumbCache.get(layer.id)
  if (cached && cached.sig === sig) {
    return cached.url
  }
  if (cached && Date.now() - cached.ts < THROTTLE_MS) {
    return cached.url
  }

  const size = 48
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  if (layer.type === 'background') {
    ctx.fillStyle = layer.backgroundColor ?? '#ffffff'
    ctx.fillRect(0, 0, size, size)
  } else if (layer.type === 'shape') {
    ctx.fillStyle = layer.shapeFill ?? '#7c3aed'
    if (layer.shapeType === 'circle') {
      ctx.beginPath()
      ctx.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2)
      ctx.fill()
    } else if (layer.shapeType === 'triangle') {
      ctx.beginPath()
      ctx.moveTo(size / 2, 8)
      ctx.lineTo(size - 8, size - 8)
      ctx.lineTo(8, size - 8)
      ctx.closePath()
      ctx.fill()
    } else {
      ctx.fillRect(8, 8, size - 16, size - 16)
    }
  } else if (layer.type === 'text') {
    ctx.fillStyle = layer.fill ?? '#111827'
    ctx.font = `bold 24px ${layer.fontFamily ?? 'Inter, sans-serif'}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText((layer.text ?? 'T').slice(0, 2), size / 2, size / 2)
  } else if (layer.type === 'svg' && layer.svgData) {
    let raw = layer.svgData.trim()
    if (layer.svgFill) raw = raw.replace(/currentColor/g, layer.svgFill)
    const url = `data:image/svg+xml;utf8,${encodeURIComponent(raw)}`
    thumbCache.set(layer.id, { sig, url, ts: Date.now() })
    return url
  } else {
    return null
  }

  const url = canvas.toDataURL('image/png')
  thumbCache.set(layer.id, { sig, url, ts: Date.now() })
  return url
}
