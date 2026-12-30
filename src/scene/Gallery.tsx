import { useEffect, useState, type SyntheticEvent } from 'react'
import { useGallery, type GalleryPhoto } from '../state/gallery.ts'
import { useEscapeLayer } from './escape.ts'
import { DownloadIcon, TrashIcon } from './HudIcons.tsx'
import { Key } from './Key.tsx'
import { keepFlightKeys } from './ui.ts'

/**
 * Every picture and clip Ginny has taken, newest first. A click opens one full size,
 * with where and when it was taken, a download, and a delete. Pointing at one in the grid
 * offers a delete there too; it always asks first.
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
        {countText(photos)}
      </p>
      <ul className="gallery-grid">
        {photos.map((photo) => (
          <li key={photo.id}>
            <button type="button" className="gallery-thumb" onMouseDown={keepFlightKeys} onClick={() => setOpenId(photo.id)} title={caption(photo)}>
              <img src={photo.thumbUrl} alt={caption(photo)} loading="lazy" />
              {photo.clip ? <span className="gallery-play" aria-hidden="true" /> : null}
              <span className="gallery-tag">
                <span>
                  Sol {photo.sol} · {photo.localTime}
                </span>
                {photo.mission ? <span className="gallery-mission">{photo.mission}</span> : null}
              </span>
            </button>
            {confirmId === photo.id ? (
              <div className="gallery-ask" role="group" aria-label="Delete this picture?">
                <span>Delete this {photo.clip ? 'clip' : 'photo'}?</span>
                <DeleteChoice onKeep={() => setConfirmId(null)} onDelete={() => void useGallery.getState().remove(photo.id)} />
              </div>
            ) : (
              <button
                type="button"
                className="gallery-trash"
                title="Delete"
                aria-label={`Delete picture from sol ${photo.sol}, ${photo.localTime}`}
                onMouseDown={keepFlightKeys}
                onClick={() => setConfirmId(photo.id)}
              >
                <TrashIcon />
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

/** Keep comes last, where the delete button was, so a double click deletes nothing. */
function DeleteChoice({ onKeep, onDelete }: { onKeep: () => void; onDelete: () => void }) {
  useEscapeLayer(true, onKeep)
  return (
    <span className="gallery-choice">
      <button type="button" className="gallery-action danger" onMouseDown={keepFlightKeys} onClick={onDelete}>
        Delete
      </button>
      <button type="button" className="gallery-action" onMouseDown={keepFlightKeys} onClick={onKeep}>
        Keep
      </button>
    </span>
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
        <button type="button" className="gallery-turn newer" aria-label="Newer" data-pad-page="previous" disabled={!newer} onMouseDown={keepFlightKeys} onClick={() => newer && onPick(newer.id)}>
          ‹
        </button>
        <button type="button" className="gallery-turn older" aria-label="Older" data-pad-page="next" disabled={!older} onMouseDown={keepFlightKeys} onClick={() => older && onPick(older.id)}>
          ›
        </button>
      </div>
      <div className="gallery-bar">
        <span className="gallery-caption">
          <span>{caption(photo)}</span>
          {photo.mission ? (
            <small>
              {photo.mission}
              {photo.shot ? ` · ${photo.shot}` : ''}
            </small>
          ) : null}
        </span>
        {confirming ? (
          <span className="gallery-actions">
            <span>Delete this {photo.clip ? 'clip' : 'photo'}?</span>
            <DeleteChoice onKeep={() => setConfirming(false)} onDelete={remove} />
          </span>
        ) : (
          <span className="gallery-actions">
            {url ? (
              <a className="gallery-action" href={url} download={`ginny-sol${photo.sol}-${photo.localTime.replace(':', '')}.${fileEnding(photo)}`}>
                <DownloadIcon />
                Download
              </a>
            ) : null}
            <button type="button" className="gallery-action" onMouseDown={keepFlightKeys} onClick={() => setConfirming(true)}>
              <TrashIcon />
              Delete
            </button>
          </span>
        )}
      </div>
    </div>
  )
}

/** "12 photos · 2 clips". */
function countText(photos: readonly GalleryPhoto[]): string {
  const clips = photos.filter((photo) => photo.clip).length
  const count = (n: number, what: string) => (n > 0 ? [`${n} ${what}${n === 1 ? '' : 's'}`] : [])
  return [...count(photos.length - clips, 'photo'), ...count(clips, 'clip')].join(' · ')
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
