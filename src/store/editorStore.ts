import { create } from 'zustand'
import type { LayerItem, EditorProject, ProcessingProgress } from '../types'
import { saveProjectToIDB } from '../utils/storage'
import { preloadProjectFonts } from '../utils/fonts'

interface HistoryState {
  layers: LayerItem[]
  canvasWidth: number
  canvasHeight: number
}

export interface ToastMessage {
  id: number
  type: 'info' | 'success' | 'error'
  text: string
}

interface EditorStore {
  // Project
  project: EditorProject | null
  setProject: (project: EditorProject | null) => void

  // Canvas
  canvasWidth: number
  canvasHeight: number
  setCanvasSize: (width: number, height: number) => void
  showGrid: boolean
  setShowGrid: (show: boolean) => void
  showRulers: boolean
  setShowRulers: (show: boolean) => void
  snapToGuides: boolean
  setSnapToGuides: (snap: boolean) => void

  // Theme
  darkMode: boolean
  setDarkMode: (dark: boolean) => void

  // Layers
  layers: LayerItem[]
  setLayers: (layers: LayerItem[]) => void
  addLayer: (layer: LayerItem) => void
  updateLayer: (id: string, updates: Partial<LayerItem>, recordHistory?: boolean) => void
  renameLayer: (id: string, name: string) => void
  removeLayer: (id: string) => void
  removeSelectedLayers: () => void
  duplicateLayer: (id: string) => void
  reorderLayers: (fromIndex: number, toIndex: number) => void
  groupSelectedLayers: () => void
  ungroupLayer: (groupId: string) => void
  nudgeSelectedLayers: (dx: number, dy: number) => void

  // Selection (single + multi)
  selectedLayerId: string | null
  selectedLayerIds: string[]
  setSelectedLayerId: (id: string | null) => void
  setSelectedLayerIds: (ids: string[]) => void
  toggleSelectLayer: (id: string) => void

  // Clipboard
  clipboard: LayerItem[]
  copySelectedLayers: () => void
  pasteClipboard: () => void

  // History (undo/redo — 60 steps)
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

  // Original image
  originalImageUrl: string | null
  setOriginalImageUrl: (url: string | null) => void

  // Hydrate full project (from IDB or JSON)
  loadEditorProject: (project: EditorProject) => void

  // Reset
  reset: () => void
}

const MAX_HISTORY = 60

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
      id: state.project?.id ?? 'autosave-current',
      name: state.project?.name ?? 'Untitled Design',
      createdAt: state.project?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      canvasWidth: state.canvasWidth,
      canvasHeight: state.canvasHeight,
      layers: state.layers,
    })
  }, 600)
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
  setLayers: (layers) => {
    set({ layers })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  addLayer: (layer) => {
    set((state) => ({ layers: [...state.layers, layer] }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  updateLayer: (id, updates, recordHistory = false) => {
    set((state) => ({
      layers: state.layers.map((l) => (l.id === id ? { ...l, ...updates } : l)),
    }))
    if (recordHistory) get().pushHistory()
    scheduleAutoSave(get())
  },
  renameLayer: (id, name) => {
    const trimmed = name.trim()
    if (!trimmed) return
    set((state) => ({
      layers: state.layers.map((l) => (l.id === id ? { ...l, name: trimmed } : l)),
    }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  removeLayer: (id) => {
    set((state) => {
      const target = state.layers.find((l) => l.id === id)
      const idsToRemove = new Set<string>([id])
      if (target?.type === 'group' && target.childrenIds) {
        target.childrenIds.forEach((cid) => idsToRemove.add(cid))
      }
      const nextLayers = state.layers.filter((l) => !idsToRemove.has(l.id))
      const nextSelectedIds = state.selectedLayerIds.filter((sid) => !idsToRemove.has(sid))
      return {
        layers: nextLayers,
        selectedLayerIds: nextSelectedIds,
        selectedLayerId: nextSelectedIds[0] ?? null,
      }
    })
    get().pushHistory()
    scheduleAutoSave(get())
  },
  removeSelectedLayers: () => {
    const { selectedLayerIds, layers } = get()
    if (selectedLayerIds.length === 0) return
    const toRemove = new Set<string>()
    for (const id of selectedLayerIds) {
      const l = layers.find((item) => item.id === id)
      if (l?.locked) continue
      toRemove.add(id)
      if (l?.type === 'group' && l.childrenIds) {
        l.childrenIds.forEach((cid) => toRemove.add(cid))
      }
    }
    if (toRemove.size === 0) return
    set((state) => ({
      layers: state.layers.filter((l) => !toRemove.has(l.id)),
      selectedLayerIds: [],
      selectedLayerId: null,
    }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  duplicateLayer: (id) => {
    const state = get()
    const layer = state.layers.find((l) => l.id === id)
    if (!layer) return
    const newId = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const newLayer: LayerItem = {
      ...JSON.parse(JSON.stringify(layer)),
      id: newId,
      name: `${layer.name} Copy`,
      locked: false,
      x: layer.x + 20,
      y: layer.y + 20,
    }
    set((s) => ({
      layers: [...s.layers, newLayer],
      selectedLayerId: newId,
      selectedLayerIds: [newId],
    }))
    get().pushHistory()
    scheduleAutoSave(get())
  },
  reorderLayers: (fromIndex, toIndex) => {
    if (fromIndex === toIndex) return
    set((state) => {
      const newLayers = [...state.layers]
      const [moved] = newLayers.splice(fromIndex, 1)
      if (!moved) return state
      newLayers.splice(toIndex, 0, moved)
      return { layers: newLayers }
    })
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

    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (const l of targets) {
      minX = Math.min(minX, l.x)
      minY = Math.min(minY, l.y)
      maxX = Math.max(maxX, l.x + l.width)
      maxY = Math.max(maxY, l.y + l.height)
    }

    const groupId = `group-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const childIds = targets.map((t) => t.id)
    const groupLayer: LayerItem = {
      id: groupId,
      name: `Group (${targets.length})`,
      type: 'group',
      visible: true,
      locked: false,
      opacity: 1,
      x: minX,
      y: minY,
      width: Math.max(10, maxX - minX),
      height: Math.max(10, maxY - minY),
      rotation: 0,
      childrenIds: childIds,
    }

    const updatedLayers = layers.map((l) =>
      childIds.includes(l.id) ? { ...l, groupId } : l
    )
    const lastIdx = Math.max(...childIds.map((cid) => updatedLayers.findIndex((l) => l.id === cid)))
    updatedLayers.splice(lastIdx + 1, 0, groupLayer)

    set({
      layers: updatedLayers,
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

    const childIds = group.childrenIds ?? []
    const nextLayers = layers
      .filter((l) => l.id !== groupId)
      .map((l) => (childIds.includes(l.id) ? { ...l, groupId: undefined } : l))

    set({
      layers: nextLayers,
      selectedLayerIds: childIds,
      selectedLayerId: childIds[0] ?? null,
    })
    get().pushHistory()
    scheduleAutoSave(get())
    get().showToast('Group ungrouped', 'info')
  },
  nudgeSelectedLayers: (dx, dy) => {
    const { selectedLayerIds, layers } = get()
    if (selectedLayerIds.length === 0) return
    set({
      layers: layers.map((l) => {
        if (!selectedLayerIds.includes(l.id) || l.locked) return l
        return { ...l, x: l.x + dx, y: l.y + dy }
      }),
    })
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
      const id = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      newIds.push(id)
      return {
        ...JSON.parse(JSON.stringify(item)),
        id,
        name: `${item.name} Copy`,
        locked: false,
        x: item.x + 24,
        y: item.y + 24,
      } as LayerItem
    })
    set((state) => ({
      layers: [...state.layers, ...cloned],
      selectedLayerIds: newIds,
      selectedLayerId: newIds[0] ?? null,
    }))
    get().pushHistory()
    scheduleAutoSave(get())
  },

  history: [{ layers: [], canvasWidth: 800, canvasHeight: 600 }],
  historyIndex: 0,
  canUndo: false,
  canRedo: false,

  pushHistory: () => {
    const { layers, canvasWidth, canvasHeight, history, historyIndex } = get()
    const newHistory = history.slice(0, historyIndex + 1)
    newHistory.push({ layers: JSON.parse(JSON.stringify(layers)), canvasWidth, canvasHeight })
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
    const state = history[newIndex]
    const restored: LayerItem[] = JSON.parse(JSON.stringify(state.layers))
    preloadProjectFonts(restored)
    set({
      layers: restored,
      canvasWidth: state.canvasWidth,
      canvasHeight: state.canvasHeight,
      historyIndex: newIndex,
      canUndo: newIndex > 0,
      canRedo: true,
      selectedLayerId: null,
      selectedLayerIds: [],
    })
  },
  redo: () => {
    const { history, historyIndex } = get()
    if (historyIndex >= history.length - 1) return
    const newIndex = historyIndex + 1
    const state = history[newIndex]
    const restored: LayerItem[] = JSON.parse(JSON.stringify(state.layers))
    preloadProjectFonts(restored)
    set({
      layers: restored,
      canvasWidth: state.canvasWidth,
      canvasHeight: state.canvasHeight,
      historyIndex: newIndex,
      canUndo: true,
      canRedo: newIndex < history.length - 1,
      selectedLayerId: null,
      selectedLayerIds: [],
    })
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

  loadEditorProject: (project) => {
    preloadProjectFonts(project.layers)
    set({
      project,
      canvasWidth: project.canvasWidth,
      canvasHeight: project.canvasHeight,
      layers: project.layers,
      selectedLayerId: null,
      selectedLayerIds: [],
      history: [{ layers: JSON.parse(JSON.stringify(project.layers)), canvasWidth: project.canvasWidth, canvasHeight: project.canvasHeight }],
      historyIndex: 0,
      canUndo: false,
      canRedo: false,
    })
  },

  reset: () =>
    set({
      project: null,
      layers: [],
      selectedLayerId: null,
      selectedLayerIds: [],
      history: [],
      historyIndex: -1,
      canUndo: false,
      canRedo: false,
      processing: defaultProcessing,
      originalImageUrl: null,
    }),
}))
