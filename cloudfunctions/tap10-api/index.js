'use strict';

const cloud = require('wx-server-sdk');
const core = require('./game-core');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

async function checkWechatContentSecurity(text, openid) {
  try {
    const res = await cloud.openapi.security.msgSecCheck({
      content: text,
      version: 2,
      scene: 3,
      openid
    });
    if (res && res.result && res.result.suggest && res.result.suggest !== 'pass') {
      return false;
    }
    return true;
  } catch (_err) {
    return !core.containsBlockedTerm(text);
  }
}

function formatDailyPublic(daily, userId, now) {
  const uid = String(userId || '').trim().slice(0, 48);
  const waves = daily.userWaves || {};
  const w = (uid && waves[uid]) || { count: 0, resetAt: 0, totalSafe: 0 };
  const expired = w.resetAt && now >= w.resetAt;
  const used = expired ? 0 : (w.count || 0);
  const maxPumps = core.DAILY_BALLOON_CONFIG.maxPumpsPerWave;
  const remaining = Math.max(0, maxPumps - used);
  const cooldownMs = remaining === 0 && !expired && w.resetAt > now ? (w.resetAt - now) : 0;
  const visual = core.getHiddenBalloonVisual(daily.pressure, daily.secretLimit, 'classic');

  const roasts = (daily.roasts || []).slice(0, 30).map((r) => ({
    id: r.id,
    userId: r.userId,
    nickname: r.nickname,
    avatar: r.avatar || '😊',
    text: r.text,
    likes: r.likes || 0,
    liked: Boolean(uid && Array.isArray(r.likedBy) && r.likedBy.includes(uid)),
    createdAt: r.createdAt
  }));

  return {
    dateKey: daily.dateKey,
    balloonNo: daily.balloonNo,
    pressure: daily.pressure,
    participants: daily.participants || 1,
    exploded: Boolean(daily.exploded),
    scale: visual.scale,
    dangerLevel: visual.dangerLevel,
    tensionText: visual.tensionText,
    nextRefreshMs: core.getMsUntilNextShanghaiMidnight(now),
    myWaveLimit: maxPumps,
    myWaveRemaining: remaining,
    myCooldownMs: cooldownMs,
    mySafePumps: w.totalSafe || 0,
    culprit: daily.exploded ? daily.culprit : null,
    laughs: daily.laughs || 0,
    myLaughCount: (daily.laughCounts && uid) ? (daily.laughCounts[uid] || 0) : 0,
    recentPumps: (daily.recentPumps || []).slice(0, 12),
    roasts
  };
}

async function ensureDailyDoc(now) {
  const dateKey = core.getShanghaiDateKey(now);
  const col = db.collection('tap10_daily_balloons');
  const existing = await col.where({ dateKey }).limit(1).get();
  if (existing.data && existing.data.length > 0) {
    return existing.data[0];
  }
  const seed = core.createDailyBalloonSeed(dateKey);
  seed.userWaves = {};
  seed.laughCounts = {};
  const added = await col.add({ data: seed });
  return Object.assign({ _id: added._id }, seed);
}

async function handleSubmitScore(event, openid) {
  const userId = openid || String(event.userId || '').slice(0, 48);
  const nickname = core.sanitizeNickname(event.nickname);
  const avatar = String(event.avatar || '🎈').slice(0, 4);
  const check = core.validateSpeedRun(event);
  if (!check.ok) return { ok: false, error: check.reason };

  const now = Date.now();
  const rankScore = check.rankScore;
  const tier = core.getTier(rankScore);
  const skinId = core.getSkinById(event.skinId).id;
  const col = db.collection('tap10_scores');
  const existing = await col.where({ userId }).limit(1).get();
  let isNewBest = false;
  let bestRankScore = rankScore;
  let bestBurstMs = check.burstMs;

  if (!existing.data || existing.data.length === 0) {
    isNewBest = true;
    await col.add({
      data: {
        userId,
        nickname,
        avatar,
        skinId,
        burst: check.burst,
        burstMs: check.burstMs,
        pressure: check.pressure,
        rankScore,
        tier,
        platform: 'wechat',
        updatedAt: now,
        dayRankScore: rankScore,
        dayBurst: check.burst,
        dayBurstMs: check.burstMs,
        dayPressure: check.pressure,
        dayUpdatedAt: now,
        weekRankScore: rankScore,
        weekBurst: check.burst,
        weekBurstMs: check.burstMs,
        weekPressure: check.pressure,
        weekUpdatedAt: now
      }
    });
  } else {
    const doc = existing.data[0];
    bestRankScore = doc.rankScore || 0;
    bestBurstMs = doc.burstMs || null;
    const patch = { nickname, avatar, skinId, platform: 'wechat' };
    if (rankScore > (doc.rankScore || 0)) {
      isNewBest = true;
      bestRankScore = rankScore;
      bestBurstMs = check.burstMs;
      patch.burst = check.burst;
      patch.burstMs = check.burstMs;
      patch.pressure = check.pressure;
      patch.rankScore = rankScore;
      patch.tier = tier;
      patch.updatedAt = now;
    }
    if (!doc.dayUpdatedAt || now - doc.dayUpdatedAt > DAY_MS || rankScore > (doc.dayRankScore || 0)) {
      patch.dayRankScore = rankScore;
      patch.dayBurst = check.burst;
      patch.dayBurstMs = check.burstMs;
      patch.dayPressure = check.pressure;
      patch.dayUpdatedAt = now;
    }
    if (!doc.weekUpdatedAt || now - doc.weekUpdatedAt > WEEK_MS || rankScore > (doc.weekRankScore || 0)) {
      patch.weekRankScore = rankScore;
      patch.weekBurst = check.burst;
      patch.weekBurstMs = check.burstMs;
      patch.weekPressure = check.pressure;
      patch.weekUpdatedAt = now;
    }
    await col.doc(doc._id).update({ data: patch });
  }

  const higherRes = await col.where({ rankScore: _.gt(bestRankScore) }).count();
  const totalRes = await col.count();
  return {
    ok: true,
    isNewBest,
    burst: check.burst,
    burstMs: check.burstMs,
    pressure: check.pressure,
    rankScore,
    bestRankScore,
    bestBurstMs,
    rank: (higherRes.total || 0) + 1,
    totalPlayers: totalRes.total || 1,
    tier
  };
}

async function handleGetLeaderboard(event, openid) {
  const period = ['day', 'week', 'all'].includes(event.period) ? event.period : 'day';
  const limit = Math.max(1, Math.min(100, Number(event.limit) || 50));
  const userId = openid || String(event.userId || '').slice(0, 48);
  const now = Date.now();
  const col = db.collection('tap10_scores');

  let query = col;
  let scoreField = 'rankScore';
  let timeField = 'updatedAt';
  if (period === 'day') {
    query = col.where({ dayUpdatedAt: _.gte(now - DAY_MS) });
    scoreField = 'dayRankScore';
    timeField = 'dayUpdatedAt';
  } else if (period === 'week') {
    query = col.where({ weekUpdatedAt: _.gte(now - WEEK_MS) });
    scoreField = 'weekRankScore';
    timeField = 'weekUpdatedAt';
  }

  const [listRes, totalRes] = await Promise.all([
    query.orderBy(scoreField, 'desc').orderBy(timeField, 'asc').limit(limit).get(),
    query.count()
  ]);

  let myRank = null;
  let myBest = null;
  const list = (listRes.data || []).map((doc, idx) => {
    const rs = Number(doc[scoreField]) || 0;
    const parsed = core.parseRankScore(rs);
    if (userId && doc.userId === userId) {
      myRank = idx + 1;
      myBest = parsed.label;
    }
    return {
      rank: idx + 1,
      userId: doc.userId,
      nickname: doc.nickname,
      avatar: doc.avatar || '🎈',
      skinId: doc.skinId || 'classic',
      rankScore: rs,
      burst: parsed.burst,
      burstMs: parsed.burstMs,
      pressure: parsed.pressure,
      displayScore: parsed.label,
      tier: core.getTier(rs),
      updatedAt: doc[timeField] || doc.updatedAt
    };
  });

  return {
    ok: true,
    period,
    totalPlayers: totalRes.total || list.length,
    myRank,
    myBest,
    list
  };
}

async function handlePumpDaily(event, openid) {
  const now = Date.now();
  const userId = openid || String(event.userId || '').slice(0, 48);
  const nickname = core.sanitizeNickname(event.nickname);
  const avatar = String(event.avatar || '😊').slice(0, 4);
  const countReq = Math.max(1, Math.min(core.DAILY_BALLOON_CONFIG.maxPumpsPerWave, Math.floor(Number(event.count) || 1)));
  const doc = await ensureDailyDoc(now);
  const col = db.collection('tap10_daily_balloons');

  if (doc.exploded) {
    return { ok: false, alreadyExploded: true, error: '今日全服气球已经被打爆啦！', daily: formatDailyPublic(doc, userId, now) };
  }

  const waves = doc.userWaves || {};
  const w = waves[userId] || { count: 0, resetAt: 0, totalSafe: 0 };
  if (w.resetAt && now >= w.resetAt) {
    w.count = 0;
    w.resetAt = 0;
  }
  const rem = Math.max(0, core.DAILY_BALLOON_CONFIG.maxPumpsPerWave - w.count);
  if (rem <= 0) {
    return { ok: false, cooldown: true, error: '本轮 10 下额度已用完，稍后再来！', daily: formatDailyPublic(doc, userId, now) };
  }

  const count = Math.min(countReq, rem);
  if (!w.participated) {
    w.participated = true;
    doc.participants = (doc.participants || 0) + 1;
  }
  w.count += count;
  if (w.count >= core.DAILY_BALLOON_CONFIG.maxPumpsPerWave) {
    w.resetAt = now + core.DAILY_BALLOON_CONFIG.cooldownMs;
  }

  let triggeredExplosion = false;
  let applied = 0;
  for (let i = 0; i < count; i++) {
    doc.pressure += 1;
    applied += 1;
    if (doc.pressure >= doc.secretLimit) {
      triggeredExplosion = true;
      break;
    }
  }

  const recentPumps = Array.isArray(doc.recentPumps) ? doc.recentPumps.slice() : [];
  if (triggeredExplosion) {
    doc.exploded = true;
    doc.culprit = {
      userId,
      nickname,
      avatar,
      excuse: core.SHAME_EXCUSES[0],
      fatalPressure: doc.pressure,
      explodedAt: now
    };
    doc.laughs = 1;
    doc.laughCounts = {};
    doc.roasts = [
      { id: 'r_seed_1', userId: 'crowd', nickname: '吃瓜群众', avatar: '🍉', text: '哈哈哈哈哈哈直接炸了', likes: 12, likedBy: [], createdAt: now }
    ];
    recentPumps.unshift({ nickname, avatar, count: applied, safe: false, text: '💥 第 ' + doc.pressure + ' 下亲手把今日气球打爆了！', createdAt: now });
  } else {
    w.totalSafe = (w.totalSafe || 0) + applied;
    recentPumps.unshift({ userId, nickname, avatar, count: applied, safe: true, text: '冒险打了 ' + applied + ' 下安全撤退', createdAt: now });
  }

  waves[userId] = w;
  doc.userWaves = waves;
  doc.recentPumps = recentPumps.slice(0, 25);

  await col.doc(doc._id).update({
    data: {
      pressure: doc.pressure,
      participants: doc.participants,
      exploded: doc.exploded,
      culprit: doc.culprit || null,
      laughs: doc.laughs || 0,
      laughCounts: doc.laughCounts || {},
      roasts: doc.roasts || [],
      recentPumps: doc.recentPumps,
      userWaves: doc.userWaves
    }
  });

  return { ok: true, applied, triggeredExplosion, daily: formatDailyPublic(doc, userId, now) };
}

async function handleLaughDaily(event, openid) {
  const now = Date.now();
  const userId = openid || String(event.userId || '').slice(0, 48);
  const doc = await ensureDailyDoc(now);
  if (!doc.exploded || !doc.culprit) return { ok: false, error: '今日气球还没爆呢' };
  const laughCounts = doc.laughCounts || {};
  const prev = laughCounts[userId] || 0;
  if (prev < 20) {
    laughCounts[userId] = prev + 1;
    doc.laughs = (doc.laughs || 0) + 1;
    doc.laughCounts = laughCounts;
    await db.collection('tap10_daily_balloons').doc(doc._id).update({
      data: { laughs: doc.laughs, laughCounts }
    });
  }
  return { ok: true, laughs: doc.laughs, daily: formatDailyPublic(doc, userId, now) };
}

async function handlePostRoast(event, openid) {
  const now = Date.now();
  const userId = openid || String(event.userId || '').slice(0, 48);
  const nickname = core.sanitizeNickname(event.nickname);
  const avatar = String(event.avatar || '😊').slice(0, 4);
  const doc = await ensureDailyDoc(now);
  const allowed = doc.exploded ? core.ROAST_REACTIONS : core.PRESET_SLOGANS;
  const text = core.sanitizePostText(event.text, Boolean(event.auditSafeMode), allowed);
  if (!text) return { ok: false, error: '文案包含不支持的词汇' };
  if (!event.auditSafeMode && openid) {
    const safe = await checkWechatContentSecurity(text, openid);
    if (!safe) return { ok: false, error: '内容未通过微信安全检测' };
  }
  const roast = {
    id: 'r_' + Math.random().toString(36).slice(2, 10),
    userId,
    nickname,
    avatar,
    text,
    likes: 0,
    likedBy: [],
    createdAt: now
  };
  const roasts = [roast].concat(Array.isArray(doc.roasts) ? doc.roasts : []).slice(0, 60);
  doc.roasts = roasts;
  await db.collection('tap10_daily_balloons').doc(doc._id).update({ data: { roasts } });
  return { ok: true, daily: formatDailyPublic(doc, userId, now) };
}

async function handleLikeRoast(event, openid) {
  const now = Date.now();
  const userId = openid || String(event.userId || '').slice(0, 48);
  const doc = await ensureDailyDoc(now);
  const roasts = Array.isArray(doc.roasts) ? doc.roasts.slice() : [];
  const item = roasts.find((r) => r.id === event.roastId);
  if (!item) return { ok: false, error: '评论不存在' };
  if (!Array.isArray(item.likedBy)) item.likedBy = [];
  const idx = item.likedBy.indexOf(userId);
  let liked;
  if (idx >= 0) {
    item.likedBy.splice(idx, 1);
    item.likes = Math.max(0, (item.likes || 1) - 1);
    liked = false;
  } else {
    item.likedBy.push(userId);
    item.likes = (item.likes || 0) + 1;
    liked = true;
  }
  await db.collection('tap10_daily_balloons').doc(doc._id).update({ data: { roasts } });
  return { ok: true, roastId: item.id, likes: item.likes, liked };
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID || '';
  const action = event && event.action;

  try {
    if (action === 'bootstrap') {
      const now = Date.now();
      const [leaderboard, dailyDoc] = await Promise.all([
        handleGetLeaderboard({ period: event.period || 'day', userId: event.userId }, openid),
        ensureDailyDoc(now)
      ]);
      return {
        ok: true,
        onlineCount: 1,
        leaderboard,
        dailyBalloon: formatDailyPublic(dailyDoc, openid || event.userId, now)
      };
    }
    if (action === 'submitScore') return await handleSubmitScore(event, openid);
    if (action === 'getLeaderboard') return await handleGetLeaderboard(event, openid);
    if (action === 'getDailyBalloon') {
      const now = Date.now();
      const doc = await ensureDailyDoc(now);
      return { ok: true, daily: formatDailyPublic(doc, openid || event.userId, now) };
    }
    if (action === 'pumpDailyBalloon') return await handlePumpDaily(event, openid);
    if (action === 'laughDailyCulprit') return await handleLaughDaily(event, openid);
    if (action === 'postDailyRoast') return await handlePostRoast(event, openid);
    if (action === 'likeDailyRoast') return await handleLikeRoast(event, openid);
    return { ok: false, error: '未知接口 action: ' + String(action) };
  } catch (err) {
    return { ok: false, error: (err && err.message) || '云函数执行异常' };
  }
};
