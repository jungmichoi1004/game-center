/**
 * Persistence: IndexedDB key-value store with a localStorage fallback
 * (private browsing modes sometimes disable IndexedDB).
 */
const DB_NAME = 'brain-touch-block-flow'
const STORE = 'kv'

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      if (!('indexedDB' in window)) return resolve(null)
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
      setTimeout(() => resolve(null), 2500)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const db = await openDb()
  if (db) {
    try {
      return await new Promise<T | null>((resolve, reject) => {
        const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
        r.onsuccess = () => resolve((r.result as T) ?? null)
        r.onerror = () => reject(r.error)
      })
    } catch { /* fall through */ }
  }
  try {
    const v = localStorage.getItem('bt:' + key)
    return v ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await openDb()
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(value, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      return
    } catch { /* fall through */ }
  }
  try {
    localStorage.setItem('bt:' + key, JSON.stringify(value))
  } catch { /* quota */ }
}

export async function kvDel(key: string): Promise<void> {
  const db = await openDb()
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).delete(key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      })
    } catch { /* ignore */ }
  }
  try { localStorage.removeItem('bt:' + key) } catch { /* ignore */ }
}

/** Synchronous localStorage mirror for small settings (instant on boot). */
export function lsGet<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem('bt:' + key)
    return v ? { ...fallback, ...JSON.parse(v) } : fallback
  } catch {
    return fallback
  }
}
export function lsSet(key: string, v: unknown) {
  try { localStorage.setItem('bt:' + key, JSON.stringify(v)) } catch { /* ignore */ }
}
