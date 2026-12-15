// Bundles the backend and packs the installable .flexplugin file.
import { build } from 'esbuild'
import archiver from 'archiver'
import fs from 'node:fs'
import path from 'node:path'

const root = path.join('plugin', 'com.olympiadorf.keynotepreview.plugin')

await build({
  entryPoints: ['src/plugin.js'],
  outfile: path.join(root, 'backend', 'plugin.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  logLevel: 'warning',
  // The SDK is ESM and locates its folders through import.meta.url.
  define: { 'import.meta.url': '__moduleUrl' },
  banner: {
    js: "const __moduleUrl = require('node:url').pathToFileURL(require('node:path').join(__dirname, 'sdk', 'index.js')).href;",
  },
})

fs.mkdirSync('dist', { recursive: true })
const output = fs.createWriteStream('dist/com.olympiadorf.keynotepreview.flexplugin')
const zip = archiver('zip')
zip.pipe(output)
zip.glob('**/*', { cwd: root, ignore: ['logs/**', 'backend/logs/**'] })
await zip.finalize()
