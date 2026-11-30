import React from 'react'
import ZoomFields from './ZoomFields'
import { newZoom } from '../lib/zoom'
import { formatClock } from '../lib/timecode'

/** List and edit the zoom effects of the current video. */
export default function ZoomPanel({ zooms, setZooms, selectedId, setSelectedId, time, duration, picking, setPicking, onSeek, onFromView, disabled }) {
  const selected = zooms.find((z) => z.id === selectedId) || null
  const update = (patch) => setZooms((list) => list.map((z) => (z.id === selectedId ? { ...z, ...patch } : z)))

  function add(patch) {
    const z = newZoom(time, duration, patch)
    setZooms((list) => [...list, z].sort((a, b) => a.start - b.start))
    setSelectedId(z.id)
    return z
  }

  return (
    <fieldset className="stack plain" disabled={disabled}>
      <p className="muted small">
        A zoom effect pushes in on part of the picture for a stretch of time. It shows in the player and is included in video exports, captures and GIFs sampled
        from the video.
      </p>
      <div className="row wrap gap-s">
        <button
          className="btn sm"
          onClick={() => {
            add()
            setPicking(true)
          }}
        >
          ＋ Add zoom at playhead
        </button>
        <button
          className="btn secondary sm"
          onClick={() => {
            const region = onFromView()
            if (region) add(region)
          }}
          title="Zoom the player first, then turn what you see into an effect"
        >
          Use current view
        </button>
      </div>
      {zooms.length === 0 ? (
        <p className="muted small">No zooms yet.</p>
      ) : (
        <ul className="zoom-list">
          {zooms.map((z, i) => (
            <li key={z.id} className={z.id === selectedId ? 'on' : ''}>
              <button
                className="zoom-item"
                aria-pressed={z.id === selectedId}
                onClick={() => {
                  setSelectedId(z.id)
                  setPicking(false)
                  // Land where the zoom is fully applied
                  onSeek(Math.min((z.start + z.end) / 2, z.start + z.ramp))
                }}
              >
                Zoom {i + 1} · {formatClock(z.start)} → {formatClock(z.end)} · {z.scale.toFixed(1)}×
              </button>
              <button
                className="btn secondary sm"
                aria-label={`Delete zoom ${i + 1}`}
                onClick={() => {
                  setZooms((list) => list.filter((x) => x.id !== z.id))
                  if (z.id === selectedId) {
                    setSelectedId(null)
                    setPicking(false)
                  }
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <>
          <div className="row wrap gap-s">
            <button className={`btn secondary sm ${picking ? 'active' : ''}`} aria-pressed={picking} onClick={() => setPicking(!picking)}>
              {picking ? 'Done picking' : 'Pick area on video'}
            </button>
            <button className="btn secondary sm" onClick={() => update({ start: Math.min(time, selected.end - 0.1) })}>
              Start here
            </button>
            <button className="btn secondary sm" onClick={() => update({ end: Math.max(time, selected.start + 0.1) })}>
              End here
            </button>
          </div>
          {picking && <small className="muted">Drag a box on the video to set the area, or click to move its centre.</small>}
          <ZoomFields zoom={selected} duration={duration} onChange={update} />
        </>
      )}
    </fieldset>
  )
}
