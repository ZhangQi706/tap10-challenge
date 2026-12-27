'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('../shared/game-core');

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function createSeedData() {
  const now = Date.now();
  const seeds = [
    {
      userId: 'seed_01',
      nickname: '爆破阿哲',
      score: 308,
      splits: [31, 31, 31, 31, 31, 31, 30, 31, 30, 31],
      platform: 'wechat',
      updatedAt: now - 18 * 60 * 1000,
      slogan: '💥 成功在10秒内打爆气球！308下谁来破？'
    },
    {
      userId: 'seed_02',
      nickname: '气球终结者',
      score: 268,
      splits: [27, 28, 27, 26, 27, 27, 26, 27, 26, 27],
      platform: 'xhs',
      updatedAt: now - 42 * 60 * 1000,
      slogan: '气球都鼓到屏幕边了，只差 32 下打爆！'
    },
    {
      userId: 'seed_03',
      nickname: '早八咖啡因',
      score: 196,
      splits: [20, 20, 20, 19, 20, 19, 20, 19, 19, 20],
      platform: 'wechat',
      updatedAt: now - 2 * 3600 * 1000,
      slogan: '单手大拇指疯狂打气，手已经开始发酸了'
    },
    {
      userId: 'seed_04',
      nickname: '小红薯摸鱼王',
      score: 148,
      splits: [15, 16, 15, 15, 14, 15, 15, 14, 15, 14],
      platform: 'xhs',
      updatedAt: now - 5 * 3600 * 1000,
      slogan: '每按一下气球变大一点超解压！'
    },
    {
      userId: 'seed_05',
      nickname: '拇指节拍器',
      score: 112,
      splits: [11, 12, 11, 11, 11, 11, 12, 11, 11, 11],
      platform: 'web',
      updatedAt: now - 9 * 3600 * 1000,
      slogan: '单手稳稳破百，准备冲击 300 爆破！'
    },
    {
      userId: 'seed_06',
      nickname: '可乐加冰块',
      score: 84,
      splits: [8, 9, 8, 9, 8, 9, 8, 9, 8, 8],
      platform: 'wechat',
      updatedAt: now - 28 * 3600 * 1000,
      slogan: '10秒给气球打气，谁能打爆300下？'
    }
  ];

  const scores = seeds.map((item) => ({
    id: 'sc_' + item.userId,
    userId: item.userId,
    nickname: item.nickname,
    score: item.score,
    splits: item.splits,
    challengeCode: core.encodeChallengeCode(item.score, item.splits),
    tier: core.getTier(item.score),
    platform: item.platform,
    updatedAt: item.updatedAt,
    dayScore: item.updatedAt >= now - DAY_MS ? item.score : 0,
    daySplits: item.updatedAt >= now - DAY_MS ? item.splits : item.splits,
    dayUpdatedAt: item.updatedAt,
    weekScore: item.updatedAt >= now - WEEK_MS ? item.score : 0,
    weekSplits: item.splits,
    weekUpdatedAt: item.updatedAt
  }));

  const posts = seeds.slice(0, 5).map((item, idx) => ({
    id: 'post_seed_' + (idx + 1),
    userId: item.userId,
    nickname: item.nickname,
    score: item.score,
    splits: item.splits,
    challengeCode: core.encodeChallengeCode(item.score, item.splits),
    tier: core.getTier(item.score),
    text: item.slogan,
    likes: 18 - idx * 3,
    likedBy: [],
    platform: item.platform,
    createdAt: item.updatedAt
  }));

  return {
    version: 1,
    scores,
    posts,
    challenges: {}
  };
}

class Tap10Store {
  constructor(filePath) {
    this.filePath = filePath || path.join(__dirname, 'data', 'store.json');
    this.state = this._load();
    this._saveTimer = null;
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (raw && Array.isArray(raw.scores) && Array.isArray(raw.posts)) {
          raw.challenges = raw.challenges || {};
          return raw;
        }
      }
    } catch (_err) {
      // Fall back to seed data
    }
    return createSeedData();
  }

  _scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, 400);
    if (this._saveTimer.unref) this._saveTimer.unref();
  }

  saveNow() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = this.filePath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (_err) {
      // Fallback to /tmp if container directory is read-only
      if (!this.filePath.startsWith('/tmp/')) {
        this.filePath = '/tmp/tap10-store.json';
        try {
          fs.writeFileSync(this.filePath, JSON.stringify(this.state), 'utf8');
        } catch (_err2) {
          // Keep in memory
        }
      }
    }
  }

  submitScore(payload) {
    const userId = String(payload.userId || '').trim().slice(0, 48) || ('u_' + crypto.randomBytes(4).toString('hex'));
    const nickname = core.sanitizeNickname(payload.nickname);
    const score = Number(payload.score);
    const splits = payload.splits ? core.normalizeSplits(payload.splits, score) : core.normalizeSplits(null, score);
    const check = core.validateRun(score, splits, payload.durationMs);
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }

    const now = Date.now();
    const platform = String(payload.platform || 'web').slice(0, 16);
    const challengeCode = core.encodeChallengeCode(score, splits);
    const tier = core.getTier(score);

    let entry = this.state.scores.find((s) => s.userId === userId);
    let isNewBest = false;

    if (!entry) {
      isNewBest = true;
      entry = {
        id: 'sc_' + crypto.randomBytes(4).toString('hex'),
        userId,
        nickname,
        score,
        splits,
        challengeCode,
        tier,
        platform,
        updatedAt: now,
        dayScore: score,
        daySplits: splits,
        dayUpdatedAt: now,
        weekScore: score,
        weekSplits: splits,
        weekUpdatedAt: now
      };
      this.state.scores.push(entry);
    } else {
      entry.nickname = nickname;
      entry.platform = platform;
      if (score > entry.score) {
        isNewBest = true;
        entry.score = score;
        entry.splits = splits;
        entry.challengeCode = challengeCode;
        entry.tier = tier;
        entry.updatedAt = now;
      }
      if (!entry.dayUpdatedAt || now - entry.dayUpdatedAt > DAY_MS || score >= (entry.dayScore || 0)) {
        if (!entry.dayUpdatedAt || now - entry.dayUpdatedAt > DAY_MS || score > (entry.dayScore || 0)) {
          entry.dayScore = score;
          entry.daySplits = splits;
        }
        entry.dayUpdatedAt = now;
      }
      if (!entry.weekUpdatedAt || now - entry.weekUpdatedAt > WEEK_MS || score >= (entry.weekScore || 0)) {
        if (!entry.weekUpdatedAt || now - entry.weekUpdatedAt > WEEK_MS || score > (entry.weekScore || 0)) {
          entry.weekScore = score;
          entry.weekSplits = splits;
        }
        entry.weekUpdatedAt = now;
      }
    }

    // Keep top 500 scores to bound memory
    this.state.scores.sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);
    if (this.state.scores.length > 500) {
      this.state.scores = this.state.scores.slice(0, 500);
    }

    this._scheduleSave();

    const board = this.getLeaderboard({ period: 'all', userId, limit: 50 });
    return {
      ok: true,
      isNewBest,
      score,
      bestScore: entry.score,
      rank: board.myRank,
      totalPlayers: board.totalPlayers,
      challengeCode,
      tier,
      analysis: core.analyzeRun(score, splits)
    };
  }

  getLeaderboard({ period = 'all', userId = '', limit = 50 } = {}) {
    const now = Date.now();
    const safePeriod = ['day', 'week', 'all'].includes(period) ? period : 'all';
    const maxItems = Math.max(1, Math.min(100, Number(limit) || 50));

    const rows = [];
    for (const s of this.state.scores) {
      let val = s.score;
      let splits = s.splits;
      let ts = s.updatedAt;
      if (safePeriod === 'day') {
        if (!s.dayUpdatedAt || now - s.dayUpdatedAt > DAY_MS || !s.dayScore) continue;
        val = s.dayScore;
        splits = s.daySplits || s.splits;
        ts = s.dayUpdatedAt;
      } else if (safePeriod === 'week') {
        if (!s.weekUpdatedAt || now - s.weekUpdatedAt > WEEK_MS || !s.weekScore) continue;
        val = s.weekScore;
        splits = s.weekSplits || s.splits;
        ts = s.weekUpdatedAt;
      }
      rows.push({
        userId: s.userId,
        nickname: s.nickname,
        score: val,
        splits,
        challengeCode: core.encodeChallengeCode(val, splits),
        tier: core.getTier(val),
        platform: s.platform || 'web',
        updatedAt: ts
      });
    }

    rows.sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);

    let myRank = null;
    let myBest = null;
    const list = [];
    for (let i = 0; i < rows.length; i++) {
      const rank = i + 1;
      const item = Object.assign({ rank }, rows[i]);
      if (userId && item.userId === userId) {
        myRank = rank;
        myBest = item.score;
      }
      if (list.length < maxItems) {
        list.push(item);
      }
    }

    return {
      period: safePeriod,
      totalPlayers: rows.length,
      myRank,
      myBest,
      list
    };
  }

  listPosts({ userId = '', limit = 30 } = {}) {
    const maxItems = Math.max(1, Math.min(60, Number(limit) || 30));
    const list = this.state.posts.slice(0, maxItems).map((p) => ({
      id: p.id,
      userId: p.userId,
      nickname: p.nickname,
      score: p.score,
      splits: p.splits,
      challengeCode: p.challengeCode,
      tier: p.tier || core.getTier(p.score),
      text: p.text,
      likes: p.likes || 0,
      liked: Boolean(userId && Array.isArray(p.likedBy) && p.likedBy.includes(userId)),
      platform: p.platform || 'web',
      createdAt: p.createdAt
    }));
    return { list, total: this.state.posts.length };
  }

  createPost(payload) {
    const userId = String(payload.userId || '').trim().slice(0, 48) || ('u_' + crypto.randomBytes(4).toString('hex'));
    const nickname = core.sanitizeNickname(payload.nickname);
    const score = Number(payload.score);
    const splits = core.normalizeSplits(payload.splits, score);
    const check = core.validateRun(score, splits);
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }

    const auditSafeMode = Boolean(payload.auditSafeMode);
    const text = core.sanitizePostText(payload.text, auditSafeMode);
    if (!text) {
      return { ok: false, error: '文案包含不支持的敏感词，请修改后重试' };
    }

    const post = {
      id: 'post_' + crypto.randomBytes(5).toString('hex'),
      userId,
      nickname,
      score,
      splits,
      challengeCode: core.encodeChallengeCode(score, splits),
      tier: core.getTier(score),
      text,
      likes: 0,
      likedBy: [],
      platform: String(payload.platform || 'web').slice(0, 16),
      createdAt: Date.now()
    };

    this.state.posts.unshift(post);
    if (this.state.posts.length > 150) {
      this.state.posts = this.state.posts.slice(0, 150);
    }
    this._scheduleSave();

    return {
      ok: true,
      post: Object.assign({}, post, { liked: false, likedBy: undefined })
    };
  }

  toggleLike({ postId, userId }) {
    const uid = String(userId || '').trim().slice(0, 48);
    if (!uid) return { ok: false, error: '缺少用户标识' };
    const post = this.state.posts.find((p) => p.id === postId);
    if (!post) return { ok: false, error: '动态不存在' };
    if (!Array.isArray(post.likedBy)) post.likedBy = [];

    const idx = post.likedBy.indexOf(uid);
    let liked;
    if (idx >= 0) {
      post.likedBy.splice(idx, 1);
      post.likes = Math.max(0, (post.likes || 1) - 1);
      liked = false;
    } else {
      post.likedBy.push(uid);
      post.likes = (post.likes || 0) + 1;
      liked = true;
    }
    this._scheduleSave();
    return { ok: true, postId: post.id, likes: post.likes, liked };
  }

  createChallenge(payload) {
    const nickname = core.sanitizeNickname(payload.nickname);
    const score = Number(payload.score);
    const splits = core.normalizeSplits(payload.splits, score);
    const check = core.validateRun(score, splits);
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }
    const id = crypto.randomBytes(3).toString('hex').toUpperCase();
    const record = {
      id,
      userId: String(payload.userId || '').slice(0, 48),
      nickname,
      score,
      splits,
      challengeCode: core.encodeChallengeCode(score, splits),
      tier: core.getTier(score),
      createdAt: Date.now(),
      attempts: []
    };
    this.state.challenges[id] = record;

    // Prune if too many challenges
    const keys = Object.keys(this.state.challenges);
    if (keys.length > 300) {
      keys
        .sort((a, b) => this.state.challenges[a].createdAt - this.state.challenges[b].createdAt)
        .slice(0, keys.length - 300)
        .forEach((k) => {
          delete this.state.challenges[k];
        });
    }
    this._scheduleSave();
    return { ok: true, challenge: record };
  }

  getChallenge(id) {
    const key = String(id || '').trim().toUpperCase();
    const record = this.state.challenges[key];
    if (!record) return null;
    return record;
  }

  recordChallengeAttempt(id, payload) {
    const record = this.getChallenge(id);
    if (!record) return { ok: false, error: '约战链接已过期或不存在' };
    const score = Number(payload.score);
    const splits = core.normalizeSplits(payload.splits, score);
    const check = core.validateRun(score, splits);
    if (!check.ok) return { ok: false, error: check.reason };

    const attempt = {
      userId: String(payload.userId || '').slice(0, 48),
      nickname: core.sanitizeNickname(payload.nickname),
      score,
      win: score > record.score,
      draw: score === record.score,
      createdAt: Date.now()
    };
    record.attempts.unshift(attempt);
    if (record.attempts.length > 30) record.attempts = record.attempts.slice(0, 30);
    this._scheduleSave();
    return { ok: true, challenge: record, attempt };
  }
}

module.exports = { Tap10Store };
