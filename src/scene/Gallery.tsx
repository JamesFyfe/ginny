import { useEffect, useState, type SyntheticEvent } from 'react'
import { useGallery, type GalleryPhoto } from '../state/gallery.ts'
import { useEscapeLayer } from './escape.ts'
import { Key } from './Key.tsx'
import { keepFlightKeys } from './ui.ts'

/**
 * Every picture and clip Ginny has taken, newest first. A click opens one full size,
 * with where and when it was taken, a download, and a delete.
 */
export function Gallery() {
  const photos = useGallery((state) => state.photos)
  const [openId, setOpenId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  useEffect(() => {
    void useGallery.getState().load()
  }, [])

  const open = photos?.find((photo) => photo.id === openId) ?? null
  if (open) return <PhotoView key={open.id} photo={open} photos={photos ?? []} onPick={setOpenId} />
  if (!photos) return <p className="menu-text gallery-empty">Loading…</p>
  if (photos.length === 0) {
    return (
      <p className="menu-text gallery-empty">
        Press <Key k="C" /> for the onboard camera, then <Key k="P" /> to save a photo here or <Key k="V" /> to record a clip.
      </p>
    )
  }
  return (
    <>
      <p className="menu-text gallery-count">
        {photos.length} {photos.length === 1 ? 'picture' : 'pictures'}
      </p>
      <ul className="gallery-grid">
        {photos.map((photo) => (
          <li key={photo.id}>
            <button type="button" onMouseDown={keepFlightKeys} onClick={() => setOpenId(photo.id)} title={caption(photo)}>
              <img src={photo.thumbUrl} alt={caption(photo)} loading="lazy" />
              {photo.clip ? <span className="gallery-play" aria-hidden="true" /> : null}
              <span className="gallery-tag">
                Sol {photo.sol} · {photo.localTime}
                {photo.mission ? <i className="gallery-mission" aria-label="Counted for a mission" /> : null}
              </span>
            </button>
            {confirmId === photo.id ? (
              <button
                type="button"
                className="gallery-thumb-delete confirm"
                onMouseDown={keepFlightKeys}
                onClick={() => {
                  void useGallery.getState().remove(photo.id)
                  setConfirmId(null)
                }}
              >
                Delete?
              </button>
            ) : (
              <button
                type="button"
                className="gallery-thumb-delete"
                aria-label={`Delete picture from sol ${photo.sol}, ${photo.localTime}`}
                onMouseDown={keepFlightKeys}
                onClick={() => setConfirmId(photo.id)}
              >
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

function PhotoView({
  photo,
  photos,
  onPick,
}: {
  photo: GalleryPhoto
  photos: GalleryPhoto[]
  onPick: (id: string | null) => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  useEscapeLayer(true, () => onPick(null))

  useEffect(() => {
    let live = true
    let made: string | null = null
    void useGallery
      .getState()
      .image(photo.id)
      .then((blob) => {
        if (!live || !blob) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      })
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [photo.id])

  const index = photos.findIndex((item) => item.id === photo.id)
  const newer = photos[index - 1]
  const older = photos[index + 1]

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'ArrowLeft' && newer) onPick(newer.id)
      if (event.code === 'ArrowRight' && older) onPick(older.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [newer, older, onPick])

  const remove = () => {
    void useGallery.getState().remove(photo.id)
    onPick(older?.id ?? newer?.id ?? null)
  }

  return (
    <div className="gallery-view">
      <div className="gallery-photo">
        {/* The thumbnail stands in until the full picture loads. */}
        {photo.clip && url ? (
          <video src={url} poster={photo.thumbUrl} controls playsInline onLoadedMetadata={findLength} aria-label={caption(photo)} />
        ) : (
          <img src={photo.clip ? photo.thumbUrl : (url ?? photo.thumbUrl)} alt={caption(photo)} />
        )}
      </div>
      <div className="gallery-bar">
        <button type="button" className="icon-button" aria-label="Back to all pictures" onMouseDown={keepFlightKeys} onClick={() => onPick(null)}>
          ‹
        </button>
        <span className="gallery-caption">
          <span>{caption(photo)}</span>
          {photo.mission ? (
            <small>
              {photo.mission}
              {photo.shot ? ` · ${photo.shot}` : ''}
            </small>
          ) : null}
        </span>
        <span className="gallery-actions">
          <button type="button" className="icon-button" aria-label="Newer" data-pad-page="previous" disabled={!newer} onMouseDown={keepFlightKeys} onClick={() => newer && onPick(newer.id)}>
            ←
          </button>
          <button type="button" className="icon-button" aria-label="Older" data-pad-page="next" disabled={!older} onMouseDown={keepFlightKeys} onClick={() => older && onPick(older.id)}>
            →
          </button>
          {url ? (
            <a className="gallery-link" href={url} download={`ginny-sol${photo.sol}-${photo.localTime.replace(':', '')}.${fileEnding(photo)}`}>
              Download
            </a>
          ) : null}
          {confirming ? (
            <button type="button" className="gallery-delete confirm" onMouseDown={keepFlightKeys} onClick={remove}>
              Delete?
            </button>
          ) : (
            <button type="button" className="gallery-delete" onMouseDown={keepFlightKeys} onClick={() => setConfirming(true)}>
              Delete
            </button>
          )}
        </span>
      </div>
    </div>
  )
}

function fileEnding(photo: GalleryPhoto): string {
  if (!photo.clip) return 'jpg'
  return photo.clip.type.includes('mp4') ? 'mp4' : 'webm'
}

/** A clip as the browser recorded it may not say how long it is. Running to its end once finds out. */
function findLength({ currentTarget: video }: SyntheticEvent<HTMLVideoElement>) {
  if (Number.isFinite(video.duration)) return
  const back = () => {
    if (!Number.isFinite(video.duration)) return
    video.removeEventListener('durationchange', back)
    video.currentTime = 0
  }
  video.addEventListener('durationchange', back)
  video.currentTime = 1e9
}

function caption(photo: GalleryPhoto): string {
  const where = photo.agl == null ? 'on the ground' : `${photo.agl.toFixed(1)} m up`
  const clip = photo.clip ? ` · ${photo.clip.seconds} s clip` : ''
  return `Sol ${photo.sol}, ${photo.localTime} · ${where} · heading ${photo.headingDeg}°${clip}`
}
