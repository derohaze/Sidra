# Third-party licenses and asset provenance

Rebranding does not change the licenses or attribution obligations of inherited
assets. Sidra-created branding is sourced from `assets/branding/`; inherited
assets keep their original ownership and license terms.

| Path | Component | License and attribution |
| --- | --- | --- |
| `desktop/spellcheck/dictionaries/` | Hunspell dictionaries packaged as exact `dictionary-*` npm package versions | Varies by language; each dictionary directory includes its own `LICENSE`, and the package summary is in `desktop/spellcheck/dictionaries/NOTICE.md`. |
| `emoji/` | Twemoji graphics from `jdecked/twemoji`. Copyright 2014-2021 Twitter, Inc and other contributors, 2022-present Jason Sofonia, Justine De Caires and other contributors | CC-BY-4.0. See `emoji/LICENSE` and `emoji/NOTICE.md`. |

The web application also bundles these third-party assets:

| Path | Component | License and attribution |
| --- | --- | --- |
| `apps/web/src/media/images/i-like-food.svg` | “I Like Food” pattern from Hero Patterns by Steve Schoger | CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/). |
| `apps/web/src/media/images/neko.png`, `apps/web/src/features/accessibility/components/NekoSprite.tsx` | Sprite sheet and sprite tables from `adryd325/oneko.js`. Copyright 2022 adryd | MIT (https://github.com/adryd325/oneko.js/blob/main/LICENSE). |
| `apps/web/src/features/ui/components/icons/InboxIcon.tsx` | Inbox icon path from Google Material Icons (`google/material-design-icons`). Copyright Google LLC | Apache-2.0 (https://www.apache.org/licenses/LICENSE-2.0). |

Noise suppression WebAssembly binaries and AudioWorklet processors are bundled
from `@sapphi-red/web-noise-suppressor`; their licenses and build-time
modification disclosure are in
`apps/web/src/features/voice/utils/noise_suppression/NOTICE.md`.

The `sidra_core` and `sidra_webp` WebAssembly modules are built from Zstandard,
libwebp, and Emscripten's SSE compatibility headers. Their licenses are in
`apps/web/rust/sidra_core/NOTICE.md` and
`apps/web/rust/sidra_webp/NOTICE.md`; the app build ships the corresponding
license files beside each module.

Fonts are bundled by each app that uses them. Their OFL-1.1 licenses and
modification disclosure are in `packages/fonts/`.

No Sidra license notice grants rights to third-party trademarks or brand names.
