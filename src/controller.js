// State, gestures and scrolling. All I/O is injected so it can be tested without a Mac or a Flexbar.
const { WIDTH, layout } = require('./render')

const TAP_SLOP = 10          // px of finger travel still counted as a tap
const LONG_PRESS_MS = 1200   // hold to re-export previews
const FRAME_MS = 33

// One image per slide. Keynote 27 leaves skipped slides out of the export even when asked to include them.
function align(thumbs, slides) {
  if (thumbs.length === slides.length) return thumbs
  if (thumbs.length === slides.filter((s) => !s.skipped).length) {
    let next = 0
    return slides.map((s) => (s.skipped ? null : thumbs[next++]))
  }
  throw new Error(`${thumbs.length} images for ${slides.length} slides`)
}

const normalize = ({ skipped, numbering } = {}) => ({
  skipped: ['hide', 'mark', 'show'].includes(skipped) ? skipped : 'hide',
  numbering: numbering === 'all' ? 'all' : 'visible',
})

class Controller {
  constructor({ keynote, loadThumbs, draw, click = () => {}, log = () => {}, now = Date.now, cache = new Map(), options = {} }) {
    Object.assign(this, { keynote, loadThumbs, draw, click, log, now, cache })
    this.options = normalize(options)
    this.deck = null
    this.failed = null // deck whose export failed; retried only after a long press
    this.thumbs = []; this.numbers = []; this.positions = []; this.labels = []; this.hidden = []; this.count = 0
    this.slots = []; this.total = 0
    this.docId = null; this.current = 0; this.playing = false
    this.scroll = 0; this.target = null; this.velocity = 0; this.touch = null
    this.message = 'OPEN A DECK IN KEYNOTE'
    this.generation = 0; this.chain = Promise.resolve()
    this.drawing = false; this.dirty = false
  }

  // Keynote calls run one at a time, so a poll can never overtake a jump.
  queue(task) {
    const result = this.chain.then(task)
    this.chain = result.catch(() => {})
    return result
  }

  view() {
    if (this.message) return { message: this.message }
    const { thumbs, slots, scroll, current, playing, labels, hidden } = this
    return { thumbs, slots, scroll, current, playing, labels, hidden }
  }

  async redraw() {
    this.dirty = true
    if (this.drawing) return
    this.drawing = true
    try {
      while (this.dirty) {
        this.dirty = false
        await this.draw(this.view())
      }
    } catch (error) {
      this.log('draw failed: ' + error.message)
    } finally {
      this.drawing = false
    }
  }

  clamp(x) { return Math.max(0, Math.min(x, Math.max(0, this.total - WIDTH))) }

  centred(index) {
    const slot = this.slots[index]
    return slot ? this.clamp(slot.x + slot.width / 2 - WIDTH / 2) : 0
  }

  async poll() {
    const generation = this.generation
    let state
    try {
      state = await this.queue(() => this.keynote.getState())
    } catch (error) {
      this.log('Keynote query failed: ' + error.message)
      return this.show(/not allowed|-1743/i.test(error.message) ? 'ALLOW AUTOMATION ACCESS' : 'KEYNOTE ERROR')
    }
    if (generation !== this.generation) return // a tap happened while we were asking
    if (!state) { this.docId = null; return this.show('OPEN A DECK IN KEYNOTE') }
    if (state.docId !== this.docId || state.count !== this.count) {
      const id = `${state.docId}:${state.count}`
      if (id === this.failed) return
      // Exporting can put a progress window on screen, so never start one mid-show.
      if (state.playing && !this.cache.has(id)) return this.show('END SHOW TO LOAD SLIDES')
      return this.reload(state)
    }

    const index = this.indexOf(state.number)
    const changed = index !== this.current || state.playing !== this.playing || this.message
    this.message = null
    if (!changed) return
    if (index !== this.current && index >= 0 && !this.touch) { this.velocity = 0; this.target = this.centred(index) }
    this.current = index; this.playing = state.playing
    return this.redraw()
  }

  /** Strip entry for Keynote's slide number; -1 if that slide is skipped. */
  indexOf(number) {
    return this.numbers.indexOf(number)
  }

  show(message) {
    if (this.message === message) return
    this.message = message
    return this.redraw()
  }

  async reload(state) {
    const id = `${state.docId}:${state.count}`
    try {
      let deck = this.cache.get(id)
      if (!deck) {
        await this.show('LOADING SLIDES')
        deck = await this.queue(async () => ({
          slides: await this.keynote.getSlides(),
          thumbs: await this.loadThumbs(),
        }))
        deck.thumbs = align(deck.thumbs, deck.slides)
        this.cache.clear()
        this.cache.set(id, deck)
      }
      this.deck = deck
      this.build()
      this.count = state.count
      this.docId = state.docId
      this.current = this.indexOf(state.number)
      this.playing = state.playing
      this.scroll = this.centred(this.current)
      this.target = null; this.velocity = 0
      this.message = null
      return this.redraw()
    } catch (error) {
      this.log('export failed: ' + error.message)
      this.docId = null; this.failed = id
      return this.show('EXPORT ERROR')
    }
  }

  /** Strip entries from the loaded deck; positions[] maps back to Keynote's index. */
  build() {
    const { slides, thumbs } = this.deck
    const { skipped, numbering } = this.options
    this.positions = slides.flatMap((s, i) => (skipped === 'hide' && s.skipped ? [] : [i]))
    this.thumbs = this.positions.map((i) => thumbs[i])
    this.numbers = this.positions.map((i) => slides[i].number)
    this.hidden = this.positions.map((i) => skipped === 'mark' && slides[i].skipped)
    let shown = 0, run = 0
    this.labels = this.positions.map((i) => {
      if (slides[i].skipped) return numbering === 'visible' ? `H${++run}` : String(slides[i].number)
      run = 0
      return String(numbering === 'visible' ? ++shown : slides[i].number)
    })
    ;({ slots: this.slots, total: this.total } = layout(this.thumbs))
  }

  /** Apply changed key settings to the deck already on screen. */
  setOptions(options) {
    const next = normalize(options)
    if (next.skipped === this.options.skipped && next.numbering === this.options.numbering) return
    this.options = next
    if (!this.deck || this.docId === null) return
    const number = this.numbers[this.current]
    this.build()
    this.current = this.indexOf(number)
    this.scroll = this.centred(this.current)
    this.target = null; this.velocity = 0
    return this.redraw()
  }

  /** x in strip pixels, state as sent by device.touch. */
  onTouch(x, state) {
    const time = this.now()
    if (state === 'down' || (state === 'pressing' && !this.touch)) {
      this.touch = { startX: x, lastX: x, lastTime: time, startTime: time, moved: false, velocity: 0 }
      this.velocity = 0; this.target = null
      return
    }
    const t = this.touch
    if (!t) return // 'end' after 'up'
    const dx = x - t.lastX
    const dt = Math.max(1, time - t.lastTime)
    if (Math.abs(x - t.startX) > TAP_SLOP) t.moved = true
    if (t.moved && dx !== 0) {
      this.scroll = this.clamp(this.scroll - dx)
      t.velocity = -dx / dt
      t.lastTime = time
      this.redraw()
    }
    t.lastX = x
    if (state === 'pressing') return
    this.touch = null
    if (this.message === null && t.moved) {
      // Fling only if the finger was still moving when it lifted.
      this.velocity = time - t.lastTime < 80 ? t.velocity : 0
    } else if (!t.moved) {
      if (time - t.startTime >= LONG_PRESS_MS) this.refresh()
      else if (this.message === null) return this.select(x)
    }
  }

  /** Long press: export the previews again (after editing the deck). */
  refresh() {
    if (this.playing) return
    this.cache.clear(); this.failed = null; this.docId = null
    this.click()
  }

  async select(x) {
    const px = x + this.scroll
    const index = this.slots.findIndex((s) => px >= s.x - 4 && px < s.x + s.width + 4)
    if (index < 0) return
    this.generation++
    this.current = index
    this.click()
    this.redraw()
    try {
      await this.queue(() => this.keynote.goTo(this.positions[index] + 1))
    } catch (error) {
      this.log('jump failed: ' + error.message)
    }
    this.generation++
  }

  /** Advance momentum and the follow animation by one frame. */
  tick() {
    if (this.touch || this.message) return
    const before = this.scroll
    if (this.velocity) {
      this.scroll = this.clamp(this.scroll + this.velocity * FRAME_MS)
      this.velocity *= 0.9
      if (Math.abs(this.velocity) < 0.03 || this.scroll === before) this.velocity = 0
    } else if (this.target !== null) {
      this.scroll += (this.target - this.scroll) * 0.3
      if (Math.abs(this.target - this.scroll) < 1) { this.scroll = this.target; this.target = null }
    }
    if (this.scroll !== before) return this.redraw()
  }
}

module.exports = { Controller, FRAME_MS, LONG_PRESS_MS }
