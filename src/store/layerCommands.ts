import type { LayerItem } from '../types'

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export type DistributeMode = 'horizontal' | 'vertical'
export type OrderDirection = 'forward' | 'backward' | 'front' | 'back'

export function createLayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `layer-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

/**
 * Normalize any LayerItem so it always has a valid id, parentId, zIndex,
 * transform object, mask, and effects while staying synced with flat fields.
 */
export function normalizeLayer(raw: LayerItem, zIndex = 0): LayerItem {
  // Flat fields (x, y, width...) are what the UI/canvas write, so they win.
  // `transform` is only a fallback for old projects that stored just transform.
  const x = raw.x ?? raw.transform?.x ?? 0
  const y = raw.y ?? raw.transform?.y ?? 0
  const w = raw.width ?? raw.transform?.w ?? 100
  const h = raw.height ?? raw.transform?.h ?? 100
  const rotation = raw.rotation ?? raw.transform?.rotation ?? 0
  const flipX = raw.flipX ?? raw.transform?.flipX ?? false
  const flipY = raw.flipY ?? raw.transform?.flipY ?? false
  const parentId = raw.parentId !== undefined ? raw.parentId : raw.groupId ?? null

  return {
    ...raw,
    id: raw.id || createLayerId(),
    name: raw.name || 'Layer',
    visible: raw.visible ?? true,
    locked: raw.locked ?? false,
    opacity: raw.opacity ?? 1,
    blendMode: raw.blendMode ?? 'source-over',
    parentId,
    groupId: parentId ?? undefined,
    zIndex,
    x,
    y,
    width: w,
    height: h,
    rotation,
    flipX,
    flipY,
    transform: {
      x,
      y,
      w,
      h,
      rotation,
      scaleX: raw.transform?.scaleX ?? 1,
      scaleY: raw.transform?.scaleY ?? 1,
      flipX,
      flipY,
    },
    mask: raw.mask ?? { shape: raw.maskShape ?? 'none' },
    effects: raw.effects ?? {
      filters: raw.filters,
      textShadow: raw.textShadow,
      textOutline: raw.textOutline,
      textGradient: raw.textGradient,
    },
  }
}

export function recomputeZIndices(layers: LayerItem[]): LayerItem[] {
  return layers.map((l, idx) => normalizeLayer(l, idx))
}

export function addLayerCmd(layers: LayerItem[], layer: LayerItem): LayerItem[] {
  const normalized = normalizeLayer(layer, layers.length)
  return recomputeZIndices([...layers, normalized])
}

export function updateLayerCmd(
  layers: LayerItem[],
  id: string,
  updates: Partial<LayerItem>
): LayerItem[] {
  return layers.map((l, idx) => {
    if (l.id !== id) return l
    const t = updates.transform
    const merged: LayerItem = {
      ...l,
      ...updates,
      x: updates.x ?? t?.x ?? l.x,
      y: updates.y ?? t?.y ?? l.y,
      width: updates.width ?? t?.w ?? l.width,
      height: updates.height ?? t?.h ?? l.height,
      rotation: updates.rotation ?? t?.rotation ?? l.rotation,
      transform: {
        x: updates.x ?? updates.transform?.x ?? l.x,
        y: updates.y ?? updates.transform?.y ?? l.y,
        w: updates.width ?? updates.transform?.w ?? l.width,
        h: updates.height ?? updates.transform?.h ?? l.height,
        rotation: updates.rotation ?? updates.transform?.rotation ?? l.rotation,
        scaleX: updates.transform?.scaleX ?? l.transform?.scaleX ?? 1,
        scaleY: updates.transform?.scaleY ?? l.transform?.scaleY ?? 1,
        flipX: updates.flipX ?? updates.transform?.flipX ?? Boolean(l.flipX),
        flipY: updates.flipY ?? updates.transform?.flipY ?? Boolean(l.flipY),
      },
    }
    return normalizeLayer(merged, idx)
  })
}

export function removeLayersCmd(layers: LayerItem[], ids: string[]): LayerItem[] {
  const toRemove = new Set<string>()
  for (const id of ids) {
    const target = layers.find((l) => l.id === id)
    if (!target || target.locked) continue
    toRemove.add(id)
    if (target.type === 'group') {
      layers
        .filter((c) => c.parentId === id || c.groupId === id || target.childrenIds?.includes(c.id))
        .forEach((c) => toRemove.add(c.id))
    }
  }
  const filtered = layers
    .filter((l) => !toRemove.has(l.id))
    .map((l) =>
      l.type === 'group' && l.childrenIds
        ? { ...l, childrenIds: l.childrenIds.filter((cid) => !toRemove.has(cid)) }
        : l
    )
  return recomputeZIndices(filtered)
}

export function duplicateLayerCmd(
  layers: LayerItem[],
  id: string
): { layers: LayerItem[]; newId: string | null } {
  const source = layers.find((l) => l.id === id)
  if (!source) return { layers, newId: null }

  const OFFSET = 20
  const cloneOf = (item: LayerItem, extra: Partial<LayerItem>): LayerItem =>
    normalizeLayer(
      {
        ...JSON.parse(JSON.stringify(item)),
        id: createLayerId(),
        name: `Copy of ${item.name}`,
        locked: false,
        transform: undefined,
        x: item.x + OFFSET,
        y: item.y + OFFSET,
        ...extra,
      },
      0
    )

  const next = [...layers]

  if (source.type === 'group') {
    // Clone the children too, so the copy never shares children with the original.
    const childIds = new Set(
      layers
        .filter((c) => c.parentId === id || c.groupId === id || source.childrenIds?.includes(c.id))
        .map((c) => c.id)
    )
    const groupClone = cloneOf(source, {})
    const childClones = layers
      .filter((c) => childIds.has(c.id))
      .map((c) => cloneOf(c, { parentId: groupClone.id, groupId: groupClone.id }))
    groupClone.childrenIds = childClones.map((c) => c.id)

    // keep the same stacking as the original: children first, then the group layer
    const lastIdx = Math.max(
      layers.findIndex((l) => l.id === id),
      ...[...childIds].map((cid) => layers.findIndex((l) => l.id === cid))
    )
    next.splice(lastIdx + 1, 0, ...childClones, groupClone)
    return { layers: recomputeZIndices(next), newId: groupClone.id }
  }

  // Normal layer: insert directly above the source and stay inside the same group
  const clone = cloneOf(source, {})
  const srcIdx = layers.findIndex((l) => l.id === id)
  next.splice(srcIdx + 1, 0, clone)
  const parentId = source.parentId ?? source.groupId
  const patched = parentId
    ? next.map((l) =>
        l.id === parentId && l.type === 'group'
          ? { ...l, childrenIds: [...(l.childrenIds ?? []), clone.id] }
          : l
      )
    : next
  return { layers: recomputeZIndices(patched), newId: clone.id }
}

export function reorderLayerCmd(
  layers: LayerItem[],
  fromIndex: number,
  toIndex: number
): LayerItem[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= layers.length ||
    toIndex >= layers.length
  ) {
    return layers
  }
  const next = [...layers]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return recomputeZIndices(next)
}

export function moveLayerOrderCmd(
  layers: LayerItem[],
  id: string,
  direction: OrderDirection
): LayerItem[] {
  const idx = layers.findIndex((l) => l.id === id)
  if (idx === -1) return layers
  let targetIdx = idx
  if (direction === 'forward') targetIdx = Math.min(layers.length - 1, idx + 1)
  else if (direction === 'backward') targetIdx = Math.max(0, idx - 1)
  else if (direction === 'front') targetIdx = layers.length - 1
  else if (direction === 'back') targetIdx = 0
  return reorderLayerCmd(layers, idx, targetIdx)
}

export function alignLayersCmd(
  layers: LayerItem[],
  selectedIds: string[],
  mode: AlignMode,
  canvasWidth: number,
  canvasHeight: number
): LayerItem[] {
  const targets = layers.filter((l) => selectedIds.includes(l.id) && !l.locked)
  if (targets.length === 0) return layers

  let refLeft = 0
  let refTop = 0
  let refRight = canvasWidth
  let refBottom = canvasHeight

  if (targets.length > 1) {
    refLeft = Math.min(...targets.map((t) => t.x))
    refTop = Math.min(...targets.map((t) => t.y))
    refRight = Math.max(...targets.map((t) => t.x + t.width))
    refBottom = Math.max(...targets.map((t) => t.y + t.height))
  }

  const refCenterX = (refLeft + refRight) / 2
  const refCenterY = (refTop + refBottom) / 2

  return layers.map((l, idx) => {
    if (!selectedIds.includes(l.id) || l.locked) return l
    let nextX = l.x
    let nextY = l.y
    if (mode === 'left') nextX = refLeft
    else if (mode === 'center') nextX = Math.round(refCenterX - l.width / 2)
    else if (mode === 'right') nextX = Math.round(refRight - l.width)
    else if (mode === 'top') nextY = refTop
    else if (mode === 'middle') nextY = Math.round(refCenterY - l.height / 2)
    else if (mode === 'bottom') nextY = Math.round(refBottom - l.height)
    return normalizeLayer({ ...l, x: nextX, y: nextY }, idx)
  })
}

export function distributeLayersCmd(
  layers: LayerItem[],
  selectedIds: string[],
  mode: DistributeMode
): LayerItem[] {
  const targets = layers.filter((l) => selectedIds.includes(l.id) && !l.locked)
  if (targets.length < 3) return layers

  const sorted = [...targets].sort((a, b) => (mode === 'horizontal' ? a.x - b.x : a.y - b.y))
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  const posById = new Map<string, { x?: number; y?: number }>()

  if (mode === 'horizontal') {
    const totalW = sorted.reduce((acc, l) => acc + l.width, 0)
    const span = last.x + last.width - first.x
    const gap = (span - totalW) / (sorted.length - 1)
    let cursor = first.x
    for (const l of sorted) {
      posById.set(l.id, { x: Math.round(cursor) })
      cursor += l.width + gap
    }
  } else {
    const totalH = sorted.reduce((acc, l) => acc + l.height, 0)
    const span = last.y + last.height - first.y
    const gap = (span - totalH) / (sorted.length - 1)
    let cursor = first.y
    for (const l of sorted) {
      posById.set(l.id, { y: Math.round(cursor) })
      cursor += l.height + gap
    }
  }

  return layers.map((l, idx) => {
    const p = posById.get(l.id)
    if (!p) return l
    return normalizeLayer({ ...l, ...p }, idx)
  })
}
