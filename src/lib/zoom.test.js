import { describe, expect, it } from 'vitest'
import { FULL, newZoom, zoomAmount, zoomFromBox, zoomRect, zoomTarget } from './zoom'

const z = { id: 'a', start: 1, end: 3, x: 0.25, y: 0.25, scale: 2, ramp: 0.5 }

describe('zoom effects', () => {
  it('eases in, holds and eases out', () => {
    expect(zoomAmount(z, 0.9)).toBe(0)
    expect(zoomAmount(z, 1.25)).toBeCloseTo(0.5)
    expect(zoomAmount(z, 2)).toBe(1)
    expect(zoomAmount(z, 2.75)).toBeCloseTo(0.5)
    expect(zoomAmount(z, 3.1)).toBe(0)
  })
  it('cuts straight in with no ramp', () => {
    expect(zoomAmount({ ...z, ramp: 0 }, 1)).toBe(1)
  })
  it('keeps the target inside the frame', () => {
    expect(zoomTarget({ ...z, x: 0, y: 1 })).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 })
  })
  it('zooms within a crop region', () => {
    const base = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 }
    const r = zoomTarget({ ...z, x: 0.9, y: 0.9 }, base)
    expect(r.w).toBeCloseTo(0.2)
    expect(r.x + r.w).toBeCloseTo(0.6)
  })
  it('returns the base outside any zoom', () => {
    expect(zoomRect([z], 0)).toEqual(FULL)
    expect(zoomRect(undefined, 0)).toEqual(FULL)
  })
  it('blends overlapping zooms without a jump', () => {
    const next = { ...z, id: 'b', start: 2.5, end: 5, x: 0.75 }
    const a = zoomRect([z, next], 2.499)
    const b = zoomRect([next, z], 2.501)
    expect(Math.abs(a.x - b.x)).toBeLessThan(0.01)
  })
  it('clamps new zooms to the duration', () => {
    const n = newZoom(9.9, 10)
    expect(n.start).toBeCloseTo(9.5)
    expect(n.end).toBe(10)
  })
  it('reads a drag as scale and a click as a move', () => {
    expect(zoomFromBox({ x: 0.5, y: 0.5, w: 0.25, h: 0.2 }).scale).toBe(4)
    expect(zoomFromBox({ x: 0.5, y: 0.5, w: 0, h: 0 })).toEqual({ x: 0.5, y: 0.5 })
  })
})
