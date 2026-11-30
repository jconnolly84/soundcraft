# SoundCraft for iMedia students

A student-friendly page around **SoundCraft**, the open-source audio and music workstation from
[ArtCraft](https://getartcraft.com/apps/soundcraft) ([storytold/soundcraft](https://github.com/storytold/soundcraft),
MIT OR Apache-2.0). Live (trial): https://jconnolly84.github.io/soundcraft/

- `vendor/soundcraft/` — the official `soundcraft-web-0.21.0.zip` release, SHA-256 checked against the
  release's `SHA256SUMS.txt` (`scripts/vendor_release.py`).
- `custom-build/` — the same release built from source with the school's small browser-only patches
  (`scripts/patch_soundcraft_source.py`, `.github/workflows/build-soundcraft-web.yml`), when present.
- `host/` — the student page (top bar, welcome screen, templates, help).
- `scripts/prepare_site.py` — verifies every app file's hash and stages the Pages site
  (`.github/workflows/soundcraft-pages.yml`).

SoundCraft's licences and notices are served with the app (`app/LICENSE-*`, `app/NOTICE`,
`app/ATTRIBUTION.md`). Credit: SoundCraft by ArtCraft / Storyteller.
