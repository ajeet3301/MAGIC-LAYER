import type { ImageGenOptions, ImageGenProvider, TextGenOptions, TextGenProvider } from './types'

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export const pollinationsImageProvider: ImageGenProvider = {
  name: 'Pollinations.ai',
  isAvailable: () => true,
  generateImage: async ({ prompt, width = 1024, height = 1024, seed, signal }: ImageGenOptions) => {
    const s = seed ?? Math.floor(Math.random() * 100000)
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${s}&nologo=true`
    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    return blobToDataUrl(blob)
  },
}

export const pollinationsTextProvider: TextGenProvider = {
  name: 'Pollinations Text',
  isAvailable: () => true,
  generateText: async ({ prompt, systemPrompt, jsonMode, signal }: TextGenOptions) => {
    const res = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        model: 'openai',
        jsonMode: Boolean(jsonMode),
      }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.text()
  },
}
