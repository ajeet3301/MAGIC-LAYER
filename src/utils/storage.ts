import { LAYER_SCHEMA_VERSION, type EditorProject, type LayerItem } from '../types'
import { recomputeZIndices } from '../store/layerCommands'

const DB_NAME = 'magic-layer-db'
const STORE_NAME = 'projects'
const AUTO_SAVE_KEY = 'autosave-current'
const DB_VERSION = 1

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/**
 * Convert blob: URLs to base64 data URLs so saved/exported projects survive refresh.
 */
export async function ensurePortableImageUrl(url: string): Promise<string> {
  if (!url.startsWith('blob:')) return url
  const resp = await fetch(url)
  const blob = await resp.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export async function makeLayersPortable(layers: LayerItem[]): Promise<LayerItem[]> {
  return Promise.all(
    layers.map(async (layer) => {
      if (layer.imageData && layer.imageData.startsWith('blob:')) {
        try {
          return { ...layer, imageData: await ensurePortableImageUrl(layer.imageData) }
        } catch {
          return layer
        }
      }
      return layer
    })
  )
}

export async function saveProjectToIDB(project: EditorProject): Promise<void> {
  try {
    const portableLayers = await makeLayersPortable(project.layers)
    const db = await openDB()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put({
        ...project,
        layers: portableLayers,
        id: AUTO_SAVE_KEY,
        updatedAt: Date.now(),
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch (err) {
    console.warn('IndexedDB autosave failed:', err)
  }
}

export async function loadProjectFromIDB(): Promise<EditorProject | null> {
  try {
    const db = await openDB()
    const result = await new Promise<EditorProject | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(AUTO_SAVE_KEY)
      req.onsuccess = () => resolve((req.result as EditorProject) ?? null)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return result
  } catch (err) {
    console.warn('IndexedDB load failed:', err)
    return null
  }
}

export async function clearProjectFromIDB(): Promise<void> {
  try {
    const db = await openDB()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(AUTO_SAVE_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch (err) {
    console.warn('IndexedDB clear failed:', err)
  }
}

export function serializeProject(
  layers: LayerItem[],
  canvasWidth: number,
  canvasHeight: number,
  name = 'magic-layer-project'
): EditorProject {
  return {
    schemaVersion: LAYER_SCHEMA_VERSION,
    id: `proj-${Date.now()}`,
    name,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    canvasWidth,
    canvasHeight,
    layers: recomputeZIndices(layers),
  }
}

export function deserializeProject(jsonText: string): EditorProject {
  const parsed = JSON.parse(jsonText) as EditorProject
  if (!parsed || !Array.isArray(parsed.layers) || !parsed.canvasWidth || !parsed.canvasHeight) {
    throw new Error('Invalid Magic Layer project JSON file')
  }
  return {
    ...parsed,
    schemaVersion: LAYER_SCHEMA_VERSION,
    layers: recomputeZIndices(parsed.layers),
  }
}

export async function exportProjectToJson(
  layers: LayerItem[],
  canvasWidth: number,
  canvasHeight: number,
  name = 'magic-layer-project'
): Promise<Blob> {
  const portableLayers = await makeLayersPortable(layers)
  const payload = serializeProject(portableLayers, canvasWidth, canvasHeight, name)
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
}

export async function parseProjectJson(file: File): Promise<EditorProject> {
  const text = await file.text()
  return deserializeProject(text)
}
