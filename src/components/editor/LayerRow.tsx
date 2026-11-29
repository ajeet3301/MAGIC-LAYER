import React, { useCallback, useState, useMemo } from 'react'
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
  ChevronRight,
  ChevronDown,
  Crosshair,
} from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { getLayerThumbnail } from '../../utils/thumbnails'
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

export interface LayerRowProps {
  layer: LayerItem
  index: number
  isSelected: boolean
  isSoloed: boolean
  darkMode: boolean
  onDragStartRow: (index: number) => void
  onDropRow: (targetIndex: number, draggedIndex?: number) => void
  onContextMenu: (e: React.MouseEvent, layerId: string) => void
  rowRef?: (el: HTMLDivElement | null) => void
}

export const LayerRow = React.memo(function LayerRow({
  layer,
  index,
  isSelected,
  isSoloed,
  darkMode,
  onDragStartRow,
  onDropRow,
  onContextMenu,
  rowRef,
}: LayerRowProps) {
  const {
    updateLayer,
    renameLayer,
    removeLayer,
    duplicateLayer,
    setSelectedLayerId,
    toggleSelectLayer,
    toggleGroupCollapse,
    toggleSoloLayer,
    setHoveredLayerId,
  } = useEditorStore()

  const [isRenaming, setIsRenaming] = useState(false)
  const [draftName, setDraftName] = useState(layer.name)
  const [isDragOver, setIsDragOver] = useState(false)

  const thumbUrl = useMemo(() => getLayerThumbnail(layer), [layer])

  const handleVisibility = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      updateLayer(layer.id, { visible: !layer.visible }, true)
    },
    [layer.id, layer.visible, updateLayer]
  )

  const handleLock = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      updateLayer(layer.id, { locked: !layer.locked }, true)
    },
    [layer.id, layer.locked, updateLayer]
  )

  const handleSolo = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      toggleSoloLayer(layer.id)
    },
    [layer.id, toggleSoloLayer]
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

  const isChild = Boolean(layer.parentId || layer.groupId)

  return (
    <div
      ref={rowRef}
      role="button"
      tabIndex={0}
      aria-selected={isSelected}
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
      onMouseEnter={() => setHoveredLayerId(layer.id)}
      onMouseLeave={() => setHoveredLayerId(null)}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!isSelected) setSelectedLayerId(layer.id)
        onContextMenu(e, layer.id)
      }}
      onKeyDown={(e) => {
        if (e.key === 'F2') {
          e.preventDefault()
          setDraftName(layer.name)
          setIsRenaming(true)
        } else if (e.key === 'Enter' && !isRenaming) {
          setSelectedLayerId(layer.id)
        }
      }}
      onClick={(e) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          toggleSelectLayer(layer.id)
        } else {
          setSelectedLayerId(layer.id)
        }
      }}
      className={`
        group flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none
        border-b transition-all
        ${darkMode ? 'border-zinc-800' : 'border-neutral-100'}
        ${isDragOver ? 'border-t-2 border-t-violet-500 bg-violet-500/10' : ''}
        ${
          isSelected
            ? darkMode
              ? 'bg-zinc-800 border-l-2 border-l-violet-500'
              : 'bg-violet-50/80 border-l-2 border-l-violet-600'
            : darkMode
            ? 'hover:bg-zinc-800/50'
            : 'hover:bg-neutral-50'
        }
        ${isChild ? 'pl-6' : ''}
      `}
    >
      <GripVertical className="w-3 h-3 text-neutral-400 shrink-0 cursor-grab" />

      {layer.type === 'group' && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            toggleGroupCollapse(layer.id)
          }}
          className="p-0.5 rounded hover:bg-neutral-200/50 shrink-0"
          title={layer.collapsed ? 'Expand group' : 'Collapse group'}
        >
          {layer.collapsed ? (
            <ChevronRight className="w-3 h-3" />
          ) : (
            <ChevronDown className="w-3 h-3" />
          )}
        </button>
      )}

      {/* Live Thumbnail */}
      <div
        className={`w-7 h-7 rounded border overflow-hidden shrink-0 flex items-center justify-center ${
          darkMode ? 'border-zinc-700 bg-zinc-900' : 'border-neutral-200 bg-neutral-100'
        }`}
      >
        {thumbUrl ? (
          <img src={thumbUrl} alt="" className="w-full h-full object-cover" />
        ) : layer.type === 'group' ? (
          <Folder className="w-3.5 h-3.5 text-amber-500" />
        ) : (
          <LayerTypeIcon type={layer.type} />
        )}
      </div>

      {/* Name + Opacity/Blend badge */}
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
            className="flex items-center gap-1"
            onDoubleClick={(e) => {
              e.stopPropagation()
              setDraftName(layer.name)
              setIsRenaming(true)
            }}
            title="Double-click to rename (F2)"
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
              } ${!layer.visible ? 'opacity-45 line-through' : ''}`}
            >
              {layer.name}
            </span>
          </div>
        )}
        {!isRenaming && (layer.opacity < 1 || (layer.blendMode && layer.blendMode !== 'source-over') || (layer.confidence !== undefined && layer.confidence < 0.7)) && (
          <div className="flex items-center gap-1 text-[10px] text-zinc-400 truncate">
            {layer.confidence !== undefined && layer.confidence < 0.7 && (
              <span
                title={`Low confidence (${Math.round(layer.confidence * 100)}%) — right-click to re-run`}
                className="px-1 rounded bg-amber-500/20 text-amber-600 font-semibold"
              >
                {Math.round(layer.confidence * 100)}%
              </span>
            )}
            {layer.opacity < 1 && <span>{Math.round(layer.opacity * 100)}%</span>}
            {layer.blendMode && layer.blendMode !== 'source-over' && <span>· {layer.blendMode}</span>}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={handleDuplicate} className="p-0.5 rounded hover:bg-neutral-200/70" title="Duplicate (Ctrl+D)">
          <Copy className="w-3 h-3 text-neutral-500" />
        </button>
        <button onClick={handleDelete} className="p-0.5 rounded hover:bg-neutral-200/70" title="Delete (Del)">
          <Trash2 className="w-3 h-3 text-neutral-500" />
        </button>
      </div>

      {/* Solo / Eye / Lock */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          onClick={handleSolo}
          className={`p-0.5 rounded transition-colors ${
            isSoloed ? 'text-amber-500' : 'text-neutral-300 hover:text-neutral-500'
          }`}
          title="Solo / Isolate layer"
        >
          <Crosshair className="w-3 h-3" />
        </button>
        <button
          onClick={handleVisibility}
          className={`p-0.5 rounded transition-colors ${
            layer.visible ? 'text-neutral-500 hover:text-black' : 'text-neutral-300 hover:text-neutral-500'
          }`}
          title={layer.visible ? 'Hide (H)' : 'Show (H)'}
        >
          {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={handleLock}
          className={`p-0.5 rounded transition-colors ${
            layer.locked ? 'text-violet-600' : 'text-neutral-300 hover:text-neutral-500'
          }`}
          title={layer.locked ? 'Unlock (L)' : 'Lock (L)'}
        >
          {layer.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  )
})
