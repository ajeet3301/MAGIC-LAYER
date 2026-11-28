import { describe, it, expect, beforeEach } from 'vitest'
import { useEditorStore } from '../store/editorStore'
import { serializeProject, deserializeProject } from '../utils/storage'
import { LAYER_SCHEMA_VERSION, type LayerItem } from '../types'

function makeLayer(overrides: Partial<LayerItem> = {}): LayerItem {
  return {
    id: overrides.id ?? '',
    name: overrides.name ?? 'Test Layer',
    type: overrides.type ?? 'shape',
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    opacity: overrides.opacity ?? 1,
    x: overrides.x ?? 10,
    y: overrides.y ?? 20,
    width: overrides.width ?? 100,
    height: overrides.height ?? 100,
    rotation: overrides.rotation ?? 0,
    ...overrides,
  }
}

describe('editorStore layer system', () => {
  beforeEach(() => {
    useEditorStore.getState().reset()
  })

  it('adds layers with normalized ids, zIndex, and transform', () => {
    const store = useEditorStore.getState()
    store.addLayer(makeLayer({ name: 'First' }))
    store.addLayer(makeLayer({ name: 'Second', type: 'text', fontFamily: '"Bebas Neue", sans-serif' }))

    const layers = useEditorStore.getState().layers
    expect(layers).toHaveLength(2)
    expect(layers[0].id).toBeTruthy()
    expect(layers[0].zIndex).toBe(0)
    expect(layers[1].zIndex).toBe(1)
    expect(layers[1].transform?.w).toBe(100)
    expect(layers[1].fontFamily).toBe('"Bebas Neue", sans-serif')
  })

  it('reorders layers and updates zIndex', () => {
    const store = useEditorStore.getState()
    store.addLayer(makeLayer({ id: 'a', name: 'A' }))
    store.addLayer(makeLayer({ id: 'b', name: 'B' }))
    store.addLayer(makeLayer({ id: 'c', name: 'C' }))

    store.reorderLayers(0, 2)
    const names = useEditorStore.getState().layers.map((l) => l.name)
    expect(names).toEqual(['B', 'C', 'A'])
    expect(useEditorStore.getState().layers.map((l) => l.zIndex)).toEqual([0, 1, 2])
  })

  it('groups and ungroups selected layers', () => {
    const store = useEditorStore.getState()
    store.addLayer(makeLayer({ id: 'l1', name: 'One', x: 10, y: 10, width: 50, height: 50 }))
    store.addLayer(makeLayer({ id: 'l2', name: 'Two', x: 100, y: 80, width: 60, height: 40 }))
    store.setSelectedLayerIds(['l1', 'l2'])

    store.groupSelectedLayers()
    const afterGroup = useEditorStore.getState().layers
    const group = afterGroup.find((l) => l.type === 'group')
    expect(group).toBeDefined()
    expect(group?.width).toBe(150)
    expect(group?.height).toBe(110)

    store.ungroupLayer(group!.id)
    const afterUngroup = useEditorStore.getState().layers
    expect(afterUngroup.some((l) => l.type === 'group')).toBe(false)
    expect(afterUngroup).toHaveLength(2)
  })

  it('duplicates a layer with new id, Copy of name, and offset', () => {
    const store = useEditorStore.getState()
    store.addLayer(makeLayer({ id: 'orig', name: 'Hero', x: 50, y: 60 }))
    store.duplicateLayer('orig')

    const layers = useEditorStore.getState().layers
    expect(layers).toHaveLength(2)
    expect(layers[1].id).not.toBe('orig')
    expect(layers[1].name).toBe('Copy of Hero')
    expect(layers[1].x).toBe(70)
    expect(layers[1].y).toBe(80)
  })

  it('supports undo and redo restoring order, visibility, locks, fonts, and selection', () => {
    const store = useEditorStore.getState()
    store.addLayer(makeLayer({ id: 't1', name: 'Title', type: 'text', fontFamily: 'Inter, sans-serif' }))
    store.setSelectedLayerId('t1')
    store.updateLayer('t1', { fontFamily: 'Pacifico, cursive', visible: false, locked: true }, true)

    expect(useEditorStore.getState().layers[0].fontFamily).toBe('Pacifico, cursive')
    expect(useEditorStore.getState().layers[0].visible).toBe(false)

    store.undo()
    expect(useEditorStore.getState().layers[0].fontFamily).toBe('Inter, sans-serif')
    expect(useEditorStore.getState().layers[0].visible).toBe(true)
    expect(useEditorStore.getState().layers[0].locked).toBe(false)

    store.redo()
    expect(useEditorStore.getState().layers[0].fontFamily).toBe('Pacifico, cursive')
    expect(useEditorStore.getState().layers[0].visible).toBe(false)
    expect(useEditorStore.getState().layers[0].locked).toBe(true)
  })

  it('round-trips serialize and deserialize preserving schemaVersion, ids, order, and fonts', () => {
    const input = [
      makeLayer({ id: 'id-1', name: 'BG', type: 'background', x: 0, y: 0, width: 800, height: 600 }),
      makeLayer({ id: 'id-2', name: 'Heading', type: 'text', fontFamily: 'Oswald, sans-serif' }),
    ]
    const json = JSON.stringify(serializeProject(input, 800, 600, 'RoundTrip'))
    const restored = deserializeProject(json)

    expect(restored.schemaVersion).toBe(LAYER_SCHEMA_VERSION)
    expect(restored.layers.map((l) => l.id)).toEqual(['id-1', 'id-2'])
    expect(restored.layers[1].fontFamily).toBe('Oswald, sans-serif')
    expect(restored.layers[1].zIndex).toBe(1)
  })
})
