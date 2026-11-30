"""Stage the GitHub Pages site in _site/: the checksum-verified SoundCraft web build at /app/
and the host page (top bar, welcome screen, help) at the root.

The app comes from custom-build/web/ (checked against custom-build/BUILD.json) when a patched
build has been imported, otherwise from the official release in vendor/soundcraft/web/ (checked
against vendor/soundcraft/RELEASE.json, written by scripts/vendor_release.py)."""
from pathlib import Path
import hashlib
import json
import re
import shutil

root = Path(__file__).resolve().parents[1]
site = root / '_site'
if site.exists():
    raise SystemExit('Use a fresh _site directory to avoid stale files.')

custom = root / 'custom-build'
if (custom / 'BUILD.json').is_file():
    source, metadata = custom / 'web', json.loads((custom / 'BUILD.json').read_text(encoding='utf-8'))
    label = f'custom build from workflow run {metadata["workflow_run"]}'
else:
    source = root / 'vendor/soundcraft/web'
    metadata = json.loads((root / 'vendor/soundcraft/RELEASE.json').read_text(encoding='utf-8'))
    label = f'official release {metadata["tag"]} ({metadata["zip"]}, SHA-256 {metadata["zip_sha256"][:12]}...)'

# 1. The app, exactly as released / built.
actual = {p.relative_to(source).as_posix() for p in source.rglob('*') if p.is_file()}
assert actual == set(metadata['files']), 'App file set differs from its manifest'
for relative, digest in metadata['files'].items():
    assert hashlib.sha256((source / relative).read_bytes()).hexdigest() == digest, relative
for required in ('LICENSE-APACHE', 'LICENSE-MIT', 'NOTICE'):
    assert required in metadata['files'], f'Missing upstream {required}'
shutil.copytree(source, site / 'app')

# 2. Host page, its scripts and the project templates.
(site / '.nojekyll').touch()
for asset in (root / 'host').rglob('*'):
    if asset.is_file():
        target = site / asset.relative_to(root / 'host')
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(asset, target)
index = site / 'index.html'
html = index.read_text(encoding='utf-8')
for asset in list(site.glob('*.js')) + list(site.glob('*.css')):
    digest = hashlib.sha256(asset.read_bytes()).hexdigest()[:12]
    html = re.sub(r'(src|href)="\./' + re.escape(asset.name) + r'(?:\?[^"]*)?"',
                  lambda m: f'{m.group(1)}="./{asset.name}?v={digest}"', html)
index.write_text(html, encoding='utf-8')
print(f'Staged SoundCraft: {label}.')
