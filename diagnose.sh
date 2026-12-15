#!/bin/bash
# Runs the preview export outside FlexDesigner and records each step in diagnose.log.
# Open the failing deck in Keynote (slideshow stopped), then:  bash diagnose.sh
cd "$(dirname "$0")" || exit 1
work="$(mktemp -d "${TMPDIR:-/tmp}/flexbar-diagnose.XXXXXX")" || exit 1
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
tell application "Keynote"
  set d to front document
  set out to ""
  repeat with s in slides of d
    set out to out & (slide number of s) & " " & (skipped of s) & linefeed
  end repeat
  return out
end tell
APPLESCRIPT
  local code=$?
  echo "slides: $(grep -c . "$work/slides.txt"), skipped: $(grep -c true "$work/slides.txt")"
  return $code
}
export_images() {
  /usr/bin/osascript - "$work/full" <<'APPLESCRIPT'
on run argv
  set target to POSIX file (item 1 of argv)
  with timeout of 600 seconds
    tell application "Keynote"
      export front document to target as slide images with properties {image format:PNG, skipped slides:true, all stages:false}
    end tell
  end timeout
end run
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
