import type { TextGenOptions, TextGenProvider } from './types'

const getKey = () => import.meta.env.VITE_GEMINI_API_KEY as string | undefined

export const geminiTextProvider: TextGenProvider = {
  name: 'Gemini',
  isAvailable: () => Boolean(getKey()),
  generateText: async ({ prompt, systemPrompt, jsonMode, signal }: TextGenOptions) => {
    const key = getKey()
    if (!key) throw new Error('Missing VITE_GEMINI_API_KEY')

    const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: fullPrompt }] }],
          generationConfig: jsonMode ? { responseMimeType: 'application/json' } : undefined,
        }),
      }
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
  },
}
