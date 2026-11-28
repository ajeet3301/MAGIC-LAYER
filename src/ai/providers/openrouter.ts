import type { TextGenOptions, TextGenProvider } from './types'

const getKey = () => import.meta.env.VITE_OPENROUTER_API_KEY as string | undefined

export const openRouterTextProvider: TextGenProvider = {
  name: 'OpenRouter',
  isAvailable: () => Boolean(getKey()),
  generateText: async ({ prompt, systemPrompt, signal }: TextGenOptions) => {
    const key = getKey()
    if (!key) throw new Error('Missing VITE_OPENROUTER_API_KEY')

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      signal,
      body: JSON.stringify({
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
      }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return data.choices?.[0]?.message?.content ?? ''
  },
}
