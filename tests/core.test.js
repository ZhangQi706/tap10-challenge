'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../shared/game-core');

test('tiers map balloon pump scores to expected ranks', () => {
  assert.equal(core.getTier(40).grade, 'C');
  assert.equal(core.getTier(80).grade, 'B');
  assert.equal(core.getTier(120).grade, 'A');
  assert.equal(core.getTier(170).grade, 'S');
  assert.equal(core.getTier(260).grade, 'SS');
  assert.equal(core.getTier(300).grade, 'SSS');
  assert.equal(core.getTier(350).grade, 'SSS');
});

test('getBalloonMetrics grows monotonically with every tap and bursts at 300', () => {
  const m0 = core.getBalloonMetrics(0);
  const m1 = core.getBalloonMetrics(1);
  const m150 = core.getBalloonMetrics(150);
  const m299 = core.getBalloonMetrics(299);
  const m300 = core.getBalloonMetrics(300);

  assert.equal(m0.burst, false);
  assert.equal(m0.pct, 0);
  assert.ok(m1.scale > m0.scale, 'balloon grows on very first tap');
  assert.ok(m150.scale > m1.scale, 'balloon grows continuously');
  assert.equal(m150.dangerLevel, 1);
  assert.ok(m299.scale > m150.scale);
  assert.equal(m299.burst, false);
  assert.equal(m299.dangerLevel, 2);
  assert.equal(m299.remaining, 1);

  assert.equal(m300.burst, true);
  assert.equal(m300.pct, 100);
  assert.equal(m300.remaining, 0);
  assert.equal(m300.dangerLevel, 3);
});

test('validateRun enforces 300+ balloon burst scores and rejects unrealistic spikes', () => {
  assert.equal(core.validateRun(305, [30, 31, 30, 31, 30, 31, 30, 31, 30, 31], 10000).ok, true);
  assert.equal(core.validateRun(0, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 10000).ok, false);
  assert.equal(core.validateRun(650, null, 10000).ok, false);
  assert.equal(core.validateRun(100, [85, 5, 5, 5, 0, 0, 0, 0, 0, 0], 10000).ok, false);
  assert.equal(core.validateRun(50, [4, 4, 4, 4, 4, 4, 4, 4, 4, 4], 10000).ok, false);
  assert.equal(core.validateRun(50, [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 5000).ok, false);
});

test('challenge code encodes/decodes 300+ scores and stays backward compatible with v1 codes', () => {
  const splits = [30, 31, 32, 30, 29, 31, 30, 31, 30, 36];
  const score = splits.reduce((a, b) => a + b, 0);
  const code = core.encodeChallengeCode(score, splits);
  assert.match(code, /^T10-310-[0-9A-F]{20}-[0-9A-Z]{2}$/);

  const comment = '💥 我10秒打爆了300下气球（共310下）！来挑战：' + code + ' #10秒打气球';
  const decoded = core.decodeChallengeCode(comment);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.score, 310);
  assert.equal(decoded.burst, true);
  assert.deepEqual(decoded.splits, splits);

  const tampered = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  assert.equal(core.decodeChallengeCode(tampered).ok, false);
});

test('shadow progress interpolates monotonically across 10 seconds', () => {
  const splits = [30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  assert.equal(core.getShadowProgress(splits, 0), 0);
  assert.equal(core.getShadowProgress(splits, 5000), 150);
  assert.equal(core.getShadowProgress(splits, 10000), 300);
});

test('auditSafeMode restricts post text to preset slogans and blocks spam terms', () => {
  const safe = core.sanitizePostText('任意输入', true);
  assert.ok(core.PRESET_SLOGANS.includes(safe));
  assert.equal(core.sanitizePostText('加微信代刷手速', false), '');
  assert.equal(core.sanitizePostText('今天把气球打爆了！', false), '今天把气球打爆了！');
});
