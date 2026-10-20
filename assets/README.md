# Asset organization

`config/branding.json` is the source of truth for the Sidra name, public domain,
brand color, badge IDs and order, static badge path, and artwork cache version.
Environment-specific endpoints and credentials belong in `config/env/`.

## Brand artwork

- `branding/` contains the canonical Sidra tree mark and wordmarks.
- `static/marketing/branding/` contains the served marketing copies.
- `static/web/` contains generated web icons and favicons.
- `tools/branding/build-sidra-icons.py` synchronizes the marketing copies and
  regenerates web and desktop icon exports from the canonical tree mark.

Run it from the workspace root with `python tools/branding/build-sidra-icons.py`.

## Product assets

- `static/app-badges/` is the only badge artwork catalog. The profile service
  stores badge grants; the app, public website/CDN, and admin UI all display
  images from this directory.
- `static/avatars/` is the only default-avatar artwork catalog. The app and
  admin UI resolve the matching image from the public static CDN. The icon and
  six background colors are generated from `branding/sidra-tree-mark.svg` and
  `config/branding.json` by `tools/branding/build-sidra-icons.py`.
- `static/emoji/` and `static/desktop/spellcheck/` contain third-party assets.
  Keep their license and attribution files with the assets.
