// Start/stop/reset timer. Kept apart from the strip so it survives the page being closed.
const MAX_MS = 1000 * 60000 - 1 // the button has room for 999:59.9

class Stopwatch {
  constructor(now = Date.now) {
    this.now = now
    this.stored = 0        // ms counted before the last start
    this.startedAt = null  // null while stopped
  }

  get running() { return this.startedAt !== null }

  elapsed() { return this.stored + (this.running ? this.now() - this.startedAt : 0) }

  toggle() {
    if (this.running) { this.stored = this.elapsed(); this.startedAt = null }
    else this.startedAt = this.now()
  }

  reset() { this.stored = 0; this.startedAt = null }

  /** MM:SS.t, truncated like any stopwatch. */
  text() {
    const tenths = Math.floor(Math.max(0, Math.min(this.elapsed(), MAX_MS)) / 100)
    const pad = (n) => String(n).padStart(2, '0')
    return `${pad(Math.floor(tenths / 600))}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`
  }
}

module.exports = { Stopwatch }
