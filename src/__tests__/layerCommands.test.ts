import { describe, it, expect, beforeEach } from 'vitest'
import {
  addLayerCmd,
  alignLayersCmd,
  distributeLayersCmd,
  duplicateLayerCmd,
  normalizeLayer,
} from '../store/layerCommands'
import { getGoogleFontCssUrl } from '../utils/fonts'
import { useEditorStore } from '../store/editorStore'
import type { LayerItem } from '../types'

const mk = (id: string, x: number, extra: Partial<LayerItem> = {}): LayerItem => ({
  id, name: id, type: 'shape', visible: true, locked: false, opacity: 1,
  x, y: 0, width: 100, height: 50, rotation: 0, ...extra,
})
const build = (...items: LayerItem[]) => items.reduce<LayerItem[]>((acc, i) => addLayerCmd(acc, i), [])

describe('align / distribute (regression: used to be no-ops)', () => {
  it('aligns multiple layers to the left edge of the selection', () => {
    const out = alignLayersCmd(build(mk('a', 10), mk('b', 300)), ['a', 'b'], 'left', 800, 600)
    expect(out.map((l) => l.x)).toEqual([10, 10])
    expect(out.map((l) => l.transform?.x)).toEqual([10, 10]) // transform stays in sync
  })
  it('centers a single layer on the canvas', () => {
    const out = alignLayersCmd(build(mk('a', 10)), ['a'], 'center', 800, 600)
    expect(out[0].x).toBe(350)
  })
  it('distributes evenly', () => {
    const out = distributeLayersCmd(build(mk('a', 0), mk('b', 50), mk('c', 400)), ['a', 'b', 'c'], 'horizontal')
    expect(out.map((l) => l.x)).toEqual([0, 200, 400])
  })
  it('flat fields win over a stale transform', () => {
    const n = normalizeLayer({ ...mk('a', 5), transform: { x: 999, y: 0, w: 100, h: 50, rotation: 0, scaleX: 1, scaleY: 1, flipX: false, flipY: false } })
    expect(n.x).toBe(5)
  })
  it('still reads old projects that only have transform', () => {
    const legacy = { id: 'o', name: 'o', type: 'shape', visible: true, locked: false, opacity: 1,
      transform: { x: 42, y: 7, w: 10, h: 20, rotation: 0, scaleX: 1, scaleY: 1, flipX: false, flipY: false } } as unknown as LayerItem
    const n = normalizeLayer(legacy)
    expect([n.x, n.y, n.width, n.height]).toEqual([42, 7, 10, 20])
  })
})

describe('duplicate', () => {
  it('duplicating a group clones its children (no shared children)', () => {
    const L = build(
      mk('a', 0, { parentId: 'g' }), mk('b', 50, { parentId: 'g' }),
      mk('g', 0, { type: 'group', childrenIds: ['a', 'b'] })
    )
    const { layers, newId } = duplicateLayerCmd(L, 'g')
    const clone = layers.find((l) => l.id === newId)!
    expect(layers).toHaveLength(6)
    expect(clone.childrenIds).toHaveLength(2)
    expect(clone.childrenIds!.some((c) => c === 'a' || c === 'b')).toBe(false)
    for (const cid of clone.childrenIds!) expect(layers.find((l) => l.id === cid)!.parentId).toBe(newId)
    // original group untouched
    expect(layers.find((l) => l.id === 'g')!.childrenIds).toEqual(['a', 'b'])
  })
  it('a duplicated child joins the same group and sits right above its source', () => {
    const L = build(mk('a', 0, { parentId: 'g' }), mk('top', 10), mk('g', 0, { type: 'group', childrenIds: ['a'] }))
    const { layers, newId } = duplicateLayerCmd(L, 'a')
    expect(layers[1].id).toBe(newId)
    expect(layers.find((l) => l.id === 'g')!.childrenIds).toContain(newId)
  })
})

describe('moveGroupBy (one undo step)', () => {
  beforeEach(() => useEditorStore.getState().reset())
  it('moves group + children and records a single history entry', () => {
    const s = useEditorStore.getState()
    s.setLayers([
      mk('a', 0, { parentId: 'g' }), mk('b', 50, { parentId: 'g' }),
      mk('g', 0, { type: 'group', childrenIds: ['a', 'b'] }),
    ])
    const before = useEditorStore.getState().historyIndex
    useEditorStore.getState().moveGroupBy('g', 30, 10)
    const st = useEditorStore.getState()
    expect(st.layers.map((l) => [l.id, l.x, l.y])).toEqual([['a', 30, 10], ['b', 80, 10], ['g', 30, 10]])
    expect(st.historyIndex).toBe(before + 1)
    st.undo()
    expect(useEditorStore.getState().layers.map((l) => l.x)).toEqual([0, 50, 0])
  })
})

describe('google font URLs (regression: invalid axes -> HTTP 400 -> fallback font)', () => {
  it('never asks for italics', () => {
    expect(getGoogleFontCssUrl(['Inter', 'Playfair Display'])).not.toContain('ital')
  })
  it('single-weight display fonts are requested plainly', () => {
    const u = getGoogleFontCssUrl(['Bebas Neue', 'Lobster', 'Pacifico'])
    expect(u).toContain('family=Bebas+Neue&family=Lobster&family=Pacifico')
    expect(u).not.toContain('wght')
  })
  it('only requests weights the family has (Merriweather has no 500/600)', () => {
    expect(getGoogleFontCssUrl(['Merriweather'])).toContain('Merriweather:wght@400;700')
  })
  it('plain mode strips weights (retry URL)', () => {
    expect(getGoogleFontCssUrl(['Inter'], true)).toBe('https://fonts.googleapis.com/css2?family=Inter&display=swap')
  })
  it('handles fonts passed as css stacks', () => {
    expect(getGoogleFontCssUrl(['"Space Grotesk", sans-serif'])).toContain('family=Space+Grotesk:wght@400;500;600;700')
  })
})
