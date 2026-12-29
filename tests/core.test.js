'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../shared/game-core');

test('Jump-Jump one-button dual play evaluates tap, perfect combo, good, and overheat accurately', () => {
  const tap = core.evaluateChargeRelease(60, 2, 'solo');
  assert.equal(tap.kind, 'tap');
  assert.equal(tap.gain, 1);
  assert.equal(tap.nextCombo, 2);

  const p1 = core.evaluateChargeRelease(520, 0, 'solo');
  assert.equal(p1.kind, 'perfect');
  assert.equal(p1.isPerfect, true);
  assert.equal(p1.gain, 28);
  assert.equal(p1.nextCombo, 1);

  const p2 = core.evaluateChargeRelease(560, p1.nextCombo, 'solo');
  assert.equal(p2.isPerfect, true);
  assert.ok(p2.gain > p1.gain);
  assert.equal(p2.nextCombo, 2);

  const over = core.evaluateChargeRelease(1060, 3, 'solo');
  assert.equal(over.kind, 'overheat');
  assert.equal(over.isOverheat, true);
  assert.ok(over.gain < 0);
  assert.equal(over.nextCombo, 0);

  const bombPerfect = core.evaluateChargeRelease(550, 0, 'bomb');
  assert.equal(bombPerfect.kind, 'perfect');
  assert.equal(bombPerfect.gain, core.BOMB_PK_CONFIG.chargePerfectGain);
});

test('lossless speedrun rankScore always ranks faster bursts higher and above unburst runs', () => {
  const fast = core.toRankScore(true, 4480, 305);
  const medium = core.toRankScore(true, 6820, 300);
  const unburst = core.toRankScore(false, null, 295);

  assert.ok(fast > medium);
  assert.ok(medium > unburst);

  const decodedFast = core.parseRankScore(fast);
  assert.equal(decodedFast.burst, true);
  assert.equal(decodedFast.burstMs, 4480);
  assert.equal(decodedFast.label, '4.48s');

  const decodedUnburst = core.parseRankScore(unburst);
  assert.equal(decodedUnburst.burst, false);
  assert.equal(decodedUnburst.pressure, 295);

  assert.equal(core.getTier(fast).grade, 'SSS');
  assert.equal(core.getTier(unburst).grade, 'B');
});

test('balloon skins unlock progressively by milestones without any coin shop', () => {
  assert.deepEqual(core.getUnlockedSkinIds({}), ['classic']);
  const ids = core.getUnlockedSkinIds({
    burstCount: 2,
    maxCombo: 4,
    bestBurstMs: 5200,
    pkWins: 1
  });
  assert.equal(ids.length, core.BALLOON_SKINS.length);
});

test('daily balloon seed is deterministic per Shanghai date and never leaks threshold in hidden visuals', () => {
  const s1 = core.createDailyBalloonSeed('2026-12-29');
  const s2 = core.createDailyBalloonSeed('2026-12-29');
  assert.equal(s1.secretLimit, s2.secretLimit);
  assert.ok(s1.pressure < s1.secretLimit);

  const vis = core.getHiddenBalloonVisual(s1.pressure, s1.secretLimit);
  assert.equal(vis.burst, false);
  assert.equal(vis.secretLimit, undefined);
  assert.ok(vis.scale > 0.54 && vis.scale < 1.3);
});

test('auditSafeMode restricts post text to preset slogans and blocks spam terms', () => {
  const safe = core.sanitizePostText('随意输入一段文本', true, core.ROAST_REACTIONS);
  assert.equal(safe, core.ROAST_REACTIONS[0]);
  assert.equal(core.sanitizePostText('加微信免费领皮肤', false), '');
});
