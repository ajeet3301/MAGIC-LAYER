// Lazy-loaded zero-shot CLIP image classifier for semantic layer naming

const SEMANTIC_LABELS = [
  'person',
  'dancer',
  'face mask',
  'temple',
  'building',
  'drum',
  'musical instrument',
  'floral ornament',
  'gold ornament',
  'logo badge',
  'banner',
  'product',
  'tree',
  'animal',
]

let cachedClassifier: any = null
let clipLoadFailed = false

function formatLabel(label: string): string {
  return label
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export async function classifyLayerSemantic(
  imageDataUrl: string,
  fallbackName: string
): Promise<{ name: string; confidence?: number }> {
  if (clipLoadFailed || typeof window === 'undefined') {
    return { name: fallbackName }
  }

  try {
    if (!cachedClassifier) {
      const { pipeline } = await import('@huggingface/transformers')
      cachedClassifier = await pipeline(
        'zero-shot-image-classification',
        'Xenova/clip-vit-base-patch32'
      )
    }

    const results = (await cachedClassifier(imageDataUrl, SEMANTIC_LABELS)) as Array<{
      label: string
      score: number
    }>

    if (Array.isArray(results) && results.length > 0 && results[0].score >= 0.22) {
      return {
        name: formatLabel(results[0].label),
        confidence: +results[0].score.toFixed(2),
      }
    }
  } catch (err) {
    clipLoadFailed = true
    console.warn('CLIP semantic naming unavailable, using fallback:', err)
  }

  return { name: fallbackName }
}
