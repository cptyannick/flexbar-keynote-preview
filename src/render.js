// Draws the 2170x60 strip into a raw RGBA buffer (pure JS, no native modules).
const { PNG } = require('pngjs')

const WIDTH = 2170
const HEIGHT = 60
const THUMB_H = 54
const GAP = 8
const BUTTON_W = 200 // stopwatch, at the right end
const STRIP_W = WIDTH - BUTTON_W - GAP // what is left for the slides

// 5x7 font, one string of 35 bits per glyph, row by row.
const GLYPHS = {
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110',
  2: '01110100010000100010001000100011111', 3: '11111000100010000010000011000101110',
  4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000',
  8: '01110100011000101110100011000101110', 9: '01110100011000101111000010001001100',
  A: '01110100011000111111100011000110001', C: '01110100011000010000100001000101110',
  D: '11100100101000110001100011001011100', E: '11111100001000011110100001000011111',
  G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '01110001000010000100001000010001110', K: '10001100101010011000101001001010001',
  L: '10000100001000010000100001000011111', N: '10001100011100110101100111000110001',
  O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000',
  R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110',
  T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
  B: '11110100011000111110100011000111110', F: '11111100001000011110100001000010000',
  M: '10001110111010110101100011000110001', V: '10001100011000110001100010101000100',
  W: '10001100011000110101101011010101010', X: '10001100010101000100010101000110001', Y: '10001100011000101010001000010000100',
  ':': '00000001000010000000001000010000000', '.': '00000000000000000000000000010000100',
}

function fill(buf, x, y, w, h, [r, g, b]) {
  const x0 = Math.max(0, Math.round(x)), x1 = Math.min(WIDTH, Math.round(x + w))
  const y0 = Math.max(0, y), y1 = Math.min(HEIGHT, y + h)
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const i = (py * WIDTH + px) * 4
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255
    }
  }
}

const textWidth = (text, scale) => text.length * 6 * scale - scale

function drawText(buf, text, x, y, scale, color) {
  let cx = Math.round(x)
  for (const ch of text) {
    const bits = GLYPHS[ch]
    if (bits) {
      for (let i = 0; i < 35; i++) {
        if (bits[i] === '1') fill(buf, cx + (i % 5) * scale, y + Math.floor(i / 5) * scale, scale, scale, color)
      }
    }
    cx += 6 * scale
  }
}

function blit(buf, image, x, y) {
  const x0 = Math.round(x)
  const from = Math.max(0, -x0)
  const to = Math.min(image.width, WIDTH - x0)
  if (to <= from) return
  for (let row = 0; row < Math.min(image.height, HEIGHT - y); row++) {
    const src = (row * image.width + from) * 4
    const dst = ((row + y) * WIDTH + x0 + from) * 4
    image.data.copy(buf, dst, src, src + (to - from) * 4)
  }
}

/** Positions of each thumbnail in strip coordinates (before scrolling). */
function layout(thumbs) {
  let x = GAP
  const slots = thumbs.map((image) => {
    const slot = { x, width: image ? image.width : 96 }
    x += slot.width + GAP
    return slot
  })
  return { slots, total: x }
}

function drawStopwatch(buf, { text, running }) {
  fill(buf, STRIP_W, 0, WIDTH - STRIP_W, HEIGHT, [0, 0, 0]) // hide slides scrolled underneath
  const x = WIDTH - BUTTON_W
  fill(buf, x, 3, BUTTON_W, THUMB_H, running ? [30, 130, 60] : [60, 60, 60])
  drawText(buf, text, x + (BUTTON_W - textWidth(text, 4)) / 2, 16, 4, running ? [255, 255, 255] : [200, 200, 200])
}

/** view: {stopwatch: {text, running}} plus {message} or {thumbs, slots, scroll, current, playing}; current is 0-based. */
function renderStrip(view, { rotate = false } = {}) {
  const buf = Buffer.alloc(WIDTH * HEIGHT * 4)
  fill(buf, 0, 0, WIDTH, HEIGHT, [0, 0, 0])
  if (view.message) {
    drawText(buf, view.message, (STRIP_W - textWidth(view.message, 3)) / 2, 20, 3, [200, 200, 200])
  } else {
    view.slots.forEach((slot, i) => {
      const x = slot.x - view.scroll
      if (x + slot.width < 0 || x > STRIP_W) return
      const current = i === view.current
      const accent = view.playing ? [255, 59, 48] : [255, 190, 0]
      if (current) fill(buf, x - 3, 0, slot.width + 6, HEIGHT, accent)
      if (view.thumbs[i]) blit(buf, view.thumbs[i], x, 3)
      else fill(buf, x, 3, slot.width, THUMB_H, [60, 60, 60])
      const label = String(i + 1)
      const w = textWidth(label, 2)
      fill(buf, x, 39, w + 6, 18, current ? accent : [0, 0, 0])
      drawText(buf, label, x + 3, 41, 2, current ? [0, 0, 0] : [255, 255, 255])
    })
  }
  drawStopwatch(buf, view.stopwatch)
  if (rotate) {
    const pixels = new Uint32Array(buf.buffer, buf.byteOffset, WIDTH * HEIGHT)
    pixels.reverse()
  }
  return buf
}

function toDataURL(rgba) {
  const png = new PNG({ width: WIDTH, height: HEIGHT })
  png.data = rgba
  return 'data:image/png;base64,' + PNG.sync.write(png, { deflateLevel: 1, filterType: 0 }).toString('base64')
}

const decodePNG = (bytes) => PNG.sync.read(bytes)

module.exports = { WIDTH, STRIP_W, HEIGHT, THUMB_H, layout, renderStrip, toDataURL, decodePNG, textWidth, GLYPHS }
