// The Naim liquid bar: the engine behind the bottom bar in Salmin's apps. No framework, no dependency.
//
//   const stop = liquidBar(nav)      // nav: the element with class "lbar" (markup in README.md)
//
// At rest the bar is plain CSS and this file does nothing. Under a finger, or when the current tab changes, it moves
// the pill, lifts it into a drop of glass that bends what is under it, and puts everything back when it lands.
// The look is James's Duka bar; the motion is his liquid glass skill's (liquid-bar-motion.ts); the bending is the
// Naim design system's lens (Glass), with the drop's magnification added.
import { createTabBarMotion, TAB_BAR, type TabBarSize } from './liquid-bar-motion'

export type LiquidBarOptions = {
  /** A media query: the bar is alive only while it matches (an app whose bar becomes a side rail on a laptop). */
  when?: string
  /** Whether the glass bends what is behind it. `auto` (default): in Chromium, on a phone with the memory for it. */
  bend?: 'auto' | boolean
}

/** The drop's room round its tab, and the glass's edge (px). */
const REST = { w: 56, h: 32 }
const DROP_H = 56
const RIM = { bar: 15, drop: 9 }
/** How far the edge pushes what is behind it, and how much the drop magnifies. */
const PUSH = { bar: 24, drop: 11 }
const ZOOM = 0.12
/** The bending strip along the top of the bar (px); as high as in liquid-bar.css. */
const EDGE_H = 30

/* ---- the lens: how far each point of the glass pushes what is behind it, worked out from the shape with Snell's law. */
const EDGE = Array.from({ length: 129 }, (_, i) => {
  const u = 1 - Math.max(i / 128, 0.004)
  const y = Math.pow(1 - u ** 4, 0.25)
  const a = Math.atan(((u ** 3) / Math.pow(1 - u ** 4, 0.75)) * 0.9)
  return (y * 0.9 + 0.55) * Math.tan(a - Math.asin(Math.sin(a) / 1.5))
})
const EDGE_MAX = Math.max(...EDGE)

/** The map an SVG filter reads: red pushes sideways, green up and down. `open`: the shape has no lower edge. */
function lensMap(w: number, h: number, r: number, bezel: number, zoom: number, push: number, open: boolean): string {
  const c = document.createElement('canvas')
  const W = (c.width = Math.max(2, Math.round(w / 2)))
  const H = (c.height = Math.max(2, Math.round(h / 2)))
  const x = c.getContext('2d', { willReadFrequently: true }) // drawn in memory: a canvas on the GPU costs a phone 100 ms to read back
  if (!x) return ''
  const im = x.createImageData(W, H)
  const tall = open ? h * 2 : h
  const hw = w / 2
  const hh = tall / 2
  const rr = Math.min(r, hw, hh)
  for (let j = 0, o = 0; j < H; j++) {
    for (let i = 0; i < W; i++, o += 4) {
      const px = ((i + 0.5) * w) / W - hw
      const py = ((j + 0.5) * h) / H - hh
      const qx = rr ? Math.abs(px) - (hw - rr) : -1e4 // (square corners: the bar runs off both sides of the phone)
      const qy = Math.abs(py) - (hh - rr)
      let d: number
      let nx = 0
      let ny = 0
      if (qx > 0 && qy > 0) {
        const l = Math.hypot(qx, qy) || 1
        d = rr - l
        nx = (-qx / l) * Math.sign(px)
        ny = (-qy / l) * Math.sign(py)
      } else if (qx > qy) {
        d = hw - Math.abs(px)
        nx = -Math.sign(px)
      } else {
        d = hh - Math.abs(py)
        ny = -Math.sign(py)
      }
      const m = d < bezel ? EDGE[Math.round(Math.max(0, d / bezel) * 128)]! / EDGE_MAX : 0
      im.data[o] = 128 + Math.max(-1, Math.min(1, nx * m - (px * zoom) / push)) * 127
      im.data[o + 1] = 128 + Math.max(-1, Math.min(1, ny * m - (py * zoom) / push)) * 127
      im.data[o + 3] = 255
    }
  }
  x.putImageData(im, 0, 0)
  return c.toDataURL()
}

const NS = 'http://www.w3.org/2000/svg'
const el = (name: string, attrs: Record<string, string | number>, ...kids: SVGElement[]) => {
  const n = document.createElementNS(NS, name)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
  n.append(...kids)
  return n
}

/** The filter of one piece of glass. The drop is clear and parts the colours at its rim, as thick glass does. The bar's
    is only its upper edge (EDGE_H): the frost below it is the stylesheet's own blur, which a phone draws much faster and
    which stays where a browser does not draw this filter. */
function lensFilter(id: string, map: string, w: number, h: number, push: number, clear: boolean) {
  const bend = (k: number, from: string, out: string) =>
    el('feDisplacementMap', { in: from, in2: 'm', scale: push * 2 * (1 + k * 0.035), xChannelSelector: 'R', yChannelSelector: 'G', result: out })
  const only = (from: string, row: string, out: string) => el('feColorMatrix', { in: from, type: 'matrix', values: row, result: out })
  const kids: SVGElement[] = [el('feImage', { href: map, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'm' })]
  if (clear) {
    kids.push(
      bend(-1, 'SourceGraphic', 'r'), only('r', '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', 'R'),
      bend(0, 'SourceGraphic', 'g'), only('g', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', 'G'),
      bend(1, 'SourceGraphic', 'b'), only('b', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0', 'B'),
      el('feBlend', { in: 'R', in2: 'G', mode: 'screen', result: 'RG' }),
      el('feBlend', { in: 'RG', in2: 'B', mode: 'screen' }),
    )
  } else kids.push(el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 0.8, result: 'c' }), bend(0, 'c', 'o'))
  return el('filter', { id, x: 0, y: 0, width: 1, height: 1, primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, ...kids)
}

/** Chromium alone can bend what is behind an element; Safari and Firefox keep the frost and the lit rim. */
function canBend(): boolean {
  const ua = navigator.userAgent
  if (!/Chrome\//.test(ua) || /CriOS|FxiOS|EdgiOS/.test(ua) || !CSS.supports('backdrop-filter', 'url(#a) blur(1px)')) return false
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return memory === undefined || memory >= 3
}

const isCurrent = (n: Element) => {
  const v = n.getAttribute('aria-current')
  return v !== null && v !== 'false'
}
const isField = (n: Element | null) =>
  n instanceof HTMLElement && (n.isContentEditable || n.matches('textarea, select') || (n instanceof HTMLInputElement && !/^(button|checkbox|radio|range|submit|reset|file|color|image)$/.test(n.type)))

const running = new WeakMap<HTMLElement, () => void>()

/** Bring a bar to life. Called again on the same element it changes nothing and gives the same way out. */
export function liquidBar(nav: HTMLElement, { when, bend = 'auto' }: LiquidBarOptions = {}): () => void {
  const already = running.get(nav)
  if (already) return already
  const root = document.documentElement
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const solid = matchMedia('(prefers-reduced-transparency: reduce)')
  const media = when ? matchMedia(when) : null

  const part = (name: string) => nav.querySelector<HTMLElement>('.lbar-' + name)
  const items = () => [...nav.querySelectorAll<HTMLElement>('.lbar-item')]
  const chosen = () => items().findIndex(isCurrent)

  /* ---- the glass */
  let bends = bend === 'auto' ? canBend() : bend
  /** Seconds a frame took with the bend, once a slow move has put it to the test, and whether that test is over. */
  let pace = 0
  let settled = false
  const defs = el('svg', { width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false', style: 'position:absolute;width:0;height:0;pointer-events:none' })
  let drawn = ''
  const drop = { w: 0, h: DROP_H + TAB_BAR.lift }
  const glaze = () => {
    const glass = part('glass')
    const list = items()
    if (!bends || solid.matches || !glass || !list.length || !glass.offsetWidth) {
      root.removeAttribute('data-lbar')
      drawn = ''
      return
    }
    const w = glass.offsetWidth
    const r = parseFloat(getComputedStyle(glass).borderTopLeftRadius) || 0
    drop.w = Math.round(slotWidth(list)) + TAB_BAR.lift
    const sig = [w, r, drop.w].join()
    if (sig === drawn) return
    drawn = sig
    defs.textContent = ''
    defs.append(
      lensFilter('lbar-bend', lensMap(w, EDGE_H, r, RIM.bar, 0, PUSH.bar, true), w, EDGE_H, PUSH.bar, false),
      lensFilter('lbar-drop', lensMap(drop.w, drop.h, 999, RIM.drop, ZOOM, PUSH.drop, false), drop.w, drop.h, PUSH.drop, true),
    )
    if (!defs.isConnected) document.body.append(defs)
    root.setAttribute('data-lbar', 'bend')
  }
  /** The frost is there from the start; the bend is worked out when the page has a free moment, so an app opens as fast
      as before. */
  const idle = typeof requestIdleCallback === 'function'
  let soon = 0
  const glazeSoon = () => {
    clearTimeout(soon)
    if (idle) cancelIdleCallback(soon)
    soon = idle ? requestIdleCallback(glaze, { timeout: drawn ? 200 : 1200 }) : window.setTimeout(glaze, drawn ? 0 : 300)
  }

  /* ---- the motion */
  /** On the raised button the pill does not rest: it slides under it and is gone. */
  const raised = (n?: HTMLElement) => !!n?.hasAttribute('data-raised')
  const slotWidth = (list: HTMLElement[]) => {
    const flat = list.find((n) => !raised(n)) ?? list[0]
    return Math.min((flat?.offsetWidth ?? 0) + 4, 96)
  }
  /** Where the pill and the drop sit from the top of the row, and the row's width. */
  let low = 28
  let mid = 38
  let room = 0
  const measure = (): TabBarSize => {
    const row = part('row')
    const list = items()
    const first = list.find((n) => !raised(n))
    const ic = first?.querySelector<HTMLElement>('.lbar-ic')
    if (first && ic) low = first.offsetTop + ic.offsetTop + ic.offsetHeight / 2
    if (row) mid = row.offsetHeight / 2
    room = row?.offsetWidth ?? 0
    const w = list.length ? slotWidth(list) : 0
    // (The motion thinks of a pill 8 px shorter than its bar: that is the drop's height here.)
    return { w: room, h: DROP_H + 8, slots: list.map((n) => ({ x: n.offsetLeft + n.offsetWidth / 2, w, off: n.matches(':disabled, [aria-disabled="true"]') })) }
  }
  let size = measure()
  const motion = createTabBarMotion(size, Math.max(0, chosen()))
  let raf = 0
  let last = 0
  let frames = 0
  let slow = 0
  let quiet = 0
  let lit = -1
  let waiting = 0

  const light = (i: number) => {
    if (i === lit && (i < 0 || items()[i]?.hasAttribute('data-lit'))) return // (an app that redraws its page takes the mark off)
    lit = i
    items().forEach((n, k) => n.toggleAttribute('data-lit', k === i))
  }
  /** Where the pill rests is the stylesheet's own sum of these two. */
  const settleAt = (i: number) => {
    nav.style.setProperty('--lb-i', String(Math.max(0, i)))
    nav.style.setProperty('--lb-n', String(Math.max(1, items().length)))
    nav.toggleAttribute('data-none', i < 0 || raised(items()[i]))
  }
  const still = () => {
    cancelAnimationFrame(raf)
    raf = 0
    for (const name of ['pill', 'drop']) part(name)?.removeAttribute('style')
    nav.removeAttribute('data-moving')
    nav.style.removeProperty('--lb-at')
    if (!waiting) light(-1)
    // Under 30 frames a second while it moved: the next move goes without the bend. Only where that is clearly quicker does
    // the bend stay away; where the whole screen is slow it is not to blame, and it comes back for good.
    if (bend === 'auto' && frames > 9 && !settled) {
      const took = slow / frames
      if (pace) {
        settled = true
        bends = took > pace * 0.8
        glaze()
      } else if (bends && took > 0.034) {
        pace = took
        bends = false
        glaze()
      }
    }
    frames = slow = 0
  }
  const draw = (now: number) => {
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000))
    last = now
    frames++
    slow += dt
    // Never more than a 60th of a second at once: a long frame before a short one reads as a jolt, and on a slow phone the
    // drop would answer its own jolts and never come to rest.
    let f = motion.step(Math.min(dt, 1 / 60))
    for (let more = dt - 1 / 60; more > 1e-4; more -= 1 / 60) f = motion.step(Math.min(more, 1 / 60))
    const pill = part('pill')
    const lens = part('drop')
    // The motion's last springs settle long after the eye sees anything move: three still frames are enough.
    const goal = size.slots[motion.selected]?.x ?? f.lens.x
    quiet = !motion.held && f.up < 0.004 && f.size < 0.004 && Math.abs(f.lens.x - goal) < 0.25 ? quiet + 1 : 0
    if (!f.moving || quiet > 2 || !pill) {
      still()
      return
    }
    raf = requestAnimationFrame(draw)
    const up = f.size
    const cy = low + (mid - low) * up
    const w = REST.w + (f.lens.w - REST.w) * up
    const h = REST.h + ((DROP_H + f.lens.grow) * f.lens.sy - REST.h) * up
    // Lifted over the first or the last tab, it keeps inside the bar.
    const x = Math.max(w / 2 + 2, Math.min(room - w / 2 - 2, f.lens.x))
    pill.style.cssText = `left:0;top:0;width:${w.toFixed(2)}px;height:${h.toFixed(2)}px;transform:translate3d(${(x - w / 2).toFixed(2)}px,${(cy - h / 2).toFixed(2)}px,0);opacity:${(1 - f.up).toFixed(3)}`
    if (lens) {
      const W = drop.w || Math.round(f.lens.w)
      lens.style.cssText = `width:${W}px;height:${drop.h}px;opacity:${Math.min(1, f.up / 0.3).toFixed(3)};transform:translate3d(${(x - W / 2).toFixed(2)}px,${(cy - drop.h / 2).toFixed(2)}px,0) scale(${(w / W).toFixed(4)},${(h / drop.h).toFixed(4)})`
    }
    nav.setAttribute('data-moving', '')
    nav.style.setProperty('--lb-at', `${f.lens.x.toFixed(1)}px`)
    const far = size.slots.map((s) => Math.abs(s.x - f.lens.x))
    const near = far.indexOf(Math.min(...far))
    if (motion.held && lit >= 0 && near !== lit) navigator.vibrate?.(6)
    light(near)
  }
  const run = () => {
    if (raf) return
    last = performance.now()
    frames = slow = quiet = 0
    raf = requestAnimationFrame(draw)
  }
  const asleep = () => calm.matches || (media && !media.matches) || !nav.offsetWidth || getComputedStyle(nav).visibility === 'hidden'
  /** Before a move that starts from rest: the bar may have changed since. */
  const wake = () => {
    if (raf) return
    size = measure()
    motion.layout(size)
    motion.rest(motion.selected)
  }

  /** The app changed the current tab: the pill goes there, unless a finger already took it there. */
  const sync = () => {
    const i = chosen()
    clearTimeout(waiting)
    waiting = 0
    settleAt(i) // (a page without a tab of its own: no pill)
    if (i < 0) {
      if (!raf) light(-1)
      return
    }
    if (motion.held || i === motion.selected) {
      if (!raf) light(-1)
      return
    }
    if (asleep()) {
      motion.rest(i)
      if (raf) still()
      return
    }
    wake()
    motion.select(i)
    run()
  }

  /* ---- the finger */
  let finger = -1
  let left = 0
  let from = 0
  let dragged = false
  let droppedAt = -Infinity
  const at = (e: PointerEvent) => ({ x: e.clientX - left, y: size.h / 2 })
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== finger) return
    if (Math.abs(e.clientX - from) > 5) dragged = true
    if (dragged) motion.move(at(e))
    run()
  }
  const letGo = () => {
    finger = -1
    removeEventListener('pointermove', onMove)
    removeEventListener('pointerup', onUp)
    removeEventListener('pointercancel', onUp)
  }
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== finger) return
    letGo()
    const chose = e.type === 'pointerup'
    const before = motion.selected
    const i = motion.release(chose)
    run()
    if (!chose) return
    if (i !== before || i !== chosen()) {
      // An app may take a moment to open the page. If it never does, the pill goes back to where the app is.
      settleAt(i)
      clearTimeout(waiting)
      waiting = window.setTimeout(sync, 8000)
    }
    if (!dragged) return // a tap: the browser's own click tells the app
    droppedAt = performance.now()
    if (i !== chosen()) items()[i]?.click()
  }
  const onDown = (e: PointerEvent) => {
    const row = part('row')
    if (e.button !== 0 || finger !== -1 || !row || asleep()) return
    const on = e.target instanceof Element ? e.target.closest<HTMLElement>('.lbar-item') : null
    if (!on || raised(on)) return
    wake()
    left = row.getBoundingClientRect().left
    from = e.clientX
    dragged = false
    if (!motion.press(at(e))) return
    finger = e.pointerId
    addEventListener('pointermove', onMove)
    addEventListener('pointerup', onUp)
    addEventListener('pointercancel', onUp)
    run()
  }
  /** The click the browser makes of a drag is not a second choice. */
  const onClick = (e: MouseEvent) => {
    if (!e.isTrusted || e.detail === 0 || performance.now() - droppedAt > 400) return
    e.preventDefault()
    e.stopPropagation()
  }
  const onDragStart = (e: DragEvent) => {
    if (finger !== -1) e.preventDefault()
  }

  /* ---- the keyboard: where it makes the page itself shorter (the Android apps), the bar would ride on top of it, so it
     steps out of the way. In a browser the keyboard covers the bar by itself, and nothing changes. */
  let tall = 0
  let wide = 0
  const onView = () => {
    const h = root.clientHeight
    if (innerWidth !== wide) {
      wide = innerWidth
      tall = 0
    }
    tall = Math.max(tall, h)
    root.toggleAttribute('data-lbar-away', tall - h > 140 && isField(document.activeElement))
  }

  const watch = new MutationObserver(sync)
  watch.observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] })
  const sized = new ResizeObserver(() => {
    glazeSoon()
    if (raf) {
      size = measure()
      motion.layout(size)
    }
  })
  sized.observe(nav)
  const frame = part('frame')
  if (frame) sized.observe(frame)
  nav.addEventListener('pointerdown', onDown)
  nav.addEventListener('click', onClick, { capture: true })
  nav.addEventListener('dragstart', onDragStart)
  addEventListener('resize', onView)
  document.addEventListener('focusin', onView)
  document.addEventListener('focusout', onView)
  solid.addEventListener?.('change', glazeSoon)
  settleAt(chosen())
  onView()
  glazeSoon()

  const stop = () => {
    running.delete(nav)
    letGo()
    clearTimeout(waiting)
    waiting = 0
    still()
    watch.disconnect()
    sized.disconnect()
    nav.removeEventListener('pointerdown', onDown)
    nav.removeEventListener('click', onClick, { capture: true })
    nav.removeEventListener('dragstart', onDragStart)
    removeEventListener('resize', onView)
    document.removeEventListener('focusin', onView)
    document.removeEventListener('focusout', onView)
    solid.removeEventListener?.('change', glazeSoon)
    clearTimeout(soon)
    if (idle) cancelIdleCallback(soon)
    defs.remove()
    root.removeAttribute('data-lbar')
    root.removeAttribute('data-lbar-away')
  }
  running.set(nav, stop)
  return stop
}
