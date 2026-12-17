const { plugin, logger } = require('@eniac/flexdesigner')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const keynote = require('./keynote')
const { WIDTH, THUMB_H, renderStrip, toDataURL, decodePNG } = require('./render')
const { Controller, FRAME_MS } = require('./controller')

const CID = 'com.cptyannick.keynotepreview.strip'
const POLL_MS = 350
const cache = path.join(os.tmpdir(), 'flexbar-keynote-preview')
const logFile = path.join(os.homedir(), 'Library', 'Logs', 'flexbar-keynote-preview.log')
const strips = new Map() // serialNumber -> { key, controller, timers }
const flipped = new Map() // serialNumber -> device screenFlip
const decks = new Map() // exported previews, kept while the strip page is closed

async function loadThumbs() {
  const files = await keynote.exportThumbnails(cache, THUMB_H)
  return Promise.all(files.map(async (f) => decodePNG(await fs.readFile(f))))
}

function start(serialNumber, key) {
  stop(serialNumber)
  const strip = { key, stopped: false }
  const option = (name) => strip.key.data?.[name]
  const rotate = () => option('rotate') === 'on' || (option('rotate') !== 'off' && flipped.get(serialNumber) === true)
  strip.controller = new Controller({
    keynote,
    loadThumbs,
    cache: decks,
    options: strip.key.data,
    draw: async (view) => {
      if (strip.stopped) return
      const data = toDataURL(renderStrip(view, { rotate: rotate() }))
      await plugin.directDraw(serialNumber, strip.key, data, false, 0)
      strip.drawn = true
    },
    click: () => plugin.sendControlCommand(serialNumber, 'haptic.click').catch(() => {}),
    log: (message) => {
      logger.warn(message)
      fs.appendFile(logFile, `${new Date().toISOString()} ${message}\n`).catch(() => {})
    },
  })
  strip.animation = setInterval(() => strip.controller.tick(), FRAME_MS)
  const loop = async () => {
    if (strip.stopped) return
    try {
      await strip.controller.poll()
      // The page may not be ready when "alive" arrives, so repeat until one draw succeeds.
      if (!strip.drawn) await strip.controller.redraw()
    } catch (error) {
      logger.error(error.message)
    }
    if (!strip.stopped) strip.pollTimer = setTimeout(loop, POLL_MS)
  }
  strips.set(serialNumber, strip)
  loop()
}

function stop(serialNumber) {
  const strip = strips.get(serialNumber)
  if (!strip) return
  strip.stopped = true
  clearInterval(strip.animation)
  clearTimeout(strip.pollTimer)
  strips.delete(serialNumber)
}

plugin.on('plugin.alive', ({ serialNumber, keys }) => {
  const key = (keys || []).find((k) => k.cid === CID)
  const running = strips.get(serialNumber)
  if (key && running && !running.stopped) { running.key = key; running.controller.setOptions(key.data) }
  else if (key) start(serialNumber, key)
  else stop(serialNumber)
})

plugin.on('plugin.dead', ({ serialNumber, keys }) => {
  if (!keys || keys.some((k) => k.cid === CID)) stop(serialNumber)
})

plugin.on('plugin.data', () => ({ status: 'success' }))

plugin.on('device.status', (devices) => {
  for (const device of devices || []) {
    if (device.status === 'disconnected') { stop(device.serialNumber); continue }
    const flip = device.deviceData?.config?.screenFlip
    if (flip !== undefined) flipped.set(device.serialNumber, Boolean(flip))
  }
})

let logged = 0
plugin.on('device.touch', ({ serialNumber, x, state }) => {
  const strip = strips.get(serialNumber)
  if (!strip) return
  if (logged < 40) { logged++; logger.info(`touch x=${x} state=${state}`) }
  const mirrored = strip.key.data?.mirrorTouch === true
  strip.controller.onTouch(mirrored ? WIDTH - x : x, state)
})

// The SDK's reconnect timer calls start() unbound, which would crash.
plugin.transport.start = plugin.transport.start.bind(plugin.transport)
plugin.start()
