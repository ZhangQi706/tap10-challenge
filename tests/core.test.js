'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../shared/game-core');

test('tiers map scores to expected ranks', () => {
  assert.equal(core.getTier(30).grade, 'C');
  assert.equal(core.getTier(50).grade, 'B');
  assert.equal(core.getTier(65).grade, 'A');
  assert.equal(core.getTier(80).grade, 'S');
  assert.equal(core.getTier(95).grade, 'SS');
  assert.equal(core.getTier(120).grade, 'SSS');
});

test('validateRun enforces anti-cheat bounds and split sums', () => {
  assert.equal(core.validateRun(88, [9, 9, 9, 9, 8, 9, 9, 8, 9, 9], 10000).ok, true);
  assert.equal(core.validateRun(0, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 10000).ok, false);
  assert.equal(core.validateRun(260, null, 10000).ok, false);
  assert.equal(core.validateRun(50, [30, 5, 5, 5, 5, 0, 0, 0, 0, 0], 10000).ok, false);
  assert.equal(core.validateRun(50, [4, 4, 4, 4, 4, 4, 4, 4, 4, 4], 10000).ok, false);
  assert.equal(core.validateRun(50, [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 5000).ok, false);
});

test('challenge code encodes and decodes cleanly even inside full comments', () => {
  const splits = [8, 9, 10, 9, 8, 9, 9, 8, 9, 11];
  const score = splits.reduce((a, b) => a + b, 0);
  const code = core.encodeChallengeCode(score, splits);
  assert.match(code, /^T10-90-[0-9A-Z]{10}-[0-9A-Z]{2}$/);

  const comment = '我 10 秒大拇指点了 90 下！来挑战：' + code + ' #10秒挑战';
  const decoded = core.decodeChallengeCode(comment);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.score, 90);
  assert.deepEqual(decoded.splits, splits);

  // Tampered checksum rejected
  const tampered = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  assert.equal(core.decodeChallengeCode(tampered).ok, false);
});

test('shadow progress interpolates monotonically across 10 seconds', () => {
  const splits = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10];
  assert.equal(core.getShadowProgress(splits, 0), 0);
  assert.equal(core.getShadowProgress(splits, 5000), 50);
  assert.equal(core.getShadowProgress(splits, 10000), 100);
});

test('auditSafeMode restricts post text to preset slogans and blocks spam terms', () => {
  const safe = core.sanitizePostText('任意输入', true);
  assert.ok(core.PRESET_SLOGANS.includes(safe));
  assert.equal(core.sanitizePostText('加微信代刷手速', false), '');
  assert.equal(core.sanitizePostText('今天大拇指状态超好！', false), '今天大拇指状态超好！');
});
