// Generates diagnose.sh from the plugin's own AppleScript, so both run the same steps.
const fs = require('fs')
const source = fs.readFileSync('src/keynote.js', 'utf8')
const script = (name) => source.match(new RegExp('const ' + name + ' = `\\n([\\s\\S]*?)`'))[1]
fs.writeFileSync('diagnose.sh', `#!/bin/bash
# Runs the preview export outside FlexDesigner and records each step in diagnose.log.
# Open the failing deck in Keynote (slideshow stopped), then:  bash diagnose.sh
cd "$(dirname "$0")" || exit 1
work="$(mktemp -d "\${TMPDIR:-/tmp}/flexbar-diagnose.XXXXXX")" || exit 1
mkdir "$work/full" "$work/small"

step() {
  local name="$1"; shift
  local start=$SECONDS
  echo "== $name"
  "$@"
  echo "-- exit $? after $((SECONDS - start))s"
}
details() {
  /usr/bin/osascript - <<'APPLESCRIPT' > "$work/slides.txt"
${script('DETAILS')}
APPLESCRIPT
  local code=$?
  echo "slides: $(grep -c . "$work/slides.txt"), skipped: $(grep -c true "$work/slides.txt")"
  return $code
}
export_images() {
  /usr/bin/osascript - "$work/full" <<'APPLESCRIPT'
${script('EXPORT')}
APPLESCRIPT
  local code=$?
  echo "images: $(find "$work/full" -iname '*.png' | wc -l | tr -d ' '), size: $(du -sh "$work/full" | cut -f1)"
  echo "folders: $(find "$work" -type d | wc -l | tr -d ' ')"
  find "$work/full" -type f | head -3 | sed "s|$work|.|"
  return $code
}
shrink() {
  find "$work/full" -iname '*.png' -print0 |
    xargs -0 -n 40 sh -c '/usr/bin/sips --resampleHeight 54 "$@" --out "$0" >/dev/null' "$work/small"
  local code=$?
  echo "thumbnails: $(find "$work/small" -type f | wc -l | tr -d ' ')"
  return $code
}
{
  date
  sw_vers 2>&1
  step "slide list" details
  step "export" export_images
  step "shrink" shrink
} 2>&1 | tee diagnose.log
rm -rf "$work"
`)
