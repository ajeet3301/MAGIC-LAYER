import type { ImageGenOptions, ImageGenProvider } from './types'

const getToken = () => import.meta.env.VITE_HF_TOKEN as string | undefined

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export const huggingFaceImageProvider: ImageGenProvider = {
  name: 'HuggingFace FLUX',
  isAvailable: () => Boolean(getToken()),
  generateImage: async ({ prompt, signal }: ImageGenOptions) => {
    const token = getToken()
    if (!token) throw new Error('Missing VITE_HF_TOKEN')

    const res = await fetch(
      'https://api-inference.huggingface.co/models/black-forest-labs/FLUX.1-schnell',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal,
        body: JSON.stringify({ inputs: prompt }),
      }
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    return blobToDataUrl(blob)
  },
}

export async function upscaleViaHuggingFace(imageDataUrl: string, signal?: AbortSignal): Promise<string> {
  const token = getToken()
  if (!token) throw new Error('Missing VITE_HF_TOKEN')
  const imgResp = await fetch(imageDataUrl, { signal })
  const imgBlob = await imgResp.blob()

  const res = await fetch(
    'https://api-inference.huggingface.co/models/caidas/swin2SR-classical-sr-x2-64',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal,
      body: imgBlob,
    }
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const outBlob = await res.blob()
  return blobToDataUrl(outBlob)
}
