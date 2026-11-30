"""Vendor an official SoundCraft web release into vendor/soundcraft/web/.

Usage:  python scripts/vendor_release.py <soundcraft-web-X.Y.Z.zip> <SHA256SUMS.txt> <tag>

Download both files only from https://github.com/storytold/soundcraft/releases (or the
getartcraft.com SoundCraft page, which links there). The zip's SHA-256 must match the line in the
official SHA256SUMS.txt, or nothing is written. The extracted files and their hashes are recorded
in vendor/soundcraft/RELEASE.json, which scripts/prepare_soundcraft.py checks before every deploy.
"""
from pathlib import Path, PurePosixPath
import hashlib
import json
import shutil
import sys
import zipfile

if len(sys.argv) != 4:
    raise SystemExit(__doc__)
zip_path, sums_path, tag = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
root = Path(__file__).resolve().parents[1]
vendor = root / 'vendor/soundcraft'

digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
expected = None
for line in sums_path.read_text(encoding='utf-8').splitlines():
    parts = line.split()
    if len(parts) == 2 and parts[1].lstrip('*') == zip_path.name:
        expected = parts[0].lower()
if expected is None:
    raise SystemExit(f'{zip_path.name} is not listed in {sums_path}')
if digest != expected:
    raise SystemExit(f'SHA-256 mismatch for {zip_path.name}: {digest} != {expected}')
print(f'{zip_path.name}: SHA-256 OK ({digest})')

web = vendor / 'web'
if web.exists():
    shutil.rmtree(web)
web.mkdir(parents=True)
files = {}
with zipfile.ZipFile(zip_path) as archive:
    prefix = None
    for info in archive.infolist():
        if info.is_dir():
            continue
        name = PurePosixPath(info.filename)
        assert not name.is_absolute() and '..' not in name.parts, info.filename
        prefix = prefix or name.parts[0]
        assert name.parts[0] == prefix, 'zip must hold one top-level folder'
        relative = PurePosixPath(*name.parts[1:])
        data = archive.read(info)
        target = web / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        files[relative.as_posix()] = hashlib.sha256(data).hexdigest()

shutil.copyfile(sums_path, vendor / 'SHA256SUMS.txt')
json.dump({
    'upstream': 'storytold/soundcraft',
    'tag': tag,
    'zip': zip_path.name,
    'zip_sha256': digest,
    'source': f'https://github.com/storytold/soundcraft/releases/download/{tag}/{zip_path.name}',
    'files': dict(sorted(files.items())),
}, open(vendor / 'RELEASE.json', 'w', encoding='utf-8'), indent=2)
print(f'Vendored {len(files)} files from {tag} into {web.relative_to(root)}')
