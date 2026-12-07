#!/usr/bin/env python3
"""Pack remote-helper/ into public/vibe-remote.zip (served at /vibe-remote.zip)."""
import os, zipfile, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'remote-helper'
out = root / 'public' / 'vibe-remote.zip'
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for p in sorted(src.iterdir()):
        if p.name in ('node_modules', 'package-lock.json') or p.name.startswith('.'):
            continue
        info = zipfile.ZipInfo(f'VIBE Remote/{p.name}', date_time=(2026, 1, 1, 0, 0, 0))
        mode = 0o755 if os.access(p, os.X_OK) else 0o644
        info.external_attr = (0o100000 | mode) << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, p.read_bytes())
print(out, out.stat().st_size, 'bytes')
