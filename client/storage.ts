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

/** Read and update in one transaction. Never hold the transaction across a network wait. */
export async function changeList<T>(key: string, edit: (rows: T[]) => T[]) {
  const db = await openDb()
  if (!db) {
    const apply = () => {
      const rows = JSON.parse(localStorage.getItem('bt:' + key) || '[]')
      localStorage.setItem('bt:' + key, JSON.stringify(edit(rows)))
    }
    if (navigator.locks) await navigator.locks.request('bt:' + key, apply)
    else apply()
    return
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const request = store.get(key)
    request.onsuccess = () => {
      try { store.put(edit(request.result ?? []), key) } catch { tx.abort() }
    }
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('storage unavailable'))
  })
}

export const saveKey = (owner?: number) => 'save:' + (owner ?? 'offline')
export async function readSave<T>(owner?: number) {
  const key = saveKey(owner)
  const current = await kvGet<T>(key)
  if (current || !owner) return current
  const legacy = await kvGet<T>('save')
  if (!legacy) return null
  const oldProfile = lsGet<{id?:number}>('profileCache', {})
  if (oldProfile.id && oldProfile.id !== owner) return null
  await kvSet(key, legacy)
  if (await kvGet(key)) await kvDel('save')
  return legacy
}

// Migrate the old, shared keys only for the previously cached owner.
export function personalKey(key: 'localStats' | 'localBest' | 'lastScores', owner?: number) {
  const target = key + ':' + (owner ?? 'offline')
  try {
    const legacy = localStorage.getItem('bt:' + key)
    if (legacy && owner && lsGet<{id?: number}>('profileCache', {}).id === owner) {
      if (localStorage.getItem('bt:' + target) === null) localStorage.setItem('bt:' + target, legacy)
      localStorage.removeItem('bt:' + key)
    }
  } catch { /* browser storage unavailable */ }
  return target
}

// Only migrate after a server-confirmed link. Never replace a newer World save.
export async function moveLinkedSave(from:number,to:number) {
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from===to)return
  const db=await openDb()
  if(!db){
    const old=localStorage.getItem('bt:'+saveKey(from))
    if(old&&!localStorage.getItem('bt:'+saveKey(to))){
      localStorage.setItem('bt:'+saveKey(to),old)
      localStorage.removeItem('bt:'+saveKey(from))
    }
    return
  }
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite')
    const store=tx.objectStore(STORE)
    const old=store.get(saveKey(from))
    const current=store.get(saveKey(to))
    current.onsuccess=()=>{
      if(!current.result && old.result){
        store.put(old.result,saveKey(to))
        store.delete(saveKey(from))
      }
    }
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
  })
}
