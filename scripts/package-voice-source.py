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
import io
import json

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
parser.add_argument('--custom', action='store_true', help='Package full Backspace Custom source: Interface/Profile Studio and accepted voice patch')
args = parser.parse_args()
if args.custom:
    allowed_new.update({
        'Dockerfile.custom',
        'docs/staging-media-smoke.md',
        'docs/backspace-custom-profile-studio.md',
        'scripts/add-profile-studio-locales.py',
        'packages/server/drizzle/0018_profile_studio.sql',
        'packages/server/drizzle/meta/0018_snapshot.json',
        'packages/shared/src/profileStyle.ts',
        'packages/web/src/components/modals/settingsPanels/AccountPanel.profileStudio.test.tsx',
        'packages/web/src/components/modals/UserProfileModal.profileStudio.test.tsx',
        'packages/web/src/components/modals/settingsPanels/ProfileStudio.tsx',
        'packages/web/src/components/modals/settingsPanels/ProfileStudio.test.tsx',
        'packages/web/src/styles/profileStudio.css',
        'packages/web/src/utils/profilePresentation.ts',
        'packages/web/src/utils/profilePresentation.test.ts',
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
manifest = {
    'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root).decode().strip(),
    'worktreeDirty': bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=root).strip()),
    'sourceScope': 'complete Git source including shared/server/migrations/frontend',
    'customBuild': args.custom,
    'fileCount': len(files),
}
with tarfile.open(output, 'w:gz', format=tarfile.PAX_FORMAT) as archive:
    data = json.dumps(manifest, indent=2).encode()
    info = tarfile.TarInfo(prefix + '/SOURCE_BUILD.json')
    info.size = len(data)
    info.mode = 0o644
    archive.addfile(info, io.BytesIO(data))
    for relative in files:
        target = root / relative
        if not target.is_file():
            raise SystemExit('Missing source file: ' + relative)
        archive.add(target, arcname=prefix + '/' + relative, recursive=False)
print(f'Packaged {len(files)} source files: {output.relative_to(root)}')
