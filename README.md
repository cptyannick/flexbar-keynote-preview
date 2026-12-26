# Flexbar Keynote Preview

A [Flexbar](https://www.eniac.tech/) plugin for macOS that turns the bar into a slide sorter for **Keynote**: a full-width strip of slide previews that you can scroll, tap to jump to a slide, and use while presenting.

![The strip as drawn on the bar: yellow outline while editing, red while presenting](docs/preview.png)

*Rendered with the plugin's own drawing code from made-up slides (top: editing, bottom: slideshow playing). It is the exact 2170×60 image sent to the bar, not a photo of the hardware.*

## Features
- Previews of every slide across the whole bar. Skipped slides can be hidden, marked or shown (setting).
- Drag to scroll (with momentum), tap a preview to show that slide, also during a slideshow.
- The current slide is highlighted (yellow when editing, red while presenting) and the strip follows Keynote.
- Hold ~1 s and release to re-export the previews after editing slides.

## Requirements
- macOS 13 or later, Keynote
- A Flexbar and [FlexDesigner](https://www.eniac.tech/) 1.0.0 or later

## Install
1. Download `com.cptyannick.keynotepreview.flexplugin` from the [latest release](../../releases/latest).
2. Import it in FlexDesigner's plugin page (key library).
3. Drag **Keynote Preview → Slide strip** onto a page and upload the profile. If the strip does not appear, tap the key.
4. Open a deck in Keynote. Allow macOS when it asks to let FlexDesigner control Keynote.

## Use
- **Scroll**: drag along the bar.
- **Jump**: tap a preview.
- **Reload previews**: hold the strip for about a second and release.

Settings on the key:
- *Rotate picture by 180°*: `auto` follows the device's screen flip.
- *Skipped slides*: hide them (default), show them with a checkerboard over the left half, or show them like any other slide. Keynote 27 leaves skipped slides out of its export, so they appear as grey placeholders.
- *Slide numbers*: Keynote's own numbers (`1,2,3,4,5,6`), or skipped slides counted apart (`1,2,3,H1,H2,4,5,H1,H2,6`).
- *Mirror touch*: turn on if taps land on the opposite side.

## When it works, and when it doesn't
**Works**
- A deck is open in Keynote and the slideshow is not running when the plugin first sees it. Previews are exported once, then cached.
- Tapping slides while editing and while a slideshow is playing.

**Doesn't (yet)**
- **Starting the show before the deck is loaded**: previews are never exported mid-show (Keynote would show a progress window), so the bar says `END SHOW TO LOAD SLIDES`. Load the deck first, then present.
- **Edited slides**: previews are not refreshed automatically. Hold the strip to reload them.
- **Large decks**: the first export takes a while (about 15 s for ~150 slides on the author's Mac).
- **Only the front document** is shown, and only Keynote is supported.
- **No automation permission**: the bar says `ALLOW AUTOMATION ACCESS`. Enable it in System Settings → Privacy & Security → Automation → FlexDesigner → Keynote.
- **Export problems** show `EXPORT ERROR` or `KEYNOTE ERROR`; hold the strip to retry. Details are in `~/Library/Logs/flexbar-keynote-preview.log`, or run `bash diagnose.sh` with the deck open and attach `diagnose.log` to an issue.
- Not yet verified on all hardware and software combinations: the full-width page opening and closing, and touch direction (use *Mirror touch* if needed). Please report what you see.
- Installing straight from the repository link in FlexDesigner is not supported, because the plugin is not at the repository root. Use the release file.

## Develop
```
npm install
npm test
npm run build     # writes dist/com.cptyannick.keynotepreview.flexplugin
```

Tagging `vX.Y.Z` (matching `version` in the plugin's `manifest.json`) makes GitHub Actions build and publish the release file.

## Contributing
Contributions are welcome. Bug reports, fixes, ideas and test reports from other Macs and decks all help. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License
[MIT](LICENSE)
