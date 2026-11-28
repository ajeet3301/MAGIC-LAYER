import { useCallback, useState } from 'react'
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Trash2,
  Copy,
  GripVertical,
  Image,
  Type,
  Square,
  Shapes,
  Folder,
  Layers as LayersIcon,
  Pencil,
  Group,
  Ungroup,
} from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import type { LayerItem } from '../../types'

function LayerTypeIcon({ type }: { type: LayerItem['type'] }) {
  switch (type) {
    case 'text':
      return <Type className="w-3 h-3 text-violet-600" />
    case 'shape':
      return <Square className="w-3 h-3 text-blue-600" />
    case 'svg':
      return <Shapes className="w-3 h-3 text-emerald-600" />
    case 'group':
      return <Folder className="w-3 h-3 text-amber-600" />
    case 'background':
      return <LayersIcon className="w-3 h-3 text-neutral-500" />
    default:
      return <Image className="w-3 h-3 text-neutral-700" />
  }
}

interface LayerRowProps {
  layer: LayerItem
  index: number
  isSelected: boolean
  onDragStartRow: (index: number) => void
  onDropRow: (targetIndex: number, draggedIndex?: number) => void
}

function LayerRow({
  layer,
  index,
  isSelected,
  onDragStartRow,
  onDropRow,
}: LayerRowProps) {
  const {
    updateLayer,
    renameLayer,
    removeLayer,
    duplicateLayer,
    setSelectedLayerId,
    toggleSelectLayer,
    darkMode,
  } = useEditorStore()

  const [isRenaming, setIsRenaming] = useState(false)
  const [draftName, setDraftName] = useState(layer.name)
  const [isDragOver, setIsDragOver] = useState(false)

  const handleVisibility = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      updateLayer(layer.id, { visible: !layer.visible })
    },
    [layer.id, layer.visible, updateLayer]
  )

  const handleLock = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      updateLayer(layer.id, { locked: !layer.locked })
    },
    [layer.id, layer.locked, updateLayer]
  )

  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      removeLayer(layer.id)
    },
    [layer.id, removeLayer]
  )

  const handleDuplicate = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      duplicateLayer(layer.id)
    },
    [layer.id, duplicateLayer]
  )

  const commitRename = () => {
    renameLayer(layer.id, draftName)
    setIsRenaming(false)
  }

  return (
    <div
      draggable={!isRenaming}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', String(index))
        e.dataTransfer.effectAllowed = 'move'
        onDragStartRow(index)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setIsDragOver(true)
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setIsDragOver(false)
        const raw = e.dataTransfer.getData('text/plain')
        const parsed = raw !== '' ? Number(raw) : undefined
        onDropRow(index, Number.isFinite(parsed) ? parsed : undefined)
      }}
      className={`
        group flex items-center gap-2 px-2.5 py-2 cursor-pointer select-none
        border-b transition-colors
        ${darkMode ? 'border-zinc-800' : 'border-neutral-100'}
        ${isDragOver ? 'border-t-2 border-t-violet-500' : ''}
        ${
          isSelected
            ? darkMode
              ? 'bg-zinc-800 border-l-2 border-l-violet-500'
              : 'bg-violet-50/70 border-l-2 border-l-violet-600'
            : darkMode
            ? 'hover:bg-zinc-800/50'
            : 'hover:bg-neutral-50'
        }
        ${layer.groupId ? 'pl-5' : ''}
      `}
      onClick={(e) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          toggleSelectLayer(layer.id)
        } else {
          setSelectedLayerId(layer.id)
        }
      }}
    >
      <GripVertical className="w-3.5 h-3.5 text-neutral-400 shrink-0 cursor-grab" />

      {/* Thumbnail */}
      <div
        className={`w-8 h-8 rounded border overflow-hidden shrink-0 flex items-center justify-center ${
          darkMode ? 'border-zinc-700 bg-zinc-900' : 'border-neutral-200 bg-neutral-100'
        }`}
      >
        {(layer.type === 'image' || layer.type === 'background') && layer.imageData ? (
          <img src={layer.imageData} alt="" className="w-full h-full object-cover" />
        ) : layer.type === 'background' ? (
          <div className="w-full h-full" style={{ background: layer.backgroundColor ?? '#fff' }} />
        ) : layer.type === 'text' ? (
          <Type className="w-4 h-4 text-violet-500" />
        ) : layer.type === 'group' ? (
          <Folder className="w-4 h-4 text-amber-500" />
        ) : layer.type === 'svg' ? (
          <Shapes className="w-4 h-4 text-emerald-500" />
        ) : (
          <Square className="w-4 h-4 text-blue-500" />
        )}
      </div>

      {/* Name + rename */}
      <div className="flex-1 min-w-0">
        {isRenaming ? (
          <input
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') {
                setDraftName(layer.name)
                setIsRenaming(false)
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full text-xs px-1 py-0.5 rounded border border-violet-500 bg-white text-black outline-none"
          />
        ) : (
          <div
            className="flex items-center gap-1.5"
            onDoubleClick={(e) => {
              e.stopPropagation()
              setDraftName(layer.name)
              setIsRenaming(true)
            }}
          >
            <LayerTypeIcon type={layer.type} />
            <span
              className={`text-xs font-medium truncate ${
                isSelected
                  ? darkMode
                    ? 'text-white'
                    : 'text-black'
                  : darkMode
                  ? 'text-zinc-300'
                  : 'text-neutral-700'
              }`}
            >
              {layer.name}
            </span>
          </div>
        )}
        {layer.type === 'text' && !isRenaming && (
          <p className="text-[11px] text-neutral-400 truncate">{layer.text?.slice(0, 22)}</p>
        )}
      </div>

      {/* Quick actions */}
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={(e) => {
            e.stopPropagation()
            setDraftName(layer.name)
            setIsRenaming(true)
          }}
          className="p-1 rounded hover:bg-neutral-200/70"
          title="Rename"
        >
          <Pencil className="w-3 h-3 text-neutral-500" />
        </button>
        <button onClick={handleDuplicate} className="p-1 rounded hover:bg-neutral-200/70" title="Duplicate">
          <Copy className="w-3 h-3 text-neutral-500" />
        </button>
        <button onClick={handleDelete} className="p-1 rounded hover:bg-neutral-200/70" title="Delete">
          <Trash2 className="w-3 h-3 text-neutral-500" />
        </button>
      </div>

      {/* Visibility + Lock */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={handleVisibility}
          className={`p-1 rounded transition-colors ${
            layer.visible ? 'text-neutral-500 hover:text-black' : 'text-neutral-300 hover:text-neutral-500'
          }`}
          title={layer.visible ? 'Hide layer' : 'Show layer'}
        >
          {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={handleLock}
          className={`p-1 rounded transition-colors ${
            layer.locked ? 'text-violet-600' : 'text-neutral-300 hover:text-neutral-500'
          }`}
          title={layer.locked ? 'Unlock layer' : 'Lock layer'}
        >
          {layer.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  )
}

export default function LayersPanel() {
  const {
    layers,
    selectedLayerIds,
    selectedLayerId,
    addLayer,
    setSelectedLayerId,
    reorderLayers,
    groupSelectedLayers,
    ungroupLayer,
    canvasWidth,
    canvasHeight,
    darkMode,
  } = useEditorStore()

  const [dragIndex, setDragIndex] = useState<number | null>(null)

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
    const url = URL.createObjectURL(file)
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
        imageData: url,
      })
      setSelectedLayerId(id)
    }
    img.src = url
    e.target.value = ''
  }

  const reversedLayers = [...layers].reverse()

  return (
    <div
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

      {/* Layer list */}
      <div className="flex-1 overflow-y-auto">
        {reversedLayers.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-6">
            <div className="w-10 h-10 rounded-xl bg-zinc-100 flex items-center justify-center mb-3">
              <Image className="w-5 h-5 text-zinc-400" />
            </div>
            <p className="text-xs text-zinc-400">No layers yet.</p>
            <p className="text-xs text-zinc-400">Upload an image or pick a template.</p>
          </div>
        ) : (
          reversedLayers.map((layer, reversedIndex) => {
            const originalIndex = layers.length - 1 - reversedIndex
            return (
              <LayerRow
                key={layer.id}
                layer={layer}
                index={originalIndex}
                isSelected={selectedLayerIds.includes(layer.id)}
                onDragStartRow={(idx) => setDragIndex(idx)}
                onDropRow={(targetIdx, draggedIdx) => {
                  const fromIdx = draggedIdx ?? dragIndex
                  if (fromIdx !== null && fromIdx !== targetIdx) {
                    reorderLayers(fromIdx, targetIdx)
                  }
                  setDragIndex(null)
                }}
              />
            )
          })
        )}
      </div>
    </div>
  )
}
