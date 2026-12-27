// State, gestures and scrolling. All I/O is injected so it can be tested without a Mac or a Flexbar.
const { STRIP_W, layout } = require('./render')
const { Stopwatch } = require('./stopwatch')

const TAP_SLOP = 10          // px of finger travel still counted as a tap
const LONG_PRESS_MS = 1200   // hold to re-export previews
const RESET_PRESS_MS = 800   // hold the stopwatch to reset it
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

class Controller {
  constructor({ keynote, loadThumbs, draw, click = () => {}, log = () => {}, now = Date.now, cache = new Map(), stopwatch = new Stopwatch(now) }) {
    Object.assign(this, { keynote, loadThumbs, draw, click, log, now, cache, stopwatch })
    this.failed = null // deck whose export failed; retried only after a long press
    this.thumbs = []; this.numbers = []; this.positions = []; this.count = 0 // strip entries are unskipped slides
    this.slots = []; this.total = 0
    this.docId = null; this.current = 0; this.playing = false
    this.scroll = 0; this.target = null; this.velocity = 0; this.touch = null
    this.press = null // finger on the stopwatch
    this.shownTime = null // stopwatch state last drawn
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
    const stopwatch = { text: this.stopwatch.text(), running: this.stopwatch.running }
    if (this.message) return { message: this.message, stopwatch }
    const { thumbs, slots, scroll, current, playing } = this
    return { thumbs, slots, scroll, current, playing, stopwatch }
  }

  async redraw() {
    this.dirty = true
    if (this.drawing) return
    this.drawing = true
    try {
      while (this.dirty) {
        this.dirty = false
        const view = this.view()
        this.shownTime = view.stopwatch
        await this.draw(view)
      }
    } catch (error) {
      this.log('draw failed: ' + error.message)
    } finally {
      this.drawing = false
    }
  }

  clamp(x) { return Math.max(0, Math.min(x, Math.max(0, this.total - STRIP_W))) }

  centred(index) {
    const slot = this.slots[index]
    return slot ? this.clamp(slot.x + slot.width / 2 - STRIP_W / 2) : 0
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
      // Skipped slides are left off the strip; positions[] maps back to Keynote's index.
      this.positions = deck.slides.flatMap((s, i) => (s.skipped ? [] : [i]))
      this.thumbs = this.positions.map((i) => deck.thumbs[i])
      this.numbers = this.positions.map((i) => deck.slides[i].number)
      this.count = state.count
      ;({ slots: this.slots, total: this.total } = layout(this.thumbs))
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

  /** x in strip pixels, state as sent by device.touch. */
  onTouch(x, state) {
    const time = this.now()
    if (state === 'down') { this.touch = null; this.press = null }
    // A touch belongs to whichever side it started on, even if the finger crosses over.
    if (this.press || (!this.touch && x >= STRIP_W)) return this.onStopwatchTouch(x, state, time)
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

  /** Short press starts or stops, long press resets (see tick). Sliding off the button cancels. */
  onStopwatchTouch(x, state, time) {
    if (state === 'down' || (state === 'pressing' && !this.press)) {
      this.press = { startTime: time, done: false }
      return
    }
    const p = this.press
    if (!p) return // 'end' after 'up'
    if (x < STRIP_W) p.done = true
    if (state === 'pressing') return
    this.checkReset(time)
    this.press = null
    if (p.done) return
    this.stopwatch.toggle()
    this.click()
    return this.redraw()
  }

  /** Reset as soon as the hold is long enough, without waiting for the finger to lift. */
  checkReset(time) {
    const p = this.press
    if (!p || p.done || time - p.startTime < RESET_PRESS_MS) return
    p.done = true
    this.stopwatch.reset()
    this.click()
    this.redraw()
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

  /** Advance the stopwatch, momentum and the follow animation by one frame. */
  tick() {
    this.checkReset(this.now())
    const shown = this.shownTime
    if (shown && (shown.text !== this.stopwatch.text() || shown.running !== this.stopwatch.running)) this.redraw()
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

module.exports = { Controller, FRAME_MS, LONG_PRESS_MS, RESET_PRESS_MS }
