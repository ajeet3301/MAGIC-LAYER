// Core layer/editor types for Magic Layer

export type LayerType = 'image' | 'text' | 'shape' | 'svg' | 'group' | 'background'

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'

export type MaskShape = 'none' | 'circle' | 'rounded' | 'triangle' | 'star'

export interface ImageFilters {
  brightness: number // -1 to 1 (0 default)
  contrast: number // -100 to 100 (0 default)
  blur: number // 0 to 40 (0 default)
  saturation: number // -2 to 2 (0 default)
  grayscale: boolean
  sepia: boolean
}

export interface LayerItem {
  id: string
  name: string
  type: LayerType
  visible: boolean
  locked: boolean
  opacity: number
  blendMode?: BlendMode
  x: number
  y: number
  width: number
  height: number
  rotation: number
  groupId?: string

  // Image & Background layers
  imageData?: string // base64 PNG/WebP data URL or object URL
  flipX?: boolean
  flipY?: boolean
  crop?: { x: number; y: number; width: number; height: number }
  filters?: ImageFilters
  maskShape?: MaskShape

  // Background solid color (when type === 'background' without imageData)
  backgroundColor?: string

  // Text layers
  text?: string
  fontSize?: number
  fontFamily?: string
  fontWeight?: string
  fill?: string
  textAlign?: 'left' | 'center' | 'right'
  letterSpacing?: number
  lineHeight?: number
  textGradient?: { enabled: boolean; from: string; to: string; angle: number }
  textShadow?: { enabled: boolean; color: string; blur: number; offsetX: number; offsetY: number }
  textOutline?: { enabled: boolean; color: string; width: number }
  textCurve?: number // -100 to 100 (0 = straight)

  // Shape layers
  shapeType?: 'rect' | 'circle' | 'triangle' | 'star' | 'line'
  shapeFill?: string
  shapeStroke?: string
  shapeStrokeWidth?: number
  cornerRadius?: number

  // SVG / Icon layers
  svgData?: string // Raw SVG markup or path data
  svgFill?: string

  // Group layers
  childrenIds?: string[]
}

export interface EditorProject {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  canvasWidth: number
  canvasHeight: number
  layers: LayerItem[]
  originalImageUrl?: string
}

export type ProcessingStatus =
  | 'idle'
  | 'loading-model'
  | 'processing'
  | 'done'
  | 'error'

export interface ProcessingProgress {
  status: ProcessingStatus
  message: string
  percentage: number
}

export type ExportFormat = 'png' | 'png-transparent' | 'jpg' | 'webp' | 'svg' | 'pdf' | 'psd' | 'zip'

export interface SegmentedObject {
  id: string
  name: string
  maskData: Uint8ClampedArray
  bbox: { x: number; y: number; width: number; height: number }
  imageDataUrl: string
}
