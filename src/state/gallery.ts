import { create } from 'zustand'

/**
 * Every picture and clip Ginny takes, kept in the browser's IndexedDB (images are too big
 * for the localStorage save). It is not part of the campaign save, so a crash keeps it;
 * Restart game empties it.
 */

export type PhotoMeta = {
  id: string
  /** Wall-clock time it was taken, ms. Orders the gallery. */
  takenAt: number
  sol: number
  /** Mars local time, hh:mm. */
  localTime: string
  /** Height above the ground, m. Null on the ground. */
  agl: number | null
  headingDeg: number
  /** The mission and shot it counted for, if any. */
  mission?: string
  shot?: string
  /** A clip, not a still: what it was recorded as and how long it runs. Its poster is the thumbnail. */
  clip?: { type: string; seconds: number }
}

type PhotoRecord = PhotoMeta & { thumb: Blob }

const dbName = 'ginny-gallery'
const metaStore = 'photos'
const imageStore = 'images'

let opening: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  opening ??= new Promise((resolve) => {
    const request = indexedDB.open(dbName, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(metaStore)) db.createObjectStore(metaStore, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(imageStore)) db.createObjectStore(imageStore)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
  return opening
}

function done(transaction: IDBTransaction): Promise<boolean> {
  return new Promise((resolve) => {
    transaction.oncomplete = () => resolve(true)
    transaction.onerror = () => resolve(false)
    transaction.onabort = () => resolve(false)
  })
}

function result<T>(request: IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
}

/** Writes a picture and its record together, or neither. */
async function store(meta: PhotoMeta, image: Blob, thumb: Blob): Promise<boolean> {
  const db = await openDb()
  if (!db) return false
  try {
    const transaction = db.transaction([metaStore, imageStore], 'readwrite')
    transaction.objectStore(metaStore).put({ ...meta, thumb } satisfies PhotoRecord)
    transaction.objectStore(imageStore).put(image, meta.id)
    return await done(transaction)
  } catch {
    return false
  }
}

export type GalleryPhoto = PhotoMeta & { thumbUrl: string }

type GalleryStore = {
  /** Newest first. Null until loaded. */
  photos: GalleryPhoto[] | null
  /** Bumps on every press of the shutter, for the flash. */
  shots: number
  /** The shutter was pressed: flash now, before the picture is encoded or stored. */
  flash: () => void
  load: () => Promise<void>
  /**
   * Keeps a picture or a clip. `still`: what to keep of a clip when there is no room for it.
   * False when the browser did not keep all of it (its storage is full, or it has none).
   */
  add: (meta: PhotoMeta, image: Blob, thumb: Blob, still?: Blob) => Promise<boolean>
  remove: (id: string) => Promise<void>
  /** Deletes every picture and clip. */
  clear: () => Promise<void>
  /** The full-size picture, or null if it could not be read. */
  image: (id: string) => Promise<Blob | null>
}

export const useGallery = create<GalleryStore>((set, get) => ({
  photos: null,
  shots: 0,
  flash: () => set((state) => ({ shots: state.shots + 1 })),
  load: async () => {
    if (get().photos) return
    const db = await openDb()
    if (!db) {
      set({ photos: [] })
      return
    }
    const records = (await result(db.transaction(metaStore).objectStore(metaStore).getAll())) as PhotoRecord[] | null
    const photos = (records ?? [])
      .sort((a, b) => b.takenAt - a.takenAt)
      .map(({ thumb, ...meta }) => ({ ...meta, thumbUrl: URL.createObjectURL(thumb) }))
    // A picture taken while loading is already in the list.
    const extra = (get().photos ?? []).filter((photo) => !photos.some((other) => other.id === photo.id))
    set({ photos: [...extra, ...photos] })
  },
  add: async (meta, image, thumb, still) => {
    set((state) => ({
      photos: state.photos ? [{ ...meta, thumbUrl: URL.createObjectURL(thumb) }, ...state.photos] : null,
    }))
    if (await store(meta, image, thumb)) return true
    if (!meta.clip || !still) return false
    // No room for the clip: the still is far smaller.
    const { clip: _dropped, ...plain } = meta
    set((state) => ({ photos: state.photos?.map((item) => (item.id === meta.id ? { ...plain, thumbUrl: item.thumbUrl } : item)) ?? null }))
    await store(plain, still, thumb)
    return false
  },
  remove: async (id) => {
    const photo = get().photos?.find((item) => item.id === id)
    if (photo) URL.revokeObjectURL(photo.thumbUrl)
    set((state) => ({ photos: state.photos?.filter((item) => item.id !== id) ?? null }))
    const db = await openDb()
    if (!db) return
    const transaction = db.transaction([metaStore, imageStore], 'readwrite')
    transaction.objectStore(metaStore).delete(id)
    transaction.objectStore(imageStore).delete(id)
    await done(transaction)
  },
  clear: async () => {
    for (const photo of get().photos ?? []) URL.revokeObjectURL(photo.thumbUrl)
    set({ photos: [] })
    const db = await openDb()
    if (!db) return
    const transaction = db.transaction([metaStore, imageStore], 'readwrite')
    transaction.objectStore(metaStore).clear()
    transaction.objectStore(imageStore).clear()
    await done(transaction)
  },
  image: async (id) => {
    const db = await openDb()
    if (!db) return null
    return (await result(db.transaction(imageStore).objectStore(imageStore).get(id))) as Blob | null
  },
}))
