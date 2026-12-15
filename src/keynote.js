// Everything that talks to Keynote (AppleScript) and macOS image tools.
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')

function run(file, args, timeout = 15000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error(String(stderr).trim() || error.message))
      else resolve(String(stdout).replace(/\n$/, ''))
    })
  })
}

// Arguments go through `on run argv`, never into the script text.
const osascript = (script, args = [], timeout) => run('/usr/bin/osascript', ['-e', script, ...args], timeout)

const STATE = `
if application "Keynote" is not running then return "none"
tell application "Keynote"
  if (count of documents) is 0 then return "none"
  set d to front document
  return (id of d) & linefeed & (playing as text) & linefeed & (slide number of current slide of d) & linefeed & (count of slides of d)
end tell`

const DETAILS = `
tell application "Keynote"
  set d to front document
  set out to ""
  repeat with s in slides of d
    set out to out & (slide number of s) & " " & (skipped of s) & linefeed
  end repeat
  return out
end tell`

const EXPORT = `
on run argv
  set target to POSIX file (item 1 of argv)
  with timeout of 600 seconds
    tell application "Keynote"
      export front document to target as slide images with properties {image format:PNG, skipped slides:true, all stages:false}
    end tell
  end timeout
end run`

// Verified on the target Mac: "show slide" jumps while the slideshow is running.
const GOTO = `
on run argv
  set n to (item 1 of argv) as integer
  tell application "Keynote"
    set d to front document
    if playing then
      show slide n of d
    else
      set current slide of d to slide n of d
    end if
  end tell
end run`

async function getState() {
  const out = await osascript(STATE)
  if (out === 'none') return null
  const [docId, playing, number, count] = out.split('\n')
  return { docId, playing: playing === 'true', number: Number(number), count: Number(count) }
}

async function getSlides() {
  const out = await osascript(DETAILS, [], 60000)
  return out.split('\n').filter(Boolean).map((line) => {
    const [number, skipped] = line.split(' ')
    return { number: Number(number), skipped: skipped === 'true' }
  })
}

const goTo = (index) => osascript(GOTO, [String(index)])

/** Export all slides and shrink them to `height` px. Returns PNG paths in slide order. */
async function exportThumbnails(dir, height) {
  const full = path.join(dir, 'full')
  const small = path.join(dir, 'small')
  await fs.rm(dir, { recursive: true, force: true })
  await fs.mkdir(full, { recursive: true })
  await fs.mkdir(small, { recursive: true })
  await osascript(EXPORT, [full], 610000)
  const names = (await fs.readdir(full))
    .filter((n) => n.toLowerCase().endsWith('.png'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  for (let i = 0; i < names.length; i += 40) {
    const batch = names.slice(i, i + 40).map((n) => path.join(full, n))
    await run('/usr/bin/sips', ['--resampleHeight', String(height), ...batch, '--out', small], 120000)
  }
  await fs.rm(full, { recursive: true, force: true })
  return names.map((n) => path.join(small, n))
}

module.exports = { getState, getSlides, goTo, exportThumbnails }
