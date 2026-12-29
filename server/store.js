'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('../shared/game-core');

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function createSeedScores() {
  const now = Date.now();
  const seeds = [
    {
      userId: 'seed_01',
      nickname: '音速阿哲',
      avatar: '⚡',
      burst: true,
      burstMs: 4480,
      pressure: 312,
      maxCombo: 6,
      perfectCount: 6,
      skinId: 'gold',
      platform: 'wechat',
      updatedAt: now - 16 * 60 * 1000
    },
    {
      userId: 'seed_02',
      nickname: '跳一跳老炮',
      avatar: '👑',
      burst: true,
      burstMs: 5120,
      pressure: 306,
      maxCombo: 5,
      perfectCount: 5,
      skinId: 'watermelon',
      platform: 'xhs',
      updatedAt: now - 42 * 60 * 1000
    },
    {
      userId: 'seed_03',
      nickname: '黄金手松手王',
      avatar: '🦊',
      burst: true,
      burstMs: 5890,
      pressure: 304,
      maxCombo: 4,
      perfectCount: 5,
      skinId: 'earth',
      platform: 'wechat',
      updatedAt: now - 2 * 3600 * 1000
    },
    {
      userId: 'seed_04',
      nickname: '早八咖啡因',
      avatar: '🐱',
      burst: true,
      burstMs: 6940,
      pressure: 301,
      maxCombo: 3,
      perfectCount: 4,
      skinId: 'puffer',
      platform: 'xhs',
      updatedAt: now - 4 * 3600 * 1000
    },
    {
      userId: 'seed_05',
      nickname: '河豚充气手',
      avatar: '🐡',
      burst: true,
      burstMs: 8360,
      pressure: 300,
      maxCombo: 2,
      perfectCount: 3,
      skinId: 'classic',
      platform: 'web',
      updatedAt: now - 7 * 3600 * 1000
    },
    {
      userId: 'seed_06',
      nickname: '差一点就爆',
      avatar: '🐰',
      burst: false,
      burstMs: null,
      pressure: 268,
      maxCombo: 2,
      perfectCount: 2,
      skinId: 'classic',
      platform: 'wechat',
      updatedAt: now - 26 * 3600 * 1000
    }
  ];

  return seeds.map((item) => {
    const rankScore = core.toRankScore(item.burst, item.burstMs, item.pressure);
    const tier = core.getTier(rankScore);
    const inDay = item.updatedAt >= now - DAY_MS;
    const inWeek = item.updatedAt >= now - WEEK_MS;
    return {
      id: 'sc_' + item.userId,
      userId: item.userId,
      nickname: item.nickname,
      avatar: item.avatar,
      burst: item.burst,
      burstMs: item.burstMs,
      pressure: item.pressure,
      rankScore,
      maxCombo: item.maxCombo,
      perfectCount: item.perfectCount,
      skinId: item.skinId,
      tier,
      platform: item.platform,
      updatedAt: item.updatedAt,
      dayRankScore: inDay ? rankScore : 0,
      dayBurst: inDay ? item.burst : false,
      dayBurstMs: inDay ? item.burstMs : null,
      dayPressure: inDay ? item.pressure : 0,
      dayUpdatedAt: item.updatedAt,
      weekRankScore: inWeek ? rankScore : 0,
      weekBurst: inWeek ? item.burst : false,
      weekBurstMs: inWeek ? item.burstMs : null,
      weekPressure: inWeek ? item.pressure : 0,
      weekUpdatedAt: item.updatedAt
    };
  });
}

function createInitialDailyState(dateKey) {
  const seed = core.createDailyBalloonSeed(dateKey);
  seed.userWaves = {}; // userId -> { count, resetAt, totalSafe }
  return seed;
}

function createSeedData() {
  return {
    version: 3,
    scores: createSeedScores(),
    dailyBalloons: {
      [core.getShanghaiDateKey()]: createInitialDailyState(core.getShanghaiDateKey())
    }
  };
}

class Tap10Store {
  constructor(filePath) {
    this.filePath = filePath || path.join(__dirname, 'data', 'store-v3.json');
    this.state = this._load();
    this._saveTimer = null;
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (raw && raw.version === 3 && Array.isArray(raw.scores) && raw.dailyBalloons) {
          return raw;
        }
      }
    } catch (_err) {
      // Fallback to fresh v3 seed data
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
      if (!this.filePath.startsWith('/tmp/')) {
        this.filePath = '/tmp/tap10-store-v3.json';
        try {
          fs.writeFileSync(this.filePath, JSON.stringify(this.state), 'utf8');
        } catch (_err2) {
          // Keep in memory
        }
      }
    }
  }

  _ensureTodayBalloon(nowMs) {
    const key = core.getShanghaiDateKey(nowMs);
    if (!this.state.dailyBalloons) this.state.dailyBalloons = {};
    if (!this.state.dailyBalloons[key]) {
      this.state.dailyBalloons[key] = createInitialDailyState(key);
      // Keep only the most recent 14 days
      const keys = Object.keys(this.state.dailyBalloons).sort();
      if (keys.length > 14) {
        keys.slice(0, keys.length - 14).forEach((oldKey) => {
          delete this.state.dailyBalloons[oldKey];
        });
      }
      this._scheduleSave();
    }
    return this.state.dailyBalloons[key];
  }

  _getUserWaveState(daily, userId, now) {
    if (!daily.userWaves) daily.userWaves = {};
    const uid = String(userId || '').trim().slice(0, 48);
    if (!uid) {
      return { count: 0, resetAt: 0, totalSafe: 0, remainingPumps: core.DAILY_BALLOON_CONFIG.maxPumpsPerWave, cooldownMs: 0 };
    }
    let w = daily.userWaves[uid];
    if (!w) {
      w = { count: 0, resetAt: 0, totalSafe: 0 };
      daily.userWaves[uid] = w;
    }
    if (w.resetAt && now >= w.resetAt) {
      w.count = 0;
      w.resetAt = 0;
    }
    const maxPumps = core.DAILY_BALLOON_CONFIG.maxPumpsPerWave;
    const remainingPumps = Math.max(0, maxPumps - w.count);
    const cooldownMs = remainingPumps === 0 && w.resetAt > now ? (w.resetAt - now) : 0;
    return {
      wave: w,
      count: w.count,
      totalSafe: w.totalSafe || 0,
      remainingPumps,
      cooldownMs
    };
  }

  _formatDailyPublic(daily, userId, nowMs) {
    const now = nowMs || Date.now();
    const waveInfo = this._getUserWaveState(daily, userId, now);
    const visual = core.getHiddenBalloonVisual(daily.pressure, daily.secretLimit, 'classic');
    const uid = String(userId || '').trim().slice(0, 48);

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
      participants: daily.participants,
      exploded: Boolean(daily.exploded),
      scale: visual.scale,
      dangerLevel: visual.dangerLevel,
      tensionText: visual.tensionText,
      nextRefreshMs: core.getMsUntilNextShanghaiMidnight(now),
      myWaveLimit: core.DAILY_BALLOON_CONFIG.maxPumpsPerWave,
      myWaveRemaining: waveInfo.remainingPumps,
      myCooldownMs: waveInfo.cooldownMs,
      mySafePumps: waveInfo.totalSafe,
      culprit: daily.exploded ? daily.culprit : null,
      laughs: daily.laughs || 0,
      myLaughCount: (daily.laughCounts && uid) ? (daily.laughCounts[uid] || 0) : 0,
      recentPumps: (daily.recentPumps || []).slice(0, 12),
      roasts
    };
  }

  getDailyBalloon({ userId = '' } = {}) {
    const now = Date.now();
    const daily = this._ensureTodayBalloon(now);
    return this._formatDailyPublic(daily, userId, now);
  }

  pumpDailyBalloon(payload) {
    const now = Date.now();
    const daily = this._ensureTodayBalloon(now);
    const userId = String(payload.userId || '').trim().slice(0, 48) || ('u_' + crypto.randomBytes(4).toString('hex'));
    const nickname = core.sanitizeNickname(payload.nickname);
    const avatar = String(payload.avatar || '😊').slice(0, 4);
    const requestedCount = Math.max(1, Math.min(core.DAILY_BALLOON_CONFIG.maxPumpsPerWave, Math.floor(Number(payload.count) || 1)));

    if (daily.exploded) {
      return {
        ok: false,
        alreadyExploded: true,
        error: '今日全服气球已经被打爆啦，明天 0 点再来！',
        daily: this._formatDailyPublic(daily, userId, now)
      };
    }

    const waveInfo = this._getUserWaveState(daily, userId, now);
    if (waveInfo.remainingPumps <= 0) {
      const waitSec = Math.ceil(waveInfo.cooldownMs / 1000);
      return {
        ok: false,
        cooldown: true,
        error: '本轮 10 下额度已用完，请休息 ' + waitSec + ' 秒再来冒险！',
        daily: this._formatDailyPublic(daily, userId, now)
      };
    }

    const count = Math.min(requestedCount, waveInfo.remainingPumps);
    const isNewParticipant = !waveInfo.wave.participated;
    if (isNewParticipant) {
      waveInfo.wave.participated = true;
      daily.participants = (daily.participants || 0) + 1;
    }

    waveInfo.wave.count += count;
    if (waveInfo.wave.count >= core.DAILY_BALLOON_CONFIG.maxPumpsPerWave) {
      waveInfo.wave.resetAt = now + core.DAILY_BALLOON_CONFIG.cooldownMs;
    }

    let triggeredExplosion = false;
    let applied = 0;
    for (let i = 0; i < count; i++) {
      daily.pressure += 1;
      applied += 1;
      if (daily.pressure >= daily.secretLimit) {
        triggeredExplosion = true;
        break;
      }
    }

    if (triggeredExplosion) {
      daily.exploded = true;
      daily.culprit = {
        userId,
        nickname,
        avatar,
        excuse: core.SHAME_EXCUSES[0],
        fatalPressure: daily.pressure,
        explodedAt: now
      };
      daily.laughs = 1;
      daily.laughCounts = {};
      daily.roasts = [
        {
          id: 'roast_seed_1',
          userId: 'crowd_01',
          nickname: '吃瓜群众',
          avatar: '🍉',
          text: '哈哈哈哈哈哈直接炸了',
          likes: 12,
          likedBy: [],
          createdAt: now
        },
        {
          id: 'roast_seed_2',
          userId: 'crowd_02',
          nickname: '刚溜走的路人',
          avatar: '🦊',
          text: '我刚摸完你就炸了😂',
          likes: 7,
          likedBy: [],
          createdAt: now
        }
      ];
      daily.recentPumps.unshift({
        nickname,
        avatar,
        count: applied,
        safe: false,
        text: '💥 第 ' + daily.pressure + ' 下把今日全服气球亲手打爆了！',
        createdAt: now
      });
    } else {
      waveInfo.wave.totalSafe = (waveInfo.wave.totalSafe || 0) + applied;
      // Merge consecutive safe taps from the same user within 8 seconds so feed stays super clean
      const head = daily.recentPumps[0];
      if (head && head.userId === userId && head.safe && now - head.createdAt < 8000) {
        head.count += applied;
        head.text = '冒险连打 ' + head.count + ' 下安全撤退';
        head.createdAt = now;
      } else {
        daily.recentPumps.unshift({
          userId,
          nickname,
          avatar,
          count: applied,
          safe: true,
          text: applied > 1 ? ('冒险打了 ' + applied + ' 下安全撤退') : '小心翼翼点了一下溜了',
          createdAt: now
        });
      }
    }

    if (daily.recentPumps.length > 25) {
      daily.recentPumps = daily.recentPumps.slice(0, 25);
    }

    this._scheduleSave();

    return {
      ok: true,
      applied,
      triggeredExplosion,
      daily: this._formatDailyPublic(daily, userId, now)
    };
  }

  laughDailyCulprit(payload) {
    const now = Date.now();
    const daily = this._ensureTodayBalloon(now);
    if (!daily.exploded || !daily.culprit) {
      return { ok: false, error: '今日气球还没爆呢，快去打两下！' };
    }
    const userId = String(payload.userId || '').trim().slice(0, 48) || 'anon';
    if (!daily.laughCounts) daily.laughCounts = {};
    const prev = daily.laughCounts[userId] || 0;
    if (prev >= 20) {
      return {
        ok: true,
        capped: true,
        laughs: daily.laughs,
        myLaughCount: prev,
        daily: this._formatDailyPublic(daily, userId, now)
      };
    }
    daily.laughCounts[userId] = prev + 1;
    daily.laughs = (daily.laughs || 0) + 1;
    this._scheduleSave();
    return {
      ok: true,
      capped: false,
      laughs: daily.laughs,
      myLaughCount: daily.laughCounts[userId],
      daily: this._formatDailyPublic(daily, userId, now)
    };
  }

  updateCulpritExcuse(payload) {
    const now = Date.now();
    const daily = this._ensureTodayBalloon(now);
    if (!daily.exploded || !daily.culprit) {
      return { ok: false, error: '今日尚无背锅王' };
    }
    const userId = String(payload.userId || '').trim().slice(0, 48);
    if (!userId || daily.culprit.userId !== userId) {
      return { ok: false, error: '只有今日背锅王本人可以更换免责宣言' };
    }
    const excuse = core.sanitizePostText(payload.excuse, Boolean(payload.auditSafeMode), core.SHAME_EXCUSES);
    if (!excuse) return { ok: false, error: '宣言包含不支持的词汇' };
    daily.culprit.excuse = excuse;
    this._scheduleSave();
    return { ok: true, daily: this._formatDailyPublic(daily, userId, now) };
  }

  postDailyRoast(payload) {
    const now = Date.now();
    const daily = this._ensureTodayBalloon(now);
    const userId = String(payload.userId || '').trim().slice(0, 48) || ('u_' + crypto.randomBytes(4).toString('hex'));
    const nickname = core.sanitizeNickname(payload.nickname);
    const avatar = String(payload.avatar || '😊').slice(0, 4);
    const allowed = daily.exploded ? core.ROAST_REACTIONS : core.PRESET_SLOGANS;
    const text = core.sanitizePostText(payload.text, Boolean(payload.auditSafeMode), allowed);
    if (!text) {
      return { ok: false, error: '内容包含不支持的敏感词，请修改后重试' };
    }
    const roast = {
      id: 'roast_' + crypto.randomBytes(4).toString('hex'),
      userId,
      nickname,
      avatar,
      text,
      likes: 0,
      likedBy: [],
      createdAt: now
    };
    if (!Array.isArray(daily.roasts)) daily.roasts = [];
    daily.roasts.unshift(roast);
    if (daily.roasts.length > 60) daily.roasts = daily.roasts.slice(0, 60);
    this._scheduleSave();
    return {
      ok: true,
      roast: Object.assign({}, roast, { liked: false, likedBy: undefined }),
      daily: this._formatDailyPublic(daily, userId, now)
    };
  }

  likeDailyRoast({ roastId, userId }) {
    const now = Date.now();
    const daily = this._ensureTodayBalloon(now);
    const uid = String(userId || '').trim().slice(0, 48);
    if (!uid) return { ok: false, error: '缺少用户标识' };
    const roast = (daily.roasts || []).find((r) => r.id === roastId);
    if (!roast) return { ok: false, error: '评论不存在' };
    if (!Array.isArray(roast.likedBy)) roast.likedBy = [];
    const idx = roast.likedBy.indexOf(uid);
    let liked;
    if (idx >= 0) {
      roast.likedBy.splice(idx, 1);
      roast.likes = Math.max(0, (roast.likes || 1) - 1);
      liked = false;
    } else {
      roast.likedBy.push(uid);
      roast.likes = (roast.likes || 0) + 1;
      liked = true;
    }
    this._scheduleSave();
    return { ok: true, roastId: roast.id, likes: roast.likes, liked };
  }

  submitScore(payload) {
    const userId = String(payload.userId || '').trim().slice(0, 48) || ('u_' + crypto.randomBytes(4).toString('hex'));
    const nickname = core.sanitizeNickname(payload.nickname);
    const avatar = String(payload.avatar || '🎈').slice(0, 4);
    const check = core.validateSpeedRun(payload);
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }

    const now = Date.now();
    const platform = String(payload.platform || 'web').slice(0, 16);
    const skinId = core.getSkinById(payload.skinId).id;
    const maxCombo = Math.max(0, Math.min(30, Math.floor(Number(payload.maxCombo) || 0)));
    const perfectCount = Math.max(0, Math.min(30, Math.floor(Number(payload.perfectCount) || 0)));
    const rankScore = check.rankScore;
    const tier = core.getTier(rankScore);

    let entry = this.state.scores.find((s) => s.userId === userId);
    let isNewBest = false;

    if (!entry) {
      isNewBest = true;
      entry = {
        id: 'sc_' + crypto.randomBytes(4).toString('hex'),
        userId,
        nickname,
        avatar,
        burst: check.burst,
        burstMs: check.burstMs,
        pressure: check.pressure,
        rankScore,
        maxCombo,
        perfectCount,
        skinId,
        tier,
        platform,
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
      };
      this.state.scores.push(entry);
    } else {
      entry.nickname = nickname;
      entry.avatar = avatar;
      entry.platform = platform;
      entry.skinId = skinId;
      if (rankScore > entry.rankScore) {
        isNewBest = true;
        entry.burst = check.burst;
        entry.burstMs = check.burstMs;
        entry.pressure = check.pressure;
        entry.rankScore = rankScore;
        entry.maxCombo = maxCombo;
        entry.perfectCount = perfectCount;
        entry.tier = tier;
        entry.updatedAt = now;
      }
      if (!entry.dayUpdatedAt || now - entry.dayUpdatedAt > DAY_MS || rankScore > (entry.dayRankScore || 0)) {
        entry.dayRankScore = rankScore;
        entry.dayBurst = check.burst;
        entry.dayBurstMs = check.burstMs;
        entry.dayPressure = check.pressure;
        entry.dayUpdatedAt = now;
      }
      if (!entry.weekUpdatedAt || now - entry.weekUpdatedAt > WEEK_MS || rankScore > (entry.weekRankScore || 0)) {
        entry.weekRankScore = rankScore;
        entry.weekBurst = check.burst;
        entry.weekBurstMs = check.burstMs;
        entry.weekPressure = check.pressure;
        entry.weekUpdatedAt = now;
      }
    }

    this.state.scores.sort((a, b) => b.rankScore - a.rankScore || a.updatedAt - b.updatedAt);
    if (this.state.scores.length > 500) {
      this.state.scores = this.state.scores.slice(0, 500);
    }
    this._scheduleSave();

    const board = this.getLeaderboard({ period: 'all', userId, limit: 50 });
    return {
      ok: true,
      isNewBest,
      burst: check.burst,
      burstMs: check.burstMs,
      pressure: check.pressure,
      rankScore,
      bestRankScore: entry.rankScore,
      bestBurstMs: entry.burstMs,
      rank: board.myRank,
      totalPlayers: board.totalPlayers,
      tier
    };
  }

  getLeaderboard({ period = 'day', userId = '', limit = 50 } = {}) {
    const now = Date.now();
    const safePeriod = ['day', 'week', 'all'].includes(period) ? period : 'day';
    const maxItems = Math.max(1, Math.min(100, Number(limit) || 50));

    const rows = [];
    for (const s of this.state.scores) {
      let rankScore = s.rankScore;
      let burst = s.burst;
      let burstMs = s.burstMs;
      let pressure = s.pressure;
      let ts = s.updatedAt;
      if (safePeriod === 'day') {
        if (!s.dayUpdatedAt || now - s.dayUpdatedAt > DAY_MS || !s.dayRankScore) continue;
        rankScore = s.dayRankScore;
        burst = s.dayBurst;
        burstMs = s.dayBurstMs;
        pressure = s.dayPressure;
        ts = s.dayUpdatedAt;
      } else if (safePeriod === 'week') {
        if (!s.weekUpdatedAt || now - s.weekUpdatedAt > WEEK_MS || !s.weekRankScore) continue;
        rankScore = s.weekRankScore;
        burst = s.weekBurst;
        burstMs = s.weekBurstMs;
        pressure = s.weekPressure;
        ts = s.weekUpdatedAt;
      }
      const parsed = core.parseRankScore(rankScore);
      rows.push({
        userId: s.userId,
        nickname: s.nickname,
        avatar: s.avatar || '🎈',
        skinId: s.skinId || 'classic',
        rankScore,
        burst: Boolean(burst),
        burstMs: burst ? (burstMs || parsed.burstMs) : null,
        pressure: pressure || parsed.pressure,
        displayScore: parsed.label,
        tier: core.getTier(rankScore),
        platform: s.platform || 'web',
        updatedAt: ts
      });
    }

    rows.sort((a, b) => b.rankScore - a.rankScore || a.updatedAt - b.updatedAt);

    let myRank = null;
    let myBest = null;
    const list = [];
    for (let i = 0; i < rows.length; i++) {
      const rank = i + 1;
      const item = Object.assign({ rank }, rows[i]);
      if (userId && item.userId === userId) {
        myRank = rank;
        myBest = item.displayScore;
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
}

module.exports = { Tap10Store };
