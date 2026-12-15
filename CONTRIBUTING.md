# Contributing

Contributions are welcome: bug reports, fixes, ideas and hardware reports alike.

- Open an issue first for anything larger than a small fix.
- `npm install && npm test` must pass; `npm run build` produces `dist/*.flexplugin`.
- Keep Keynote/macOS access in `src/keynote.js` and gestures/state in `src/controller.js`; the controller takes all I/O by injection so it can be tested without a Mac.
- Bug reports help most with the output of `bash diagnose.sh` and your Keynote, macOS and FlexDesigner versions.
