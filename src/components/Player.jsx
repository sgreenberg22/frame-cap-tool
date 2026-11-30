import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { createRenderer, disableWebGL2, supportsWebGL2 } from '../lib/gl'
import { explainDecodeFailure, sniffCodec } from '../lib/codec'
import { rgbToHex, toCssFilter } from '../lib/filters'
import { readPixel } from '../lib/analysis'
import { FULL, zoomFromBox, zoomRect, zoomTarget } from '../lib/zoom'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/**
 * The video stage. Renders the <video> plus a WebGL canvas with the live filter stack,
 * and overlays (grid, ROI, measurement, onion skin, captions, inspector).
 */
const Player = forwardRef(function Player(
  {
    source,
    filters,
    lut,
    view,
    split,
    compareHold,
    overlays,
    roi,
    setRoi,
    tool,
    setTool,
    rotate,
    flipH,
    flipV,
    onionUrl,
    onionOpacity,
    measure,
    setMeasure,
    onPick,
    onGesture,
    captionsUrl,
    onVideoEvent,
    onVideoError,
    flashKey,
    titles,
    zooms,
    zoomEdit,
    onZoomPick,
  },
  ref,
) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const stageRef = useRef(null)
  const frameRef = useRef(null)
  const rendererRef = useRef(null)
  const [glOk, setGlOk] = useState(() => supportsWebGL2())
  const [decodeError, setDecodeError] = useState(null)
  const noPictureTimer = useRef(0)
  const reportDecodeFailure = useCallback(() => {
    if (source?.kind === 'file' && source.file) {
      setDecodeError((d) => d || { codecs: null })
      sniffCodec(source.file)
        .then((codecs) => setDecodeError({ codecs }))
        .catch(() => setDecodeError({ codecs: [] }))
    } else setDecodeError({ codecs: [] })
  }, [source])
  useEffect(() => () => clearTimeout(noPictureTimer.current), [])
  const eventRef = useRef(onVideoEvent)
  eventRef.current = onVideoEvent
  const [glReady, setGlReady] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [frameSize, setFrameSize] = useState({ w: 0, h: 0 })
  const [aspect, setAspect] = useState(16 / 9)
  const [readout, setReadout] = useState(null)
  const [cue, setCue] = useState('')
  const [draft, setDraft] = useState(null)
  const [flash, setFlash] = useState(false)
  const [marquee, setMarquee] = useState(null)
  const fxRef = useRef(null)
  const measureRef = useRef(null)
  const fxRect = useRef(FULL)
  // While aiming a zoom the whole frame is shown, so there is something to aim at.
  const effects = tool === 'zoomfx' ? null : zooms
  const base = roi || FULL
  const fxMax = (effects || []).reduce((m, z) => Math.max(m, z.scale), 1)
  const stateRef = useRef({})
  stateRef.current = { filters, lut, view, split: compareHold ? 1 : split, zoom, pan, rotate, flipH, flipV, effects, base, fxMax }

  /** Move the picture to match the zoom effects at the current time. Runs per frame, outside React. */
  const applyFx = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    const { effects: list, base: b } = stateRef.current
    const r = list?.length ? zoomRect(list, v.currentTime, b) : b
    fxRect.current = r
    const s = b.w / r.w
    const moved = s > 1.0001
    const transform = moved
      ? `translate(${(b.x + b.w / 2 - 0.5) * 100}%, ${(b.y + b.h / 2 - 0.5) * 100}%) scale(${s}) translate(${(0.5 - r.x - r.w / 2) * 100}%, ${(0.5 - r.y - r.h / 2) * 100}%)`
      : ''
    // With a crop region, keep the zoomed picture inside it.
    const clip = moved ? `inset(${r.y * 100}% ${(1 - r.x - r.w) * 100}% ${(1 - r.y - r.h) * 100}% ${r.x * 100}%)` : ''
    for (const el of [fxRef.current, measureRef.current]) {
      if (!el) continue
      el.style.transform = transform
      el.style.clipPath = clip
    }
  }, [])

  const clampPan = useCallback((p, z) => {
    const st = stageRef.current
    const fr = frameRef.current
    if (!st || !fr || z <= 1) return { x: 0, y: 0 }
    const swapped = stateRef.current.rotate % 180 !== 0
    const w = swapped ? fr.offsetHeight : fr.offsetWidth
    const h = swapped ? fr.offsetWidth : fr.offsetHeight
    const mx = Math.max(0, (w * z - st.clientWidth) / 2)
    const my = Math.max(0, (h * z - st.clientHeight) / 2)
    return { x: clamp(p.x, -mx, mx), y: clamp(p.y, -my, my) }
  }, [])

  /** Zoom the view, keeping the point (cx, cy) from the stage centre fixed. */
  const zoomTo = useCallback(
    (next, cx = 0, cy = 0) => {
      const z = stateRef.current.zoom
      const nz = clamp(next, 1, 16)
      const p = stateRef.current.pan
      const np = clampPan({ x: cx - ((cx - p.x) * nz) / z, y: cy - ((cy - p.y) * nz) / z }, nz)
      stateRef.current.zoom = nz
      stateRef.current.pan = np
      setZoom(nz)
      setPan(np)
    },
    [clampPan],
  )
  const resetView = useCallback(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      video: () => videoRef.current,
      canvas: () => (glReady ? canvasRef.current : null),
      stage: () => stageRef.current,
      resetView,
      setZoom: (z) => setZoom(clamp(z, 0.25, 16)),
      zoomBy: (f) => zoomTo(stateRef.current.zoom * f),
      /** What the player is looking at, as zoom effect settings; null when not zoomed in. */
      viewRegion: () => {
        const st = stageRef.current?.getBoundingClientRect()
        if (!st || stateRef.current.zoom <= 1.01) return null
        const n = toNormRef.current(st.left + st.width / 2, st.top + st.height / 2)
        if (!n) return null
        const scale = (stateRef.current.zoom * stateRef.current.base.w) / fxRect.current.w
        return { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1), scale: Math.round(clamp(scale, 1.1, 8) * 10) / 10 }
      },
      zoom,
    }),
    [glReady, zoom, zoomTo, resetView],
  )

  // Renderer lifecycle
  useEffect(() => {
    if (!glOk || !canvasRef.current) return
    try {
      rendererRef.current = createRenderer(canvasRef.current, { preserve: true })
      setGlReady(!!rendererRef.current)
    } catch (e) {
      console.warn('WebGL renderer failed, using CSS filters', e)
      rendererRef.current = null
    }
    return () => {
      rendererRef.current?.destroy()
      rendererRef.current = null
      setGlReady(false)
    }
  }, [glOk])

  const draw = useCallback((newFrame = true) => {
    const v = videoRef.current
    const r = rendererRef.current
    if (!v || !r || !v.videoWidth || v.readyState < 2) return
    const { filters: f, lut: l, view: vw, split: sp } = stateRef.current
    const fs = frameRef.current
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const dispW = (fs?.offsetWidth || v.videoWidth) * dpr * stateRef.current.zoom * stateRef.current.fxMax
    const scale = Math.min(1, dispW / v.videoWidth)
    const w = Math.max(2, Math.round(v.videoWidth * scale))
    const h = Math.max(2, Math.round(v.videoHeight * scale))
    r.render(v, f, {
      width: w,
      height: h,
      sourceWidth: v.videoWidth,
      sourceHeight: v.videoHeight,
      view: vw,
      split: sp,
      lut: l,
      newFrame,
      seed: newFrame ? Math.random() : 0.5,
    })
  }, [])

  // Black-screen watchdog: some GPU/driver/codec combinations upload an empty texture.
  // If the video has picture but the GL canvas stays black, drop to plain video playback.
  useEffect(() => {
    if (!glReady || !source?.id) return
    const lum = (el) => {
      try {
        const c = document.createElement('canvas')
        c.width = 24
        c.height = 14
        const x = c.getContext('2d', { willReadFrequently: true })
        x.drawImage(el, 0, 0, 24, 14)
        const d = x.getImageData(0, 0, 24, 14).data
        let sum = 0
        for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]
        return sum / (d.length / 4) / 3
      } catch {
        return null
      }
    }
    let bad = 0
    const timers = [700, 1500, 2600].map((ms) =>
      setTimeout(() => {
        const v = videoRef.current
        const cv = canvasRef.current
        if (!v || !cv || !v.videoWidth || v.readyState < 2) return
        draw(true)
        const g = lum(cv)
        const vid = lum(v)
        if (g === null || vid === null || vid <= 12) return
        if (g < 2) bad += 1
        if (bad >= 2) {
          disableWebGL2()
          setGlOk(false)
          eventRef.current?.('gl-fallback')
        }
      }, ms),
    )
    return () => timers.forEach(clearTimeout)
  }, [source?.id, glReady, draw])

  // Render loop: every presented frame while playing, plus on seek/filter changes
  useEffect(() => {
    const v = videoRef.current
    if (!v || !glReady) return
    let handle = 0
    let raf = 0
    let stopped = false
    const useRvfc = 'requestVideoFrameCallback' in v
    const loop = () => {
      if (stopped) return
      draw(true)
      if (!v.paused) {
        if (useRvfc) handle = v.requestVideoFrameCallback(loop)
        else raf = requestAnimationFrame(loop)
      }
    }
    const kick = () => loop()
    const redrawOnce = () => draw(true)
    v.addEventListener('play', kick)
    v.addEventListener('seeked', redrawOnce)
    v.addEventListener('loadeddata', redrawOnce)
    v.addEventListener('resize', redrawOnce)
    if (!v.paused) kick()
    return () => {
      stopped = true
      if (useRvfc && handle) v.cancelVideoFrameCallback?.(handle)
      cancelAnimationFrame(raf)
      v.removeEventListener('play', kick)
      v.removeEventListener('seeked', redrawOnce)
      v.removeEventListener('loadeddata', redrawOnce)
      v.removeEventListener('resize', redrawOnce)
    }
  }, [source?.id, glReady, draw])

  useEffect(() => {
    const id = requestAnimationFrame(() => draw(false))
    return () => cancelAnimationFrame(id)
  }, [filters, lut, view, split, compareHold, zoom, fxMax, frameSize, draw])

  // Zoom effect preview: follow the playhead while playing, and update on seeks and edits.
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    let raf = 0
    const loop = () => {
      applyFx()
      if (!v.paused) raf = requestAnimationFrame(loop)
    }
    const kick = () => {
      cancelAnimationFrame(raf)
      loop()
    }
    const events = ['play', 'pause', 'seeking', 'seeked', 'timeupdate', 'loadeddata']
    events.forEach((e) => v.addEventListener(e, kick))
    kick()
    return () => {
      cancelAnimationFrame(raf)
      events.forEach((e) => v.removeEventListener(e, kick))
    }
  }, [source?.id, zooms, tool, roi, measure, applyFx])

  // Source binding (file URL, remote URL, or live stream)
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setDecodeError(null)
    clearTimeout(noPictureTimer.current)
    if (!source) {
      v.removeAttribute('src')
      v.srcObject = null
      v.load()
      return
    }
    if (source.stream) {
      v.srcObject = source.stream
      v.play().catch(() => {})
    } else {
      v.srcObject = null
      if (source.kind === 'url') v.crossOrigin = 'anonymous'
      else v.removeAttribute('crossorigin')
      v.src = source.url
    }
  }, [source])

  // Aspect ratio + layout sizing
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onMeta = () => {
      if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight)
      // MediaRecorder WebM files report Infinity until the end is scanned; force the browser to find it.
      if (v.duration === Infinity && !v.srcObject) {
        const fix = () => {
          if (!Number.isFinite(v.duration)) return
          v.removeEventListener('durationchange', fix)
          v.currentTime = 0
          onVideoEvent?.('durationchange')
        }
        v.addEventListener('durationchange', fix)
        v.currentTime = 1e101
      }
    }
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('resize', onMeta)
    return () => {
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('resize', onMeta)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const st = stageRef.current
    if (!st) return
    const ro = new ResizeObserver(() => {
      const swap = rotate % 180 !== 0
      const sw = st.clientWidth
      const sh = st.clientHeight
      const a = swap ? 1 / aspect : aspect
      let w = sw,
        h = sw / a
      if (h > sh) {
        h = sh
        w = sh * a
      }
      setFrameSize(swap ? { w: h, h: w } : { w, h })
    })
    ro.observe(st)
    return () => ro.disconnect()
  }, [aspect, rotate])

  // Keep the view in bounds when the stage changes size (fullscreen, window resize, rotation)
  useEffect(() => setPan((p) => clampPan(p, stateRef.current.zoom)), [frameSize, rotate, clampPan])

  // Captions (rendered by us, since the video itself sits under the GL canvas)
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    setCue('')
    ;[...v.querySelectorAll('track')].forEach((t) => t.remove())
    if (!captionsUrl) return
    const track = document.createElement('track')
    track.kind = 'subtitles'
    track.src = captionsUrl
    track.default = true
    v.appendChild(track)
    const tt = track.track
    tt.mode = 'hidden'
    const onCue = () => setCue([...(tt.activeCues || [])].map((c) => c.text).join('\n'))
    tt.addEventListener('cuechange', onCue)
    return () => tt.removeEventListener('cuechange', onCue)
  }, [captionsUrl, source?.id])

  useEffect(() => {
    if (!flashKey) return
    setFlash(true)
    const t = setTimeout(() => setFlash(false), 140)
    return () => clearTimeout(t)
  }, [flashKey])

  /** Client point -> normalized source coords (0..1), accounting for zoom, pan, rotation and flips. */
  const toNorm = useCallback(
    (clientX, clientY) => {
      const st = stageRef.current
      const fr = frameRef.current
      if (!st || !fr) return null
      const r = st.getBoundingClientRect()
      let dx = clientX - (r.left + r.width / 2) - pan.x
      let dy = clientY - (r.top + r.height / 2) - pan.y
      dx /= zoom
      dy /= zoom
      const a = (-rotate * Math.PI) / 180
      const rx = dx * Math.cos(a) - dy * Math.sin(a)
      const ry = dx * Math.sin(a) + dy * Math.cos(a)
      let x = rx / fr.offsetWidth + 0.5
      let y = ry / fr.offsetHeight + 0.5
      if (flipH) x = 1 - x
      if (flipV) y = 1 - y
      // Undo any zoom effect currently applied to the picture
      const b = stateRef.current.base
      const fx = fxRect.current
      if (fx.w < b.w - 1e-6) {
        x = fx.x + fx.w / 2 + (x - b.x - b.w / 2) * (fx.w / b.w)
        y = fx.y + fx.h / 2 + (y - b.y - b.h / 2) * (fx.h / b.h)
      }
      return { x, y, inside: x >= 0 && x <= 1 && y >= 0 && y <= 1 }
    },
    [pan, zoom, rotate, flipH, flipV],
  )

  const toNormRef = useRef(toNorm)
  toNormRef.current = toNorm

  const pickPixel = useCallback(
    (n) => {
      const src = (glReady && canvasRef.current) || videoRef.current
      if (!src || !n?.inside) return null
      try {
        return readPixel(src, n.x, n.y)
      } catch {
        return null
      }
    },
    [glReady],
  )

  // Pointer handling: tools, pan, pinch-zoom and touch gestures
  const pointers = useRef(new Map())
  const gesture = useRef(null)
  const lastTap = useRef(0)
  const longPress = useRef(0)

  function onPointerDown(e) {
    stageRef.current.setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const n = toNorm(e.clientX, e.clientY)
    if (pointers.current.size === 2) {
      clearTimeout(longPress.current)
      const [a, b] = [...pointers.current.values()]
      gesture.current = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), zoom, pan: { ...pan }, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
      setDraft(null)
      setMarquee(null)
      return
    }
    if (tool === 'zoombox' && e.button !== 1) {
      const r = stageRef.current.getBoundingClientRect()
      const at = { x: e.clientX - r.left, y: e.clientY - r.top }
      gesture.current = { type: 'zoombox', start: at }
      setMarquee({ ...at, w: 0, h: 0 })
      return
    }
    if (tool === 'zoomfx' && n && e.button !== 1) {
      gesture.current = { type: 'zoomfx', start: n }
      setDraft({ x: n.x, y: n.y, w: 0, h: 0 })
      return
    }
    if (tool === 'roi' && n) {
      gesture.current = { type: 'roi', start: n }
      setDraft({ x: n.x, y: n.y, w: 0, h: 0 })
      return
    }
    if ((tool === 'measure' || tool === 'calibrate') && n) {
      gesture.current = { type: 'measure', start: n }
      setDraft({ x1: n.x, y1: n.y, x2: n.x, y2: n.y })
      return
    }
    if (tool === 'inspect' || tool === 'wb') {
      const px = pickPixel(n)
      if (px) onPick?.(tool, px, n)
      if (tool === 'wb') setTool('none')
      return
    }
    if (zoom > 1 || (e.pointerType === 'mouse' && e.button === 1)) {
      gesture.current = { type: 'pan', x: e.clientX, y: e.clientY, pan: { ...pan } }
      return
    }
    if (e.pointerType === 'touch') {
      const now = Date.now()
      const r = stageRef.current.getBoundingClientRect()
      if (now - lastTap.current < 300) {
        onGesture?.(e.clientX - r.left < r.width / 2 ? 'seek-back' : 'seek-forward')
        lastTap.current = 0
      } else lastTap.current = now
      gesture.current = { type: 'swipe', x: e.clientX, y: e.clientY, moved: false }
      longPress.current = setTimeout(() => {
        if (gesture.current?.type === 'swipe' && !gesture.current.moved) {
          onGesture?.('capture')
          gesture.current = null
        }
      }, 550)
    }
  }

  function onPointerMove(e) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (tool === 'inspect' && !g) {
      const n = toNorm(e.clientX, e.clientY)
      const px = pickPixel(n)
      setReadout(px ? { px, x: e.clientX, y: e.clientY, n } : null)
    }
    if (!g) return
    if (g.type === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const nz = clamp((g.zoom * d) / (g.dist || 1), 1, 16)
      const r = stageRef.current.getBoundingClientRect()
      // Keep the content under the fingers' midpoint in place
      const from = { x: g.mid.x - r.left - r.width / 2, y: g.mid.y - r.top - r.height / 2 }
      const to = { x: mid.x - r.left - r.width / 2, y: mid.y - r.top - r.height / 2 }
      setZoom(nz)
      setPan(clampPan({ x: to.x - ((from.x - g.pan.x) * nz) / g.zoom, y: to.y - ((from.y - g.pan.y) * nz) / g.zoom }, nz))
    } else if (g.type === 'pan') {
      setPan(clampPan({ x: g.pan.x + e.clientX - g.x, y: g.pan.y + e.clientY - g.y }, zoom))
    } else if (g.type === 'zoombox') {
      const r = stageRef.current.getBoundingClientRect()
      const x = clamp(e.clientX - r.left, 0, r.width)
      const y = clamp(e.clientY - r.top, 0, r.height)
      g.box = { x: Math.min(x, g.start.x), y: Math.min(y, g.start.y), w: Math.abs(x - g.start.x), h: Math.abs(y - g.start.y) }
      setMarquee(g.box)
    } else if (g.type === 'roi' || g.type === 'zoomfx') {
      const n = toNorm(e.clientX, e.clientY)
      if (!n) return
      const x = clamp(Math.min(n.x, g.start.x), 0, 1),
        y = clamp(Math.min(n.y, g.start.y), 0, 1)
      g.box = { x, y, w: clamp(Math.max(n.x, g.start.x), 0, 1) - x, h: clamp(Math.max(n.y, g.start.y), 0, 1) - y }
      setDraft(g.box)
    } else if (g.type === 'measure') {
      const n = toNorm(e.clientX, e.clientY)
      if (n) setDraft({ x1: g.start.x, y1: g.start.y, x2: clamp(n.x, 0, 1), y2: clamp(n.y, 0, 1) })
    } else if (g.type === 'swipe') {
      const dx = e.clientX - g.x
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.clientY - g.y)) {
        g.moved = true
        clearTimeout(longPress.current)
        onGesture?.('scrub', dx / (stageRef.current.clientWidth || 1))
        g.x = e.clientX
      }
    }
  }

  function onPointerUp(e) {
    pointers.current.delete(e.pointerId)
    clearTimeout(longPress.current)
    const g = gesture.current
    gesture.current = null
    if (!g) return
    if (g.type === 'roi' && draft && draft.w > 0.01 && draft.h > 0.01) {
      setRoi(draft)
      setTool('none')
    }
    if (g.type === 'measure' && draft) {
      setMeasure?.(tool, draft)
    }
    if (g.type === 'zoombox') {
      const st = stageRef.current
      const box = g.box
      if (box && box.w > 12 && box.h > 12) {
        // Fit the dragged box to the stage
        const nz = clamp(zoom * Math.min(st.clientWidth / box.w, st.clientHeight / box.h), 1, 16)
        const cx = box.x + box.w / 2 - st.clientWidth / 2
        const cy = box.y + box.h / 2 - st.clientHeight / 2
        setZoom(nz)
        setPan(clampPan({ x: ((pan.x - cx) * nz) / zoom, y: ((pan.y - cy) * nz) / zoom }, nz))
      } else zoomTo(zoom * 2, g.start.x - st.clientWidth / 2, g.start.y - st.clientHeight / 2)
      setTool('none')
      setMarquee(null)
    }
    if (g.type === 'zoomfx' && e.type !== 'pointercancel') onZoomPick?.(zoomFromBox(g.box || { ...g.start, w: 0, h: 0 }, base))
    setDraft(null)
  }

  function onWheel(e) {
    // Plain scrolling moves the page until the view is zoomed (or fullscreen).
    if (!source || !(e.ctrlKey || e.metaKey || e.altKey || zoom > 1 || document.fullscreenElement)) return
    e.preventDefault()
    const r = stageRef.current.getBoundingClientRect()
    zoomTo(zoom * Math.exp(-e.deltaY * 0.0025), e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2))
  }

  useEffect(() => {
    const st = stageRef.current
    if (!st) return
    st.addEventListener('wheel', onWheel, { passive: false })
    return () => st.removeEventListener('wheel', onWheel)
  })

  const swap = rotate % 180 !== 0
  const transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotate}deg) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`
  const fallbackCss = !glReady ? toCssFilter(filters) : 'none'
  const aiming = tool === 'zoomfx'
  const shownRoi = !aiming && draft && 'w' in draft ? draft : roi
  const aimBox = aiming ? (draft && draft.w > 0 ? draft : zoomEdit ? zoomTarget(zoomEdit, base) : null) : null
  const shownMeasure = draft && 'x1' in draft ? draft : null
  const cursor = ['roi', 'measure', 'calibrate', 'zoombox', 'zoomfx'].includes(tool)
    ? 'crosshair'
    : tool === 'inspect' || tool === 'wb'
      ? 'copy'
      : zoom > 1
        ? 'grab'
        : 'default'

  return (
    <div
      ref={stageRef}
      className={`stage ${source ? '' : 'empty'}`}
      style={{ aspectRatio: swap ? 1 / aspect : aspect, cursor, touchAction: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setReadout(null)}
      onDoubleClick={() => {
        // In fullscreen a double-click plays and pauses, so leave the view alone there.
        if (zoom !== 1 && tool === 'none' && !document.fullscreenElement) resetView()
      }}
    >
      <div ref={frameRef} className="frame" style={{ width: frameSize.w || '100%', height: frameSize.h || '100%', transform }}>
        <div ref={fxRef} className="fx">
          <video
            ref={videoRef}
            playsInline
            preload="auto"
            style={{ filter: fallbackCss, opacity: glReady ? 0.001 : 1 }}
            onError={() => {
              onVideoError?.(videoRef.current?.error)
              reportDecodeFailure()
            }}
            onPlay={() => onVideoEvent?.('play')}
            onPause={() => onVideoEvent?.('pause')}
            onLoadedMetadata={() => {
              // Chrome without the HEVC codec reads the duration and audio but has no picture
              // (videoWidth 0) and never fires an error. Treat that as a decode failure too.
              if (videoRef.current?.videoWidth) setDecodeError(null)
              else if (source?.kind === 'file' && !source.stream) {
                clearTimeout(noPictureTimer.current)
                noPictureTimer.current = setTimeout(() => {
                  if (videoRef.current && !videoRef.current.videoWidth) reportDecodeFailure()
                }, 1200)
              }
              onVideoEvent?.('loadedmetadata')
            }}
            onRateChange={() => onVideoEvent?.('ratechange')}
            onVolumeChange={() => onVideoEvent?.('volumechange')}
            onEnded={() => onVideoEvent?.('ended')}
            onDurationChange={() => onVideoEvent?.('durationchange')}
          />
          {glOk && <canvas ref={canvasRef} className="glcanvas" aria-hidden="true" style={{ display: glReady ? 'block' : 'none' }} />}
          {onionUrl && <img className="onion" src={onionUrl} alt="" style={{ opacity: onionOpacity }} />}
        </div>
        <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {overlays.thirds &&
            [33.333, 66.666].map((p) => (
              <g key={p}>
                <line x1={p} y1="0" x2={p} y2="100" />
                <line x1="0" y1={p} x2="100" y2={p} />
              </g>
            ))}
          {overlays.grid > 0 &&
            Array.from({ length: overlays.grid - 1 }, (_, i) => ((i + 1) * 100) / overlays.grid).map((p) => (
              <g key={'g' + p} className="thin">
                <line x1={p} y1="0" x2={p} y2="100" />
                <line x1="0" y1={p} x2="100" y2={p} />
              </g>
            ))}
          {overlays.crosshair && (
            <g>
              <line x1="48" y1="50" x2="52" y2="50" />
              <line x1="50" y1="47" x2="50" y2="53" />
            </g>
          )}
          {overlays.safe && (
            <g className="safe">
              <rect x="5" y="5" width="90" height="90" />
              <rect x="10" y="10" width="80" height="80" />
            </g>
          )}
          {shownRoi && shownRoi.w > 0 && (
            <g className="roi">
              <path
                d={`M0 0H100V100H0Z M${shownRoi.x * 100} ${shownRoi.y * 100}V${(shownRoi.y + shownRoi.h) * 100}H${(shownRoi.x + shownRoi.w) * 100}V${shownRoi.y * 100}Z`}
                fillRule="evenodd"
              />
              <rect x={shownRoi.x * 100} y={shownRoi.y * 100} width={shownRoi.w * 100} height={shownRoi.h * 100} />
            </g>
          )}
          {aimBox && <rect className="zoom-aim" x={aimBox.x * 100} y={aimBox.y * 100} width={aimBox.w * 100} height={aimBox.h * 100} />}
        </svg>
        <svg ref={measureRef} className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[...(measure?.lines || []), ...(shownMeasure ? [shownMeasure] : [])].map((l, i) => (
            <line key={'m' + i} className={`measure ${l.ref ? 'ref' : ''}`} x1={l.x1 * 100} y1={l.y1 * 100} x2={l.x2 * 100} y2={l.y2 * 100} />
          ))}
        </svg>
        {(titles || []).map((tt) => (
          <div
            key={tt.id}
            className={`title-overlay ts-${tt.style}`}
            style={{
              top: `${{ top: 10, center: 50, lower: 78, bottom: 90 }[tt.position] ?? 90}%`,
              fontSize: (frameSize.h || 360) * (tt.size / 100),
              color: tt.color,
            }}
          >
            <span>{tt.text}</span>
          </div>
        ))}
        {cue && (
          <div className="cue" style={{ transform: `rotate(${-rotate}deg)` }}>
            {cue}
          </div>
        )}
      </div>
      {decodeError && source && (
        <div className="decode-error" role="alert">
          {(() => {
            const e = explainDecodeFailure(decodeError.codecs || [], source.name)
            return (
              <>
                <strong>{e.title}</strong>
                <p>{e.body}</p>
                <ul>
                  {e.steps.map((st) => (
                    <li key={st}>{st}</li>
                  ))}
                </ul>
                {decodeError.codecs === null && <small>Checking the file…</small>}
              </>
            )
          })()}
        </div>
      )}
      {flash && <div className="flash" />}
      {readout && (
        <div
          className="readout"
          style={{ left: readout.x - stageRef.current.getBoundingClientRect().left + 14, top: readout.y - stageRef.current.getBoundingClientRect().top + 14 }}
        >
          <span className="sw" style={{ background: rgbToHex(...readout.px) }} />
          {rgbToHex(...readout.px)} · {readout.px.join(', ')}
        </div>
      )}
      {marquee && <div className="zoom-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
      {source && !decodeError && (
        <div
          className="view-zoom"
          role="group"
          aria-label="View zoom"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={tool === 'zoombox' ? 'on' : ''}
            aria-pressed={tool === 'zoombox'}
            aria-label="Zoom to an area"
            title="Zoom to an area: drag a box on the video (Z)"
            onClick={() => setTool(tool === 'zoombox' ? 'none' : 'zoombox')}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5 14 14M5 7h4M7 5v4" />
            </svg>
          </button>
          <button type="button" aria-label="Zoom out" title="Zoom out (-)" disabled={zoom <= 1} onClick={() => zoomTo(zoom / 1.5)}>
            −
          </button>
          <button type="button" className="level" aria-label="Reset zoom" title="Reset zoom (0)" disabled={zoom === 1} onClick={resetView}>
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" aria-label="Zoom in" title="Zoom in (+)" disabled={zoom >= 16} onClick={() => zoomTo(zoom * 1.5)}>
            ＋
          </button>
        </div>
      )}
    </div>
  )
})

export default Player
