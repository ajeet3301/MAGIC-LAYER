import {
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  Lock,
  Eye,
  Group,
  Ungroup,
  Crosshair,
  Layers,
  RefreshCw,
} from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { useOCR } from '../../hooks/useOCR'

interface LayerContextMenuProps {
  x: number
  y: number
  layerId: string
  onClose: () => void
}

export default function LayerContextMenu({ x, y, layerId, onClose }: LayerContextMenuProps) {
  const {
    layers,
    selectedLayerIds,
    canvasWidth,
    canvasHeight,
    darkMode,
    duplicateLayer,
    moveLayerOrder,
    groupSelectedLayers,
    ungroupLayer,
    alignSelectedLayers,
    distributeSelectedLayers,
    mergeDownLayer,
    toggleSoloLayer,
    updateLayer,
    removeSelectedLayers,
  } = useEditorStore()

  const { extractText } = useOCR()

  const layer = layers.find((l) => l.id === layerId)
  if (!layer) return null

  const canGroup = selectedLayerIds.length >= 2
  const canUngroup = layer.type === 'group'
  const canDistribute = selectedLayerIds.length >= 3

  const itemCls =
    'flex items-center justify-between gap-3 w-full px-3 py-1.5 rounded-lg hover:bg-violet-600 hover:text-white text-left transition-colors'

  return (
    <div
      style={{
        left: Math.min(x, window.innerWidth - 220),
        top: Math.min(y, window.innerHeight - 360),
      }}
      onClick={(e) => e.stopPropagation()}
      className={`fixed z-50 w-52 rounded-xl border shadow-2xl p-1.5 text-xs ${
        darkMode ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-neutral-200 text-black'
      }`}
    >
      <button
        onClick={() => {
          duplicateLayer(layerId)
          onClose()
        }}
        className={itemCls}
      >
        <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" /> Duplicate</span>
        <span className="text-[10px] opacity-60">Ctrl+D</span>
      </button>

      <div className="h-px bg-zinc-200/20 my-1" />

      <button onClick={() => { moveLayerOrder(layerId, 'forward'); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><ArrowUp className="w-3.5 h-3.5" /> Bring Forward</span>
        <span className="text-[10px] opacity-60">Ctrl+]</span>
      </button>
      <button onClick={() => { moveLayerOrder(layerId, 'backward'); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><ArrowDown className="w-3.5 h-3.5" /> Send Backward</span>
        <span className="text-[10px] opacity-60">Ctrl+[</span>
      </button>
      <button onClick={() => { moveLayerOrder(layerId, 'front'); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><ChevronsUp className="w-3.5 h-3.5" /> Bring to Front</span>
      </button>
      <button onClick={() => { moveLayerOrder(layerId, 'back'); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><ChevronsDown className="w-3.5 h-3.5" /> Send to Back</span>
      </button>

      <div className="h-px bg-zinc-200/20 my-1" />

      {canGroup && (
        <button onClick={() => { groupSelectedLayers(); onClose() }} className={itemCls}>
          <span className="flex items-center gap-2"><Group className="w-3.5 h-3.5" /> Group</span>
          <span className="text-[10px] opacity-60">Ctrl+G</span>
        </button>
      )}
      {canUngroup && (
        <button onClick={() => { ungroupLayer(layerId); onClose() }} className={itemCls}>
          <span className="flex items-center gap-2"><Ungroup className="w-3.5 h-3.5" /> Ungroup</span>
          <span className="text-[10px] opacity-60">Ctrl+Shift+G</span>
        </button>
      )}

      <div className="px-2 py-1">
        <div className="text-[10px] text-zinc-400 mb-1">Align</div>
        <div className="grid grid-cols-3 gap-1">
          {(['left', 'center', 'right', 'top', 'middle', 'bottom'] as const).map((m) => (
            <button
              key={m}
              onClick={() => { alignSelectedLayers(m); onClose() }}
              className="px-1.5 py-0.5 rounded border border-zinc-400/30 hover:bg-violet-600 hover:text-white capitalize text-[10px]"
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {canDistribute && (
        <div className="flex gap-1 px-2 py-1">
          <button
            onClick={() => { distributeSelectedLayers('horizontal'); onClose() }}
            className="flex-1 px-1.5 py-0.5 rounded border border-zinc-400/30 hover:bg-violet-600 hover:text-white text-[10px]"
          >
            Dist. H
          </button>
          <button
            onClick={() => { distributeSelectedLayers('vertical'); onClose() }}
            className="flex-1 px-1.5 py-0.5 rounded border border-zinc-400/30 hover:bg-violet-600 hover:text-white text-[10px]"
          >
            Dist. V
          </button>
        </div>
      )}

      <div className="h-px bg-zinc-200/20 my-1" />

      {layer.imageData && (
        <button
          onClick={() => {
            extractText(layer.imageData!, canvasWidth, canvasHeight)
            onClose()
          }}
          className={itemCls}
        >
          <span className="flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5" /> Re-run on this layer</span>
        </button>
      )}
      <button onClick={() => { mergeDownLayer(layerId); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><Layers className="w-3.5 h-3.5" /> Merge Down</span>
      </button>
      <button onClick={() => { toggleSoloLayer(layerId); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><Crosshair className="w-3.5 h-3.5" /> Solo / Isolate</span>
      </button>
      <button onClick={() => { updateLayer(layerId, { visible: !layer.visible }, true); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><Eye className="w-3.5 h-3.5" /> {layer.visible ? 'Hide' : 'Show'}</span>
        <span className="text-[10px] opacity-60">H</span>
      </button>
      <button onClick={() => { updateLayer(layerId, { locked: !layer.locked }, true); onClose() }} className={itemCls}>
        <span className="flex items-center gap-2"><Lock className="w-3.5 h-3.5" /> {layer.locked ? 'Unlock' : 'Lock'}</span>
        <span className="text-[10px] opacity-60">L</span>
      </button>

      <div className="h-px bg-zinc-200/20 my-1" />

      <button
        onClick={() => {
          removeSelectedLayers()
          onClose()
        }}
        className="flex items-center justify-between w-full px-3 py-1.5 rounded-lg text-red-500 hover:bg-red-600 hover:text-white"
      >
        <span className="flex items-center gap-2"><Trash2 className="w-3.5 h-3.5" /> Delete</span>
        <span className="text-[10px] opacity-60">Del</span>
      </button>
    </div>
  )
}
