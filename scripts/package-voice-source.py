#!/usr/bin/env python3
"""Package corresponding source (including local patch) for the AGPL offer.

Only Git tracked and non-ignored untracked files are included. Fail closed if
an unexpected untracked file is present: data, credentials and build output
must never be part of the public source archive.
"""
from pathlib import Path
import argparse
import subprocess
import tarfile

root = Path(__file__).resolve().parent.parent
tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=root).decode().split('\0')
untracked = subprocess.check_output(
    ['git', 'ls-files', '--others', '--exclude-standard', '-z'], cwd=root
).decode().split('\0')
allowed_new = {
    'Dockerfile.voice-autostart',
    'scripts/package-voice-source.py',
    'docs/voice-autostart-deployment.md',
    'packages/web/src/components/voice/ScreenShareSetup.test.tsx',
    'packages/web/src/utils/screenShare.publishCancellation.test.ts',
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--custom', action='store_true', help='Package Interface Studio plus the accepted voice patch')
args = parser.parse_args()
if args.custom:
    allowed_new.update({
        'Dockerfile.custom',
        'docs/backspace-custom.md',
        'scripts/add-studio-locales.py',
        'packages/web/src/components/modals/settingsPanels/InterfaceStudio.tsx',
        'packages/web/src/components/modals/settingsPanels/InterfaceStudio.test.tsx',
        'packages/web/src/hooks/useMotionPreference.ts',
        'packages/web/src/hooks/useMotionPreference.test.tsx',
        'packages/web/src/platform/appearance.ts',
        'packages/web/src/platform/appearance.test.ts',
        'packages/web/src/stores/appearanceStore.ts',
        'packages/web/src/stores/appearanceStore.test.ts',
        'packages/web/src/styles/appearance.css',
    })
prefix = 'backspace-custom' if args.custom else 'backspace-voice-autostart'
unknown = set(filter(None, untracked)) - allowed_new
if unknown:
    raise SystemExit('Unexpected untracked source paths: ' + ', '.join(sorted(unknown)))
files = sorted(set(filter(None, tracked + untracked)))
output = root / f'packages/web/dist/source/{prefix}.tar.gz'
output.parent.mkdir(parents=True, exist_ok=True)
with tarfile.open(output, 'w:gz', format=tarfile.PAX_FORMAT) as archive:
    for relative in files:
        target = root / relative
        if not target.is_file():
            raise SystemExit('Missing source file: ' + relative)
        archive.add(target, arcname=prefix + '/' + relative, recursive=False)
print(f'Packaged {len(files)} source files: {output.relative_to(root)}')
