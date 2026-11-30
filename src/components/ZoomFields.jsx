import React from 'react'
import Slider from './Slider'
import { ZOOM_MAX, ZOOM_MIN } from '../lib/zoom'

const round = (n) => Math.round(n * 100) / 100

/** Timing and strength of one zoom effect. */
export default function ZoomFields({ zoom, duration, onChange }) {
  const max = duration > 0 ? duration : undefined
  const num = (label, key, lo, hi) => (
    <label className="field">
      {label}
      <input
        type="number"
        className="num"
        min={lo}
        max={hi}
        step="0.1"
        value={round(zoom[key])}
        onChange={(e) => {
          const v = parseFloat(e.target.value)
          if (!Number.isFinite(v)) return
          onChange({ [key]: Math.min(hi ?? Infinity, Math.max(lo, v)) })
        }}
      />
    </label>
  )
  return (
    <div className="stack">
      <div className="grid2">
        {num('Zoom start (s)', 'start', 0, zoom.end)}
        {num('Zoom end (s)', 'end', zoom.start, max)}
      </div>
      <Slider label="Zoom amount" value={zoom.scale} min={ZOOM_MIN} max={ZOOM_MAX} step={0.1} unit="×" def={2} onChange={(v) => onChange({ scale: v })} />
      <Slider
        label="Ease in / out"
        value={zoom.ramp}
        min={0}
        max={2}
        step={0.1}
        unit=" s"
        def={0.5}
        onChange={(v) => onChange({ ramp: v })}
        hint="0 cuts straight in"
      />
    </div>
  )
}
