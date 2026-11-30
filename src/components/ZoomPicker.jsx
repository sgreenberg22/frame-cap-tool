import React, { useRef, useState } from 'react'
import { zoomFromBox, zoomTarget } from '../lib/zoom'

const clamp01 = (v) => Math.min(1, Math.max(0, v))

/** A still frame you can drag or click on to aim a zoom. */
export default function ZoomPicker({ src, zoom, onChange }) {
  const ref = useRef(null)
  const start = useRef(null)
  const [draft, setDraft] = useState(null)
  const at = (e) => {
    const r = ref.current.getBoundingClientRect()
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) }
  }
  const boxTo = (p) => {
    const s = start.current
    return { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }
  }
  const shown = draft && draft.w > 0 ? draft : zoomTarget(zoom)
  return (
    <div
      ref={ref}
      className="zoom-picker"
      role="application"
      aria-label="Zoom area. Drag a box or click to centre."
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId)
        start.current = at(e)
      }}
      onPointerMove={(e) => start.current && setDraft(boxTo(at(e)))}
      onPointerUp={(e) => {
        if (!start.current) return
        onChange(zoomFromBox(boxTo(at(e))))
        start.current = null
        setDraft(null)
      }}
      onPointerCancel={() => {
        start.current = null
        setDraft(null)
      }}
    >
      <img src={src} alt="Frame being zoomed" draggable="false" />
      <div className="zoom-box" style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%` }} />
    </div>
  )
}
