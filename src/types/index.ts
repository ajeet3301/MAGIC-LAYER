// Core layer/editor types & versioned schema for Magic Layer

export const LAYER_SCHEMA_VERSION = 2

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

export interface LayerTransform {
  x: number
  y: number
  w: number
  h: number
  rotation: number
  scaleX: number
  scaleY: number
  flipX: boolean
  flipY: boolean
}

export interface LayerMask {
  shape: MaskShape
  inverted?: boolean
}

export interface LayerEffects {
  filters?: ImageFilters
  textShadow?: { enabled: boolean; color: string; blur: number; offsetX: number; offsetY: number }
  textOutline?: { enabled: boolean; color: string; width: number }
  textGradient?: { enabled: boolean; from: string; to: string; angle: number }
}

export interface LayerItem {
  id: string
  name: string
  type: LayerType
  visible: boolean
  locked: boolean
  opacity: number
  blendMode?: BlendMode
  parentId?: string | null
  zIndex?: number
  collapsed?: boolean
  transform?: LayerTransform
  mask?: LayerMask
  effects?: LayerEffects
  props?: Record<string, unknown>

  // Flat transform/prop fields kept synced for Konva & existing tools
  x: number
  y: number
  width: number
  height: number
  rotation: number
  groupId?: string

  // Image & Background layers
  imageData?: string
  flipX?: boolean
  flipY?: boolean
  crop?: { x: number; y: number; width: number; height: number }
  filters?: ImageFilters
  maskShape?: MaskShape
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
  textCurve?: number

  // Shape layers
  shapeType?: 'rect' | 'circle' | 'triangle' | 'star' | 'line'
  shapeFill?: string
  shapeStroke?: string
  shapeStrokeWidth?: number
  cornerRadius?: number

  // SVG / Icon layers
  svgData?: string
  svgFill?: string

  // Group layers
  childrenIds?: string[]

  // AI / Pipeline metadata
  confidence?: number
  source?: 'sam' | 'isnet' | 'ocr' | 'residual' | 'background'
  matchScore?: number
}

export interface EditorProject {
  schemaVersion?: number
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
