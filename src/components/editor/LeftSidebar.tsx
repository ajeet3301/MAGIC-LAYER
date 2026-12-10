import { useState, useRef } from 'react'
import {
  LayoutTemplate,
  Shapes,
  Type,
  Upload,
  Sparkles,
  Layers as LayersIcon,
  Search,
  Scissors,
  Wand2,
  Eraser,
  ArrowUpCircle,
  ImagePlus,
  MessageSquarePlus,
  ScanText,
  Palette,
  LayoutGrid,
  Loader2,
  X,
} from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { DESIGN_TEMPLATES, type DesignTemplate } from '../../data/templates'
import {
  generateAIImage,
  generateAICopywriting,
  generateAIAutoLayout,
  upscaleImageLayer,
  extractColorPalette,
  searchStockPhotos,
  searchIcons,
  vectorizeWithUnlimitedSvg,
} from '../../ai'
import { parseSvgToLayers } from '../../utils/svgToLayers'
import type { IconResult, StockPhotoResult } from '../../ai/providers/types'
import { useOCR } from '../../hooks/useOCR'
import { preloadProjectFonts } from '../../utils/fonts'
import LayersPanel from './LayersPanel'

type SidebarTab = 'templates' | 'elements' | 'text' | 'uploads' | 'ai' | 'layers'

interface LeftSidebarProps {
  magicSelectMode: boolean
  onToggleMagicSelect: () => void
  eraserMode: boolean
  onToggleEraser: () => void
}

export default function LeftSidebar({
  magicSelectMode,
  onToggleMagicSelect,
  eraserMode,
  onToggleEraser,
}: LeftSidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>('ai')
  const [stockQuery, setStockQuery] = useState('')
  const [stockPhotos, setStockPhotos] = useState<StockPhotoResult[]>([])
  const [icons, setIcons] = useState<IconResult[]>([])
  const [loadingMedia, setLoadingMedia] = useState(false)

  // AI Tool states
  const [aiImagePrompt, setAiImagePrompt] = useState('')
  const [svgEndpointUrl, setSvgEndpointUrl] = useState(() => localStorage.getItem('ml_unlimited_svg_url') ?? '')
  const [copyTopic, setCopyTopic] = useState('')
  const [layoutPrompt, setLayoutPrompt] = useState('')
  const [paletteColors, setPaletteColors] = useState<string[]>([])
  const [aiBusyLabel, setAiBusyLabel] = useState<string | null>(null)
  const abortCtrlRef = useRef<AbortController | null>(null)

  const [uploadedUrls, setUploadedUrls] = useState<{ name: string; url: string; w: number; h: number }[]>([])

  const {
    layers,
    selectedLayerId,
    canvasWidth,
    canvasHeight,
    addLayer,
    updateLayer,
    setLayers,
    setCanvasSize,
    setSelectedLayerId,
    setProcessing,
    showToast,
    darkMode,
  } = useEditorStore()

  const { extractText } = useOCR()

  const selectedLayer = layers.find((l) => l.id === selectedLayerId)

  const cancelAI = () => {
    abortCtrlRef.current?.abort()
    abortCtrlRef.current = null
    setAiBusyLabel(null)
    setProcessing({ status: 'idle', message: '', percentage: 0 })
    showToast('AI task cancelled', 'info')
  }

  const applyTemplate = async (tpl: DesignTemplate) => {
    setCanvasSize(tpl.width, tpl.height)
    const built = tpl.layers.map((l, idx) => ({
      ...l,
      id: `tpl-${tpl.id}-${idx}-${Date.now()}`,
    }))
    await preloadProjectFonts(built)
    setLayers(built)
    setSelectedLayerId(built[built.length - 1]?.id ?? null)
    showToast(`Applied "${tpl.name}" (${tpl.width}×${tpl.height})`, 'success')
  }

  const addImageUrlToCanvas = (url: string, name: string) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const maxW = canvasWidth * 0.65
      const maxH = canvasHeight * 0.65
      const ratio = Math.min(1, maxW / (img.naturalWidth || 400), maxH / (img.naturalHeight || 400))
      const w = Math.max(40, Math.round((img.naturalWidth || 400) * ratio))
      const h = Math.max(40, Math.round((img.naturalHeight || 400) * ratio))
      const id = `img-${Date.now()}`
      addLayer({
        id,
        name: name.slice(0, 22),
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
  }

  const handleUploadFiles = (files: FileList | null) => {
    if (!files) return
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return
      const reader = new FileReader()
      reader.onloadend = () => {
        const dataUrl = reader.result as string
        const img = new Image()
        img.onload = () => {
          setUploadedUrls((prev) => [
            { name: file.name, url: dataUrl, w: img.naturalWidth, h: img.naturalHeight },
            ...prev,
          ])
          addImageUrlToCanvas(dataUrl, file.name.replace(/\.[^/.]+$/, ''))
        }
        img.src = dataUrl
      }
      reader.readAsDataURL(file)
    })
  }

  const handleSearchElements = async () => {
    setLoadingMedia(true)
    try {
      const [photos, foundIcons] = await Promise.all([
        searchStockPhotos(stockQuery || 'minimal'),
        searchIcons(stockQuery || 'star'),
      ])
      setStockPhotos(photos)
      setIcons(foundIcons)
    } catch {
      showToast('Could not fetch stock media', 'error')
    } finally {
      setLoadingMedia(false)
    }
  }

  const handleRemoveBgNewLayer = async () => {
    const target =
      (selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && selectedLayer.imageData
        ? selectedLayer
        : layers.find((l) => l.imageData)
    if (!target?.imageData) {
      showToast('Select an image layer first', 'info')
      return
    }
    try {
      setAiBusyLabel('Removing background…')
      setProcessing({ status: 'processing', message: 'Magic doing…', percentage: 40 })
      const resp = await fetch(target.imageData)
      const blob = await resp.blob()
      const { removeBackground } = await import('@imgly/background-removal')
      const outBlob = await removeBackground(blob, {
        model: 'isnet_quint8',
        output: { format: 'image/png' },
      })
      const dataUrl = await new Promise<string>((resolve) => {
        const r = new FileReader()
        r.onloadend = () => resolve(r.result as string)
        r.readAsDataURL(outBlob as Blob)
      })
      const id = `nobg-${Date.now()}`
      addLayer({
        ...target,
        id,
        name: `${target.name} (No BG)`,
        type: 'image',
        locked: false,
        imageData: dataUrl,
      })
      setSelectedLayerId(id)
      showToast('Created background-removed layer', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'BG removal failed', 'error')
    } finally {
      setAiBusyLabel(null)
      setProcessing({ status: 'idle', message: '', percentage: 0 })
    }
  }

  const handleUpscale = async (scale: 2 | 4) => {
    const target =
      (selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && selectedLayer.imageData
        ? selectedLayer
        : layers.find((l) => l.imageData)
    if (!target?.imageData) {
      showToast('Select an image layer to upscale', 'info')
      return
    }
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    try {
      setAiBusyLabel(`Upscaling ${scale}x…`)
      const { dataUrl, provider } = await upscaleImageLayer(target.imageData, scale, ctrl.signal)
      const id = `upscale-${Date.now()}`
      addLayer({
        ...target,
        id,
        name: `${target.name} (${scale}x)`,
        type: 'image',
        locked: false,
        imageData: dataUrl,
      })
      setSelectedLayerId(id)
      showToast(`Upscaled ${scale}x via ${provider}`, 'success')
    } catch (err: any) {
      if (err?.name !== 'AbortError') showToast('Upscale failed', 'error')
    } finally {
      setAiBusyLabel(null)
    }
  }

  const handleTextToImage = async () => {
    if (!aiImagePrompt.trim()) {
      showToast('Enter an image prompt', 'info')
      return
    }
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    try {
      setAiBusyLabel('Generating AI image…')
      const { dataUrl, provider } = await generateAIImage(aiImagePrompt.trim(), 1024, 1024, ctrl.signal)
      addImageUrlToCanvas(dataUrl, `AI: ${aiImagePrompt.slice(0, 16)}`)
      showToast(`Generated via ${provider}`, 'success')
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showToast(err instanceof Error ? err.message : 'Image generation failed', 'error')
      }
    } finally {
      setAiBusyLabel(null)
    }
  }

  const handleCopywriting = async () => {
    if (!copyTopic.trim()) {
      showToast('Enter a topic for AI copywriting', 'info')
      return
    }
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    try {
      setAiBusyLabel('Writing copy…')
      const { headline, subtext, provider } = await generateAICopywriting(copyTopic.trim(), 'bold', ctrl.signal)
      const hId = `copy-h-${Date.now()}`
      addLayer({
        id: hId,
        name: 'AI Headline',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        x: Math.round(canvasWidth * 0.1),
        y: Math.round(canvasHeight * 0.3),
        width: Math.round(canvasWidth * 0.8),
        height: 70,
        rotation: 0,
        text: headline,
        fontSize: 48,
        fontFamily: 'Poppins, sans-serif',
        fontWeight: 'bold',
        fill: '#111827',
        textAlign: 'center',
      })
      addLayer({
        id: `copy-s-${Date.now()}`,
        name: 'AI Caption',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 0.9,
        x: Math.round(canvasWidth * 0.15),
        y: Math.round(canvasHeight * 0.42),
        width: Math.round(canvasWidth * 0.7),
        height: 50,
        rotation: 0,
        text: subtext,
        fontSize: 22,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '400',
        fill: '#4b5563',
        textAlign: 'center',
      })
      setSelectedLayerId(hId)
      showToast(`Copy added via ${provider}`, 'success')
    } catch (err: any) {
      if (err?.name !== 'AbortError') showToast('Copywriting failed', 'error')
    } finally {
      setAiBusyLabel(null)
    }
  }

  const handleAutoLayout = async () => {
    if (!layoutPrompt.trim()) {
      showToast('Describe the layout you want', 'info')
      return
    }
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    try {
      setAiBusyLabel('Designing AI layout…')
      const { layers: genLayers, provider } = await generateAIAutoLayout(
        layoutPrompt.trim(),
        canvasWidth,
        canvasHeight,
        ctrl.signal
      )
      setLayers(genLayers)
      setSelectedLayerId(genLayers[genLayers.length - 1]?.id ?? null)
      showToast(`Layout built via ${provider}`, 'success')
    } catch (err: any) {
      if (err?.name !== 'AbortError') showToast('Auto-layout failed', 'error')
    } finally {
      setAiBusyLabel(null)
    }
  }

  const handleExtractPalette = async () => {
    const target =
      (selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && selectedLayer.imageData
        ? selectedLayer
        : layers.find((l) => l.imageData)
    if (!target?.imageData) {
      showToast('Select an image layer to extract colors', 'info')
      return
    }
    try {
      setAiBusyLabel('Extracting palette…')
      const colors = await extractColorPalette(target.imageData, 6)
      setPaletteColors(colors)
      showToast(`Extracted ${colors.length} brand colors`, 'success')
    } catch {
      showToast('Palette extraction failed', 'error')
    } finally {
      setAiBusyLabel(null)
    }
  }

  const handleOCR = async () => {
    const target =
      (selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && selectedLayer.imageData
        ? selectedLayer
        : layers.find((l) => l.imageData)
    if (!target?.imageData) {
      showToast('No image found for OCR', 'info')
      return
    }
    await extractText(target.imageData, canvasWidth, canvasHeight)
  }

  const handleUnlimitedSvg = async (splitIntoLayers: boolean) => {
    const target =
      (selectedLayer?.type === 'image' || selectedLayer?.type === 'background') && selectedLayer.imageData
        ? selectedLayer
        : layers.find((l) => l.imageData)
    if (!target?.imageData) {
      showToast('Select an image layer to vectorize', 'info')
      return
    }
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl
    try {
      setAiBusyLabel('Vectorizing to SVG…')
      localStorage.setItem('ml_unlimited_svg_url', svgEndpointUrl.trim())
      const { svg, provider } = await vectorizeWithUnlimitedSvg(
        target.imageData,
        svgEndpointUrl,
        ctrl.signal
      )
      if (splitIntoLayers) {
        const parsed = parseSvgToLayers(svg, target.x, target.y, target.width, target.height)
        if (parsed.length > 0) {
          parsed.forEach((l) => addLayer(l))
          setSelectedLayerId(parsed[parsed.length - 1].id)
          showToast(`Split into ${parsed.length} vector layers (${provider})`, 'success')
          return
        }
      }
      const id = `svg-${Date.now()}`
      addLayer({
        id,
        name: `${target.name} (SVG)`,
        type: 'svg',
        svgData: svg,
        visible: true,
        locked: false,
        opacity: 1,
        x: target.x,
        y: target.y,
        width: target.width,
        height: target.height,
        rotation: 0,
      })
      setSelectedLayerId(id)
      showToast(`Created SVG layer via ${provider}`, 'success')
    } catch (err: any) {
      if (err?.name !== 'AbortError') showToast('SVG vectorization failed', 'error')
    } finally {
      setAiBusyLabel(null)
    }
  }

  const tabs: { id: SidebarTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'templates', label: 'Templates', icon: LayoutTemplate },
    { id: 'elements', label: 'Elements', icon: Shapes },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'uploads', label: 'Uploads', icon: Upload },
    { id: 'ai', label: 'AI Tools', icon: Sparkles },
    { id: 'layers', label: 'Layers', icon: LayersIcon },
  ]

  const panelBg = darkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-neutral-200 text-black'
  const railBg = darkMode ? 'bg-zinc-950 border-zinc-800 text-zinc-400' : 'bg-neutral-50 border-neutral-200 text-neutral-600'

  return (
    <div className="flex h-full shrink-0">
      {/* Icon Rail */}
      <nav className={`w-16 flex flex-col items-center py-2 gap-1 border-r shrink-0 ${railBg}`}>
        {tabs.map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`w-13 py-2 rounded-lg flex flex-col items-center gap-1 text-[10px] font-medium transition-colors ${
                active
                  ? darkMode
                    ? 'bg-zinc-800 text-white'
                    : 'bg-white text-violet-600 shadow-sm border border-neutral-200'
                  : 'hover:text-black'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          )
        })}
      </nav>

      {/* Drawer Content */}
      <div className={`w-64 border-r flex flex-col h-full overflow-hidden ${panelBg}`}>
        {activeTab === 'layers' && <LayersPanel />}

        {activeTab === 'templates' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider">Starter Templates ({DESIGN_TEMPLATES.length})</h3>
            <div className="grid grid-cols-2 gap-2">
              {DESIGN_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl)}
                  className="group text-left rounded-lg border border-neutral-200/30 overflow-hidden hover:border-violet-500 transition-all"
                >
                  <div
                    className="h-20 w-full flex items-end p-1.5"
                    style={{ background: tpl.previewGradient }}
                  >
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/50 text-white">
                      {tpl.width}×{tpl.height}
                    </span>
                  </div>
                  <div className="p-1.5">
                    <div className="text-[11px] font-semibold truncate">{tpl.name}</div>
                    <div className="text-[10px] text-zinc-400 truncate">{tpl.category}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'elements' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider mb-2">Basic Shapes</h3>
              <div className="grid grid-cols-5 gap-1.5">
                {(['rect', 'circle', 'triangle', 'star', 'line'] as const).map((shape) => (
                  <button
                    key={shape}
                    onClick={() => {
                      const id = `shape-${Date.now()}`
                      addLayer({
                        id,
                        name: shape.charAt(0).toUpperCase() + shape.slice(1),
                        type: 'shape',
                        shapeType: shape,
                        shapeFill: '#7c3aed',
                        visible: true,
                        locked: false,
                        opacity: 1,
                        x: Math.round(canvasWidth / 2 - 70),
                        y: Math.round(canvasHeight / 2 - 70),
                        width: 140,
                        height: shape === 'line' ? 12 : 140,
                        rotation: 0,
                      })
                      setSelectedLayerId(id)
                    }}
                    className="py-2 text-[10px] font-medium capitalize rounded-lg border border-neutral-200/40 hover:border-violet-500"
                  >
                    {shape}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider mb-2">Stock Photos & Icons</h3>
              <div className="flex gap-1.5">
                <input
                  value={stockQuery}
                  onChange={(e) => setStockQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearchElements()}
                  placeholder="Search photos & icons…"
                  className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-transparent outline-none focus:border-violet-500"
                />
                <button
                  onClick={handleSearchElements}
                  disabled={loadingMedia}
                  className="px-2.5 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700"
                >
                  {loadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {icons.length > 0 && (
              <div>
                <h4 className="text-[11px] font-semibold text-zinc-400 mb-1.5">SVG Icons (Click to add)</h4>
                <div className="grid grid-cols-4 gap-1.5">
                  {icons.map((ic) => (
                    <button
                      key={ic.id}
                      onClick={() => {
                        const id = `svg-${Date.now()}`
                        addLayer({
                          id,
                          name: ic.name,
                          type: 'svg',
                          svgData: ic.svg,
                          svgFill: darkMode ? '#ffffff' : '#111827',
                          visible: true,
                          locked: false,
                          opacity: 1,
                          x: Math.round(canvasWidth / 2 - 48),
                          y: Math.round(canvasHeight / 2 - 48),
                          width: 96,
                          height: 96,
                          rotation: 0,
                        })
                        setSelectedLayerId(id)
                      }}
                      className="p-2 rounded-lg border border-neutral-200/40 hover:border-violet-500 flex items-center justify-center h-12"
                      title={ic.name}
                    >
                      <div
                        className="w-6 h-6"
                        dangerouslySetInnerHTML={{ __html: ic.svg }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {stockPhotos.length > 0 && (
              <div>
                <h4 className="text-[11px] font-semibold text-zinc-400 mb-1.5">Stock Photos</h4>
                <div className="grid grid-cols-2 gap-1.5">
                  {stockPhotos.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => addImageUrlToCanvas(p.url, p.alt)}
                      className="rounded-lg overflow-hidden border border-neutral-200/30 hover:border-violet-500 h-20"
                    >
                      <img src={p.thumbUrl} alt={p.alt} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'text' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-1">Add Text</h3>
            {[
              { label: 'Add a Heading', size: 56, weight: 'bold', font: 'Poppins, sans-serif' },
              { label: 'Add a Subheading', size: 32, weight: '600', font: 'Inter, sans-serif' },
              { label: 'Add body text', size: 18, weight: '400', font: 'Inter, sans-serif' },
              { label: 'DISPLAY BOLD', size: 72, weight: 'bold', font: '"Bebas Neue", sans-serif' },
              { label: 'Editorial Serif', size: 42, weight: 'bold', font: '"Playfair Display", serif' },
            ].map((preset) => (
              <button
                key={preset.label}
                onClick={() => {
                  const id = `text-${Date.now()}`
                  addLayer({
                    id,
                    name: preset.label,
                    type: 'text',
                    visible: true,
                    locked: false,
                    opacity: 1,
                    x: Math.round(canvasWidth * 0.15),
                    y: Math.round(canvasHeight * 0.4),
                    width: Math.round(canvasWidth * 0.7),
                    height: Math.round(preset.size * 1.4),
                    rotation: 0,
                    text: preset.label,
                    fontSize: preset.size,
                    fontFamily: preset.font,
                    fontWeight: preset.weight,
                    fill: '#111827',
                    textAlign: 'center',
                    lineHeight: 1.2,
                  })
                  setSelectedLayerId(id)
                }}
                className="w-full text-left px-3 py-2.5 rounded-lg border border-neutral-200/40 hover:border-violet-500 transition-colors"
              >
                <span style={{ fontSize: Math.min(20, Math.max(12, preset.size * 0.35)), fontWeight: preset.weight }}>
                  {preset.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {activeTab === 'uploads' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            <label className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-dashed border-violet-400/60 hover:border-violet-500 cursor-pointer text-center">
              <Upload className="w-5 h-5 text-violet-500 mb-1.5" />
              <span className="text-xs font-semibold">Upload Images</span>
              <span className="text-[10px] text-zinc-400 mt-0.5">or drag & drop / Ctrl+V paste</span>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => handleUploadFiles(e.target.files)}
                className="sr-only"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              {uploadedUrls.map((u, idx) => (
                <button
                  key={idx}
                  onClick={() => addImageUrlToCanvas(u.url, u.name)}
                  className="rounded-lg overflow-hidden border border-neutral-200/30 hover:border-violet-500 h-20"
                >
                  <img src={u.url} alt={u.name} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider">AI Studio</h3>
              {aiBusyLabel && (
                <button
                  onClick={cancelAI}
                  className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-red-600 text-white"
                >
                  <X className="w-3 h-3" /> Cancel
                </button>
              )}
            </div>

            {aiBusyLabel && (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-violet-500/10 border border-violet-500/30 text-xs text-violet-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{aiBusyLabel}</span>
              </div>
            )}

            {/* Quick AI Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={handleRemoveBgNewLayer}
                disabled={Boolean(aiBusyLabel)}
                className="flex flex-col items-center gap-1 p-2 rounded-lg border border-neutral-200/40 hover:border-violet-500 text-[11px] font-medium"
              >
                <Scissors className="w-4 h-4 text-violet-500" />
                Remove BG
              </button>
              <button
                onClick={onToggleMagicSelect}
                className={`flex flex-col items-center gap-1 p-2 rounded-lg border text-[11px] font-medium ${
                  magicSelectMode ? 'bg-violet-600 text-white border-violet-600' : 'border-neutral-200/40 hover:border-violet-500'
                }`}
              >
                <Wand2 className="w-4 h-4" />
                SAM Cutout
              </button>
              <button
                onClick={onToggleEraser}
                className={`flex flex-col items-center gap-1 p-2 rounded-lg border text-[11px] font-medium ${
                  eraserMode ? 'bg-pink-600 text-white border-pink-600' : 'border-neutral-200/40 hover:border-pink-500'
                }`}
              >
                <Eraser className="w-4 h-4" />
                Magic Eraser
              </button>
              <button
                onClick={handleOCR}
                disabled={Boolean(aiBusyLabel)}
                className="flex flex-col items-center gap-1 p-2 rounded-lg border border-neutral-200/40 hover:border-violet-500 text-[11px] font-medium"
              >
                <ScanText className="w-4 h-4 text-blue-500" />
                Extract Text
              </button>
            </div>

            {/* Upscale 2x/4x */}
            <div className="p-2.5 rounded-lg border border-neutral-200/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <ArrowUpCircle className="w-3.5 h-3.5 text-emerald-500" />
                Upscale Selected Layer
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => handleUpscale(2)}
                  disabled={Boolean(aiBusyLabel)}
                  className="flex-1 py-1 rounded bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                >
                  2x Upscale
                </button>
                <button
                  onClick={() => handleUpscale(4)}
                  disabled={Boolean(aiBusyLabel)}
                  className="flex-1 py-1 rounded bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
                >
                  4x Upscale
                </button>
              </div>
            </div>

            {/* Image to SVG (Baidu Unlimited-SVG) */}
            <div className="p-2.5 rounded-lg border border-neutral-200/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Shapes className="w-3.5 h-3.5 text-indigo-500" />
                Image → SVG (Unlimited-SVG)
              </div>
              <input
                type="url"
                value={svgEndpointUrl}
                onChange={(e) => setSvgEndpointUrl(e.target.value)}
                placeholder="Optional Colab https://...trycloudflare.com"
                className="w-full text-[11px] p-1.5 rounded border border-neutral-300 bg-transparent outline-none"
              />
              <div className="flex gap-1.5">
                <button
                  onClick={() => handleUnlimitedSvg(false)}
                  disabled={Boolean(aiBusyLabel)}
                  className="flex-1 py-1 rounded bg-indigo-600 text-white text-[11px] font-medium hover:bg-indigo-700"
                >
                  Add SVG Layer
                </button>
                <button
                  onClick={() => handleUnlimitedSvg(true)}
                  disabled={Boolean(aiBusyLabel)}
                  className="flex-1 py-1 rounded bg-indigo-700 text-white text-[11px] font-medium hover:bg-indigo-800"
                >
                  Split Vectors
                </button>
              </div>
            </div>

            {/* Text to Image */}
            <div className="p-2.5 rounded-lg border border-neutral-200/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <ImagePlus className="w-3.5 h-3.5 text-violet-500" />
                Text-to-Image (Free)
              </div>
              <textarea
                value={aiImagePrompt}
                onChange={(e) => setAiImagePrompt(e.target.value)}
                rows={2}
                placeholder="e.g. minimalist ceramic vase on warm studio backdrop"
                className="w-full text-xs p-1.5 rounded border border-neutral-300 bg-transparent outline-none resize-none"
              />
              <button
                onClick={handleTextToImage}
                disabled={Boolean(aiBusyLabel)}
                className="w-full py-1.5 rounded bg-violet-600 text-white text-xs font-medium hover:bg-violet-700"
              >
                Generate Image Layer
              </button>
            </div>

            {/* AI Copywriting */}
            <div className="p-2.5 rounded-lg border border-neutral-200/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <MessageSquarePlus className="w-3.5 h-3.5 text-amber-500" />
                AI Copywriting
              </div>
              <input
                value={copyTopic}
                onChange={(e) => setCopyTopic(e.target.value)}
                placeholder="Product or campaign topic…"
                className="w-full text-xs p-1.5 rounded border border-neutral-300 bg-transparent outline-none"
              />
              <button
                onClick={handleCopywriting}
                disabled={Boolean(aiBusyLabel)}
                className="w-full py-1.5 rounded bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
              >
                Generate Headline & Caption
              </button>
            </div>

            {/* AI Auto-Layout */}
            <div className="p-2.5 rounded-lg border border-neutral-200/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <LayoutGrid className="w-3.5 h-3.5 text-pink-500" />
                AI Auto-Layout
              </div>
              <input
                value={layoutPrompt}
                onChange={(e) => setLayoutPrompt(e.target.value)}
                placeholder="e.g. Summer music festival poster"
                className="w-full text-xs p-1.5 rounded border border-neutral-300 bg-transparent outline-none"
              />
              <button
                onClick={handleAutoLayout}
                disabled={Boolean(aiBusyLabel)}
                className="w-full py-1.5 rounded bg-pink-600 text-white text-xs font-medium hover:bg-pink-700"
              >
                Build Editable Layout
              </button>
            </div>

            {/* Color Palette Extractor */}
            <div className="p-2.5 rounded-lg border border-neutral-200/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Palette className="w-3.5 h-3.5 text-cyan-500" />
                  Color Palette
                </span>
                <button
                  onClick={handleExtractPalette}
                  disabled={Boolean(aiBusyLabel)}
                  className="text-[11px] text-violet-500 hover:underline"
                >
                  Extract
                </button>
              </div>
              {paletteColors.length > 0 && (
                <div className="flex gap-1.5 flex-wrap">
                  {paletteColors.map((hex) => (
                    <button
                      key={hex}
                      title={`Apply ${hex} to selected layer`}
                      onClick={() => {
                        if (!selectedLayer) return
                        if (selectedLayer.type === 'text') updateLayer(selectedLayer.id, { fill: hex }, true)
                        else if (selectedLayer.type === 'shape') updateLayer(selectedLayer.id, { shapeFill: hex }, true)
                        else if (selectedLayer.type === 'svg') updateLayer(selectedLayer.id, { svgFill: hex }, true)
                        else if (selectedLayer.type === 'background') updateLayer(selectedLayer.id, { backgroundColor: hex }, true)
                      }}
                      className="w-7 h-7 rounded-md border border-black/15 shadow-sm"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
