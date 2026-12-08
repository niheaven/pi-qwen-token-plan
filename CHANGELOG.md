# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-09

### Added

- `decision-model` registered as a `classifier` on every provider, using pi's own
  System One implementation through `builtinProviders()`, so codemode's
  `models.classify` reaches it without a local tool.
- `glm-5.4`: image input, 1M context, 128K output, and the family's
  `low`/`high`/`max` thinking scale.
- `/qwen-quota` and `/qwen-tokens` render content-sized panels; the token panel
  names the model that answered when it differs from the selected one.
- Video generation targets `happywan`: first and last frame, up to 50 reference
  images, 10 reference videos and 10 reference audio files, 2-45 second clips.
  Without an explicit model the tool tries `happywan`, then `wan3.0-video`.

### Changed

- Model limits, input kinds and thinking levels come from the Model Studio model
  pages; the extension's own table wins over pi's built-in catalogs, which lag.
- Display names use the product casing (GLM, Kimi, MiniMax, DeepSeek, Qwen).
- `Video model` is gone from `/qwen-settings`: the video tool picks from the
  scanned catalog (happywan first, then wan3.0-video) and accepts an explicit id,
  so only the on/off switch and the resolution remain as settings.
- Video and image ids from the catalog are classified by family and never
  registered as models, because pi has no video model type.

### Fixed

- The quota footer keeps the last good numbers (or `qwen ?`) instead of showing a
  probe error, and a failed probe is retried after 10 seconds.
- `glm-5.1` and Kimi output limits, `glm-5.4` hosted-tool support, and the
  `auto` model's metadata.

## [0.1.0]

- Initial import: the four native provider ids, `/login`, the catalog and both
  wires, image/video/speech/vision tools, console quota, `/qwen-settings`, and the
  model, tool, quota and protocol docs.
