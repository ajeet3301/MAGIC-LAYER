// Rate-limit tracking, exponential backoff retry, fallback execution, and result caching

const rateLimitMap = new Map<string, number>()
const memoryCache = new Map<string, { value: unknown; expiresAt: number }>()
const CACHE_TTL_MS = 1000 * 60 * 30 // 30 minutes

export function isRateLimited(providerName: string): boolean {
  const until = rateLimitMap.get(providerName)
  if (!until) return false
  if (Date.now() > until) {
    rateLimitMap.delete(providerName)
    return false
  }
  return true
}

export function markRateLimited(providerName: string, retryAfterSeconds = 30): void {
  rateLimitMap.set(providerName, Date.now() + retryAfterSeconds * 1000)
}

export function getCachedResult<T>(key: string): T | null {
  const entry = memoryCache.get(key)
  if (entry && Date.now() < entry.expiresAt) {
    return entry.value as T
  }
  if (entry) memoryCache.delete(key)

  try {
    const raw = sessionStorage.getItem(`ml_ai_${key}`)
    if (raw) {
      const parsed = JSON.parse(raw) as { value: T; expiresAt: number }
      if (Date.now() < parsed.expiresAt) {
        memoryCache.set(key, parsed)
        return parsed.value
      }
      sessionStorage.removeItem(`ml_ai_${key}`)
    }
  } catch {
    // Ignore storage quota errors
  }
  return null
}

export function setCachedResult<T>(key: string, value: T): void {
  const entry = { value, expiresAt: Date.now() + CACHE_TTL_MS }
  memoryCache.set(key, entry)
  try {
    const serialized = JSON.stringify(entry)
    if (serialized.length < 400_000) {
      sessionStorage.setItem(`ml_ai_${key}`, serialized)
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  baseDelayMs = 700,
  signal?: AbortSignal
): Promise<T> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      return await fn()
    } catch (err: any) {
      lastErr = err
      if (err?.name === 'AbortError') throw err
      if (attempt < retries) {
        const delay = baseDelayMs * Math.pow(2, attempt)
        await new Promise((r) => setTimeout(r, delay))
      }
    }
  }
  throw lastErr
}

export async function executeWithFallback<TProvider extends { name: string; isAvailable: () => boolean }, TResult>(
  providers: TProvider[],
  runner: (provider: TProvider) => Promise<TResult>,
  signal?: AbortSignal
): Promise<{ result: TResult; provider: string }> {
  const errors: string[] = []

  for (const provider of providers) {
    if (!provider.isAvailable() || isRateLimited(provider.name)) continue
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

    try {
      const result = await withRetry(() => runner(provider), 1, 700, signal)
      return { result, provider: provider.name }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('429') || msg.toLowerCase().includes('rate')) {
        markRateLimited(provider.name, 45)
      }
      errors.push(`${provider.name}: ${msg}`)
    }
  }

  throw new Error(errors.length > 0 ? errors.join(' | ') : 'No AI provider available')
}
