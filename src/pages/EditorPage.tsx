import { useRef, useState, useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Undo2,
  Redo2,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Layers,
  Trash2,
  Copy,
  Grid,
  Ruler,
  Magnet,
  Save,
  FolderOpen,
  Moon,
  Sun,
  Bold,
  FlipHorizontal,
  FlipVertical,
} from 'lucide-react'
import CanvasEditor from '../components/editor/CanvasEditor'
import LeftSidebar from '../components/editor/LeftSidebar'
import PropertiesPanel from '../components/editor/PropertiesPanel'
import LayerContextMenu from '../components/editor/LayerContextMenu'
import ProcessingOverlay from '../components/upload/ProcessingOverlay'
import { useEditorStore } from '../store/editorStore'
import { useSAM } from '../hooks/useSAM'
import { runExport } from '../utils/exportAll'
import { exportProjectToJson, loadProjectFromIDB, parseProjectJson } from '../utils/storage'
import { inpaintBackground, dilateMask } from '../utils/inpaint'
import { GOOGLE_FONTS, loadGoogleFont } from '../utils/fonts'
import type { ExportFormat } from '../types'

function ToolbarButton({
  onClick,
  icon: Icon,
  label,
  disabled = false,
  active = false,
  danger = false,
}: {
  onClick: () => void
  icon: React.ComponentType<{ className?: string }>
  label: string
  disabled?: boolean
  active?: boolean
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`
        flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors shrink-0
        disabled:opacity-40 disabled:cursor-not-allowed
        ${active ? 'bg-violet-600 text-white' : ''}
        ${danger ? 'hover:bg-red-500/15 hover:text-red-600 text-neutral-600' : ''}
        ${!active && !danger ? 'hover:bg-neutral-100/80 text-neutral-600 hover:text-black' : ''}
      `}
    >
      <Icon className="w-3.5 h-3.5" />
      {label && <span className="hidden lg:inline">{label}</span>}
    </button>
  )
}

export default function EditorPage() {
  const navigate = useNavigate()
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<any>(null)
  const jsonInputRef = useRef<HTMLInputElement>(null)
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 })
  const [showExportMenu, setShowExportMenu] = useState(false)
  const [exportScale, setExportScale] = useState<1 | 2 | 4>(2)
  const [magicSelectMode, setMagicSelectMode] = useState(false)
  const [eraserMode, setEraserMode] = useState(false)
  const [zoomMultiplier, setZoomMultiplier] = useState(1)
  const [compareSlider, setCompareSlider] = useState<number | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; layerId: string | null } | null>(null)

  const { extractAtPoint } = useSAM()

  const {
    layers,
    selectedLayerId,
    selectedLayerIds,
    canvasWidth,
    canvasHeight,
    originalImageUrl,
    fidelityReport,
    showGrid,
    setShowGrid,
    showRulers,
    setShowRulers,
    snapToGuides,
    setSnapToGuides,
    darkMode,
    setDarkMode,
    undo,
    redo,
    canUndo,
    canRedo,
    addLayer,
    updateLayer,
    moveLayerOrder,
    removeSelectedLayers,
    duplicateLayer,
    copySelectedLayers,
    pasteClipboard,
    groupSelectedLayers,
    ungroupLayer,
    selectAllLayers,
    nudgeSelectedLayers,
    setSelectedLayerId,
    loadEditorProject,
    processing,
    setProcessing,
    toast,
    showToast,
  } = useEditorStore()

  const selectedLayer = layers.find((l) => l.id === selectedLayerId)

  // Auto-restore last IndexedDB session if editor opened empty
  useEffect(() => {
    if (layers.length > 0) return
    loadProjectFromIDB().then((saved) => {
      if (saved && saved.layers.length > 0) {
        loadEditorProject(saved)
        showToast('Restored last auto-saved project', 'info')
      }
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Measure container
  useEffect(() => {
    const measure = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        setContainerSize({ width: rect.width, height: rect.height })
      }
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (containerRef.current) ro.observe(containerRef.current)
    return () => ro.disconnect()
  }, [])

  // Clipboard image paste (Ctrl+V with OS image)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile()
          if (!blob) continue
          const reader = new FileReader()
          reader.onloadend = () => {
            const dataUrl = reader.result as string
            const img = new Image()
            img.onload = () => {
              const ratio = Math.min(1, (canvasWidth * 0.6) / img.naturalWidth, (canvasHeight * 0.6) / img.naturalHeight)
              const w = Math.round(img.naturalWidth * ratio)
              const h = Math.round(img.naturalHeight * ratio)
              const id = `paste-${Date.now()}`
              addLayer({
                id,
                name: 'Pasted Image',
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
              showToast('Pasted image from clipboard', 'success')
            }
            img.src = dataUrl
          }
          reader.readAsDataURL(blob)
          break
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addLayer, canvasWidth, canvasHeight, setSelectedLayerId, showToast])

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      const isEditingInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'

      if (e.key === 'Escape') {
        setMagicSelectMode(false)
        setEraserMode(false)
        setContextMenu(null)
        return
      }
      if (isEditingInput) return

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        copySelectedLayers()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        pasteClipboard()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedLayerId) {
        e.preventDefault()
        duplicateLayer(selectedLayerId)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (e.shiftKey && selectedLayerId) ungroupLayer(selectedLayerId)
        else groupSelectedLayers()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectAllLayers()
      } else if ((e.ctrlKey || e.metaKey) && e.key === ']' && selectedLayerId) {
        e.preventDefault()
        moveLayerOrder(selectedLayerId, 'forward')
      } else if ((e.ctrlKey || e.metaKey) && e.key === '[' && selectedLayerId) {
        e.preventDefault()
        moveLayerOrder(selectedLayerId, 'backward')
      } else if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && selectedLayer) {
        e.preventDefault()
        updateLayer(selectedLayer.id, { visible: !selectedLayer.visible }, true)
      } else if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey && selectedLayer) {
        e.preventDefault()
        updateLayer(selectedLayer.id, { locked: !selectedLayer.locked }, true)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedLayerIds.length > 0) {
          e.preventDefault()
          removeSelectedLayers()
        }
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        if (selectedLayerIds.length > 0) {
          e.preventDefault()
          const step = e.shiftKey ? 10 : 1
          if (e.key === 'ArrowUp') nudgeSelectedLayers(0, -step)
          if (e.key === 'ArrowDown') nudgeSelectedLayers(0, step)
          if (e.key === 'ArrowLeft') nudgeSelectedLayers(-step, 0)
          if (e.key === 'ArrowRight') nudgeSelectedLayers(step, 0)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    undo,
    redo,
    copySelectedLayers,
    pasteClipboard,
    duplicateLayer,
    groupSelectedLayers,
    ungroupLayer,
    removeSelectedLayers,
    nudgeSelectedLayers,
    selectedLayerId,
    selectedLayerIds,
  ])

  // Magic Eraser Brush stroke -> non-destructive inpainted new layer
  const handleEraserStroke = useCallback(
    async (points: number[]) => {
      const target =
        (selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && selectedLayer.imageData
          ? selectedLayer
          : layers.find((l) => l.imageData)
      if (!target?.imageData) {
        showToast('Select an image layer to erase from', 'info')
        return
      }
      setProcessing({ status: 'processing', message: 'Magic erasing…', percentage: 60 })
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          el.crossOrigin = 'anonymous'
          el.onload = () => resolve(el)
          el.onerror = reject
          el.src = target.imageData!
        })

        const w = img.naturalWidth || Math.round(target.width)
        const h = img.naturalHeight || Math.round(target.height)
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const ctx = c.getContext('2d')!
        ctx.drawImage(img, 0, 0, w, h)
        const origData = ctx.getImageData(0, 0, w, h).data

        const maskCanvas = document.createElement('canvas')
        maskCanvas.width = w
        maskCanvas.height = h
        const mCtx = maskCanvas.getContext('2d')!
        mCtx.strokeStyle = '#ffffff'
        mCtx.lineWidth = Math.max(12, 28 * (w / Math.max(1, target.width)))
        mCtx.lineCap = 'round'
        mCtx.lineJoin = 'round'
        mCtx.beginPath()
        for (let i = 0; i < points.length; i += 2) {
          const lx = ((points[i] - target.x) / Math.max(1, target.width)) * w
          const ly = ((points[i + 1] - target.y) / Math.max(1, target.height)) * h
          if (i === 0) mCtx.moveTo(lx, ly)
          else mCtx.lineTo(lx, ly)
        }
        mCtx.stroke()

        const mData = mCtx.getImageData(0, 0, w, h).data
        const bin = new Uint8Array(w * h)
        for (let i = 0; i < w * h; i++) {
          if (mData[i * 4 + 3] > 30) bin[i] = 1
        }
        const dilated = dilateMask(bin, w, h, 3)
        const inpainted = inpaintBackground(origData, dilated, w, h)
        ctx.putImageData(inpainted, 0, 0)

        const newId = `erased-${Date.now()}`
        addLayer({
          ...target,
          id: newId,
          name: `${target.name} (Erased)`,
          type: 'image',
          locked: false,
          imageData: c.toDataURL('image/png'),
        })
        setSelectedLayerId(newId)
        showToast('Created erased layer (original preserved)', 'success')
      } catch {
        showToast('Magic eraser failed', 'error')
      } finally {
        setProcessing({ status: 'idle', message: '', percentage: 0 })
      }
    },
    [selectedLayer, layers, addLayer, setSelectedLayerId, setProcessing, showToast]
  )

  const handleDropOnCanvas = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onloadend = () => {
      const dataUrl = reader.result as string
      const img = new Image()
      img.onload = () => {
        const ratio = Math.min(1, (canvasWidth * 0.6) / img.naturalWidth, (canvasHeight * 0.6) / img.naturalHeight)
        const w = Math.round(img.naturalWidth * ratio)
        const h = Math.round(img.naturalHeight * ratio)
        const id = `drop-${Date.now()}`
        addLayer({
          id,
          name: file.name.replace(/\.[^/.]+$/, '').slice(0, 20),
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
  }

  const handleSaveJson = useCallback(async () => {
    const blob = await exportProjectToJson(layers, canvasWidth, canvasHeight)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `magic-layer-project-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Project JSON saved', 'success')
  }, [layers, canvasWidth, canvasHeight, showToast])

  const handleLoadJson = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (!file) return
      try {
        const proj = await parseProjectJson(file)
        loadEditorProject(proj)
        showToast(`Loaded "${proj.name}"`, 'success')
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load JSON', 'error')
      }
      e.target.value = ''
    },
    [loadEditorProject, showToast]
  )

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      setShowExportMenu(false)
      setProcessing({ status: 'processing', message: `Exporting ${format.toUpperCase()}…`, percentage: 50 })
      try {
        await runExport(format, exportScale, stageRef.current, layers, canvasWidth, canvasHeight)
        setProcessing({ status: 'done', message: `${format.toUpperCase()} exported!`, percentage: 100 })
        setTimeout(() => setProcessing({ status: 'idle', message: '', percentage: 0 }), 1500)
      } catch (err) {
        setProcessing({ status: 'idle', message: '', percentage: 0 })
        showToast(err instanceof Error ? err.message : 'Export failed', 'error')
      }
    },
    [exportScale, layers, canvasWidth, canvasHeight, setProcessing, showToast]
  )

  const isProcessing =
    processing.status === 'processing' || processing.status === 'loading-model'

  return (
    <div
      className={`flex flex-col h-screen overflow-hidden ${
        darkMode ? 'bg-zinc-950 text-zinc-100' : 'bg-neutral-100 text-black'
      }`}
      onClick={() => setContextMenu(null)}
    >
      {/* Top Contextual Toolbar */}
      <header
        className={`flex items-center gap-1.5 px-3 py-2 border-b z-20 shrink-0 overflow-x-auto ${
          darkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-neutral-200'
        }`}
      >
        <button onClick={() => navigate('/')} className="flex items-center gap-1.5 mr-2 shrink-0">
          <div className="w-6 h-6 rounded-md bg-violet-600 flex items-center justify-center">
            <Layers className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="hidden sm:block font-semibold text-sm">Magic Layer</span>
        </button>

        <div className="h-5 w-px bg-zinc-200/30" />
        <ToolbarButton icon={Undo2} label="Undo" onClick={undo} disabled={!canUndo} />
        <ToolbarButton icon={Redo2} label="Redo" onClick={redo} disabled={!canRedo} />
        <div className="h-5 w-px bg-zinc-200/30" />

        {/* Contextual Controls per Layer Type */}
        {selectedLayer?.type === 'text' && (
          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={selectedLayer.fontFamily ?? 'Inter, sans-serif'}
              onChange={async (e) => {
                const font = e.target.value
                updateLayer(selectedLayer.id, { fontFamily: font }, true)
                await loadGoogleFont(font, selectedLayer.fontWeight === 'bold' ? '700' : '400')
                stageRef.current?.batchDraw()
              }}
              className="text-xs px-2 py-1 rounded border border-neutral-300 bg-transparent outline-none"
            >
              {GOOGLE_FONTS.map((f) => (
                <option key={f.name} value={f.family} className="text-black">
                  {f.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={Math.round(selectedLayer.fontSize ?? 16)}
              onChange={(e) => updateLayer(selectedLayer.id, { fontSize: Math.max(6, Number(e.target.value)) })}
              className="w-12 text-xs px-1.5 py-1 rounded border border-neutral-300 bg-transparent outline-none"
            />
            <ToolbarButton
              icon={Bold}
              label=""
              active={selectedLayer.fontWeight === 'bold'}
              onClick={() =>
                updateLayer(selectedLayer.id, {
                  fontWeight: selectedLayer.fontWeight === 'bold' ? '400' : 'bold',
                })
              }
            />
            <input
              type="color"
              value={selectedLayer.fill ?? '#000000'}
              onChange={(e) => updateLayer(selectedLayer.id, { fill: e.target.value })}
              className="w-6 h-6 rounded border cursor-pointer"
            />
            <div className="h-5 w-px bg-zinc-200/30" />
          </div>
        )}

        {(selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && (
          <div className="flex items-center gap-1 shrink-0">
            <ToolbarButton
              icon={FlipHorizontal}
              label="Flip H"
              active={Boolean(selectedLayer.flipX)}
              onClick={() => updateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX }, true)}
            />
            <ToolbarButton
              icon={FlipVertical}
              label="Flip V"
              active={Boolean(selectedLayer.flipY)}
              onClick={() => updateLayer(selectedLayer.id, { flipY: !selectedLayer.flipY }, true)}
            />
            <div className="h-5 w-px bg-zinc-200/30" />
          </div>
        )}

        {selectedLayer && (
          <>
            <ToolbarButton icon={Copy} label="Duplicate" onClick={() => duplicateLayer(selectedLayer.id)} />
            <ToolbarButton icon={Trash2} label="Delete" onClick={removeSelectedLayers} danger />
            <div className="h-5 w-px bg-zinc-200/30" />
          </>
        )}

        <ToolbarButton icon={Grid} label="" active={showGrid} onClick={() => setShowGrid(!showGrid)} />
        <ToolbarButton icon={Ruler} label="" active={showRulers} onClick={() => setShowRulers(!showRulers)} />
        <ToolbarButton icon={Magnet} label="" active={snapToGuides} onClick={() => setSnapToGuides(!snapToGuides)} />

        <div className="flex-1" />

        {fidelityReport && (
          <div
            title={`Mean ΔE: ${fidelityReport.meanDeltaE} | Outliers >8/255: ${fidelityReport.outlierPct}%`}
            className={`hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 ${
              fidelityReport.passed
                ? 'bg-emerald-500/15 text-emerald-600'
                : 'bg-amber-500/15 text-amber-600'
            }`}
          >
            <span>Fidelity {fidelityReport.fidelityScore}%</span>
            {originalImageUrl && (
              <button
                onClick={() => setCompareSlider((v) => (v === null ? 50 : null))}
                className="underline ml-1"
              >
                {compareSlider !== null ? 'Exit Compare' : 'Compare'}
              </button>
            )}
          </div>
        )}

        <ToolbarButton icon={Save} label="Save" onClick={handleSaveJson} />
        <ToolbarButton icon={FolderOpen} label="Load" onClick={() => jsonInputRef.current?.click()} />
        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleLoadJson}
          className="sr-only"
        />

        <div className="hidden md:flex items-center gap-1">
          <ToolbarButton
            icon={ZoomOut}
            label=""
            onClick={() => setZoomMultiplier((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
          />
          <span className="text-xs w-10 text-center font-medium">{Math.round(zoomMultiplier * 100)}%</span>
          <ToolbarButton
            icon={ZoomIn}
            label=""
            onClick={() => setZoomMultiplier((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
          />
          <ToolbarButton icon={Maximize2} label="Fit" onClick={() => setZoomMultiplier(1)} />
        </div>

        <ToolbarButton
          icon={darkMode ? Sun : Moon}
          label=""
          onClick={() => setDarkMode(!darkMode)}
        />

        {/* Export */}
        <div className="relative ml-1">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setShowExportMenu(!showExportMenu)
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-violet-600 hover:bg-violet-700"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          {showExportMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className={`absolute right-0 top-full mt-1.5 border rounded-xl shadow-xl z-50 overflow-hidden min-w-52 p-2 space-y-1 ${
                darkMode ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-neutral-200 text-black'
              }`}
            >
              <div className="flex items-center justify-between px-2 py-1 text-[11px] text-zinc-400">
                <span>Scale</span>
                <div className="flex gap-1">
                  {([1, 2, 4] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setExportScale(s)}
                      className={`px-1.5 py-0.5 rounded font-semibold ${
                        exportScale === s ? 'bg-violet-600 text-white' : 'bg-zinc-200/30'
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-px bg-zinc-200/20 my-1" />
              {(
                [
                  ['png', 'PNG Image'],
                  ['png-transparent', 'Transparent PNG'],
                  ['jpg', 'JPG Image'],
                  ['webp', 'WebP Image'],
                  ['svg', 'SVG Vector'],
                  ['pdf', 'PDF Document'],
                  ['psd', 'Photoshop (.psd)'],
                  ['zip', 'All Layers (.zip)'],
                ] as [ExportFormat, string][]
              ).map(([fmt, label]) => (
                <button
                  key={fmt}
                  onClick={() => handleExport(fmt)}
                  className="flex items-center gap-2 w-full px-3 py-1.5 rounded-lg text-xs hover:bg-violet-600 hover:text-white transition-colors text-left"
                >
                  <Download className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Main editor layout */}
      <div className="flex flex-1 overflow-hidden">
        <LeftSidebar
          magicSelectMode={magicSelectMode}
          onToggleMagicSelect={() => {
            setEraserMode(false)
            setMagicSelectMode((v) => !v)
          }}
          eraserMode={eraserMode}
          onToggleEraser={() => {
            setMagicSelectMode(false)
            setEraserMode((v) => !v)
          }}
        />

        <main
          ref={containerRef}
          className="flex-1 relative overflow-hidden"
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropOnCanvas}
          onClick={() => setShowExportMenu(false)}
        >
          {isProcessing && (
            <div className="absolute inset-0 z-10">
              <ProcessingOverlay progress={processing} />
            </div>
          )}
          {magicSelectMode && !isProcessing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full bg-violet-600 text-white text-xs font-medium shadow-md pointer-events-none">
              SAM Cutout: Click any object to extract as new layer (Esc to cancel)
            </div>
          )}
          {eraserMode && !isProcessing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full bg-pink-600 text-white text-xs font-medium shadow-md pointer-events-none">
              Magic Eraser: Paint over unwanted area to remove (Esc to cancel)
            </div>
          )}
          {compareSlider !== null && originalImageUrl && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 bg-black/85 text-white px-4 py-2 rounded-full flex items-center gap-3 text-xs shadow-lg">
              <span>Original Overlay</span>
              <input
                type="range"
                min={0}
                max={100}
                value={compareSlider}
                onChange={(e) => setCompareSlider(Number(e.target.value))}
                className="w-32 accent-violet-500"
              />
              <span>{compareSlider}%</span>
            </div>
          )}
          {compareSlider !== null && originalImageUrl && (
            <img
              src={originalImageUrl}
              alt="Original comparison"
              style={{ opacity: compareSlider / 100 }}
              className="pointer-events-none absolute inset-0 m-auto max-w-[90%] max-h-[90%] object-contain z-20"
            />
          )}
          <CanvasEditor
            containerWidth={containerSize.width}
            containerHeight={containerSize.height}
            stageRef={stageRef}
            zoomMultiplier={zoomMultiplier}
            onZoomChange={setZoomMultiplier}
            magicSelectMode={magicSelectMode}
            onMagicPointClick={async (x, y) => {
              await extractAtPoint(x, y)
              setMagicSelectMode(false)
            }}
            eraserMode={eraserMode}
            onEraserStrokeComplete={async (pts) => {
              await handleEraserStroke(pts)
              setEraserMode(false)
            }}
            onContextMenu={(e, layerId) => {
              setContextMenu({ x: e.clientX, y: e.clientY, layerId })
            }}
          />
        </main>

        <aside className="w-60 shrink-0 overflow-y-auto hidden md:block">
          <PropertiesPanel />
        </aside>
      </div>

      {/* Right-click Context Menu */}
      {contextMenu && contextMenu.layerId && (
        <LayerContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          layerId={contextMenu.layerId}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg text-xs font-medium shadow-lg ${
            toast.type === 'error'
              ? 'bg-red-600 text-white'
              : toast.type === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-black text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  )
}
