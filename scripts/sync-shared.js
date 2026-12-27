'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'shared', 'game-core.js');
const TARGETS = [
  path.join(ROOT, 'web', 'game-core.js'),
  path.join(ROOT, 'miniprogram-wechat', 'utils', 'game-core.js'),
  path.join(ROOT, 'cloudfunctions', 'tap10-api', 'game-core.js'),
  path.join(ROOT, 'minitool-xhs', 'game-core.js')
];

const content = fs.readFileSync(SOURCE, 'utf8');
for (const target of TARGETS) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  console.log('[sync] updated', path.relative(ROOT, target));
}
