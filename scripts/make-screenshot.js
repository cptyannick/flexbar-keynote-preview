// Renders docs/preview.png with the plugin's own renderer and made-up slides.
// This is the exact 2170x60 picture sent to the bar, not a photo of the hardware.
const fs = require('node:fs')
const { PNG } = require('pngjs')
const { WIDTH, HEIGHT, layout, renderStrip } = require('../src/render')

const PALETTE = [[38, 70, 130], [180, 70, 60], [40, 120, 90], [120, 80, 150], [200, 150, 40], [60, 60, 70]]

function slide(i) {
  const image = new PNG({ width: 96, height: 54 })
  const [r, g, b] = PALETTE[i % PALETTE.length]
  for (let y = 0; y < 54; y++) {
    for (let x = 0; x < 96; x++) {
      const title = y > 8 && y < 18 && x > 8 && x < 64
      const body = y > 26 && y < 30 + (i % 3) * 6 && x > 8 && x < 88
      const px = title ? [255, 255, 255] : body ? [225, 225, 225] : [r, g, b]
      image.data.set([...px, 255], (y * 96 + x) * 4)
    }
  }
  return image
}

const thumbs = Array.from({ length: 40 }, (_, i) => slide(i))
const { slots } = layout(thumbs)
const rows = [
  { current: 6, playing: false, scroll: 0, stopwatch: { text: '00:00.0', running: false } },
  { current: 6, playing: true, scroll: 0, stopwatch: { text: '12:34.5', running: true } },
]
const gap = 12
const out = new PNG({ width: WIDTH, height: rows.length * HEIGHT + (rows.length - 1) * gap })
out.data.fill(0)
for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255
rows.forEach((row, n) => {
  const strip = renderStrip({ thumbs, slots, ...row })
  strip.copy(out.data, n * (HEIGHT + gap) * WIDTH * 4)
})
fs.mkdirSync('docs', { recursive: true })
fs.writeFileSync('docs/preview.png', PNG.sync.write(out))
