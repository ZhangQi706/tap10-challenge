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
      scene: 3, // 3 = 论坛/社区
      openid
    });
    if (res && res.result && res.result.suggest && res.result.suggest !== 'pass') {
      return false;
    }
    return true;
  } catch (_err) {
    // 开发者工具本地未开通安全检测时，降级由本地敏感词校验兜底
    return !core.containsBlockedTerm(text);
  }
}

async function handleSubmitScore(event, openid) {
  const userId = openid || String(event.userId || '').slice(0, 48);
  const nickname = core.sanitizeNickname(event.nickname);
  const score = Number(event.score);
  const splits = core.normalizeSplits(event.splits, score);
  const check = core.validateRun(score, splits, event.durationMs);
  if (!check.ok) return { ok: false, error: check.reason };

  const now = Date.now();
  const tier = core.getTier(score);
  const challengeCode = core.encodeChallengeCode(score, splits);
  const col = db.collection('tap10_scores');
  const existing = await col.where({ userId }).limit(1).get();
  let isNewBest = false;
  let bestScore = score;

  if (!existing.data || existing.data.length === 0) {
    isNewBest = true;
    await col.add({
      data: {
        userId,
        nickname,
        score,
        splits,
        challengeCode,
        tier,
        platform: 'wechat',
        updatedAt: now,
        dayScore: score,
        daySplits: splits,
        dayUpdatedAt: now,
        weekScore: score,
        weekSplits: splits,
        weekUpdatedAt: now
      }
    });
  } else {
    const doc = existing.data[0];
    bestScore = doc.score;
    const patch = { nickname, platform: 'wechat' };
    if (score > doc.score) {
      isNewBest = true;
      bestScore = score;
      patch.score = score;
      patch.splits = splits;
      patch.challengeCode = challengeCode;
      patch.tier = tier;
      patch.updatedAt = now;
    }
    if (!doc.dayUpdatedAt || now - doc.dayUpdatedAt > DAY_MS || score > (doc.dayScore || 0)) {
      patch.dayScore = score;
      patch.daySplits = splits;
      patch.dayUpdatedAt = now;
    }
    if (!doc.weekUpdatedAt || now - doc.weekUpdatedAt > WEEK_MS || score > (doc.weekScore || 0)) {
      patch.weekScore = score;
      patch.weekSplits = splits;
      patch.weekUpdatedAt = now;
    }
    await col.doc(doc._id).update({ data: patch });
  }

  const higherRes = await col.where({ score: _.gt(bestScore) }).count();
  const totalRes = await col.count();
  return {
    ok: true,
    isNewBest,
    score,
    bestScore,
    rank: (higherRes.total || 0) + 1,
    totalPlayers: totalRes.total || 1,
    challengeCode,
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
  let scoreField = 'score';
  let splitsField = 'splits';
  let timeField = 'updatedAt';

  if (period === 'day') {
    query = col.where({ dayUpdatedAt: _.gte(now - DAY_MS) });
    scoreField = 'dayScore';
    splitsField = 'daySplits';
    timeField = 'dayUpdatedAt';
  } else if (period === 'week') {
    query = col.where({ weekUpdatedAt: _.gte(now - WEEK_MS) });
    scoreField = 'weekScore';
    splitsField = 'weekSplits';
    timeField = 'weekUpdatedAt';
  }

  const [listRes, totalRes] = await Promise.all([
    query.orderBy(scoreField, 'desc').orderBy(timeField, 'asc').limit(limit).get(),
    query.count()
  ]);

  let myRank = null;
  let myBest = null;
  const list = (listRes.data || []).map((doc, idx) => {
    const val = Number(doc[scoreField]) || 0;
    const splits = doc[splitsField] || doc.splits;
    if (userId && doc.userId === userId) {
      myRank = idx + 1;
      myBest = val;
    }
    return {
      rank: idx + 1,
      userId: doc.userId,
      nickname: doc.nickname,
      score: val,
      splits,
      tier: core.getTier(val),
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

async function handleListPosts(event, openid) {
  const userId = openid || String(event.userId || '').slice(0, 48);
  const limit = Math.max(1, Math.min(50, Number(event.limit) || 30));
  const res = await db.collection('tap10_posts').orderBy('createdAt', 'desc').limit(limit).get();
  const list = (res.data || []).map((p) => ({
    id: p._id,
    userId: p.userId,
    nickname: p.nickname,
    score: p.score,
    splits: p.splits,
    challengeCode: p.challengeCode,
    tier: p.tier || core.getTier(p.score),
    text: p.text,
    likes: p.likes || 0,
    liked: Boolean(userId && Array.isArray(p.likedBy) && p.likedBy.includes(userId)),
    createdAt: p.createdAt
  }));
  return { ok: true, list };
}

async function handleCreatePost(event, openid) {
  const userId = openid || String(event.userId || '').slice(0, 48);
  const nickname = core.sanitizeNickname(event.nickname);
  const score = Number(event.score);
  const splits = core.normalizeSplits(event.splits, score);
  const check = core.validateRun(score, splits);
  if (!check.ok) return { ok: false, error: check.reason };

  const text = core.sanitizePostText(event.text, Boolean(event.auditSafeMode));
  if (!text) return { ok: false, error: '文案包含不支持的敏感词' };

  if (!event.auditSafeMode && openid) {
    const safe = await checkWechatContentSecurity(text, openid);
    if (!safe) return { ok: false, error: '内容未通过微信安全检测，请修改后重试' };
  }

  const doc = {
    userId,
    nickname,
    score,
    splits,
    challengeCode: core.encodeChallengeCode(score, splits),
    tier: core.getTier(score),
    text,
    likes: 0,
    likedBy: [],
    platform: 'wechat',
    createdAt: Date.now()
  };
  const added = await db.collection('tap10_posts').add({ data: doc });
  return { ok: true, post: Object.assign({ id: added._id, liked: false }, doc, { likedBy: undefined }) };
}

async function handleToggleLike(event, openid) {
  const userId = openid || String(event.userId || '').slice(0, 48);
  const postId = String(event.postId || '');
  if (!postId || !userId) return { ok: false, error: '参数缺失' };

  const ref = db.collection('tap10_posts').doc(postId);
  const snap = await ref.get();
  if (!snap || !snap.data) return { ok: false, error: '动态不存在' };
  const likedBy = Array.isArray(snap.data.likedBy) ? snap.data.likedBy.slice() : [];
  const idx = likedBy.indexOf(userId);
  let liked;
  if (idx >= 0) {
    likedBy.splice(idx, 1);
    liked = false;
  } else {
    likedBy.push(userId);
    liked = true;
  }
  const likes = likedBy.length;
  await ref.update({ data: { likedBy, likes } });
  return { ok: true, postId, likes, liked };
}

async function handleCreateChallenge(event, openid) {
  const userId = openid || String(event.userId || '').slice(0, 48);
  const score = Number(event.score);
  const splits = core.normalizeSplits(event.splits, score);
  const check = core.validateRun(score, splits);
  if (!check.ok) return { ok: false, error: check.reason };

  const id = Math.random().toString(36).slice(2, 8).toUpperCase();
  const record = {
    id,
    userId,
    nickname: core.sanitizeNickname(event.nickname),
    score,
    splits,
    challengeCode: core.encodeChallengeCode(score, splits),
    tier: core.getTier(score),
    createdAt: Date.now(),
    attempts: []
  };
  await db.collection('tap10_challenges').add({ data: record });
  return { ok: true, challenge: record };
}

async function handleGetChallenge(event) {
  const id = String(event.id || '').trim().toUpperCase();
  const res = await db.collection('tap10_challenges').where({ id }).limit(1).get();
  if (!res.data || !res.data.length) return { ok: false, error: '约战记录不存在' };
  return { ok: true, challenge: res.data[0] };
}

async function handleRecordChallengeAttempt(event, openid) {
  const id = String(event.id || '').trim().toUpperCase();
  const col = db.collection('tap10_challenges');
  const res = await col.where({ id }).limit(1).get();
  if (!res.data || !res.data.length) return { ok: false, error: '约战记录不存在' };
  const doc = res.data[0];
  const score = Number(event.score);
  const splits = core.normalizeSplits(event.splits, score);
  const check = core.validateRun(score, splits);
  if (!check.ok) return { ok: false, error: check.reason };

  const attempt = {
    userId: openid || String(event.userId || '').slice(0, 48),
    nickname: core.sanitizeNickname(event.nickname),
    score,
    win: score > doc.score,
    draw: score === doc.score,
    createdAt: Date.now()
  };
  const nextAttempts = [attempt].concat(Array.isArray(doc.attempts) ? doc.attempts : []).slice(0, 30);
  await col.doc(doc._id).update({ data: { attempts: nextAttempts } });
  return { ok: true, attempt };
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID || '';
  const action = event && event.action;

  try {
    if (action === 'bootstrap') {
      const [leaderboard, postsRes] = await Promise.all([
        handleGetLeaderboard({ period: event.period || 'day', userId: event.userId }, openid),
        handleListPosts({ userId: event.userId }, openid)
      ]);
      return { ok: true, onlineCount: 1, leaderboard, posts: postsRes.list };
    }
    if (action === 'submitScore') return await handleSubmitScore(event, openid);
    if (action === 'getLeaderboard') return await handleGetLeaderboard(event, openid);
    if (action === 'listPosts') return await handleListPosts(event, openid);
    if (action === 'createPost') return await handleCreatePost(event, openid);
    if (action === 'toggleLike') return await handleToggleLike(event, openid);
    if (action === 'createChallenge') return await handleCreateChallenge(event, openid);
    if (action === 'getChallenge') return await handleGetChallenge(event);
    if (action === 'recordChallengeAttempt') return await handleRecordChallengeAttempt(event, openid);
    return { ok: false, error: '未知接口 action: ' + String(action) };
  } catch (err) {
    return { ok: false, error: (err && err.message) || '云函数执行异常' };
  }
};
