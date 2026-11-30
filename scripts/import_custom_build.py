"""Import a custom SoundCraft build produced by .github/workflows/build-soundcraft-web.yml.

Usage:
  gh run download <run id> -R jconnolly84/soundcraft -n soundcraft-web -D <dir>
  python scripts/import_custom_build.py <dir>

Writes custom-build/web/ (the unzipped site), custom-build/source.patch and custom-build/BUILD.json
(build metadata plus every file's SHA-256, which scripts/prepare_site.py checks). Commit
custom-build/ to deploy it; delete custom-build/BUILD.json to go back to the official release.
"""
from pathlib import Path, PurePosixPath
import hashlib
import json
import shutil
import sys
import zipfile

if len(sys.argv) != 2:
    raise SystemExit(__doc__)
artifact = Path(sys.argv[1])
root = Path(__file__).resolve().parents[1]
custom = root / 'custom-build'
metadata = json.loads((artifact / 'BUILD.json').read_text(encoding='utf-8'))
zips = list(artifact.glob('soundcraft-web*.zip'))
assert len(zips) == 1, zips

web = custom / 'web'
if web.exists():
    shutil.rmtree(web)
web.mkdir(parents=True)
files = {}
with zipfile.ZipFile(zips[0]) as archive:
    for info in archive.infolist():
        if info.is_dir():
            continue
        name = PurePosixPath(info.filename)
        assert not name.is_absolute() and '..' not in name.parts, info.filename
        relative = PurePosixPath(*name.parts[1:])
        data = archive.read(info)
        (web / relative).parent.mkdir(parents=True, exist_ok=True)
        (web / relative).write_bytes(data)
        files[relative.as_posix()] = hashlib.sha256(data).hexdigest()
for required in ('LICENSE-APACHE', 'LICENSE-MIT', 'NOTICE'):
    assert required in files, f'build lacks upstream {required}'
metadata['zip_sha256'] = hashlib.sha256(zips[0].read_bytes()).hexdigest()
metadata['files'] = dict(sorted(files.items()))
shutil.copyfile(artifact / 'soundcraft-source.patch', custom / 'source.patch')
json.dump(metadata, open(custom / 'BUILD.json', 'w', encoding='utf-8'), indent=2)
print(f'Imported {len(files)} files from workflow run {metadata["workflow_run"]}')
