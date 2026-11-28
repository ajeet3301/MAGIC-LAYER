import { useRef, useEffect, useCallback, useState, useMemo } from 'react'
import {
  Stage,
  Layer,
  Group,
  Image as KonvaImage,
  Text as KonvaText,
  TextPath,
  Rect,
  Circle,
  RegularPolygon,
  Star,
  Line,
  Transformer,
} from 'react-konva'
import Konva from 'konva'
import useImage from 'use-image'
import { useEditorStore } from '../../store/editorStore'
import { loadGoogleFont } from '../../utils/fonts'
import type { LayerItem, MaskShape } from '../../types'

interface GuideLine {
  orientation: 'H' | 'V'
  position: number
}

function getClipFunc(maskShape: MaskShape | undefined, w: number, h: number) {
  if (!maskShape || maskShape === 'none') return undefined
  return (ctx: Konva.Context) => {
    ctx.beginPath()
    if (maskShape === 'circle') {
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
    } else if (maskShape === 'rounded') {
      const r = Math.min(w, h) * 0.16
      ctx.moveTo(r, 0)
      ctx.lineTo(w - r, 0)
      ctx.quadraticCurveTo(w, 0, w, r)
      ctx.lineTo(w, h - r)
      ctx.quadraticCurveTo(w, h, w - r, h)
      ctx.lineTo(r, h)
      ctx.quadraticCurveTo(0, h, 0, h - r)
      ctx.lineTo(0, r)
      ctx.quadraticCurveTo(0, 0, r, 0)
    } else if (maskShape === 'triangle') {
      ctx.moveTo(w / 2, 0)
      ctx.lineTo(w, h)
      ctx.lineTo(0, h)
    } else if (maskShape === 'star') {
      const cx = w / 2
      const cy = h / 2
      const outerR = Math.min(w, h) / 2
      const innerR = outerR * 0.45
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR
        const angle = (Math.PI / 5) * i - Math.PI / 2
        const px = cx + Math.cos(angle) * r
        const py = cy + Math.sin(angle) * r
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
    }
    ctx.closePath()
  }
}

function ImageElement({
  layer,
  onSelect,
  onDragMoveGuide,
  onDragEndGuide,
}: {
  layer: LayerItem
  onSelect: (e: any) => void
  onDragMoveGuide: (node: Konva.Node, layer: LayerItem) => void
  onDragEndGuide: () => void
}) {
  const [image] = useImage(layer.imageData ?? '', 'anonymous')
  const groupRef = useRef<Konva.Group>(null)
  const imgRef = useRef<Konva.Image>(null)
  const { updateLayer } = useEditorStore()

  const hasFilters = Boolean(
    layer.filters &&
      (layer.filters.brightness !== 0 ||
        layer.filters.contrast !== 0 ||
        layer.filters.blur > 0 ||
        layer.filters.saturation !== 0 ||
        layer.filters.grayscale ||
        layer.filters.sepia)
  )

  useEffect(() => {
    const node = imgRef.current
    if (!node || !image) return
    if (hasFilters && layer.filters) {
      const activeFilters: any[] = []
      if (layer.filters.brightness !== 0) activeFilters.push(Konva.Filters.Brighten)
      if (layer.filters.contrast !== 0) activeFilters.push(Konva.Filters.Contrast)
      if (layer.filters.blur > 0) activeFilters.push(Konva.Filters.Blur)
      if (layer.filters.saturation !== 0) activeFilters.push(Konva.Filters.HSL)
      if (layer.filters.grayscale) activeFilters.push(Konva.Filters.Grayscale)
      if (layer.filters.sepia) activeFilters.push(Konva.Filters.Sepia)
      node.filters(activeFilters)
      node.brightness(layer.filters.brightness)
      node.contrast(layer.filters.contrast)
      node.blurRadius(layer.filters.blur)
      node.saturation(layer.filters.saturation)
      try {
        node.cache()
      } catch {
        // Ignore cross-origin taint if external image lacks CORS
      }
    } else {
      node.filters([])
      node.clearCache()
    }
    node.getLayer()?.batchDraw()
  }, [image, hasFilters, layer.filters, layer.width, layer.height])

  const clipFunc = useMemo(
    () => getClipFunc(layer.maskShape, layer.width, layer.height),
    [layer.maskShape, layer.width, layer.height]
  )

  if (layer.type === 'background' && !layer.imageData) {
    return (
      <Rect
        id={layer.id}
        x={layer.x}
        y={layer.y}
        width={layer.width}
        height={layer.height}
        fill={layer.backgroundColor ?? '#ffffff'}
        opacity={layer.opacity}
        visible={layer.visible}
        draggable={!layer.locked}
        onClick={onSelect}
        onTap={onSelect}
      />
    )
  }

  return (
    <Group
      ref={groupRef}
      id={layer.id}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      height={layer.height}
      rotation={layer.rotation}
      opacity={layer.opacity}
      visible={layer.visible}
      draggable={!layer.locked}
      clipFunc={clipFunc}
      globalCompositeOperation={layer.blendMode ?? 'source-over'}
      onClick={onSelect}
      onTap={onSelect}
      onDragMove={(e) => onDragMoveGuide(e.target, layer)}
      onDragEnd={(e) => {
        onDragEndGuide()
        updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, true)
      }}
      onTransformEnd={() => {
        const node = groupRef.current
        if (!node) return
        const scaleX = node.scaleX()
        const scaleY = node.scaleY()
        node.scaleX(1)
        node.scaleY(1)
        updateLayer(
          layer.id,
          {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            width: Math.max(4, layer.width * scaleX),
            height: Math.max(4, layer.height * scaleY),
          },
          true
        )
      }}
    >
      <KonvaImage
        ref={imgRef}
        image={image}
        x={layer.flipX ? layer.width : 0}
        y={layer.flipY ? layer.height : 0}
        width={layer.width}
        height={layer.height}
        scaleX={layer.flipX ? -1 : 1}
        scaleY={layer.flipY ? -1 : 1}
        crop={layer.crop}
      />
    </Group>
  )
}

function SvgElement({
  layer,
  onSelect,
  onDragMoveGuide,
  onDragEndGuide,
}: {
  layer: LayerItem
  onSelect: (e: any) => void
  onDragMoveGuide: (node: Konva.Node, layer: LayerItem) => void
  onDragEndGuide: () => void
}) {
  const shapeRef = useRef<Konva.Image>(null)
  const { updateLayer } = useEditorStore()

  const svgUrl = useMemo(() => {
    if (!layer.svgData) return ''
    let raw = layer.svgData.trim()
    if (layer.svgFill) {
      raw = raw.replace(/currentColor/g, layer.svgFill)
      if (!raw.includes('fill=')) {
        raw = raw.replace('<svg', `<svg fill="${layer.svgFill}"`)
      }
    }
    return `data:image/svg+xml;utf8,${encodeURIComponent(raw)}`
  }, [layer.svgData, layer.svgFill])

  const [image] = useImage(svgUrl, 'anonymous')

  return (
    <KonvaImage
      ref={shapeRef}
      id={layer.id}
      image={image}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      height={layer.height}
      rotation={layer.rotation}
      opacity={layer.opacity}
      visible={layer.visible}
      draggable={!layer.locked}
      globalCompositeOperation={layer.blendMode ?? 'source-over'}
      onClick={onSelect}
      onTap={onSelect}
      onDragMove={(e) => onDragMoveGuide(e.target, layer)}
      onDragEnd={(e) => {
        onDragEndGuide()
        updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, true)
      }}
      onTransformEnd={() => {
        const node = shapeRef.current
        if (!node) return
        const scaleX = node.scaleX()
        const scaleY = node.scaleY()
        node.scaleX(1)
        node.scaleY(1)
        updateLayer(
          layer.id,
          {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            width: Math.max(8, node.width() * scaleX),
            height: Math.max(8, node.height() * scaleY),
          },
          true
        )
      }}
    />
  )
}

function TextElement({
  layer,
  isEditing,
  onSelect,
  onStartEdit,
  onDragMoveGuide,
  onDragEndGuide,
}: {
  layer: LayerItem
  isEditing: boolean
  onSelect: (e: any) => void
  onStartEdit: () => void
  onDragMoveGuide: (node: Konva.Node, layer: LayerItem) => void
  onDragEndGuide: () => void
}) {
  const shapeRef = useRef<any>(null)
  const { updateLayer } = useEditorStore()

  useEffect(() => {
    if (!layer.fontFamily) return
    let cancelled = false
    const weight = layer.fontWeight === 'bold' ? '700' : layer.fontWeight ?? '400'
    loadGoogleFont(layer.fontFamily, weight, 'normal').then(() => {
      if (cancelled) return
      const node = shapeRef.current
      if (node) {
        node.clearCache?.()
        node.getLayer()?.batchDraw()
      }
    })
    return () => {
      cancelled = true
    }
  }, [layer.fontFamily, layer.fontWeight, layer.text])

  const grad = layer.textGradient
  const fillProps = grad?.enabled
    ? {
        fillLinearGradientStartPoint: { x: 0, y: 0 },
        fillLinearGradientEndPoint: { x: layer.width, y: layer.height * 0.4 },
        fillLinearGradientColorStops: [0, grad.from, 1, grad.to],
      }
    : { fill: layer.fill ?? '#000000' }

  const shadow = layer.textShadow
  const shadowProps = shadow?.enabled
    ? {
        shadowColor: shadow.color,
        shadowBlur: shadow.blur,
        shadowOffsetX: shadow.offsetX,
        shadowOffsetY: shadow.offsetY,
        shadowEnabled: true,
      }
    : { shadowEnabled: false }

  const outline = layer.textOutline
  const strokeProps = outline?.enabled
    ? { stroke: outline.color, strokeWidth: outline.width }
    : { stroke: undefined, strokeWidth: 0 }

  const konvaFontStyle =
    layer.fontWeight === 'bold' || layer.fontWeight === '700'
      ? 'bold'
      : layer.fontWeight === '600'
      ? '600'
      : 'normal'

  const curve = layer.textCurve ?? 0
  if (Math.abs(curve) > 2) {
    const w = Math.max(80, layer.width)
    const sag = (curve / 100) * (w * 0.45)
    const pathData = `M 0,${Math.max(0, sag)} Q ${w / 2},${-sag} ${w},${Math.max(0, sag)}`
    return (
      <TextPath
        ref={shapeRef}
        id={layer.id}
        text={layer.text ?? ''}
        data={pathData}
        x={layer.x}
        y={layer.y}
        fontSize={layer.fontSize ?? 16}
        fontFamily={layer.fontFamily ?? 'Inter, sans-serif'}
        fontStyle={konvaFontStyle}
        letterSpacing={layer.letterSpacing ?? 0}
        rotation={layer.rotation}
        opacity={isEditing ? 0 : layer.opacity}
        visible={layer.visible}
        draggable={!layer.locked && !isEditing}
        globalCompositeOperation={layer.blendMode ?? 'source-over'}
        {...fillProps}
        {...shadowProps}
        {...strokeProps}
        onClick={onSelect}
        onTap={onSelect}
        onDblClick={() => {
          if (!layer.locked) onStartEdit()
        }}
        onDragMove={(e) => onDragMoveGuide(e.target, layer)}
        onDragEnd={(e) => {
          onDragEndGuide()
          updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, true)
        }}
      />
    )
  }

  return (
    <KonvaText
      ref={shapeRef}
      id={layer.id}
      text={layer.text ?? ''}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      fontSize={layer.fontSize ?? 16}
      fontFamily={layer.fontFamily ?? 'Inter, sans-serif'}
      fontStyle={konvaFontStyle}
      align={layer.textAlign ?? 'left'}
      letterSpacing={layer.letterSpacing ?? 0}
      lineHeight={layer.lineHeight ?? 1.2}
      rotation={layer.rotation}
      opacity={isEditing ? 0 : layer.opacity}
      visible={layer.visible}
      draggable={!layer.locked && !isEditing}
      globalCompositeOperation={layer.blendMode ?? 'source-over'}
      {...fillProps}
      {...shadowProps}
      {...strokeProps}
      onClick={onSelect}
      onTap={onSelect}
      onDblClick={() => {
        if (!layer.locked) onStartEdit()
      }}
      onDblTap={() => {
        if (!layer.locked) onStartEdit()
      }}
      onDragMove={(e) => onDragMoveGuide(e.target, layer)}
      onDragEnd={(e) => {
        onDragEndGuide()
        updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, true)
      }}
      onTransformEnd={() => {
        const node = shapeRef.current
        if (!node) return
        const scaleX = node.scaleX()
        const scaleY = node.scaleY()
        node.scaleX(1)
        node.scaleY(1)
        updateLayer(
          layer.id,
          {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            width: Math.max(20, node.width() * scaleX),
            fontSize: Math.max(6, (layer.fontSize ?? 16) * scaleY),
          },
          true
        )
      }}
    />
  )
}

function ShapeElement({
  layer,
  onSelect,
  onDragMoveGuide,
  onDragEndGuide,
}: {
  layer: LayerItem
  onSelect: (e: any) => void
  onDragMoveGuide: (node: Konva.Node, layer: LayerItem) => void
  onDragEndGuide: () => void
}) {
  const shapeRef = useRef<any>(null)
  const { updateLayer } = useEditorStore()

  const isCentered =
    layer.shapeType === 'circle' ||
    layer.shapeType === 'triangle' ||
    layer.shapeType === 'star'

  const commonProps = {
    ref: shapeRef,
    id: layer.id,
    x: isCentered ? layer.x + layer.width / 2 : layer.x,
    y: isCentered ? layer.y + layer.height / 2 : layer.y,
    fill: layer.shapeFill ?? '#000000',
    stroke: layer.shapeStroke ?? undefined,
    strokeWidth: layer.shapeStroke ? layer.shapeStrokeWidth ?? 2 : 0,
    rotation: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    draggable: !layer.locked,
    globalCompositeOperation: layer.blendMode ?? ('source-over' as const),
    onClick: onSelect,
    onTap: onSelect,
    onDragMove: (e: any) => onDragMoveGuide(e.target, layer),
    onDragEnd: (e: any) => {
      onDragEndGuide()
      if (isCentered) {
        updateLayer(
          layer.id,
          { x: e.target.x() - layer.width / 2, y: e.target.y() - layer.height / 2 },
          true
        )
      } else {
        updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, true)
      }
    },
    onTransformEnd: () => {
      const node = shapeRef.current
      if (!node) return
      const scaleX = node.scaleX()
      const scaleY = node.scaleY()
      node.scaleX(1)
      node.scaleY(1)
      if (isCentered) {
        const newW = Math.max(6, layer.width * scaleX)
        const newH = Math.max(6, layer.height * scaleY)
        updateLayer(
          layer.id,
          {
            x: node.x() - newW / 2,
            y: node.y() - newH / 2,
            rotation: node.rotation(),
            width: newW,
            height: newH,
          },
          true
        )
      } else {
        updateLayer(
          layer.id,
          {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            width: Math.max(4, node.width() * scaleX),
            height: Math.max(4, node.height() * scaleY),
          },
          true
        )
      }
    },
  }

  if (layer.shapeType === 'circle') {
    return (
      <Circle
        {...commonProps}
        radius={Math.max(2, Math.min(layer.width, layer.height) / 2)}
      />
    )
  }

  if (layer.shapeType === 'triangle') {
    return (
      <RegularPolygon
        {...commonProps}
        sides={3}
        radius={Math.max(4, Math.min(layer.width, layer.height) / 2)}
      />
    )
  }

  if (layer.shapeType === 'star') {
    const outer = Math.max(6, Math.min(layer.width, layer.height) / 2)
    return (
      <Star
        {...commonProps}
        numPoints={5}
        innerRadius={outer * 0.45}
        outerRadius={outer}
      />
    )
  }

  if (layer.shapeType === 'line') {
    return (
      <Line
        {...commonProps}
        points={[0, layer.height / 2, layer.width, layer.height / 2]}
        stroke={layer.shapeFill ?? '#000000'}
        strokeWidth={Math.max(2, layer.shapeStrokeWidth ?? 4)}
      />
    )
  }

  return (
    <Rect
      {...commonProps}
      width={layer.width}
      height={layer.height}
      cornerRadius={layer.cornerRadius ?? 4}
    />
  )
}

interface CanvasEditorProps {
  containerWidth: number
  containerHeight: number
  stageRef?: React.RefObject<any>
  zoomMultiplier?: number
  onZoomChange?: (nextZoom: number) => void
  magicSelectMode?: boolean
  onMagicPointClick?: (x: number, y: number) => void
  eraserMode?: boolean
  onEraserStrokeComplete?: (strokePoints: number[]) => void
  onContextMenu?: (e: React.MouseEvent, layerId: string | null) => void
}

export default function CanvasEditor({
  containerWidth,
  containerHeight,
  stageRef: externalStageRef,
  zoomMultiplier = 1,
  onZoomChange,
  magicSelectMode = false,
  onMagicPointClick,
  eraserMode = false,
  onEraserStrokeComplete,
  onContextMenu,
}: CanvasEditorProps) {
  const {
    layers,
    soloLayerId,
    hoveredLayerId,
    selectedLayerIds,
    setSelectedLayerId,
    setSelectedLayerIds,
    toggleSelectLayer,
    updateLayer,
    canvasWidth,
    canvasHeight,
    showGrid,
    showRulers,
    snapToGuides,
    darkMode,
  } = useEditorStore()

  const internalStageRef = useRef<any>(null)
  const stageRef = externalStageRef ?? internalStageRef
  const trRef = useRef<Konva.Transformer>(null)
  const [fitScale, setFitScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const spaceHeldRef = useRef(false)
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null)

  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [editingTextValue, setEditingTextValue] = useState('')
  const [guides, setGuides] = useState<GuideLine[]>([])
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [eraserPoints, setEraserPoints] = useState<number[] | null>(null)

  useEffect(() => {
    if (!containerWidth || !containerHeight) return
    const pad = showRulers ? 72 : 48
    const scaleX = (containerWidth - pad) / canvasWidth
    const scaleY = (containerHeight - pad) / canvasHeight
    setFitScale(Math.min(scaleX, scaleY, 1))
  }, [containerWidth, containerHeight, canvasWidth, canvasHeight, showRulers])

  const scale = fitScale * zoomMultiplier

  // Spacebar pan listener
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        spaceHeldRef.current = true
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false
        setIsPanning(false)
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // Attach Transformer to all selected nodes
  useEffect(() => {
    if (!trRef.current || !stageRef.current) return
    if (selectedLayerIds.length > 0 && !editingTextId && !magicSelectMode && !eraserMode) {
      const nodes: Konva.Node[] = []
      for (const id of selectedLayerIds) {
        const node = stageRef.current.findOne(`#${id}`)
        if (node) nodes.push(node)
      }
      trRef.current.nodes(nodes)
      trRef.current.forceUpdate()
      trRef.current.getLayer()?.batchDraw()
      return
    }
    trRef.current.nodes([])
    trRef.current.getLayer()?.batchDraw()
  }, [selectedLayerIds, layers, editingTextId, magicSelectMode, eraserMode, stageRef])

  // Snap guide calculation
  const handleDragMoveGuide = useCallback(
    (node: Konva.Node, activeLayer: LayerItem) => {
      if (!snapToGuides) return
      const SNAP = 6
      const box = {
        x: node.x(),
        y: node.y(),
        w: activeLayer.width,
        h: activeLayer.height,
      }
      const vStops = [0, canvasWidth / 2, canvasWidth]
      const hStops = [0, canvasHeight / 2, canvasHeight]

      for (const l of layers) {
        if (l.id === activeLayer.id || !l.visible) continue
        vStops.push(l.x, l.x + l.width / 2, l.x + l.width)
        hStops.push(l.y, l.y + l.height / 2, l.y + l.height)
      }

      const activeGuides: GuideLine[] = []
      let snappedX = box.x
      let snappedY = box.y

      // Check vertical alignment (left, center, right)
      for (const targetX of vStops) {
        if (Math.abs(box.x - targetX) < SNAP) {
          snappedX = targetX
          activeGuides.push({ orientation: 'V', position: targetX })
          break
        }
        if (Math.abs(box.x + box.w / 2 - targetX) < SNAP) {
          snappedX = targetX - box.w / 2
          activeGuides.push({ orientation: 'V', position: targetX })
          break
        }
        if (Math.abs(box.x + box.w - targetX) < SNAP) {
          snappedX = targetX - box.w
          activeGuides.push({ orientation: 'V', position: targetX })
          break
        }
      }

      // Check horizontal alignment (top, middle, bottom)
      for (const targetY of hStops) {
        if (Math.abs(box.y - targetY) < SNAP) {
          snappedY = targetY
          activeGuides.push({ orientation: 'H', position: targetY })
          break
        }
        if (Math.abs(box.y + box.h / 2 - targetY) < SNAP) {
          snappedY = targetY - box.h / 2
          activeGuides.push({ orientation: 'H', position: targetY })
          break
        }
        if (Math.abs(box.y + box.h - targetY) < SNAP) {
          snappedY = targetY - box.h
          activeGuides.push({ orientation: 'H', position: targetY })
          break
        }
      }

      node.x(snappedX)
      node.y(snappedY)
      setGuides(activeGuides)
    },
    [snapToGuides, canvasWidth, canvasHeight, layers]
  )

  const handleDragEndGuide = useCallback(() => {
    setGuides([])
  }, [])

  const handleStageClick = useCallback(
    (e: any) => {
      if (magicSelectMode && onMagicPointClick) {
        const stage = e.target.getStage()
        const pos = stage?.getPointerPosition()
        if (pos) {
          onMagicPointClick(pos.x / scale, pos.y / scale)
        }
        return
      }
      if (e.target === e.target.getStage() || e.target.getAttr('data-bg') === true) {
        setSelectedLayerId(null)
      }
    },
    [magicSelectMode, onMagicPointClick, scale, setSelectedLayerId]
  )

  const handleMouseDownStage = (e: any) => {
    if (magicSelectMode) return
    if (eraserMode) {
      const pos = e.target.getStage()?.getPointerPosition()
      if (pos) {
        setEraserPoints([pos.x / scale, pos.y / scale])
      }
      return
    }
    if (e.evt?.button === 1 || spaceHeldRef.current) {
      setIsPanning(true)
      panStartRef.current = { x: e.evt.clientX, y: e.evt.clientY, origX: pan.x, origY: pan.y }
      return
    }
    if (e.target === e.target.getStage() || e.target.getAttr('data-bg') === true) {
      const pos = e.target.getStage()?.getPointerPosition()
      if (pos) {
        const cx = pos.x / scale
        const cy = pos.y / scale
        setMarquee({ x1: cx, y1: cy, x2: cx, y2: cy })
      }
    }
  }

  const handleMouseMoveStage = (e: any) => {
    if (eraserMode && eraserPoints) {
      const pos = e.target.getStage()?.getPointerPosition()
      if (pos) {
        setEraserPoints((prev) => (prev ? [...prev, pos.x / scale, pos.y / scale] : null))
      }
      return
    }
    if (isPanning && panStartRef.current && e.evt) {
      setPan({
        x: panStartRef.current.origX + (e.evt.clientX - panStartRef.current.x),
        y: panStartRef.current.origY + (e.evt.clientY - panStartRef.current.y),
      })
      return
    }
    if (marquee) {
      const pos = e.target.getStage()?.getPointerPosition()
      if (pos) {
        setMarquee((m) => (m ? { ...m, x2: pos.x / scale, y2: pos.y / scale } : null))
      }
    }
  }

  const handleMouseUpStage = () => {
    if (eraserMode && eraserPoints) {
      const pts = eraserPoints
      setEraserPoints(null)
      if (pts.length >= 4 && onEraserStrokeComplete) {
        onEraserStrokeComplete(pts)
      }
      return
    }
    if (isPanning) {
      setIsPanning(false)
      panStartRef.current = null
    }
    if (marquee) {
      const rx = Math.min(marquee.x1, marquee.x2)
      const ry = Math.min(marquee.y1, marquee.y2)
      const rw = Math.abs(marquee.x2 - marquee.x1)
      const rh = Math.abs(marquee.y2 - marquee.y1)
      if (rw > 6 && rh > 6) {
        const hits = layers
          .filter(
            (l) =>
              l.visible &&
              !l.locked &&
              l.type !== 'background' &&
              l.x < rx + rw &&
              l.x + l.width > rx &&
              l.y < ry + rh &&
              l.y + l.height > ry
          )
          .map((l) => l.id)
        if (hits.length > 0) setSelectedLayerIds(hits)
      }
      setMarquee(null)
    }
  }

  const handleWheel = (e: React.WheelEvent) => {
    if ((e.ctrlKey || e.metaKey) && onZoomChange) {
      e.preventDefault()
      const delta = e.deltaY > 0 ? -0.1 : 0.1
      onZoomChange(Math.max(0.25, Math.min(4, +(zoomMultiplier + delta).toFixed(2))))
    }
  }

  const selectedLayers = layers.filter((l) => selectedLayerIds.includes(l.id))
  const editingLayer = layers.find((l) => l.id === editingTextId)
  const isAnyLocked = selectedLayers.some((l) => l.locked)

  const scaledWidth = canvasWidth * scale
  const scaledHeight = canvasHeight * scale

  const commitTextEdit = () => {
    if (editingTextId) {
      updateLayer(editingTextId, { text: editingTextValue }, true)
      setEditingTextId(null)
    }
  }

  const gridLines = useMemo(() => {
    if (!showGrid) return []
    const step = 40
    const lines: number[][] = []
    for (let x = step; x < canvasWidth; x += step) {
      lines.push([x, 0, x, canvasHeight])
    }
    for (let y = step; y < canvasHeight; y += step) {
      lines.push([0, y, canvasWidth, y])
    }
    return lines
  }, [showGrid, canvasWidth, canvasHeight])

  const rulerTicksX = useMemo(() => {
    const step = scale < 0.5 ? 200 : 100
    const ticks: number[] = []
    for (let x = 0; x <= canvasWidth; x += step) ticks.push(x)
    return ticks
  }, [canvasWidth, scale])

  const rulerTicksY = useMemo(() => {
    const step = scale < 0.5 ? 200 : 100
    const ticks: number[] = []
    for (let y = 0; y <= canvasHeight; y += step) ticks.push(y)
    return ticks
  }, [canvasHeight, scale])

  return (
    <div
      onWheel={handleWheel}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault()
          onContextMenu(e, selectedLayerIds[0] ?? null)
        }
      }}
      className="flex items-center justify-center w-full h-full overflow-auto p-8 select-none"
      style={{
        background: darkMode
          ? 'repeating-conic-gradient(#1f1f23 0% 25%, #27272a 0% 50%) 0 0 / 20px 20px'
          : 'repeating-conic-gradient(#e5e5e5 0% 25%, #f5f5f5 0% 50%) 0 0 / 20px 20px',
      }}
    >
      <div
        className="relative shrink-0"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px)`,
        }}
      >
        {/* Top Ruler */}
        {showRulers && (
          <div
            className={`absolute -top-5 left-0 h-5 border-b text-[9px] font-mono overflow-hidden pointer-events-none ${
              darkMode ? 'bg-zinc-900 border-zinc-700 text-zinc-400' : 'bg-white/90 border-neutral-300 text-neutral-500'
            }`}
            style={{ width: scaledWidth }}
          >
            {rulerTicksX.map((x) => (
              <span
                key={x}
                className="absolute top-0 border-l border-current pl-0.5 leading-4"
                style={{ left: x * scale }}
              >
                {x}
              </span>
            ))}
          </div>
        )}

        {/* Left Ruler */}
        {showRulers && (
          <div
            className={`absolute top-0 -left-6 w-6 border-r text-[9px] font-mono overflow-hidden pointer-events-none ${
              darkMode ? 'bg-zinc-900 border-zinc-700 text-zinc-400' : 'bg-white/90 border-neutral-300 text-neutral-500'
            }`}
            style={{ height: scaledHeight }}
          >
            {rulerTicksY.map((y) => (
              <span
                key={y}
                className="absolute left-0 border-t border-current pt-0.5 w-full text-center"
                style={{ top: y * scale }}
              >
                {y}
              </span>
            ))}
          </div>
        )}

        <div
          className="relative shadow-2xl shrink-0"
          style={{
            width: scaledWidth,
            height: scaledHeight,
            cursor: isPanning ? 'grabbing' : magicSelectMode || eraserMode ? 'crosshair' : 'default',
          }}
        >
          <Stage
            ref={stageRef}
            width={scaledWidth}
            height={scaledHeight}
            scaleX={scale}
            scaleY={scale}
            onClick={handleStageClick}
            onTap={handleStageClick}
            onMouseDown={handleMouseDownStage}
            onMouseMove={handleMouseMoveStage}
            onMouseUp={handleMouseUpStage}
          >
            <Layer>
              <Rect
                x={0}
                y={0}
                width={canvasWidth}
                height={canvasHeight}
                fill="white"
                listening={true}
                data-bg={true}
                onClick={handleStageClick}
              />

              {layers.map((layer) => {
                if (!layer.visible) return null
                if (
                  soloLayerId &&
                  layer.id !== soloLayerId &&
                  layer.parentId !== soloLayerId &&
                  layer.groupId !== soloLayerId
                ) {
                  return null
                }
                const onSelect = (e: any) => {
                  if (magicSelectMode || eraserMode || layer.locked || !layer.visible) return
                  if (e?.evt?.shiftKey) {
                    toggleSelectLayer(layer.id)
                  } else {
                    setSelectedLayerId(layer.id)
                  }
                }

                if (layer.type === 'group') {
                  return (
                    <Rect
                      key={layer.id}
                      id={layer.id}
                      x={layer.x}
                      y={layer.y}
                      width={layer.width}
                      height={layer.height}
                      fill="transparent"
                      draggable={!layer.locked}
                      onClick={onSelect}
                      onTap={onSelect}
                      onDragEnd={(e) => {
                        const dx = e.target.x() - layer.x
                        const dy = e.target.y() - layer.y
                        updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, true)
                        for (const cid of layer.childrenIds ?? []) {
                          const child = layers.find((c) => c.id === cid)
                          if (child) {
                            updateLayer(cid, { x: child.x + dx, y: child.y + dy })
                          }
                        }
                      }}
                    />
                  )
                }

                if (layer.type === 'image' || layer.type === 'background') {
                  return (
                    <ImageElement
                      key={layer.id}
                      layer={layer}
                      onSelect={onSelect}
                      onDragMoveGuide={handleDragMoveGuide}
                      onDragEndGuide={handleDragEndGuide}
                    />
                  )
                }
                if (layer.type === 'text') {
                  return (
                    <TextElement
                      key={layer.id}
                      layer={layer}
                      isEditing={editingTextId === layer.id}
                      onSelect={onSelect}
                      onStartEdit={() => {
                        setEditingTextId(layer.id)
                        setEditingTextValue(layer.text ?? '')
                      }}
                      onDragMoveGuide={handleDragMoveGuide}
                      onDragEndGuide={handleDragEndGuide}
                    />
                  )
                }
                if (layer.type === 'shape') {
                  return (
                    <ShapeElement
                      key={layer.id}
                      layer={layer}
                      onSelect={onSelect}
                      onDragMoveGuide={handleDragMoveGuide}
                      onDragEndGuide={handleDragEndGuide}
                    />
                  )
                }
                if (layer.type === 'svg') {
                  return (
                    <SvgElement
                      key={layer.id}
                      layer={layer}
                      onSelect={onSelect}
                      onDragMoveGuide={handleDragMoveGuide}
                      onDragEndGuide={handleDragEndGuide}
                    />
                  )
                }
                return null
              })}

              <Transformer
                ref={trRef}
                rotateEnabled={!isAnyLocked}
                resizeEnabled={!isAnyLocked}
                enabledAnchors={
                  isAnyLocked
                    ? []
                    : [
                        'top-left',
                        'top-center',
                        'top-right',
                        'middle-right',
                        'bottom-right',
                        'bottom-center',
                        'bottom-left',
                        'middle-left',
                      ]
                }
                boundBoxFunc={(oldBox, newBox) => {
                  if (Math.abs(newBox.width) < 5 || Math.abs(newBox.height) < 5) return oldBox
                  return newBox
                }}
                borderStroke="#7c3aed"
                borderStrokeWidth={1.5}
                anchorStroke="#7c3aed"
                anchorFill="white"
                anchorSize={8}
              />
            </Layer>

            {/* Non-listening Overlay Layer: Grid, Snap Guides, Marquee */}
            <Layer listening={false}>
              {gridLines.map((pts, i) => (
                <Line
                  key={`g-${i}`}
                  points={pts}
                  stroke="rgba(124, 58, 237, 0.14)"
                  strokeWidth={1 / scale}
                />
              ))}

              {guides.map((g, idx) =>
                g.orientation === 'V' ? (
                  <Line
                    key={`gv-${idx}`}
                    points={[g.position, 0, g.position, canvasHeight]}
                    stroke="#ec4899"
                    strokeWidth={1.2 / scale}
                    dash={[4 / scale, 4 / scale]}
                  />
                ) : (
                  <Line
                    key={`gh-${idx}`}
                    points={[0, g.position, canvasWidth, g.position]}
                    stroke="#ec4899"
                    strokeWidth={1.2 / scale}
                    dash={[4 / scale, 4 / scale]}
                  />
                )
              )}

              {marquee && (
                <Rect
                  x={Math.min(marquee.x1, marquee.x2)}
                  y={Math.min(marquee.y1, marquee.y2)}
                  width={Math.abs(marquee.x2 - marquee.x1)}
                  height={Math.abs(marquee.y2 - marquee.y1)}
                  fill="rgba(124, 58, 237, 0.1)"
                  stroke="#7c3aed"
                  strokeWidth={1 / scale}
                />
              )}

              {hoveredLayerId &&
                (() => {
                  const hl = layers.find((l) => l.id === hoveredLayerId)
                  if (!hl || !hl.visible) return null
                  return (
                    <Rect
                      x={hl.x}
                      y={hl.y}
                      width={hl.width}
                      height={hl.height}
                      rotation={hl.rotation}
                      stroke="#3b82f6"
                      strokeWidth={1.5 / scale}
                      dash={[5 / scale, 3 / scale]}
                      fill="rgba(59, 130, 246, 0.06)"
                    />
                  )
                })()}

              {eraserPoints && eraserPoints.length >= 2 && (
                <Line
                  points={eraserPoints}
                  stroke="rgba(236, 72, 153, 0.65)"
                  strokeWidth={28}
                  lineCap="round"
                  lineJoin="round"
                />
              )}
            </Layer>
          </Stage>

          {/* Inline text editor overlay (Canva-style double-click editing) */}
          {editingLayer && (
            <textarea
              autoFocus
              value={editingTextValue}
              onChange={(e) => setEditingTextValue(e.target.value)}
              onBlur={commitTextEdit}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setEditingTextId(null)
                } else if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  commitTextEdit()
                }
              }}
              style={{
                position: 'absolute',
                left: editingLayer.x * scale,
                top: editingLayer.y * scale,
                width: Math.max(60, editingLayer.width * scale),
                minHeight: Math.max(24, (editingLayer.fontSize ?? 16) * scale * 1.4),
                fontSize: (editingLayer.fontSize ?? 16) * scale,
                fontFamily: editingLayer.fontFamily ?? 'Inter, sans-serif',
                fontWeight: editingLayer.fontWeight === 'bold' ? 'bold' : 'normal',
                color: editingLayer.fill ?? '#000000',
                textAlign: editingLayer.textAlign ?? 'left',
                lineHeight: editingLayer.lineHeight ?? 1.2,
                background: 'rgba(255,255,255,0.9)',
                border: '1.5px solid #7c3aed',
                outline: 'none',
                padding: '2px 4px',
                resize: 'none',
                overflow: 'hidden',
                zIndex: 30,
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
