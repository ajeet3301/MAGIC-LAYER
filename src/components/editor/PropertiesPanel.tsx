import { useCallback } from 'react'
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  RefreshCw,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Bold,
  FlipHorizontal,
  FlipVertical,
} from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { GOOGLE_FONTS, loadGoogleFont } from '../../utils/fonts'
import type { BlendMode, ImageFilters, MaskShape } from '../../types'

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'color-burn', label: 'Color Burn' },
  { value: 'hard-light', label: 'Hard Light' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
]

const DEFAULT_FILTERS: ImageFilters = {
  brightness: 0,
  contrast: 0,
  blur: 0,
  saturation: 0,
  grayscale: false,
  sepia: false,
}

function NumberInput({
  label,
  value,
  onChange,
  unit = '',
  min,
  max,
  step = 1,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  unit?: string
  min?: number
  max?: number
  step?: number
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs text-zinc-400 font-medium">{label}</label>
      <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-1.5">
        <input
          type="number"
          value={Math.round(value * 100) / 100}
          onChange={(e) => onChange(Number(e.target.value))}
          min={min}
          max={max}
          step={step}
          className="w-full bg-transparent text-xs text-zinc-700 font-medium outline-none [appearance:textfield]"
        />
        {unit && <span className="text-xs text-zinc-400 shrink-0">{unit}</span>}
      </div>
    </div>
  )
}

export default function PropertiesPanel() {
  const { layers, selectedLayerId, updateLayer, canvasWidth, canvasHeight, darkMode } =
    useEditorStore()

  const selectedLayer = layers.find((l) => l.id === selectedLayerId)

  const update = useCallback(
    (updates: Parameters<typeof updateLayer>[1], recordHistory = false) => {
      if (selectedLayerId) updateLayer(selectedLayerId, updates, recordHistory)
    },
    [selectedLayerId, updateLayer]
  )

  if (!selectedLayer) {
    return (
      <div
        className={`flex flex-col h-full border-l ${
          darkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-200' : 'bg-white border-zinc-200 text-black'
        }`}
      >
        <div className="px-3 py-3 border-b border-zinc-100/20">
          <h2 className="text-xs font-bold uppercase tracking-wider">Properties</h2>
        </div>
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <p className="text-xs text-zinc-400">Select a layer to edit its properties.</p>
        </div>
      </div>
    )
  }

  const filters = selectedLayer.filters ?? DEFAULT_FILTERS

  return (
    <div
      className={`flex flex-col h-full border-l overflow-y-auto ${
        darkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-black'
      }`}
    >
      <div className="px-3 py-3 border-b border-zinc-200/20">
        <h2 className="text-xs font-bold uppercase tracking-wider">Properties</h2>
        <p className="text-xs text-zinc-400 truncate mt-0.5">{selectedLayer.name}</p>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Transform + Opacity + Blend Mode */}
        <div className="px-3 py-3.5 border-b border-zinc-200/20 space-y-3">
          <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Transform</h3>

          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="X" value={selectedLayer.x} onChange={(v) => update({ x: v })} />
            <NumberInput label="Y" value={selectedLayer.y} onChange={(v) => update({ y: v })} />
            <NumberInput
              label="W"
              value={selectedLayer.width}
              min={1}
              onChange={(v) => update({ width: Math.max(1, v) })}
              unit="px"
            />
            <NumberInput
              label="H"
              value={selectedLayer.height}
              min={1}
              onChange={(v) => update({ height: Math.max(1, v) })}
              unit="px"
            />
          </div>

          <NumberInput
            label="Rotation"
            value={selectedLayer.rotation}
            onChange={(v) => update({ rotation: v })}
            min={-360}
            max={360}
            unit="°"
          />

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-xs text-neutral-500 font-medium">Opacity</label>
              <span className="text-xs font-medium">{Math.round(selectedLayer.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(selectedLayer.opacity * 100)}
              onChange={(e) => update({ opacity: Number(e.target.value) / 100 })}
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div>
            <label className="text-xs text-neutral-500 font-medium block mb-1">Blend Mode</label>
            <select
              value={selectedLayer.blendMode ?? 'source-over'}
              onChange={(e) => update({ blendMode: e.target.value as BlendMode })}
              className="w-full text-xs bg-zinc-50 text-zinc-800 border border-zinc-200 rounded-lg px-2 py-1.5 outline-none"
            >
              {BLEND_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-1">
            <label className="text-xs text-neutral-500 font-medium block mb-1.5">Align to Canvas</label>
            <div className="grid grid-cols-3 gap-1">
              {[
                { label: 'Left', fn: () => update({ x: 0 }) },
                { label: 'Center', fn: () => update({ x: Math.round((canvasWidth - selectedLayer.width) / 2) }) },
                { label: 'Right', fn: () => update({ x: Math.round(canvasWidth - selectedLayer.width) }) },
                { label: 'Top', fn: () => update({ y: 0 }) },
                { label: 'Middle', fn: () => update({ y: Math.round((canvasHeight - selectedLayer.height) / 2) }) },
                { label: 'Bottom', fn: () => update({ y: Math.round(canvasHeight - selectedLayer.height) }) },
              ].map((btn) => (
                <button
                  key={btn.label}
                  onClick={btn.fn}
                  className="px-2 py-1 text-xs border border-neutral-200 rounded hover:border-violet-500"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* State */}
        <div className="px-3 py-3.5 border-b border-zinc-200/20 space-y-2">
          <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">State</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => update({ visible: !selectedLayer.visible })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 flex-1 justify-center"
            >
              {selectedLayer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              {selectedLayer.visible ? 'Visible' : 'Hidden'}
            </button>
            <button
              onClick={() => update({ locked: !selectedLayer.locked })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border flex-1 justify-center ${
                selectedLayer.locked
                  ? 'border-black bg-black text-white'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {selectedLayer.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {selectedLayer.locked ? 'Locked' : 'Unlocked'}
            </button>
          </div>
        </div>

        {/* Image / Background Tools: Flip, Masks, Crop, Filters */}
        {(selectedLayer.type === 'image' || selectedLayer.type === 'background') && (
          <div className="px-3 py-3.5 border-b border-zinc-200/20 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Image Tools</h3>

            <div className="flex items-center gap-2">
              <button
                onClick={() => update({ flipX: !selectedLayer.flipX })}
                className={`flex items-center justify-center gap-1.5 flex-1 py-1.5 rounded-lg border text-xs ${
                  selectedLayer.flipX ? 'bg-black text-white border-black' : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                }`}
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
                Flip H
              </button>
              <button
                onClick={() => update({ flipY: !selectedLayer.flipY })}
                className={`flex items-center justify-center gap-1.5 flex-1 py-1.5 rounded-lg border text-xs ${
                  selectedLayer.flipY ? 'bg-black text-white border-black' : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                }`}
              >
                <FlipVertical className="w-3.5 h-3.5" />
                Flip V
              </button>
            </div>

            <div>
              <label className="text-xs text-zinc-400 font-medium block mb-1">Mask Shape</label>
              <select
                value={selectedLayer.maskShape ?? 'none'}
                onChange={(e) => update({ maskShape: e.target.value as MaskShape })}
                className="w-full text-xs bg-zinc-50 text-zinc-800 border border-zinc-200 rounded-lg px-2 py-1.5 outline-none"
              >
                <option value="none">None</option>
                <option value="rounded">Rounded</option>
                <option value="circle">Circle</option>
                <option value="triangle">Triangle</option>
                <option value="star">Star</option>
              </select>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-500 font-semibold">Filters</span>
                <button
                  onClick={() => update({ filters: { ...DEFAULT_FILTERS } })}
                  className="text-[11px] text-violet-600 hover:underline"
                >
                  Reset
                </button>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Brightness</span>
                  <span>{Math.round(filters.brightness * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={Math.round(filters.brightness * 100)}
                  onChange={(e) =>
                    update({ filters: { ...filters, brightness: Number(e.target.value) / 100 } })
                  }
                  className="w-full accent-violet-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Contrast</span>
                  <span>{filters.contrast}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={filters.contrast}
                  onChange={(e) =>
                    update({ filters: { ...filters, contrast: Number(e.target.value) } })
                  }
                  className="w-full accent-violet-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Blur</span>
                  <span>{filters.blur}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  value={filters.blur}
                  onChange={(e) =>
                    update({ filters: { ...filters, blur: Number(e.target.value) } })
                  }
                  className="w-full accent-violet-600"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => update({ filters: { ...filters, grayscale: !filters.grayscale } })}
                  className={`flex-1 py-1 text-xs rounded border ${
                    filters.grayscale ? 'bg-black text-white border-black' : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                  }`}
                >
                  Grayscale
                </button>
                <button
                  onClick={() => update({ filters: { ...filters, sepia: !filters.sepia } })}
                  className={`flex-1 py-1 text-xs rounded border ${
                    filters.sepia ? 'bg-black text-white border-black' : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                  }`}
                >
                  Sepia
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Text properties */}
        {selectedLayer.type === 'text' && (
          <div className="px-3 py-3.5 border-b border-zinc-200/20 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Text</h3>

            <div>
              <label className="text-xs text-zinc-400 font-medium block mb-1">Content</label>
              <textarea
                value={selectedLayer.text ?? ''}
                onChange={(e) => update({ text: e.target.value })}
                rows={2}
                className="w-full text-xs text-neutral-800 bg-neutral-50 border border-neutral-200 rounded-lg px-2 py-1.5 outline-none focus:border-violet-500 resize-none"
              />
            </div>

            <div>
              <label className="text-xs text-zinc-400 font-medium block mb-1">Google Font</label>
              <select
                value={selectedLayer.fontFamily ?? 'Inter, sans-serif'}
                onChange={async (e) => {
                  const font = e.target.value
                  update({ fontFamily: font }, true)
                  await loadGoogleFont(font, selectedLayer.fontWeight === 'bold' ? '700' : '400')
                }}
                className="w-full text-xs bg-zinc-50 text-zinc-800 border border-zinc-200 rounded-lg px-2 py-1.5 outline-none"
              >
                {GOOGLE_FONTS.map((f) => (
                  <option key={f.name} value={f.family}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <NumberInput
                label="Size"
                value={selectedLayer.fontSize ?? 16}
                min={6}
                max={300}
                onChange={(v) => update({ fontSize: v })}
                unit="px"
              />
              <NumberInput
                label="Line Height"
                value={selectedLayer.lineHeight ?? 1.2}
                min={0.8}
                max={3}
                step={0.1}
                onChange={(v) => update({ lineHeight: v })}
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => update({ fontWeight: selectedLayer.fontWeight === 'bold' ? '400' : 'bold' })}
                className={`p-1.5 rounded-lg border text-xs ${
                  selectedLayer.fontWeight === 'bold'
                    ? 'border-black bg-black text-white'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-600'
                }`}
                title="Bold"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              {(['left', 'center', 'right'] as const).map((align) => {
                const Icon = align === 'left' ? AlignLeft : align === 'center' ? AlignCenter : AlignRight
                return (
                  <button
                    key={align}
                    onClick={() => update({ textAlign: align })}
                    className={`p-1.5 rounded-lg border ${
                      selectedLayer.textAlign === align
                        ? 'border-black bg-black text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="color"
                value={selectedLayer.fill ?? '#000000'}
                onChange={(e) => update({ fill: e.target.value })}
                className="w-8 h-8 rounded-lg border border-zinc-200 cursor-pointer p-0.5"
              />
              <span className="text-xs text-zinc-500 font-mono">{selectedLayer.fill ?? '#000000'}</span>
            </div>

            <NumberInput
              label="Letter Spacing"
              value={selectedLayer.letterSpacing ?? 0}
              min={-10}
              max={50}
              step={0.5}
              onChange={(v) => update({ letterSpacing: v })}
              unit="px"
            />

            {/* Curve */}
            <div>
              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>Curve Text</span>
                <span>{selectedLayer.textCurve ?? 0}</span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                value={selectedLayer.textCurve ?? 0}
                onChange={(e) => update({ textCurve: Number(e.target.value) })}
                className="w-full accent-violet-600"
              />
            </div>

            {/* Gradient / Shadow / Outline toggles */}
            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between text-xs">
                <span>Gradient Fill</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedLayer.textGradient?.enabled)}
                  onChange={(e) =>
                    update({
                      textGradient: {
                        enabled: e.target.checked,
                        from: selectedLayer.textGradient?.from ?? '#7c3aed',
                        to: selectedLayer.textGradient?.to ?? '#ec4899',
                        angle: 45,
                      },
                    })
                  }
                />
              </label>
              {selectedLayer.textGradient?.enabled && (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedLayer.textGradient.from}
                    onChange={(e) =>
                      update({ textGradient: { ...selectedLayer.textGradient!, from: e.target.value } })
                    }
                    className="w-7 h-7 rounded border"
                  />
                  <input
                    type="color"
                    value={selectedLayer.textGradient.to}
                    onChange={(e) =>
                      update({ textGradient: { ...selectedLayer.textGradient!, to: e.target.value } })
                    }
                    className="w-7 h-7 rounded border"
                  />
                </div>
              )}

              <label className="flex items-center justify-between text-xs">
                <span>Drop Shadow</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedLayer.textShadow?.enabled)}
                  onChange={(e) =>
                    update({
                      textShadow: {
                        enabled: e.target.checked,
                        color: selectedLayer.textShadow?.color ?? '#00000066',
                        blur: selectedLayer.textShadow?.blur ?? 8,
                        offsetX: selectedLayer.textShadow?.offsetX ?? 3,
                        offsetY: selectedLayer.textShadow?.offsetY ?? 3,
                      },
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between text-xs">
                <span>Text Outline</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedLayer.textOutline?.enabled)}
                  onChange={(e) =>
                    update({
                      textOutline: {
                        enabled: e.target.checked,
                        color: selectedLayer.textOutline?.color ?? '#ffffff',
                        width: selectedLayer.textOutline?.width ?? 2,
                      },
                    })
                  }
                />
              </label>
            </div>
          </div>
        )}

        {/* Shape properties */}
        {selectedLayer.type === 'shape' && (
          <div className="px-3 py-3.5 border-b border-neutral-100/20 space-y-3">
            <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wide">Shape</h3>
            <div className="grid grid-cols-3 gap-1">
              {(['rect', 'circle', 'triangle', 'star', 'line'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => update({ shapeType: st })}
                  className={`py-1 text-xs rounded-md border capitalize ${
                    (selectedLayer.shapeType ?? 'rect') === st
                      ? 'bg-black text-white border-black'
                      : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-black'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div>
              <label className="text-xs text-neutral-400 font-medium block mb-1">Fill Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={selectedLayer.shapeFill ?? '#000000'}
                  onChange={(e) => update({ shapeFill: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-neutral-200 cursor-pointer p-0.5"
                />
                <span className="text-xs text-neutral-500 font-mono">{selectedLayer.shapeFill ?? '#000000'}</span>
              </div>
            </div>
          </div>
        )}

        {/* SVG properties */}
        {selectedLayer.type === 'svg' && (
          <div className="px-3 py-3.5 border-b border-neutral-100/20 space-y-3">
            <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wide">SVG / Icon</h3>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={selectedLayer.svgFill ?? '#000000'}
                onChange={(e) => update({ svgFill: e.target.value })}
                className="w-8 h-8 rounded-lg border border-neutral-200 cursor-pointer p-0.5"
              />
              <span className="text-xs text-neutral-500 font-mono">{selectedLayer.svgFill ?? '#000000'}</span>
            </div>
          </div>
        )}

        <div className="px-3 py-3.5">
          <button
            onClick={() => update({ x: 0, y: 0, rotation: 0, opacity: 1 })}
            className="flex items-center gap-2 text-xs text-zinc-500 hover:text-zinc-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset transform
          </button>
        </div>
      </div>
    </div>
  )
}
