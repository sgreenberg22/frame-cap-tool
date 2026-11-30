# FrameCapture

[![CI and Deploy](https://github.com/sgreenberg22/frame-cap-tool/actions/workflows/deploy.yml/badge.svg)](https://github.com/sgreenberg22/frame-cap-tool/actions/workflows/deploy.yml)
![Runs locally](https://img.shields.io/badge/processing-100%25%20in%20browser-ff8a3d)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

A video editor, frame grabber, photo editor, upscaler and GIF maker that runs entirely in your browser. The studio is built around one workflow:

1. **Video**: cut, grade and export your video, and capture frames from it.
2. **Frames**: enhance, upscale and edit the stills.
3. **Animate**: turn frames or a stretch of video into a GIF, APNG, looping video or sprite sheet.

**Nothing is uploaded.** There is no server-side processing, no accounts and no analytics. Even the AI upscaler runs on your device. Frames are kept in your browser (IndexedDB) until you delete them.

Live: https://frame-cap-tool.pages.dev

## Features

**Video editing**

- Split at the playhead (C), trim to or cut out an in/out range, reorder clips, per-clip speed (0.1×–8×) and volume
- Zoom effects: timed push-ins aimed by dragging a box on the video, with easing, applied to the preview, captures, GIFs and video export
- Titles and captions with timing, position and style; fade in/out for picture and sound
- "Play the edit" preview that skips removed parts and follows clip order and speed
- Frame-accurate export with WebCodecs: MP4 (H.264 + AAC) or WebM (VP9 + Opus), source size, 2× upscale or up to 4K, with color, crop, rotation, titles and audio baked in

**Photo editor and animation studio**

- Photo page (`/photo`): open any picture without a video, including iPhone HEIC; select a Live Photo's still and `.MOV` together to keep the motion clip
- Editor: perspective correction, auto-straighten, healing brush, local adjustments with brush / gradient / colour masks, colour mixer, three-way grading wheels, lens fixes (fringes, vignetting, distortion), before/after split view
- Animation studio (`/animate`): draw frames or import photos, GIFs, captured frames and video clips; onion skin, per-frame timing, GIF and APNG export

**Enhance and upscale**

- One-click auto enhance, auto tone, auto white balance, denoise, sharpen, clarity, dehaze, low-light boost, vibrance, deinterlace
- Smart upscale 2×/4× (Lanczos-3 + contrast-adaptive sharpening) and AI upscale 2×/4× (ESRGAN via TensorFlow.js, self-hosted model, lazy-loaded)
- Apply to many frames at once, automatically on every capture, or step by step in the editor with undo
- "Clean still" stacks neighboring video frames into a low-noise still; "Auto-pick the best N frames" finds sharp, varied frames for you

**Video playback and analysis**

- Open files (picker, drag and drop, paste), URLs (CORS permitting), your camera or a screen share, and several videos at once in tabs
- Frame-accurate stepping, HH:MM:SS:FF timecodes, jump-to (`1:23.5`, `f120`, timecodes), speed 0.05×–16× with pitch control
- Timeline with hover thumbnails, clips, in/out range, A-B loop, named markers, captured-frame ticks and an audio waveform
- Zoom/pan while playing or paused (on-video buttons, drag a box, Ctrl/⌘ + scroll, pinch), rotate/flip, crop region, black-bar trimming, fullscreen and picture-in-picture
- Guides (thirds, grid, crosshair, safe areas), onion skin, pixel inspector, calibrated measuring, histogram and waveform scopes
- Subtitles (.vtt/.srt) and a synced side-by-side compare video

**Color (WebGL2, with a CPU fallback)**

- Exposure, brightness, contrast, highlights/shadows, gamma, saturation, vibrance, hue, temperature/tint, levels, tone curve, 3D LUTs (.cube)
- Blur, sharpen, grayscale, sepia, invert, vignette, grain, opacity, chroma key
- Presets plus your own, before/after split, hold-to-compare, auto-enhance, click-to-white-balance, copy/paste settings
- Analysis views: false color, zebras, edge detect, threshold, motion, color-blindness simulations

**Capture**

- PNG/JPEG/WebP at native, display or custom scale; timestamp burn-in, watermark, naming templates
- Burst (hold S), batch by interval, frame count, even spread, in/out range, scene change, or sharpest frame; duplicate skipping
- Contact sheets and audio-triggered capture

**Photo editor**

- Layers panel with show/hide, lock, reorder, opacity and 13 blend modes; flatten when done
- Clone stamp, magic eraser (click a background to make it transparent), fill bucket, eyedropper, region copy/paste
- Pen, highlighter (pressure and smoothing), eraser, line, arrow, rectangle, ellipse, polygon, text, numbered steps, stickers
- Pixelate/blur redaction and spotlight
- Full non-destructive adjustments: exposure, contrast, highlights/shadows, levels, tone curve, temperature/tint, vibrance, vignette, grain, blur, sharpness
- Crop with aspect presets, rotate, flip, straighten, resize, padding, border/rounded corners/shadow
- Undo/redo with history, autosaved drafts, batch-apply to other frames, revert to original

**Gallery and export**

- Multi-select, reorder by drag, favorites, captions, tags, search, lightbox, compare, ZIP download, share, metadata CSV/JSON, project import/export, print
- GIF in a Web Worker: shared or per-frame palettes, dithering, changed-pixel optimization, transparency, target file size
- Reverse, ping-pong, speed, crossfades, captions, per-frame delays, trimming, aspect presets
- APNG, WebM/MP4 (MediaRecorder) and sprite sheets

**App**

- Installable PWA that works offline, light/dark/high-contrast themes, English and Spanish UI, keyboard shortcuts (press `?`), mobile layout with gestures

## Keyboard shortcuts

| Key                | Action                                     |
| ------------------ | ------------------------------------------ |
| Space / K          | Play / pause                               |
| ← → or , .         | Previous / next frame (Shift: ±5 s)        |
| J / L, [ / ]       | Slower / faster                            |
| S (hold for burst) | Capture frame                              |
| B                  | Batch capture                              |
| I / O / X / A      | In / out / clear / A-B loop                |
| M, N / P           | Add marker, next / previous marker         |
| H (hold)           | Show the original frame                    |
| G, 0, F, U         | Thirds guide, reset zoom, fullscreen, mute |
| ?                  | All shortcuts                              |

## Local development

```bash
nvm use            # Node 22 (see .nvmrc)
npm ci
npm run dev        # http://localhost:5173
npm test           # unit + component tests (Vitest)
npm run lint
npm run build && npm run e2e   # Playwright smoke test against vite preview
```

Commits run ESLint and Prettier on staged files (husky + lint-staged).

## Deploy

Hosting is Cloudflare Pages, connected to this repo. Every push to `main` is built and deployed by Cloudflare; GitHub Actions (`.github/workflows/ci.yml`) runs lint, tests, build, bundle-size check and a Playwright smoke test.

- Cloudflare Pages settings: build command `npm run build`, output directory `dist`, Node version from `.nvmrc`.
- `public/_headers` sets the strict CSP, security headers and caching (immutable hashed assets, cached AI model files, always-revalidated service worker). Cloudflare serves `index.html` for unknown paths, so deep links like `/studio` work on refresh.
- Each deployment also has its own `<hash>.frame-cap-tool.pages.dev` preview URL; that URL is a snapshot of one commit, not the live site.
- The `Dockerfile` and `deploy/nginx.conf` remain for anyone who wants to self-host the static build with nginx.

## Browser support

Current Chrome, Edge, Firefox and Safari 16.4+. Video export needs WebCodecs (all current browsers); AI upscaling needs WebGL. Optional features degrade gracefully: without WebGL2 filters fall back to CSS/CPU, without `requestVideoFrameCallback` stepping is approximate, and without `ImageDecoder` animated images import as one frame. The Help page shows what your browser supports.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Security](SECURITY.md)
- [Improvement report](docs/IMPROVEMENTS.md)
