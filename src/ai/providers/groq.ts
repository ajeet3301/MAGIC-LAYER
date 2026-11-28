import type { TextGenOptions, TextGenProvider } from './types'

const getKey = () => import.meta.env.VITE_GROQ_API_KEY as string | undefined

export const groqTextProvider: TextGenProvider = {
  name: 'Groq',
  isAvailable: () => Boolean(getKey()),
  generateText: async ({ prompt, systemPrompt, jsonMode, signal }: TextGenOptions) => {
    const key = getKey()
    if (!key) throw new Error('Missing VITE_GROQ_API_KEY')

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      signal,
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return data.choices?.[0]?.message?.content ?? ''
  },
}
