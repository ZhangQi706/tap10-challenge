'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'minitool-xhs');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_ZIP = path.join(DIST_DIR, 'tap10-xhs-minitool.zip');

fs.mkdirSync(DIST_DIR, { recursive: true });

// Use Python stdlib zipfile to guarantee POSIX forward slashes and verify read-back integrity
const pyCode = [
  'import os, sys, zipfile',
  'src = sys.argv[1]',
  'out = sys.argv[2]',
  'allowed = {".html", ".css", ".js", ".json", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2"}',
  'entries = []',
  'for root, dirs, files in os.walk(src):',
  '    dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d != "__MACOSX")',
  '    for fname in sorted(files):',
  '        if fname.startswith("."):',
  '            continue',
  '        full = os.path.join(root, fname)',
  '        rel = os.path.relpath(full, src).replace(os.sep, "/")',
  '        ext = os.path.splitext(fname)[1].lower()',
  '        if ext not in allowed:',
  '            raise SystemExit("Disallowed file extension in minitool-xhs: " + rel)',
  '        entries.append((full, rel))',
  'if not any(rel == "index.html" for _, rel in entries):',
  '    raise SystemExit("Missing root index.html in minitool-xhs")',
  'with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:',
  '    for full, rel in entries:',
  '        zf.write(full, arcname=rel)',
  'with zipfile.ZipFile(out, "r") as zf:',
  '    bad = zf.testzip()',
  '    if bad is not None:',
  '        raise SystemExit("Corrupt zip member: " + bad)',
  '    names = zf.namelist()',
  '    if any("\\\\" in n or n.startswith("/") or ".." in n for n in names):',
  '        raise SystemExit("Invalid zip entry path")',
  '    total_uncompressed = sum(info.file_size for info in zf.infolist())',
  '    zip_bytes = os.path.getsize(out)',
  '    print(f"[build:xhs] {out}")',
  '    print(f"[build:xhs] entries={len(names)} ({names}) zip={zip_bytes}B uncompressed={total_uncompressed}B")'
].join('\n');

execFileSync('python3', ['-c', pyCode, SRC_DIR, OUT_ZIP], { stdio: 'inherit' });
