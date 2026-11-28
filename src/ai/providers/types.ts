export interface AIProviderStatus {
  name: string
  available: boolean
  rateLimitedUntil?: number
}

export interface ImageGenOptions {
  prompt: string
  width?: number
  height?: number
  seed?: number
  signal?: AbortSignal
}

export interface TextGenOptions {
  prompt: string
  systemPrompt?: string
  jsonMode?: boolean
  signal?: AbortSignal
}

export interface StockPhotoResult {
  id: string
  url: string
  thumbUrl: string
  alt: string
  photographer: string
  width: number
  height: number
}

export interface IconResult {
  id: string
  name: string
  svg: string
}

export interface ImageGenProvider {
  name: string
  isAvailable: () => boolean
  generateImage: (opts: ImageGenOptions) => Promise<string>
}

export interface TextGenProvider {
  name: string
  isAvailable: () => boolean
  generateText: (opts: TextGenOptions) => Promise<string>
}
