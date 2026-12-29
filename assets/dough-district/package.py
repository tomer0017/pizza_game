"""Package the complete reviewed delivery without dependencies."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent
report = json.loads((root / 'qa-report.json').read_text())
if report['missing'] or report['transparentEdges']:
    raise SystemExit('Refusing to package incomplete or clipped artwork')
manifest = json.loads((root / 'manifest.json').read_text())
for asset in manifest['assets']:
    for kind in ('png', 'webp'):
        if not (root / asset[kind]).is_file():
            raise SystemExit(f'Missing export: {asset[kind]}')
destination = root / 'dough-district-production-assets.zip'
with ZipFile(destination, 'w', ZIP_DEFLATED, compresslevel=6) as archive:
    for folder in ('source', 'masters', 'webp', 'previews'):
        for path in sorted((root / folder).rglob('*')):
            if path.is_file():
                archive.write(path, Path('dough-district') / path.relative_to(root))
    for name in ('README.md', 'manifest.json', 'qa-report.json', 'prompts.json', 'additional-prompts.json', 'revisions.json', 'build.mjs', 'verify.mjs', 'package.py'):
        if (root / name).is_file():
            archive.write(root / name, Path('dough-district') / name)
with ZipFile(destination) as archive:
    failure = archive.testzip()
    if failure:
        raise SystemExit(f'ZIP integrity error: {failure}')
print(f'{destination}: {destination.stat().st_size:,} bytes; {len(manifest["assets"])} assets')
