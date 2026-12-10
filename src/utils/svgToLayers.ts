import type { LayerItem } from '../types'

function extractAttr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'))
  return m?.[1]
}

function numAttr(tag: string, name: string, fallback = 0): number {
  const raw = extractAttr(tag, name)
  if (raw === undefined) return fallback
  const n = parseFloat(raw)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Parse structured SVG markup (from Baidu Unlimited-SVG or any SVG) into
 * editable Magic Layer items (shape, text, svg).
 */
export function parseSvgToLayers(
  svgMarkup: string,
  offsetX = 0,
  offsetY = 0,
  targetW = 400,
  targetH = 400
): LayerItem[] {
  const svgTagMatch = svgMarkup.match(/<svg[^>]*>/i)
  const svgTag = svgTagMatch?.[0] ?? ''
  const viewBox = extractAttr(svgTag, 'viewBox')
  let vbW = numAttr(svgTag, 'width', targetW)
  let vbH = numAttr(svgTag, 'height', targetH)

  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      vbW = parts[2]
      vbH = parts[3]
    }
  }

  const sx = targetW / Math.max(1, vbW)
  const sy = targetH / Math.max(1, vbH)
  const layers: LayerItem[] = []
  const ts = Date.now()

  // Match <rect>, <circle>, <ellipse>, <path>, <text>...</text>
  const elementRegex = /<(rect|circle|ellipse|path)\b[^>]*\/?>|<text\b[^>]*>[\s\S]*?<\/text>/gi
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = elementRegex.exec(svgMarkup)) !== null && layers.length < 40) {
    const raw = match[0]
    const tagName = raw.match(/^<([a-z]+)/i)?.[1]?.toLowerCase()
    idx++

    if (tagName === 'rect') {
      const x = numAttr(raw, 'x', 0) * sx + offsetX
      const y = numAttr(raw, 'y', 0) * sy + offsetY
      const w = Math.max(4, numAttr(raw, 'width', 40) * sx)
      const h = Math.max(4, numAttr(raw, 'height', 40) * sy)
      const fill = extractAttr(raw, 'fill') ?? '#000000'
      if (fill === 'none') continue
      layers.push({
        id: `svg-rect-${ts}-${idx}`,
        name: `Vector Rect ${idx}`,
        type: 'shape',
        shapeType: 'rect',
        shapeFill: fill,
        cornerRadius: numAttr(raw, 'rx', 0) * sx,
        visible: true,
        locked: false,
        opacity: numAttr(raw, 'opacity', 1),
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(w),
        height: Math.round(h),
        rotation: 0,
      })
    } else if (tagName === 'circle') {
      const cx = numAttr(raw, 'cx', 20) * sx + offsetX
      const cy = numAttr(raw, 'cy', 20) * sy + offsetY
      const r = Math.max(4, numAttr(raw, 'r', 20) * Math.min(sx, sy))
      const fill = extractAttr(raw, 'fill') ?? '#000000'
      if (fill === 'none') continue
      layers.push({
        id: `svg-circle-${ts}-${idx}`,
        name: `Vector Circle ${idx}`,
        type: 'shape',
        shapeType: 'circle',
        shapeFill: fill,
        visible: true,
        locked: false,
        opacity: numAttr(raw, 'opacity', 1),
        x: Math.round(cx - r),
        y: Math.round(cy - r),
        width: Math.round(r * 2),
        height: Math.round(r * 2),
        rotation: 0,
      })
    } else if (tagName === 'text') {
      const content = raw.replace(/<[^>]+>/g, '').trim()
      if (!content) continue
      const fontSize = Math.max(10, Math.round(numAttr(raw, 'font-size', 18) * sy))
      const x = numAttr(raw, 'x', 0) * sx + offsetX
      const y = Math.max(0, numAttr(raw, 'y', fontSize) * sy - fontSize + offsetY)
      const fill = extractAttr(raw, 'fill') ?? '#000000'
      layers.push({
        id: `svg-text-${ts}-${idx}`,
        name: `Vector Text: ${content.slice(0, 16)}`,
        type: 'text',
        visible: true,
        locked: false,
        opacity: numAttr(raw, 'opacity', 1),
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(40, Math.round(content.length * fontSize * 0.65)),
        height: Math.round(fontSize * 1.4),
        rotation: 0,
        text: content,
        fontSize,
        fontFamily: extractAttr(raw, 'font-family') ?? 'Inter, sans-serif',
        fontWeight: '400',
        fill,
        textAlign: 'left',
      })
    } else if (tagName === 'path') {
      const fill = extractAttr(raw, 'fill') ?? '#000000'
      const wrappedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}">${raw}</svg>`
      layers.push({
        id: `svg-path-${ts}-${idx}`,
        name: `Vector Path ${idx}`,
        type: 'svg',
        svgData: wrappedSvg,
        svgFill: fill === 'none' ? undefined : fill,
        visible: true,
        locked: false,
        opacity: numAttr(raw, 'opacity', 1),
        x: Math.round(offsetX),
        y: Math.round(offsetY),
        width: Math.round(targetW),
        height: Math.round(targetH),
        rotation: 0,
      })
    }
  }

  return layers
}
