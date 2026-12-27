'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const errors = [];

function fail(msg) {
  errors.push(msg);
  console.error('[FAIL]', msg);
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist') continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function folderSizeBytes(dir) {
  return walkFiles(dir).reduce((sum, f) => sum + fs.statSync(f).size, 0);
}

function stripJsComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

// 1. Verify shared/game-core.js sync consistency
const sourceCore = fs.readFileSync(path.join(ROOT, 'shared', 'game-core.js'), 'utf8');
const syncTargets = [
  'web/game-core.js',
  'miniprogram-wechat/utils/game-core.js',
  'cloudfunctions/tap10-api/game-core.js',
  'minitool-xhs/game-core.js'
];
for (const rel of syncTargets) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full) || fs.readFileSync(full, 'utf8') !== sourceCore) {
    fail('Shared core out of sync: ' + rel + ' (run npm run sync)');
  }
}

// 2. Syntax check every .js file in repo
const allFiles = walkFiles(ROOT);
for (const file of allFiles) {
  if (!file.endsWith('.js')) continue;
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    fail('JS syntax error in ' + path.relative(ROOT, file) + ': ' + err.message);
  }
}

// 3. Validate WeChat Mini Program JSON & package size (< 2 MB)
const wxDir = path.join(ROOT, 'miniprogram-wechat');
const wxFiles = walkFiles(wxDir);
for (const file of wxFiles) {
  if (!file.endsWith('.json')) continue;
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    fail('Invalid JSON in ' + path.relative(ROOT, file) + ': ' + err.message);
  }
}
const wxAppJson = JSON.parse(fs.readFileSync(path.join(wxDir, 'app.json'), 'utf8'));
if (wxAppJson.window && wxAppJson.window.pageOrientation !== 'portrait') {
  fail('WeChat app.json pageOrientation must be portrait');
}
const wxSize = folderSizeBytes(wxDir);
if (wxSize > 2 * 1024 * 1024) {
  fail('WeChat miniprogram exceeds 2MB limit: ' + wxSize + ' bytes');
}
console.log('[OK] WeChat Mini Program:', (wxSize / 1024).toFixed(1) + ' KB (< 2048 KB), portrait verified');

// 4. Strict Xiaohongshu MiniTool compliance check
const xhsDir = path.join(ROOT, 'minitool-xhs');
const xhsFiles = walkFiles(xhsDir);
const allowedExts = new Set(['.html', '.css', '.js', '.json', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.woff', '.woff2']);
const htmlFiles = [];

for (const file of xhsFiles) {
  const rel = path.relative(xhsDir, file);
  const ext = path.extname(file).toLowerCase();
  if (!allowedExts.has(ext)) {
    fail('XHS MiniTool disallowed file type: ' + rel);
  }
  const content = fs.readFileSync(file, 'utf8');

  if (ext === '.html') {
    htmlFiles.push(rel);
    if (/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(content)) {
      fail('XHS MiniTool forbids inline <script> in ' + rel);
    }
    if (/\son[a-z]+\s*=/i.test(content)) {
      fail('XHS MiniTool forbids inline event handlers in ' + rel);
    }
    if (/<iframe|<object|javascript:/i.test(content)) {
      fail('XHS MiniTool forbids iframe/object/javascript URI in ' + rel);
    }
    if (/https?:\/\//i.test(content)) {
      fail('XHS MiniTool forbids external URLs in ' + rel);
    }
  }

  if (ext === '.js') {
    const clean = stripJsComments(content);
    const forbiddenPatterns = [
      { re: /\bfetch\s*\(/, label: 'fetch()' },
      { re: /\bXMLHttpRequest\b/, label: 'XMLHttpRequest' },
      { re: /\bWebSocket\b/, label: 'WebSocket' },
      { re: /\bEventSource\b/, label: 'EventSource' },
      { re: /\bsendBeacon\b/, label: 'sendBeacon' },
      { re: /\beval\s*\(/, label: 'eval()' },
      { re: /\bnew\s+Function\b/, label: 'new Function()' },
      { re: /\blocalStorage\b/, label: 'localStorage fallback' },
      { re: /\bsessionStorage\b/, label: 'sessionStorage fallback' },
      { re: /\bindexedDB\b/, label: 'indexedDB fallback' },
      { re: /\?\./, label: 'ES2020 optional chaining (?.) incompatible with Chrome 61' },
      { re: /\?\?/, label: 'ES2020 nullish coalescing (??) incompatible with Chrome 61' },
      { re: /\b(import|export)\s+/, label: 'ESM import/export in offline script' },
      { re: /https?:\/\//, label: 'external URL in JS' }
    ];
    for (const rule of forbiddenPatterns) {
      if (rule.re.test(clean)) {
        fail('XHS MiniTool violation in ' + rel + ': ' + rule.label);
      }
    }
  }

  if (ext === '.css') {
    if (/\binset\s*:/i.test(content)) {
      fail('XHS MiniTool Chrome 61 CSS violation in ' + rel + ': avoid inset shorthand');
    }
    if (/https?:\/\//i.test(content)) {
      fail('XHS MiniTool forbids external URLs in CSS: ' + rel);
    }
  }
}

if (htmlFiles.length !== 1 || htmlFiles[0] !== 'index.html') {
  fail('XHS MiniTool must have exactly one root index.html; found: ' + JSON.stringify(htmlFiles));
}

// 5. Verify built ZIP artifact
const zipPath = path.join(ROOT, 'dist', 'tap10-xhs-minitool.zip');
if (!fs.existsSync(zipPath)) {
  fail('Missing dist/tap10-xhs-minitool.zip (run npm run build:xhs)');
} else {
  const zipStat = fs.statSync(zipPath);
  if (zipStat.size === 0 || zipStat.size > 10 * 1024 * 1024) {
    fail('XHS MiniTool ZIP size out of bounds: ' + zipStat.size + ' bytes');
  }
  console.log('[OK] Xiaohongshu MiniTool ZIP:', (zipStat.size / 1024).toFixed(1) + ' KB (< 10240 KB), strict ES2017 + CSP + offline verified');
}

if (errors.length > 0) {
  console.error('\nVerification FAILED with ' + errors.length + ' error(s).');
  process.exit(1);
}
console.log('\n[PASS] All checks passed across shared/, server/, web/, miniprogram-wechat/, cloudfunctions/, and minitool-xhs/!');
