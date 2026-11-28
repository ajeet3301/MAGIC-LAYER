import JSZip from 'jszip'
import type Konva from 'konva'
import type { ExportFormat, LayerItem } from '../types'
import { exportLayersToPsd } from './exportPsd'
import { getGoogleFontCssUrl, preloadProjectFonts } from './fonts'

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  a.click()
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildSvgMarkup(layers: LayerItem[], width: number, height: number): string {
  const usedFonts = layers
    .filter((l) => l.type === 'text' && l.fontFamily)
    .map((l) => l.fontFamily!)
  const fontImport =
    usedFonts.length > 0
      ? `<defs><style>@import url('${escapeXml(getGoogleFontCssUrl(usedFonts))}');</style></defs>`
      : ''

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    fontImport,
  ]

  for (const layer of layers) {
    if (!layer.visible || layer.type === 'group') continue
    const opacity = layer.opacity ?? 1
    const transform = layer.rotation
      ? ` transform="rotate(${layer.rotation} ${layer.x + layer.width / 2} ${layer.y + layer.height / 2})"`
      : ''

    if (layer.type === 'background' && !layer.imageData) {
      parts.push(
        `<rect x="${layer.x}" y="${layer.y}" width="${layer.width}" height="${layer.height}" fill="${
          layer.backgroundColor ?? '#ffffff'
        }" opacity="${opacity}" />`
      )
    } else if ((layer.type === 'image' || layer.type === 'background') && layer.imageData) {
      parts.push(
        `<image href="${escapeXml(layer.imageData)}" x="${layer.x}" y="${layer.y}" width="${
          layer.width
        }" height="${layer.height}" opacity="${opacity}"${transform} />`
      )
    } else if (layer.type === 'shape') {
      const fill = layer.shapeFill ?? '#000000'
      if (layer.shapeType === 'circle') {
        const cx = layer.x + layer.width / 2
        const cy = layer.y + layer.height / 2
        const rx = layer.width / 2
        const ry = layer.height / 2
        parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${opacity}"${transform} />`)
      } else {
        parts.push(
          `<rect x="${layer.x}" y="${layer.y}" width="${layer.width}" height="${layer.height}" rx="${
            layer.cornerRadius ?? 4
          }" fill="${fill}" opacity="${opacity}"${transform} />`
        )
      }
    } else if (layer.type === 'text' && layer.text) {
      const fontSize = layer.fontSize ?? 16
      const fontFamily = layer.fontFamily ?? 'Inter, sans-serif'
      const lines = layer.text.split('\n')
      lines.forEach((line, idx) => {
        const ty = layer.y + fontSize + idx * fontSize * (layer.lineHeight ?? 1.2)
        parts.push(
          `<text x="${layer.x}" y="${ty}" font-size="${fontSize}" font-family="${escapeXml(
            fontFamily
          )}" fill="${layer.fill ?? '#000000'}" opacity="${opacity}"${transform}>${escapeXml(line)}</text>`
        )
      })
    }
  }

  parts.push('</svg>')
  return parts.join('\n')
}

/**
 * Generate a clean single-page PDF wrapping a high-res JPEG image stream (zero external deps).
 */
function buildPdfFromJpegBytes(jpegBytes: Uint8Array, widthPx: number, heightPx: number): Blob {
  const encoder = new TextEncoder()
  const ptW = Math.round(widthPx * 0.75)
  const ptH = Math.round(heightPx * 0.75)

  const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`
  const objs: Uint8Array[] = []
  const offsets: number[] = []

  const header = encoder.encode('%PDF-1.4\n')
  const pushStr = (s: string) => objs.push(encoder.encode(s))

  pushStr(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`)
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`)
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  )

  const imgHeader = encoder.encode(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  )
  const imgFooter = encoder.encode(`\nendstream\nendobj\n`)
  const imgObj = new Uint8Array(imgHeader.length + jpegBytes.length + imgFooter.length)
  imgObj.set(imgHeader, 0)
  imgObj.set(jpegBytes, imgHeader.length)
  imgObj.set(imgFooter, imgHeader.length + jpegBytes.length)
  objs.push(imgObj)

  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  )

  let cursor = header.length
  const bodyParts: Uint8Array[] = [header]
  for (const o of objs) {
    offsets.push(cursor)
    bodyParts.push(o)
    cursor += o.length
  }

  const xrefStart = cursor
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`
  }
  xref += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  bodyParts.push(encoder.encode(xref))

  return new Blob(bodyParts as BlobPart[], { type: 'application/pdf' })
}

export async function runExport(
  format: ExportFormat,
  scaleFactor: 1 | 2 | 4,
  stage: Konva.Stage | null,
  layers: LayerItem[],
  canvasWidth: number,
  canvasHeight: number
): Promise<void> {
  const stamp = Date.now()

  if (format === 'psd') {
    const psdBlob = await exportLayersToPsd(layers, canvasWidth, canvasHeight)
    triggerDownload(psdBlob, `magic-layer-${stamp}.psd`)
    return
  }

  if (format === 'svg') {
    const svg = buildSvgMarkup(layers, canvasWidth, canvasHeight)
    triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `magic-layer-${stamp}.svg`)
    return
  }

  if (format === 'zip') {
    const zip = new JSZip()
    const folder = zip.folder('magic-layer-export')!
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i]
      if ((layer.type === 'image' || layer.type === 'background') && layer.imageData?.includes(',')) {
        const base64 = layer.imageData.split(',')[1]
        folder.file(`${i + 1}_${layer.name.replace(/[^a-z0-9]/gi, '_')}.png`, base64, { base64: true })
      }
    }
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
    triggerDownload(zipBlob, `magic-layer-export-${stamp}.zip`)
    return
  }

  if (!stage) throw new Error('Canvas not ready for export')

  // Ensure all Google Fonts used in layers are fully loaded before rasterizing
  await preloadProjectFonts(layers)
  stage.batchDraw()

  // Normalize stage scale momentarily so pixelRatio produces exact canvasWidth * scaleFactor
  const currentScale = stage.scaleX() || 1
  const pixelRatio = scaleFactor / currentScale

  if (format === 'png-transparent') {
    const bgRect = stage.findOne((n: Konva.Node) => n.getAttr('data-bg') === true)
    if (bgRect) bgRect.visible(false)
    const dataUrl = stage.toDataURL({ mimeType: 'image/png', pixelRatio, quality: 1 })
    if (bgRect) bgRect.visible(true)
    triggerDataUrlDownload(dataUrl, `magic-layer-transparent-${scaleFactor}x-${stamp}.png`)
    return
  }

  if (format === 'pdf') {
    const dataUrl = stage.toDataURL({ mimeType: 'image/jpeg', pixelRatio, quality: 0.92 })
    const b64 = dataUrl.split(',')[1]
    const raw = atob(b64)
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    const pdfBlob = buildPdfFromJpegBytes(bytes, canvasWidth * scaleFactor, canvasHeight * scaleFactor)
    triggerDownload(pdfBlob, `magic-layer-${stamp}.pdf`)
    return
  }

  const mimeMap: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    webp: 'image/webp',
  }
  const mimeType = mimeMap[format] ?? 'image/png'
  const dataUrl = stage.toDataURL({ mimeType, pixelRatio, quality: 0.95 })
  triggerDataUrlDownload(dataUrl, `magic-layer-${scaleFactor}x-${stamp}.${format}`)
}
