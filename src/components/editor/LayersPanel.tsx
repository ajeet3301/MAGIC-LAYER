import { useState, useEffect, useRef, useMemo } from 'react'
import { Image, Group, Ungroup, Search, X } from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { LayerRow } from './LayerRow'
import LayerContextMenu from './LayerContextMenu'
import type { LayerType } from '../../types'

const ROW_HEIGHT = 44

export default function LayersPanel() {
  const {
    layers,
    soloLayerId,
    selectedLayerIds,
    selectedLayerId,
    addLayer,
    setSelectedLayerId,
    reorderLayers,
    groupSelectedLayers,
    ungroupLayer,
    alignSelectedLayers,
    distributeSelectedLayers,
    canvasWidth,
    canvasHeight,
    darkMode,
  } = useEditorStore()

  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<LayerType | 'all'>('all')
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; layerId: string } | null>(null)
  const [scrollTop, setScrollTop] = useState(0)

  const listRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  // Scroll to selected layer when selected from canvas
  useEffect(() => {
    if (!selectedLayerId) return
    const el = rowRefs.current.get(selectedLayerId)
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedLayerId])

  const collapsedGroupIds = useMemo(
    () => new Set(layers.filter((l) => l.type === 'group' && l.collapsed).map((l) => l.id)),
    [layers]
  )

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const reversed = [...layers]
      .map((layer, originalIndex) => ({ layer, originalIndex }))
      .reverse()

    return reversed.filter(({ layer }) => {
      const parent = layer.parentId ?? layer.groupId
      if (parent && collapsedGroupIds.has(parent)) return false
      if (typeFilter !== 'all' && layer.type !== typeFilter) return false
      if (q && !layer.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [layers, collapsedGroupIds, typeFilter, searchQuery])

  // Virtualize automatically when > 100 layers
  const useVirtual = visibleRows.length > 100
  const viewportH = 520
  const startIdx = useVirtual ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 5) : 0
  const endIdx = useVirtual
    ? Math.min(visibleRows.length, Math.ceil((scrollTop + viewportH) / ROW_HEIGHT) + 5)
    : visibleRows.length
  const renderedRows = visibleRows.slice(startIdx, endIdx)

  const selectedLayer = layers.find((l) => l.id === selectedLayerId)
  const canGroup = selectedLayerIds.length >= 2
  const canUngroup = selectedLayer?.type === 'group'

  const handleAddText = () => {
    const id = `text-${Date.now()}`
    addLayer({
      id,
      name: 'Text',
      type: 'text',
      visible: true,
      locked: false,
      opacity: 1,
      x: Math.max(0, canvasWidth / 2 - 110),
      y: Math.max(0, canvasHeight / 2 - 20),
      width: 220,
      height: 44,
      rotation: 0,
      text: 'Double-click to edit',
      fontSize: 28,
      fontFamily: 'Inter, sans-serif',
      fontWeight: '600',
      fill: '#000000',
      textAlign: 'left',
      letterSpacing: 0,
      lineHeight: 1.2,
    })
    setSelectedLayerId(id)
  }

  const handleAddShape = () => {
    const id = `shape-${Date.now()}`
    addLayer({
      id,
      name: 'Shape',
      type: 'shape',
      shapeType: 'rect',
      shapeFill: '#7c3aed',
      visible: true,
      locked: false,
      opacity: 1,
      x: Math.max(0, canvasWidth / 2 - 60),
      y: Math.max(0, canvasHeight / 2 - 60),
      width: 120,
      height: 120,
      rotation: 0,
    })
    setSelectedLayerId(id)
  }

  const handleAddImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onloadend = () => {
      const dataUrl = reader.result as string
      const img = new window.Image()
      img.onload = () => {
        const maxW = canvasWidth * 0.6
        const maxH = canvasHeight * 0.6
        const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight)
        const w = Math.round(img.naturalWidth * ratio)
        const h = Math.round(img.naturalHeight * ratio)
        const id = `img-${Date.now()}`
        addLayer({
          id,
          name: file.name.replace(/\.[^/.]+$/, '').slice(0, 20) || 'Image',
          type: 'image',
          visible: true,
          locked: false,
          opacity: 1,
          x: Math.round((canvasWidth - w) / 2),
          y: Math.round((canvasHeight - h) / 2),
          width: w,
          height: h,
          rotation: 0,
          imageData: dataUrl,
        })
        setSelectedLayerId(id)
      }
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  return (
    <div
      onClick={() => setCtxMenu(null)}
      className={`flex flex-col h-full border-r ${
        darkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-neutral-200 text-black'
      }`}
    >
      {/* Panel header */}
      <div
        className={`flex items-center justify-between px-3 py-2.5 border-b ${
          darkMode ? 'border-zinc-800' : 'border-neutral-100'
        }`}
      >
        <h2 className="text-xs font-bold uppercase tracking-wider">Layers ({layers.length})</h2>
        <div className="flex items-center gap-1.5">
          {canGroup && (
            <button
              onClick={groupSelectedLayers}
              title="Group selected (Ctrl+G)"
              className="p-1 rounded bg-violet-600 text-white hover:bg-violet-700"
            >
              <Group className="w-3.5 h-3.5" />
            </button>
          )}
          {canUngroup && selectedLayer && (
            <button
              onClick={() => ungroupLayer(selectedLayer.id)}
              title="Ungroup (Ctrl+Shift+G)"
              className="p-1 rounded bg-amber-500 text-white hover:bg-amber-600"
            >
              <Ungroup className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={handleAddText} className="text-xs font-medium hover:underline">
            +Text
          </button>
          <button onClick={handleAddShape} className="text-xs font-medium hover:underline">
            +Shape
          </button>
          <label className="text-xs font-medium hover:underline cursor-pointer">
            +Img
            <input
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp"
              onChange={handleAddImage}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {/* Search & Filter */}
      <div className={`px-2 py-1.5 border-b space-y-1.5 ${darkMode ? 'border-zinc-800' : 'border-neutral-100'}`}>
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-zinc-300/40 bg-zinc-500/5">
          <Search className="w-3 h-3 text-zinc-400 shrink-0" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter layers…"
            className="w-full text-xs bg-transparent outline-none"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="text-zinc-400 hover:text-black">
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {(['all', 'image', 'text', 'shape', 'svg', 'group'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`px-1.5 py-0.5 rounded text-[10px] capitalize shrink-0 ${
                typeFilter === t
                  ? 'bg-violet-600 text-white font-semibold'
                  : 'bg-zinc-500/10 text-zinc-500 hover:text-black'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk Align/Distribute bar when multi-selected */}
      {selectedLayerIds.length >= 2 && (
        <div className="px-2 py-1.5 border-b border-zinc-200/20 flex items-center justify-between gap-1 text-[10px]">
          <span className="text-violet-500 font-semibold">{selectedLayerIds.length} selected</span>
          <div className="flex gap-1">
            <button onClick={() => alignSelectedLayers('left')} className="px-1.5 py-0.5 rounded border border-zinc-300/40">L</button>
            <button onClick={() => alignSelectedLayers('center')} className="px-1.5 py-0.5 rounded border border-zinc-300/40">C</button>
            <button onClick={() => alignSelectedLayers('right')} className="px-1.5 py-0.5 rounded border border-zinc-300/40">R</button>
            {selectedLayerIds.length >= 3 && (
              <button onClick={() => distributeSelectedLayers('horizontal')} className="px-1.5 py-0.5 rounded border border-zinc-300/40">Dist</button>
            )}
          </div>
        </div>
      )}

      {/* Layer list (virtualized for > 100 layers) */}
      <div
        ref={listRef}
        onScroll={(e) => {
          if (useVirtual) setScrollTop((e.target as HTMLDivElement).scrollTop)
        }}
        className="flex-1 overflow-y-auto relative"
      >
        {visibleRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-6">
            <div className="w-10 h-10 rounded-xl bg-zinc-100 flex items-center justify-center mb-3">
              <Image className="w-5 h-5 text-zinc-400" />
            </div>
            <p className="text-xs text-zinc-400">
              {layers.length === 0 ? 'No layers yet.' : 'No matching layers.'}
            </p>
          </div>
        ) : (
          <div style={useVirtual ? { height: visibleRows.length * ROW_HEIGHT, position: 'relative' } : undefined}>
            <div style={useVirtual ? { transform: `translateY(${startIdx * ROW_HEIGHT}px)` } : undefined}>
              {renderedRows.map(({ layer, originalIndex }) => (
                <LayerRow
                  key={layer.id}
                  layer={layer}
                  index={originalIndex}
                  isSelected={selectedLayerIds.includes(layer.id)}
                  isSoloed={soloLayerId === layer.id}
                  darkMode={darkMode}
                  rowRef={(el) => {
                    if (el) rowRefs.current.set(layer.id, el)
                    else rowRefs.current.delete(layer.id)
                  }}
                  onDragStartRow={(idx) => setDragIndex(idx)}
                  onDropRow={(targetIdx, draggedIdx) => {
                    const fromIdx = draggedIdx ?? dragIndex
                    if (fromIdx !== null && fromIdx !== targetIdx) {
                      reorderLayers(fromIdx, targetIdx)
                    }
                    setDragIndex(null)
                  }}
                  onContextMenu={(e, id) => setCtxMenu({ x: e.clientX, y: e.clientY, layerId: id })}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {ctxMenu && (
        <LayerContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          layerId={ctxMenu.layerId}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  )
}
