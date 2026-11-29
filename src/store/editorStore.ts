import { create } from 'zustand'
import { LAYER_SCHEMA_VERSION, type LayerItem, type EditorProject, type ProcessingProgress } from '../types'
import type { FidelityReport } from '../utils/fidelity'
import { saveProjectToIDB } from '../utils/storage'
import { preloadProjectFonts } from '../utils/fonts'
import {
  addLayerCmd,
  alignLayersCmd,
  createLayerId,
  distributeLayersCmd,
  duplicateLayerCmd,
  moveLayerOrderCmd,
  recomputeZIndices,
  removeLayersCmd,
  reorderLayerCmd,
  updateLayerCmd,
  type AlignMode,
  type DistributeMode,
  type OrderDirection,
} from './layerCommands'

interface HistoryState {
  layers: LayerItem[]
  selectedLayerIds: string[]
  canvasWidth: number
  canvasHeight: number
}

export interface ToastMessage {
  id: number
  type: 'info' | 'success' | 'error'
  text: string
}

interface EditorStore {
  project: EditorProject | null
  setProject: (project: EditorProject | null) => void

  canvasWidth: number
  canvasHeight: number
  setCanvasSize: (width: number, height: number) => void
  showGrid: boolean
  setShowGrid: (show: boolean) => void
  showRulers: boolean
  setShowRulers: (show: boolean) => void
  snapToGuides: boolean
  setSnapToGuides: (snap: boolean) => void

  darkMode: boolean
  setDarkMode: (dark: boolean) => void

  // Single source of truth for ordered layers
  layers: LayerItem[]
  soloLayerId: string | null
  hoveredLayerId: string | null
  setHoveredLayerId: (id: string | null) => void
  toggleSoloLayer: (id: string) => void

  setLayers: (layers: LayerItem[]) => void
  addLayer: (layer: LayerItem) => void
  updateLayer: (id: string, updates: Partial<LayerItem>, recordHistory?: boolean) => void
  renameLayer: (id: string, name: string) => void
  removeLayer: (id: string) => void
  removeSelectedLayers: () => void
  duplicateLayer: (id: string) => void
  reorderLayers: (fromIndex: number, toIndex: number) => void
  moveLayerOrder: (id: string, direction: OrderDirection) => void
  alignSelectedLayers: (mode: AlignMode) => void
  distributeSelectedLayers: (mode: DistributeMode) => void
  groupSelectedLayers: () => void
  ungroupLayer: (groupId: string) => void
  toggleGroupCollapse: (groupId: string) => void
  mergeDownLayer: (id: string) => Promise<void>
  nudgeSelectedLayers: (dx: number, dy: number) => void
  moveGroupBy: (groupId: string, dx: number, dy: number) => void

  // Two-way Selection
  selectedLayerId: string | null
  selectedLayerIds: string[]
  setSelectedLayerId: (id: string | null) => void
  setSelectedLayerIds: (ids: string[]) => void
  toggleSelectLayer: (id: string) => void
  selectAllLayers: () => void

  // Clipboard
  clipboard: LayerItem[]
  copySelectedLayers: () => void
  pasteClipboard: () => void

  // History (100 steps)
  history: HistoryState[]
  historyIndex: number
  pushHistory: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean

  // Processing & Toasts
  processing: ProcessingProgress
  setProcessing: (p: ProcessingProgress) => void
  toast: ToastMessage | null
  showToast: (text: string, type?: ToastMessage['type']) => void

  originalImageUrl: string | null
  setOriginalImageUrl: (url: string | null) => void
  fidelityReport: FidelityReport | null
  setFidelityReport: (report: FidelityReport | null) => void

  loadEditorProject: (project: EditorProject) => Promise<void>
  reset: () => void
}

const MAX_HISTORY = 100

const defaultProcessing: ProcessingProgress = {
  status: 'idle',
  message: '',
  percentage: 0,
}

let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
function scheduleAutoSave(state: EditorStore) {
  if (state.layers.length === 0) return
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
  autoSaveTimer = setTimeout(() => {
    saveProjectToIDB({
      schemaVersion: LAYER_SCHEMA_VERSION,
      id: state.project?.id ?? 'autosave-current',
      name: state.project?.name ?? 'Untitled Design',
      createdAt: state.project?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      canvasWidth: state.canvasWidth,
      canvasHeight: state.canvasHeight,
      layers: state.layers,
    })
  }, 1000) // Debounced 1s auto-save
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  project: null,
  setProject: (project) => set({ project }),

  canvasWidth: 800,
  canvasHeight: 600,
  setCanvasSize: (canvasWidth, canvasHeight) => set({ canvasWidth, canvasHeight }),
  showGrid: false,
  setShowGrid: (showGrid) => set({ showGrid }),
  showRulers: true,
  setShowRulers: (showRulers) => set({ showRulers }),
  snapToGuides: true,
  setSnapToGuides: (snapToGuides) => set({ snapToGuides }),

  darkMode: false,
  setDarkMode: (darkMode) => set({ darkMode }),

  layers: [],
  soloLayerId: null,
  hoveredLayerId: null,
  setHoveredLayerId: (hoveredLayerId) => set({ hoveredLayerId }),
  toggleSoloLayer: (id) =>
    set((state) => ({ soloLayerId: state.soloLayerId === id ? null : id })),

  setLayers: (layers) => {
    set({ layers: recomputeZIndices(layers), soloLayerId: null })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  addLayer: (layer) => {
    set((state) => ({ layers: addLayerCmd(state.layers, layer) }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  updateLayer: (id, updates, recordHistory = false) => {
    set((state) => ({ layers: updateLayerCmd(state.layers, id, updates) }))
    if (recordHistory) get().pushHistory()
    scheduleAutoSave(get())
  },
  renameLayer: (id, name) => {
    const trimmed = name.trim()
    if (!trimmed) return
    set((state) => ({ layers: updateLayerCmd(state.layers, id, { name: trimmed }) }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  removeLayer: (id) => {
    set((state) => {
      const nextLayers = removeLayersCmd(state.layers, [id])
      const validIds = new Set(nextLayers.map((l) => l.id))
      const nextSelected = state.selectedLayerIds.filter((sid) => validIds.has(sid))
      return {
        layers: nextLayers,
        selectedLayerIds: nextSelected,
        selectedLayerId: nextSelected[0] ?? null,
        soloLayerId: state.soloLayerId && validIds.has(state.soloLayerId) ? state.soloLayerId : null,
      }
    })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  removeSelectedLayers: () => {
    const { selectedLayerIds } = get()
    if (selectedLayerIds.length === 0) return
    set((state) => {
      const nextLayers = removeLayersCmd(state.layers, selectedLayerIds)
      const validIds = new Set(nextLayers.map((l) => l.id))
      const nextSelected = state.selectedLayerIds.filter((sid) => validIds.has(sid))
      return {
        layers: nextLayers,
        selectedLayerIds: nextSelected,
        selectedLayerId: nextSelected[0] ?? null,
      }
    })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  duplicateLayer: (id) => {
    const res = duplicateLayerCmd(get().layers, id)
    if (!res.newId) return
    set({
      layers: res.layers,
      selectedLayerId: res.newId,
      selectedLayerIds: [res.newId],
    })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  reorderLayers: (fromIndex, toIndex) => {
    if (fromIndex === toIndex) return
    set((state) => ({ layers: reorderLayerCmd(state.layers, fromIndex, toIndex) }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  moveLayerOrder: (id, direction) => {
    set((state) => ({ layers: moveLayerOrderCmd(state.layers, id, direction) }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  alignSelectedLayers: (mode) => {
    const { layers, selectedLayerIds, canvasWidth, canvasHeight } = get()
    if (selectedLayerIds.length === 0) return
    set({ layers: alignLayersCmd(layers, selectedLayerIds, mode, canvasWidth, canvasHeight) })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  distributeSelectedLayers: (mode) => {
    const { layers, selectedLayerIds } = get()
    if (selectedLayerIds.length < 3) {
      get().showToast('Select at least 3 layers to distribute', 'info')
      return
    }
    set({ layers: distributeLayersCmd(layers, selectedLayerIds, mode) })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  groupSelectedLayers: () => {
    const { selectedLayerIds, layers } = get()
    const targets = layers.filter(
      (l) => selectedLayerIds.includes(l.id) && l.type !== 'group' && !l.locked
    )
    if (targets.length < 2) {
      get().showToast('Select 2 or more unlocked layers to group', 'info')
      return
    }

    const minX = Math.min(...targets.map((l) => l.x))
    const minY = Math.min(...targets.map((l) => l.y))
    const maxX = Math.max(...targets.map((l) => l.x + l.width))
    const maxY = Math.max(...targets.map((l) => l.y + l.height))

    const groupId = createLayerId()
    const childIds = targets.map((t) => t.id)
    const groupLayer: LayerItem = {
      id: groupId,
      name: `Group (${targets.length})`,
      type: 'group',
      visible: true,
      locked: false,
      opacity: 1,
      parentId: null,
      collapsed: false,
      x: minX,
      y: minY,
      width: Math.max(10, maxX - minX),
      height: Math.max(10, maxY - minY),
      rotation: 0,
      childrenIds: childIds,
    }

    const updatedLayers = layers.map((l) =>
      childIds.includes(l.id) ? { ...l, parentId: groupId, groupId } : l
    )
    const lastIdx = Math.max(...childIds.map((cid) => updatedLayers.findIndex((l) => l.id === cid)))
    updatedLayers.splice(lastIdx + 1, 0, groupLayer)

    set({
      layers: recomputeZIndices(updatedLayers),
      selectedLayerId: groupId,
      selectedLayerIds: [groupId],
    })
    get().pushHistory()
    scheduleAutoSave(get())
    get().showToast('Layers grouped', 'success')
  },
  ungroupLayer: (groupId) => {
    const { layers } = get()
    const group = layers.find((l) => l.id === groupId && l.type === 'group')
    if (!group) return

    const childIds = layers
      .filter((l) => l.parentId === groupId || l.groupId === groupId || group.childrenIds?.includes(l.id))
      .map((l) => l.id)

    const nextLayers = layers
      .filter((l) => l.id !== groupId)
      .map((l) => (childIds.includes(l.id) ? { ...l, parentId: null, groupId: undefined } : l))

    set({
      layers: recomputeZIndices(nextLayers),
      selectedLayerIds: childIds,
      selectedLayerId: childIds[0] ?? null,
    })
    get().pushHistory()
    scheduleAutoSave(get())
    get().showToast('Group ungrouped', 'info')
  },
  toggleGroupCollapse: (groupId) => {
    set((state) => ({
      layers: state.layers.map((l) =>
        l.id === groupId && l.type === 'group' ? { ...l, collapsed: !l.collapsed } : l
      ),
    }))
  },
  mergeDownLayer: async (id) => {
    const { layers, canvasWidth, canvasHeight } = get()
    const idx = layers.findIndex((l) => l.id === id)
    if (idx <= 0) {
      get().showToast('No layer below to merge with', 'info')
      return
    }
    const upper = layers[idx]
    const lower = layers[idx - 1]
    if (upper.locked || lower.locked) {
      get().showToast('Unlock both layers before merging', 'info')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = canvasWidth
    canvas.height = canvasHeight
    const ctx = canvas.getContext('2d')!

    const drawItem = async (item: LayerItem) => {
      if (!item.visible) return
      ctx.save()
      ctx.globalAlpha = item.opacity ?? 1
      if ((item.type === 'image' || item.type === 'background') && item.imageData) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image()
          el.crossOrigin = 'anonymous'
          el.onload = () => resolve(el)
          el.onerror = reject
          el.src = item.imageData!
        })
        ctx.drawImage(img, item.x, item.y, item.width, item.height)
      } else if (item.type === 'background') {
        ctx.fillStyle = item.backgroundColor ?? '#ffffff'
        ctx.fillRect(item.x, item.y, item.width, item.height)
      } else if (item.type === 'shape') {
        ctx.fillStyle = item.shapeFill ?? '#000000'
        if (item.shapeType === 'circle') {
          ctx.beginPath()
          ctx.ellipse(
            item.x + item.width / 2,
            item.y + item.height / 2,
            item.width / 2,
            item.height / 2,
            0,
            0,
            Math.PI * 2
          )
          ctx.fill()
        } else {
          ctx.fillRect(item.x, item.y, item.width, item.height)
        }
      } else if (item.type === 'text' && item.text) {
        ctx.font = `${item.fontWeight === 'bold' ? 'bold ' : ''}${item.fontSize ?? 16}px ${
          item.fontFamily ?? 'Inter, sans-serif'
        }`
        ctx.fillStyle = item.fill ?? '#000000'
        ctx.textBaseline = 'top'
        ctx.fillText(item.text, item.x, item.y, item.width)
      }
      ctx.restore()
    }

    await drawItem(lower)
    await drawItem(upper)

    const mergedId = createLayerId()
    const mergedLayer: LayerItem = {
      id: mergedId,
      name: `${upper.name} + ${lower.name}`,
      type: 'image',
      visible: true,
      locked: false,
      opacity: 1,
      x: 0,
      y: 0,
      width: canvasWidth,
      height: canvasHeight,
      rotation: 0,
      imageData: canvas.toDataURL('image/png'),
    }

    const next = [...layers]
    next.splice(idx - 1, 2, mergedLayer)
    set({
      layers: recomputeZIndices(next),
      selectedLayerId: mergedId,
      selectedLayerIds: [mergedId],
    })
    get().pushHistory()
    scheduleAutoSave(get())
    get().showToast('Merged layers', 'success')
  },
  nudgeSelectedLayers: (dx, dy) => {
    const { selectedLayerIds, layers } = get()
    if (selectedLayerIds.length === 0) return
    set({
      layers: layers.map((l, idx) => {
        if (!selectedLayerIds.includes(l.id) || l.locked) return l
        return updateLayerCmd([l], l.id, { x: l.x + dx, y: l.y + dy })[0] ?? { ...l, zIndex: idx }
      }),
    })
    scheduleAutoSave(get())
  },

  moveGroupBy: (groupId, dx, dy) => {
    if (dx === 0 && dy === 0) return
    const { layers } = get()
    const group = layers.find((l) => l.id === groupId && l.type === 'group')
    if (!group) return
    const memberIds = new Set<string>([groupId])
    for (const l of layers) {
      if (l.parentId === groupId || l.groupId === groupId || group.childrenIds?.includes(l.id)) {
        memberIds.add(l.id)
      }
    }
    set({
      layers: layers.map((l) =>
        memberIds.has(l.id) && !(l.locked && l.id !== groupId)
          ? updateLayerCmd([l], l.id, { x: l.x + dx, y: l.y + dy })[0]
          : l
      ),
    })
    get().pushHistory() // exactly one undo step for the whole move
    scheduleAutoSave(get())
  },

  selectedLayerId: null,
  selectedLayerIds: [],
  setSelectedLayerId: (id) =>
    set({
      selectedLayerId: id,
      selectedLayerIds: id ? [id] : [],
    }),
  setSelectedLayerIds: (ids) =>
    set({
      selectedLayerIds: ids,
      selectedLayerId: ids[0] ?? null,
    }),
  toggleSelectLayer: (id) =>
    set((state) => {
      const exists = state.selectedLayerIds.includes(id)
      const next = exists
        ? state.selectedLayerIds.filter((sid) => sid !== id)
        : [...state.selectedLayerIds, id]
      return {
        selectedLayerIds: next,
        selectedLayerId: next[0] ?? null,
      }
    }),
  selectAllLayers: () =>
    set((state) => {
      const ids = state.layers.filter((l) => l.visible && !l.locked && l.type !== 'background').map((l) => l.id)
      return { selectedLayerIds: ids, selectedLayerId: ids[0] ?? null }
    }),

  clipboard: [],
  copySelectedLayers: () => {
    const { layers, selectedLayerIds } = get()
    const selected = layers.filter((l) => selectedLayerIds.includes(l.id) && l.type !== 'group')
    if (selected.length === 0) return
    set({ clipboard: JSON.parse(JSON.stringify(selected)) })
    get().showToast(`Copied ${selected.length} layer${selected.length > 1 ? 's' : ''}`, 'info')
  },
  pasteClipboard: () => {
    const { clipboard } = get()
    if (clipboard.length === 0) return
    const newIds: string[] = []
    const cloned = clipboard.map((item) => {
      const id = createLayerId()
      newIds.push(id)
      return {
        ...JSON.parse(JSON.stringify(item)),
        id,
        name: `Copy of ${item.name}`,
        locked: false,
        x: item.x + 24,
        y: item.y + 24,
      } as LayerItem
    })
    set((state) => ({
      layers: recomputeZIndices([...state.layers, ...cloned]),
      selectedLayerIds: newIds,
      selectedLayerId: newIds[0] ?? null,
    }))
    get().pushHistory()
    scheduleAutoSave(get())
  },

  history: [{ layers: [], selectedLayerIds: [], canvasWidth: 800, canvasHeight: 600 }],
  historyIndex: 0,
  canUndo: false,
  canRedo: false,

  pushHistory: () => {
    const { layers, selectedLayerIds, canvasWidth, canvasHeight, history, historyIndex } = get()
    const newHistory = history.slice(0, historyIndex + 1)
    newHistory.push({
      layers: JSON.parse(JSON.stringify(layers)),
      selectedLayerIds: [...selectedLayerIds],
      canvasWidth,
      canvasHeight,
    })
    if (newHistory.length > MAX_HISTORY) newHistory.shift()
    set({
      history: newHistory,
      historyIndex: newHistory.length - 1,
      canUndo: newHistory.length > 1,
      canRedo: false,
    })
  },
  undo: () => {
    const { history, historyIndex } = get()
    if (historyIndex <= 0) return
    const newIndex = historyIndex - 1
    const snap = history[newIndex]
    const restored: LayerItem[] = JSON.parse(JSON.stringify(snap.layers))
    preloadProjectFonts(restored)
    set({
      layers: restored,
      selectedLayerIds: [...snap.selectedLayerIds],
      selectedLayerId: snap.selectedLayerIds[0] ?? null,
      canvasWidth: snap.canvasWidth,
      canvasHeight: snap.canvasHeight,
      historyIndex: newIndex,
      canUndo: newIndex > 0,
      canRedo: true,
    })
    scheduleAutoSave(get())
  },
  redo: () => {
    const { history, historyIndex } = get()
    if (historyIndex >= history.length - 1) return
    const newIndex = historyIndex + 1
    const snap = history[newIndex]
    const restored: LayerItem[] = JSON.parse(JSON.stringify(snap.layers))
    preloadProjectFonts(restored)
    set({
      layers: restored,
      selectedLayerIds: [...snap.selectedLayerIds],
      selectedLayerId: snap.selectedLayerIds[0] ?? null,
      canvasWidth: snap.canvasWidth,
      canvasHeight: snap.canvasHeight,
      historyIndex: newIndex,
      canUndo: true,
      canRedo: newIndex < history.length - 1,
    })
    scheduleAutoSave(get())
  },

  processing: defaultProcessing,
  setProcessing: (processing) => set({ processing }),

  toast: null,
  showToast: (text, type = 'info') => {
    const id = Date.now()
    set({ toast: { id, text, type } })
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null })
    }, 3200)
  },

  originalImageUrl: null,
  setOriginalImageUrl: (url) => set({ originalImageUrl: url }),
  fidelityReport: null,
  setFidelityReport: (fidelityReport) => set({ fidelityReport }),

  loadEditorProject: async (project) => {
    const normalized = recomputeZIndices(project.layers)
    await preloadProjectFonts(normalized)
    set({
      project: { ...project, schemaVersion: LAYER_SCHEMA_VERSION, layers: normalized },
      canvasWidth: project.canvasWidth,
      canvasHeight: project.canvasHeight,
      layers: normalized,
      soloLayerId: null,
      selectedLayerId: null,
      selectedLayerIds: [],
      history: [
        {
          layers: JSON.parse(JSON.stringify(normalized)),
          selectedLayerIds: [],
          canvasWidth: project.canvasWidth,
          canvasHeight: project.canvasHeight,
        },
      ],
      historyIndex: 0,
      canUndo: false,
      canRedo: false,
    })
  },

  reset: () =>
    set({
      project: null,
      layers: [],
      soloLayerId: null,
      hoveredLayerId: null,
      selectedLayerId: null,
      selectedLayerIds: [],
      history: [{ layers: [], selectedLayerIds: [], canvasWidth: 800, canvasHeight: 600 }],
      historyIndex: 0,
      canUndo: false,
      canRedo: false,
      processing: defaultProcessing,
      originalImageUrl: null,
    }),
}))
