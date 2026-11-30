// Zoom effects: timed push-ins on part of the picture. All rectangles are normalized (0..1).
// A zoom is { id, start, end, x, y, scale, ramp }: times in seconds, (x, y) the point to centre on.
export const ZOOM_MIN = 1.1
export const ZOOM_MAX = 8
export const FULL = { x: 0, y: 0, w: 1, h: 1 }

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (k) => k * k * (3 - 2 * k)
let counter = 0

export function newZoom(start, duration = Infinity, patch = {}) {
  const total = Number.isFinite(duration) && duration > 0 ? duration : start + 3
  const s = clamp(start, 0, Math.max(0, total - 0.5))
  return {
    id: `z${Date.now().toString(36)}${(counter++).toString(36)}`,
    start: s,
    end: Math.min(total, s + 3),
    x: 0.5,
    y: 0.5,
    scale: 2,
    ramp: 0.5,
    ...patch,
  }
}

/** The rectangle a zoom ends on, kept inside `base` (the crop, or the whole frame). */
export function zoomTarget(z, base = FULL) {
  const scale = clamp(z.scale || 1, 1, ZOOM_MAX)
  const w = base.w / scale
  const h = base.h / scale
  return {
    x: clamp(z.x - w / 2, base.x, base.x + base.w - w),
    y: clamp(z.y - h / 2, base.y, base.y + base.h - h),
    w,
    h,
  }
}

/** How far into a zoom we are at time t: 0 = not zoomed, 1 = fully zoomed. Eases in and out. */
export function zoomAmount(z, t) {
  if (t < z.start || t > z.end || z.end <= z.start) return 0
  const ramp = Math.min(Math.max(0, z.ramp || 0), (z.end - z.start) / 2)
  if (ramp <= 0) return 1
  return smooth(clamp(Math.min((t - z.start) / ramp, (z.end - t) / ramp), 0, 1))
}

/** The visible rectangle at time t. Overlapping zooms blend, so one can pan into the next. */
export function zoomRect(zooms, t, base = FULL) {
  let r = base
  for (const z of [...(zooms || [])].sort((a, b) => a.start - b.start)) {
    const k = zoomAmount(z, t)
    if (!k) continue
    const to = zoomTarget(z, base)
    r = { x: lerp(r.x, to.x, k), y: lerp(r.y, to.y, k), w: lerp(r.w, to.w, k), h: lerp(r.h, to.h, k) }
  }
  return r
}

/** Turn a dragged box (or a click) into zoom settings. A click only moves the centre. */
export function zoomFromBox(box, base = FULL) {
  const center = { x: clamp(box.x + box.w / 2, 0, 1), y: clamp(box.y + box.h / 2, 0, 1) }
  if (box.w < 0.03 || box.h < 0.03) return center
  return { ...center, scale: Math.round(clamp(Math.min(base.w / box.w, base.h / box.h), ZOOM_MIN, ZOOM_MAX) * 10) / 10 }
}
