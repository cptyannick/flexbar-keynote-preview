const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const { PNG } = require('pngjs')
const r = require('../src/render')
const { Controller, LONG_PRESS_MS } = require('../src/controller')

const thumb = (shade) => {
  const image = new PNG({ width: 96, height: 54 })
  for (let i = 0; i < image.data.length; i += 4) image.data.set([shade, shade, 120, 255], i)
  return image
}

function setup(count = 60) {
  const calls = { goTo: [], exports: 0, draws: [], clicks: 0 }
  const state = { docId: 'a', playing: false, number: 1, count }
  let time = 1000
  const keynote = {
    getState: async () => ({ ...state }),
    getSlides: async () => Array.from({ length: state.count }, (_, i) => ({ number: i + 1, skipped: i === 3 })),
    goTo: async (n) => { calls.goTo.push(n); state.number = n },
  }
  const controller = new Controller({
    keynote,
    loadThumbs: async () => { calls.exports++; return Array.from({ length: state.count }, (_, i) => thumb(i * 4 % 255)) },
    draw: async (view) => calls.draws.push(view),
    click: () => calls.clicks++,
    now: () => time,
  })
  return { controller, calls, state, wait: (ms) => { time += ms } }
}

const centreOf = (c, i) => c.slots[i].x + c.slots[i].width / 2 - c.scroll

test('every status message has glyphs', () => {
  const source = fs.readFileSync(require.resolve('../src/controller'), 'utf8')
  const messages = source.match(/'[A-Z][A-Z ]{5,}'/g)
  assert.ok(messages.length >= 5)
  for (const ch of messages.join('').replace(/['\s]/g, '')) assert.ok(r.GLYPHS[ch], `missing glyph ${ch}`)
})

test('a tap shows that slide', async () => {
  const { controller: c, calls, wait } = setup()
  await c.poll()
  const x = centreOf(c, 7)
  c.onTouch(x, 'down'); wait(80)
  await c.onTouch(x + 3, 'up')
  await c.onTouch(x + 3, 'end')
  assert.deepStrictEqual(calls.goTo, [9])
  assert.strictEqual(c.current, 7)
})

test('skipped slides are left off, taps still reach the right slide', async () => {
  const { controller: c, calls } = setup()
  await c.poll()
  assert.strictEqual(c.thumbs.length, 59) // slide 4 is skipped
  const x = centreOf(c, 3)
  c.onTouch(x, 'down'); await c.onTouch(x, 'up')
  assert.deepStrictEqual(calls.goTo, [5])
  await c.poll()
  assert.strictEqual(c.current, 3)
})

test('a drag scrolls, flings and never selects', async () => {
  const { controller: c, calls, wait } = setup()
  await c.poll()
  c.onTouch(1500, 'down')
  for (let x = 1400; x >= 900; x -= 100) { wait(20); c.onTouch(x, 'pressing') }
  wait(10); c.onTouch(900, 'up')
  assert.strictEqual(c.scroll, 600)
  for (let i = 0; i < 100; i++) c.tick()
  assert.ok(c.scroll > 600 && c.scroll <= c.total - r.WIDTH)
  assert.deepStrictEqual(calls.goTo, [])
})

test('scroll stays inside the strip, and short decks do not scroll', async () => {
  const { controller: c, wait } = setup(5)
  await c.poll()
  c.onTouch(100, 'down'); wait(20); c.onTouch(1900, 'pressing'); wait(20); c.onTouch(100, 'up')
  assert.strictEqual(c.scroll, 0)
})

test('follows Keynote and centres the current slide', async () => {
  const { controller: c, state } = setup()
  await c.poll()
  state.number = 40; state.playing = true
  await c.poll()
  assert.strictEqual(c.current, 38)
  for (let i = 0; i < 50; i++) c.tick()
  assert.ok(Math.abs(centreOf(c, 38) - r.WIDTH / 2) < 1)
})

test('long press re-exports; reopening the page does not', async () => {
  const { controller: c, calls, wait } = setup()
  await c.poll()
  c.docId = null
  await c.poll()
  assert.strictEqual(calls.exports, 1)
  c.onTouch(100, 'down'); wait(LONG_PRESS_MS + 1); await c.onTouch(100, 'up')
  await c.poll()
  assert.strictEqual(calls.exports, 2)
})

test('never exports during a slideshow', async () => {
  const { controller: c, calls, state } = setup()
  state.playing = true
  await c.poll()
  assert.strictEqual(calls.exports, 0)
  assert.strictEqual(c.message, 'END SHOW TO LOAD SLIDES')
})

test('a failed export is not retried in a loop', async () => {
  const { controller: c, calls } = setup()
  c.loadThumbs = async () => { calls.exports++; throw new Error('nope') }
  await c.poll(); await c.poll(); await c.poll()
  assert.strictEqual(calls.exports, 1)
  assert.strictEqual(c.message, 'EXPORT ERROR')
})

test('rendering: full-size PNG, rotation is 180 degrees', async () => {
  const { controller: c } = setup()
  await c.poll()
  const a = r.renderStrip(c.view())
  const b = r.renderStrip(c.view(), { rotate: true })
  assert.deepStrictEqual(b.subarray(b.length - 4), a.subarray(0, 4))
  const png = PNG.sync.read(Buffer.from(r.toDataURL(a).split(',')[1], 'base64'))
  assert.deepStrictEqual([png.width, png.height], [2170, 60])
  fs.writeFileSync('/tmp/strip.png', PNG.sync.write(png))
  const t = performance.now()
  for (let i = 0; i < 20; i++) r.toDataURL(r.renderStrip(c.view()))
  console.log('ms per frame', ((performance.now() - t) / 20).toFixed(1))
})

test('a large deck whose export omits the skipped slides', async () => {
  const { controller: c, calls, state } = setup(215)
  const skipped = (i) => i % 4 === 1 || i >= 195 && i < 200
  c.keynote.getSlides = async () => Array.from({ length: 215 }, (_, i) => ({ number: i + 1, skipped: skipped(i) }))
  const visible = Array.from({ length: 215 }, (_, i) => i).filter((i) => !skipped(i))
  c.loadThumbs = async () => { calls.exports++; return visible.map((i) => thumb(i % 255)) }
  await c.poll()
  assert.strictEqual(c.message, null)
  assert.strictEqual(c.thumbs.length, visible.length)
  const draws = calls.draws.length
  await c.poll(); await c.poll()
  assert.strictEqual(calls.draws.length, draws) // no reload on every poll
  assert.strictEqual(calls.exports, 1)
  state.number = 2; await c.poll() // the editor sits on a skipped slide
  assert.strictEqual(c.current, -1)
  r.renderStrip(c.view())
})

test('skipped slides: hide, mark or show, with either numbering', async () => {
  const { controller: c } = setup(8)
  c.keynote.getSlides = async () => Array.from({ length: 8 }, (_, i) => ({ number: i + 1, skipped: i === 2 || i === 3 || i === 6 }))
  c.loadThumbs = async () => Array.from({ length: 8 }, (_, i) => (i === 2 || i === 3 || i === 6 ? null : thumb(i * 4)))
  await c.poll()
  assert.deepStrictEqual(c.labels, ['1', '2', '3', '4', '5'])
  c.setOptions({ skipped: 'mark', numbering: 'visible' })
  assert.deepStrictEqual(c.labels, ['1', '2', 'H1', 'H2', '3', '4', 'H1', '5'])
  assert.deepStrictEqual(c.hidden, [false, false, true, true, false, false, true, false])
  c.setOptions({ skipped: 'show', numbering: 'all' })
  assert.deepStrictEqual(c.labels, ['1', '2', '3', '4', '5', '6', '7', '8'])
  assert.ok(c.hidden.every((h) => !h))
  c.setOptions({ skipped: 'mark', numbering: 'all' })
  const view = c.view()
  assert.strictEqual(c.thumbs.length, 8)
  r.renderStrip(view)
})
