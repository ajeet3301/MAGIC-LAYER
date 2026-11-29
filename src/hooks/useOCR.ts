import { useCallback } from 'react'
import { useEditorStore } from '../store/editorStore'
import { extractTextRasterDataUrl, verifyTextCandidate } from '../utils/textVerify'
import type { LayerItem } from '../types'

export function useOCR() {
  const { addLayer, setProcessing } = useEditorStore()

  const extractText = useCallback(
    async (imageUrl: string, canvasWidth: number, canvasHeight: number): Promise<boolean> => {
      try {
        setProcessing({
          status: 'loading-model',
          message: 'Magic starting…',
          percentage: 5,
        })

        // Determine source image dimensions for accurate coordinate mapping
        const imgDims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image()
          img.onload = () => resolve({ w: img.naturalWidth || canvasWidth, h: img.naturalHeight || canvasHeight })
          img.onerror = () => resolve({ w: canvasWidth, h: canvasHeight })
          img.src = imageUrl
        })

        const { createWorker } = await import('tesseract.js')

        const logger = (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text') {
            setProcessing({
              status: 'processing',
              message: 'Magic doing…',
              percentage: Math.round(10 + m.progress * 85),
            })
          } else if (m.status.includes('loading')) {
            setProcessing({
              status: 'loading-model',
              message: 'Magic start…',
              percentage: Math.round(m.progress * 10),
            })
          }
        }

        let worker: Awaited<ReturnType<typeof createWorker>>
        try {
          worker = await createWorker('eng+hin', 1, { logger })
        } catch {
          worker = await createWorker('eng', 1, { logger })
        }

        const { data } = await worker.recognize(imageUrl, {}, { blocks: true })
        await worker.terminate()

        const lines = (data.blocks ?? []).flatMap((b) =>
          b.paragraphs.flatMap((p) => p.lines)
        )

        if (lines.length === 0) {
          setProcessing({
            status: 'done',
            message: 'No text detected in image.',
            percentage: 100,
          })
          return false
        }

        const scaleX = canvasWidth / imgDims.w
        const scaleY = canvasHeight / imgDims.h

        // Read source pixels for font verification & k-means ink color
        const srcCanvas = document.createElement('canvas')
        srcCanvas.width = imgDims.w
        srcCanvas.height = imgDims.h
        const srcCtx = srcCanvas.getContext('2d')!
        const srcImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          el.crossOrigin = 'anonymous'
          el.onload = () => resolve(el)
          el.onerror = reject
          el.src = imageUrl
        })
        srcCtx.drawImage(srcImg, 0, 0, imgDims.w, imgDims.h)
        const origData = srcCtx.getImageData(0, 0, imgDims.w, imgDims.h).data

        let addedCount = 0
        for (const line of lines) {
          const cleanText = line.text.trim()
          if (!cleanText || line.confidence < 30) continue

          const { x0, y0, x1, y1 } = line.bbox
          const bw = Math.max(1, Math.round(x1 - x0))
          const bh = Math.max(1, Math.round(y1 - y0))
          const verification = await verifyTextCandidate(
            cleanText,
            origData,
            imgDims.w,
            imgDims.h,
            x0,
            y0,
            x1,
            y1,
            0.42
          )

          if (verification.matched) {
            const textLayer: LayerItem = {
              id: `text-${Date.now()}-${Math.random().toString(36).slice(2)}`,
              name: `Text: "${cleanText.slice(0, 20)}${cleanText.length > 20 ? '…' : ''}"`,
              type: 'text',
              visible: true,
              locked: false,
              opacity: 1,
              x: Math.round(x0 * scaleX),
              y: Math.round(y0 * scaleY),
              width: Math.max(20, Math.round(bw * scaleX)),
              height: Math.max(16, Math.round(bh * scaleY)),
              rotation: 0,
              text: cleanText,
              fontSize: Math.max(12, Math.round(bh * scaleY * 0.78)),
              fontFamily: verification.bestFont,
              fontWeight: verification.bestWeight,
              fill: verification.inkColor,
              textAlign: 'left',
              letterSpacing: 0,
              source: 'ocr',
              confidence: +(line.confidence / 100).toFixed(2),
              matchScore: verification.matchScore,
            }
            addLayer(textLayer)
          } else {
            const rasterUrl = extractTextRasterDataUrl(origData, verification.glyphMask, imgDims.w, x0, y0, bw, bh)
            addLayer({
              id: `textimg-${Date.now()}-${Math.random().toString(36).slice(2)}`,
              name: `Text (image): ${cleanText.slice(0, 20)}`,
              type: 'image',
              visible: true,
              locked: false,
              opacity: 1,
              x: Math.round(x0 * scaleX),
              y: Math.round(y0 * scaleY),
              width: Math.max(20, Math.round(bw * scaleX)),
              height: Math.max(16, Math.round(bh * scaleY)),
              rotation: 0,
              imageData: rasterUrl,
              source: 'ocr',
              confidence: +(line.confidence / 100).toFixed(2),
              matchScore: verification.matchScore,
            })
          }
          addedCount++
        }

        setProcessing({
          status: 'done',
          message: `Extracted ${addedCount} text layer${addedCount !== 1 ? 's' : ''}!`,
          percentage: 100,
        })

        return addedCount > 0
      } catch (err: unknown) {
        console.error('OCR error:', err)
        setProcessing({
          status: 'error',
          message: `OCR failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
          percentage: 0,
        })
        return false
      }
    },
    [addLayer, setProcessing]
  )

  return { extractText }
}
