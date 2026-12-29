(function (root) {
  'use strict';

  var DURATION_MS = 10000;
  var BALLOON_BURST_TAPS = 300;
  var MAX_VALID_TAPS = 600;
  var MAX_SECOND_TAPS = 120;
  var MIN_TAP_INTERVAL_MS = 6;
  var MIN_VALID_BURST_MS = 1200;

  // 跳一跳式「一钮双玩」长按蓄力参数（毫秒）
  var CHARGE_CONFIG = {
    tapMaxMs: 165,          // < 165ms 视为快速短按 (+1)
    sweetStartMs: 440,      // 440ms ~ 720ms 为金色完美甜区 (PERFECT)
    sweetEndMs: 720,
    goodEndMs: 920,         // 720ms ~ 920ms 为偏满缓冲区间 (GOOD)
    overheatAutoMs: 1060,   // >= 1060ms 自动过压炸膛漏气
    leakPenalty: 12,
    perfectBase: 28,
    perfectStep: 9,
    perfectMax: 64
  };

  // 回合制拆弹 PK 参数
  var BOMB_PK_CONFIG = {
    minLimit: 48,
    maxLimit: 112,
    minTurnTaps: 1,
    maxTurnTaps: 10,
    turnDurationMs: 12000,
    chargePerfectGain: 12,
    chargeEarlyGain: 5,
    chargeGoodGain: 8
  };

  // 社区全服每日大气球参数
  var DAILY_BALLOON_CONFIG = {
    minLimit: 220,
    maxLimit: 380,
    maxPumpsPerWave: 10,
    cooldownMs: 60000
  };

  var PRESET_SLOGANS = [
    '4秒内打爆气球，跳一跳老玩家轻松拿捏！',
    '精准松手三连 PERFECT，气球瞬间撑爆！',
    '差点憋过头漏气，心跳快停了',
    '单手大拇指极限蓄力，不服来破我的秒数！',
    '拆弹 PK 谁敢再按最后一下？',
    '社区大气球快炸了，兄弟们先上我垫后！'
  ];

  var SHAME_EXCUSES = [
    '我就想再按一下…',
    '手滑了兄弟们对不起',
    '前面那哥们把气打太满了！',
    '替全服挡了一劫，不客气',
    '我发誓我只轻轻摸了一下'
  ];

  var ROAST_REACTIONS = [
    '哈哈哈哈哈哈直接炸了',
    '经典手抖现场',
    '我刚摸完你就炸了😂',
    '谢谢兄弟替全服挡刀',
    '今日最佳背锅侠诞生！',
    '手气太背了哈哈哈哈'
  ];

  var BALLOON_SKINS = [
    {
      id: 'classic',
      name: '经典珊瑚红',
      emoji: '🎈',
      unlockText: '默认解锁',
      colorStart: '#FF857D',
      colorMid: '#FF5E5B',
      colorEnd: '#E84545',
      knotColor: '#DC3B3E',
      ringColor: '#F5B742',
      shards: ['#FF5E5B', '#F5B742', '#FFA89A', '#FDE68A', '#FFFFFF'],
      pattern: 'solid'
    },
    {
      id: 'puffer',
      name: '暴躁河豚',
      emoji: '🐡',
      unlockText: '首次打爆 300 气球解锁',
      colorStart: '#FDE68A',
      colorMid: '#F59E0B',
      colorEnd: '#D97706',
      knotColor: '#B45309',
      ringColor: '#F59E0B',
      shards: ['#F59E0B', '#FEF3C7', '#F97316', '#38BDF8', '#FFFFFF'],
      pattern: 'spots'
    },
    {
      id: 'watermelon',
      name: '脆甜西瓜',
      emoji: '🍉',
      unlockText: '单局达成 3 连 PERFECT 解锁',
      colorStart: '#6EE7B7',
      colorMid: '#10B981',
      colorEnd: '#047857',
      knotColor: '#065F46',
      ringColor: '#34D399',
      shards: ['#EF4444', '#10B981', '#1E222B', '#FCA5A5', '#A7F3D0'],
      pattern: 'stripes'
    },
    {
      id: 'earth',
      name: '蔚蓝地球',
      emoji: '🌍',
      unlockText: '7.5 秒内打爆气球解锁',
      colorStart: '#7DD3FC',
      colorMid: '#3B82F6',
      colorEnd: '#1D4ED8',
      knotColor: '#1E40AF',
      ringColor: '#60A5FA',
      shards: ['#3B82F6', '#34D399', '#FDE68A', '#E0F2FE', '#FFFFFF'],
      pattern: 'globe'
    },
    {
      id: 'bomb',
      name: '派对黑炸弹',
      emoji: '💣',
      unlockText: '赢下 1 场拆弹 PK 解锁',
      colorStart: '#525866',
      colorMid: '#262A34',
      colorEnd: '#111318',
      knotColor: '#F97316',
      ringColor: '#FB923C',
      shards: ['#F97316', '#EF4444', '#FDE047', '#334155', '#FFFFFF'],
      pattern: 'fuse'
    },
    {
      id: 'gold',
      name: '至尊黄金球',
      emoji: '👑',
      unlockText: '5.5 秒内极速打爆解锁',
      colorStart: '#FEF08A',
      colorMid: '#F5B742',
      colorEnd: '#CA8A04',
      knotColor: '#A16207',
      ringColor: '#FBBF24',
      shards: ['#FBBF24', '#FEF08A', '#F59E0B', '#FFFFFF', '#FF5E5B'],
      pattern: 'gold'
    }
  ];

  // 段位按「最短爆破时间」优先，未爆按进度分层
  var RANKS = [
    { minRankScore: 6200, grade: 'SSS', title: '音速爆破神', color: '#B45309', bg: '#FEF3C7' }, // <= 4.80s
    { minRankScore: 4800, grade: 'SS', title: '黄金节奏王', color: '#E11D48', bg: '#FFE4E6' },  // <= 6.20s
    { minRankScore: 3200, grade: 'S', title: '极速充气手', color: '#EA580C', bg: '#FFEDD5' },   // <= 7.80s
    { minRankScore: 1001, grade: 'A', title: '稳健爆破手', color: '#2563EB', bg: '#DBEAFE' },   // <= 10.00s (burst!)
    { minRankScore: 180, grade: 'B', title: '临爆蓄力手', color: '#059669', bg: '#D1FAE5' },    // 180~299 unburst
    { minRankScore: 0, grade: 'C', title: '萌新打气筒', color: '#64748B', bg: '#F1F5F9' }
  ];

  var AI_PROFILES = [
    {
      id: 'cautious',
      name: '谨慎小鼠',
      avatar: '🐭',
      tag: '保守派',
      desc: '气球一鼓就慌，爱点 1~2 下火速交棒'
    },
    {
      id: 'balanced',
      name: '节奏达人',
      avatar: '🦊',
      tag: '心理战',
      desc: '前期蓄力猛灌，临爆前精准试探'
    },
    {
      id: 'gambler',
      name: '疯狂赌徒',
      avatar: '🦁',
      tag: '大心脏',
      desc: '专爱憋大招逼死对手，非赢即炸'
    }
  ];

  var BLOCKED_TERMS = [
    '加微信', '加v', 'vx:', '威信', '代刷', '外挂', '脚本', '连点器',
    '博彩', '赌博', '色情', '办证', '发票', '贷款', '兼职刷单'
  ];

  function clamp(n, min, max) {
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function hashString(str) {
    var hash = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      hash ^= s.charCodeAt(i);
      hash = (hash * 16777619) >>> 0;
    }
    return hash >>> 0;
  }

  function getShanghaiDateKey(nowMs) {
    var d = new Date((nowMs || Date.now()) + 8 * 3600 * 1000);
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    return y + '-' + (m < 10 ? '0' + m : String(m)) + '-' + (day < 10 ? '0' + day : String(day));
  }

  function getMsUntilNextShanghaiMidnight(nowMs) {
    var ts = nowMs || Date.now();
    var shanghaiNow = ts + 8 * 3600 * 1000;
    var dayMs = 24 * 3600 * 1000;
    var nextMidnight = (Math.floor(shanghaiNow / dayMs) + 1) * dayMs;
    return Math.max(0, nextMidnight - shanghaiNow);
  }

  function formatCountdownHms(ms) {
    var sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    return (h < 10 ? '0' + h : String(h)) + ':' +
      (m < 10 ? '0' + m : String(m)) + ':' +
      (s < 10 ? '0' + s : String(s));
  }

  function formatSeconds(ms) {
    var val = Math.max(0, Number(ms) || 0) / 1000;
    return val.toFixed(2) + 's';
  }

  // 无损排分映射：爆破必高于未爆，用时越短排分越高（适配自建榜 + 小红书官方降序整数榜）
  function toRankScore(burst, burstMs, pressure) {
    if (burst) {
      var safeMs = clamp(Math.round(Number(burstMs) || DURATION_MS), MIN_VALID_BURST_MS, DURATION_MS);
      return 1000 + Math.max(1, DURATION_MS - safeMs);
    }
    return clamp(Math.floor(Number(pressure) || 0), 1, BALLOON_BURST_TAPS - 1);
  }

  function parseRankScore(rankScore) {
    var s = Math.max(0, Math.floor(Number(rankScore) || 0));
    if (s > 1000) {
      var burstMs = clamp(DURATION_MS - (s - 1000), MIN_VALID_BURST_MS, DURATION_MS);
      return {
        rankScore: s,
        burst: true,
        burstMs: burstMs,
        pressure: BALLOON_BURST_TAPS,
        label: formatSeconds(burstMs),
        shortLabel: (burstMs / 1000).toFixed(2) + 's'
      };
    }
    var p = clamp(s, 0, BALLOON_BURST_TAPS - 1);
    return {
      rankScore: s,
      burst: false,
      burstMs: null,
      pressure: p,
      label: p + ' / ' + BALLOON_BURST_TAPS,
      shortLabel: p + '气'
    };
  }

  function getTier(rankScore) {
    var s = Math.max(0, Math.floor(Number(rankScore) || 0));
    var idx = RANKS.length - 1;
    for (var i = 0; i < RANKS.length; i++) {
      if (s >= RANKS[i].minRankScore) {
        idx = i;
        break;
      }
    }
    var cur = RANKS[idx];
    var next = idx > 0 ? RANKS[idx - 1] : null;
    return {
      grade: cur.grade,
      title: cur.title,
      color: cur.color,
      bg: cur.bg,
      minRankScore: cur.minRankScore,
      nextTitle: next ? next.title : null
    };
  }

  function getSkinById(skinId) {
    for (var i = 0; i < BALLOON_SKINS.length; i++) {
      if (BALLOON_SKINS[i].id === skinId) return BALLOON_SKINS[i];
    }
    return BALLOON_SKINS[0];
  }

  function getUnlockedSkinIds(stats) {
    var st = stats || {};
    var unlocked = ['classic'];
    if ((Number(st.burstCount) || 0) >= 1) unlocked.push('puffer');
    if ((Number(st.maxCombo) || 0) >= 3) unlocked.push('watermelon');
    if (st.bestBurstMs && Number(st.bestBurstMs) <= 7500) unlocked.push('earth');
    if ((Number(st.pkWins) || 0) >= 1) unlocked.push('bomb');
    if (st.bestBurstMs && Number(st.bestBurstMs) <= 5500) unlocked.push('gold');
    return unlocked;
  }

  // 评估跳一跳式「一钮双玩」按住释放结果
  function evaluateChargeRelease(holdMs, currentCombo, mode) {
    var ms = Math.max(0, Number(holdMs) || 0);
    var combo = Math.max(0, Math.floor(Number(currentCombo) || 0));
    var isBomb = mode === 'bomb';

    if (ms < CHARGE_CONFIG.tapMaxMs) {
      return {
        kind: 'tap',
        gain: 1,
        nextCombo: combo,
        label: '+1',
        isPerfect: false,
        isOverheat: false
      };
    }

    if (ms >= CHARGE_CONFIG.overheatAutoMs || ms > CHARGE_CONFIG.goodEndMs) {
      return {
        kind: 'overheat',
        gain: isBomb ? 2 : -CHARGE_CONFIG.leakPenalty,
        nextCombo: 0,
        label: isBomb ? '手抖 +2' : ('过压漏气 -' + CHARGE_CONFIG.leakPenalty),
        isPerfect: false,
        isOverheat: true
      };
    }

    if (ms >= CHARGE_CONFIG.sweetStartMs && ms <= CHARGE_CONFIG.sweetEndMs) {
      var nextCombo = combo + 1;
      if (isBomb) {
        return {
          kind: 'perfect',
          gain: BOMB_PK_CONFIG.chargePerfectGain,
          nextCombo: nextCombo,
          label: '高压猛灌 +' + BOMB_PK_CONFIG.chargePerfectGain,
          isPerfect: true,
          isOverheat: false
        };
      }
      var gain = Math.min(
        CHARGE_CONFIG.perfectMax,
        CHARGE_CONFIG.perfectBase + (nextCombo - 1) * CHARGE_CONFIG.perfectStep
      );
      return {
        kind: 'perfect',
        gain: gain,
        nextCombo: nextCombo,
        label: '+' + gain + ' PERFECT!',
        isPerfect: true,
        isOverheat: false
      };
    }

    if (ms < CHARGE_CONFIG.sweetStartMs) {
      var earlyRatio = (ms - CHARGE_CONFIG.tapMaxMs) / (CHARGE_CONFIG.sweetStartMs - CHARGE_CONFIG.tapMaxMs);
      var earlyGain = isBomb
        ? Math.max(2, Math.round(2 + earlyRatio * (BOMB_PK_CONFIG.chargeEarlyGain - 2)))
        : Math.max(5, Math.round(5 + earlyRatio * 9));
      return {
        kind: 'early',
        gain: earlyGain,
        nextCombo: 0,
        label: '+' + earlyGain,
        isPerfect: false,
        isOverheat: false
      };
    }

    // 720ms ~ 920ms: GOOD buffer zone
    var goodGain = isBomb ? BOMB_PK_CONFIG.chargeGoodGain : 16;
    return {
      kind: 'good',
      gain: goodGain,
      nextCombo: 0,
      label: '+' + goodGain + ' GOOD',
      isPerfect: false,
      isOverheat: false
    };
  }

  function getChargeVisualState(holdMs) {
    var ms = Math.max(0, Number(holdMs) || 0);
    var ratio = clamp(ms / CHARGE_CONFIG.overheatAutoMs, 0, 1);
    var zone = 'idle';
    if (ms >= CHARGE_CONFIG.overheatAutoMs || ms > CHARGE_CONFIG.goodEndMs) {
      zone = 'danger';
    } else if (ms >= CHARGE_CONFIG.sweetStartMs && ms <= CHARGE_CONFIG.sweetEndMs) {
      zone = 'sweet';
    } else if (ms > CHARGE_CONFIG.sweetEndMs) {
      zone = 'good';
    } else if (ms >= CHARGE_CONFIG.tapMaxMs) {
      zone = 'charging';
    }
    return {
      holdMs: ms,
      ratio: ratio,
      zone: zone,
      inSweetSpot: zone === 'sweet',
      sweetStartRatio: CHARGE_CONFIG.sweetStartMs / CHARGE_CONFIG.overheatAutoMs,
      sweetEndRatio: CHARGE_CONFIG.sweetEndMs / CHARGE_CONFIG.overheatAutoMs
    };
  }

  function getBalloonMetrics(pressure, target, skinId) {
    var cap = Math.max(10, Number(target) || BALLOON_BURST_TAPS);
    var count = Math.max(0, Math.floor(Number(pressure) || 0));
    var progress = clamp(count / cap, 0, 1);
    var burst = count >= cap;
    var visualRatio = Math.pow(progress, 0.8);
    var scale = Number((0.52 + visualRatio * 0.78).toFixed(3));
    var dangerLevel = 0;
    if (burst) dangerLevel = 3;
    else if (progress >= 0.82) dangerLevel = 2;
    else if (progress >= 0.56) dangerLevel = 1;

    var skin = getSkinById(skinId);
    return {
      taps: count,
      pressure: count,
      target: cap,
      remaining: Math.max(0, cap - count),
      progress: progress,
      pct: Math.min(100, Math.round(progress * 100)),
      scale: scale,
      burst: burst,
      dangerLevel: dangerLevel,
      skin: skin,
      colorStart: skin.colorStart,
      colorMid: skin.colorMid,
      colorEnd: skin.colorEnd
    };
  }

  // 隐藏爆破点气球的视觉紧张度（绝不暴露真实阈值，仅用相对比例模拟膨胀与颤抖）
  function getHiddenBalloonVisual(pressure, limit, skinId) {
    var safeLimit = Math.max(20, Number(limit) || 80);
    var p = Math.max(0, Math.floor(Number(pressure) || 0));
    var ratio = clamp(p / safeLimit, 0, 1);
    var scale = Number((0.54 + Math.pow(ratio, 0.86) * 0.74).toFixed(3));
    var dangerLevel = 0;
    if (p >= safeLimit) dangerLevel = 3;
    else if (ratio >= 0.78) dangerLevel = 2;
    else if (ratio >= 0.52) dangerLevel = 1;
    var skin = getSkinById(skinId || 'classic');
    return {
      pressure: p,
      scale: scale,
      dangerLevel: dangerLevel,
      burst: p >= safeLimit,
      tensionText: dangerLevel === 3 ? '💥 炸了！' : (dangerLevel === 2 ? '极度紧绷 · 随时会爆！' : (dangerLevel === 1 ? '越来越鼓了…' : '手感还挺松软')),
      skin: skin
    };
  }

  function validateSpeedRun(payload) {
    var p = payload || {};
    var burst = Boolean(p.burst);
    var pressure = Math.floor(Number(p.pressure !== undefined ? p.pressure : p.score) || 0);
    var burstMs = p.burstMs !== undefined && p.burstMs !== null ? Math.round(Number(p.burstMs)) : null;

    if (burst) {
      if (!isFinite(burstMs) || burstMs < MIN_VALID_BURST_MS || burstMs > DURATION_MS) {
        return { ok: false, reason: '爆破计时超出有效范围（1.20s ~ 10.00s）' };
      }
      if (pressure < BALLOON_BURST_TAPS || pressure > MAX_VALID_TAPS) {
        return { ok: false, reason: '爆破气量数据异常' };
      }
      return {
        ok: true,
        burst: true,
        burstMs: burstMs,
        pressure: pressure,
        rankScore: toRankScore(true, burstMs, pressure)
      };
    }

    if (pressure < 1 || pressure >= BALLOON_BURST_TAPS) {
      return { ok: false, reason: '有效气量范围应为 1 ~ ' + (BALLOON_BURST_TAPS - 1) };
    }
    return {
      ok: true,
      burst: false,
      burstMs: null,
      pressure: pressure,
      rankScore: toRankScore(false, null, pressure)
    };
  }

  // 兼容旧 validateRun 签名（用于老接口或测试）
  function validateRun(score, splits, durationMs) {
    var s = Number(score);
    if (!Number.isInteger(s) || s < 1 || s > 10000) {
      return { ok: false, reason: '成绩超出有效范围' };
    }
    if (durationMs !== undefined && durationMs !== null) {
      var d = Number(durationMs);
      if (!isFinite(d) || d < MIN_VALID_BURST_MS || d > 11500) {
        return { ok: false, reason: '计时时长异常，请重新打气' };
      }
    }
    if (splits !== undefined && splits !== null) {
      if (!Array.isArray(splits) || splits.length !== 10) {
        return { ok: false, reason: '节奏分段数据格式无效' };
      }
      for (var i = 0; i < 10; i++) {
        var val = Number(splits[i]);
        if (!Number.isInteger(val) || val < 0 || val > MAX_SECOND_TAPS) {
          return { ok: false, reason: '单秒打气频率异常' };
        }
      }
    }
    return { ok: true, reason: '' };
  }

  // 拆弹 PK 智能 AI 决策：返回本次回合动作序列（如短按几次或蓄力猛灌）
  function planAiBombTurn(currentPressure, estimatedMidLimit, difficulty) {
    var diff = difficulty || 'balanced';
    var mid = estimatedMidLimit || 78;
    var ratio = currentPressure / mid;
    var actions = [];

    if (diff === 'cautious') {
      var count = ratio > 0.72 ? 1 : (ratio > 0.45 ? 2 : 3);
      for (var i = 0; i < count; i++) actions.push({ kind: 'tap', gain: 1, delayMs: 360 });
      return actions;
    }

    if (diff === 'gambler') {
      if (ratio < 0.58) {
        actions.push({ kind: 'perfect', gain: BOMB_PK_CONFIG.chargePerfectGain, delayMs: 780 });
        if (ratio < 0.35) {
          actions.push({ kind: 'perfect', gain: BOMB_PK_CONFIG.chargePerfectGain, delayMs: 780 });
        } else {
          actions.push({ kind: 'tap', gain: 1, delayMs: 350 });
        }
      } else if (ratio < 0.88) {
        actions.push({ kind: 'good', gain: BOMB_PK_CONFIG.chargeGoodGain, delayMs: 720 });
      } else {
        actions.push({ kind: 'tap', gain: 1, delayMs: 420 });
        actions.push({ kind: 'tap', gain: 1, delayMs: 420 });
      }
      return actions;
    }

    // balanced
    if (ratio < 0.42) {
      actions.push({ kind: 'perfect', gain: BOMB_PK_CONFIG.chargePerfectGain, delayMs: 760 });
      actions.push({ kind: 'tap', gain: 1, delayMs: 320 });
    } else if (ratio < 0.75) {
      actions.push({ kind: 'tap', gain: 1, delayMs: 340 });
      actions.push({ kind: 'tap', gain: 1, delayMs: 340 });
      actions.push({ kind: 'tap', gain: 1, delayMs: 340 });
    } else {
      actions.push({ kind: 'tap', gain: 1, delayMs: 420 });
    }
    return actions;
  }

  // 生成离线端（小红书）每日确定性社区气球初始种子
  function createDailyBalloonSeed(dateKey) {
    var key = dateKey || getShanghaiDateKey();
    var h = hashString('daily-balloon-' + key);
    var span = DAILY_BALLOON_CONFIG.maxLimit - DAILY_BALLOON_CONFIG.minLimit + 1;
    var secretLimit = DAILY_BALLOON_CONFIG.minLimit + (h % span);
    // 让刚进页面时气球已经处于紧张有趣的 62%~76% 区间
    var initialPumps = Math.round(secretLimit * (0.64 + ((h >>> 8) % 12) / 100));
    var seedNames = ['摸鱼小陈', '早八咖啡因', '手抖星人', '大胆阿哲', '气球观察员', '路过按两下'];
    var recentPumps = [];
    for (var i = 0; i < 4; i++) {
      var nm = seedNames[(h + i) % seedNames.length];
      var cnt = 1 + ((h + i * 3) % 5);
      recentPumps.push({
        nickname: nm,
        avatar: ['🦊', '🐱', '🐶', '🐼', '🐰', '🐻'][(h + i) % 6],
        count: cnt,
        safe: true,
        text: i === 0 ? '已经好鼓了，我只敢点 ' + cnt + ' 下赶紧溜！' : ('冒险打了 ' + cnt + ' 下安全撤退'),
        createdAt: Date.now() - (i + 1) * 180000
      });
    }
    return {
      dateKey: key,
      balloonNo: 100 + (h % 899),
      secretLimit: secretLimit,
      pressure: initialPumps,
      participants: 16 + (h % 28),
      exploded: false,
      culprit: null,
      laughs: 0,
      laughedBy: [],
      recentPumps: recentPumps,
      roasts: []
    };
  }

  function sanitizeNickname(name) {
    var raw = typeof name === 'string' ? name.replace(/[\r\n\t<>]/g, '').trim() : '';
    if (!raw) return '打气侠';
    if (raw.length > 12) raw = raw.slice(0, 12);
    return raw;
  }

  function containsBlockedTerm(text) {
    var lower = String(text || '').toLowerCase();
    for (var i = 0; i < BLOCKED_TERMS.length; i++) {
      if (lower.indexOf(BLOCKED_TERMS[i]) !== -1) {
        return true;
      }
    }
    return false;
  }

  function sanitizePostText(text, auditSafeMode, allowedList) {
    var list = Array.isArray(allowedList) && allowedList.length ? allowedList : PRESET_SLOGANS;
    var raw = typeof text === 'string' ? text.replace(/[\r\n\t<>]/g, ' ').trim() : '';
    if (auditSafeMode) {
      for (var i = 0; i < list.length; i++) {
        if (raw === list[i]) return raw;
      }
      return list[0];
    }
    if (!raw) return list[0];
    if (raw.length > 60) raw = raw.slice(0, 60);
    if (containsBlockedTerm(raw)) return '';
    return raw;
  }

  function formatRelativeTime(ts, nowMs) {
    var now = nowMs || Date.now();
    var diff = Math.max(0, Math.floor((now - Number(ts || now)) / 1000));
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
    return Math.floor(diff / 86400) + '天前';
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  // 海报渲染：支持「极速爆破战绩海报」与「🤡 今日炸球背锅侠」海报（画风 A 暖白微立体）
  function renderPoster(ctx, width, height, info) {
    var w = width || 750;
    var h = height || 1000;
    var data = info || {};
    var isShame = data.mode === 'shame';
    var nickname = sanitizeNickname(data.nickname);
    var footerLabel = data.footerLabel || '气球爆爆 · 单拇指蓄力打气球';

    // 暖白微立体背景
    var bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#FAF8F4');
    bgGrad.addColorStop(1, '#ECEFF6');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 浮动白卡片
    drawRoundedRect(ctx, 48, 56, w - 96, h - 112, 40);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 34, 43, 0.06)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (isShame) {
      // 🤡 社区每日炸球背锅王海报
      ctx.fillStyle = '#FEF3C7';
      drawRoundedRect(ctx, w / 2 - 170, 118, 340, 56, 28);
      ctx.fill();
      ctx.fillStyle = '#B45309';
      ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🤡 今日炸球背锅王', w / 2, 146);

      // 彩带放射线
      var cx = w / 2;
      var cy = 330;
      var rayColors = ['#F5B742', '#FF5E5B', '#FDE68A', '#60A5FA'];
      for (var r = 0; r < 12; r++) {
        var ang = (Math.PI * 2 * r) / 12;
        ctx.strokeStyle = rayColors[r % rayColors.length];
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 112, cy + Math.sin(ang) * 112);
        ctx.lineTo(cx + Math.cos(ang) * 158, cy + Math.sin(ang) * 158);
        ctx.stroke();
      }

      // 头像圆
      ctx.fillStyle = '#FFF5F3';
      ctx.beginPath();
      ctx.arc(cx, cy, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F5B742';
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.fillStyle = '#1E222B';
      ctx.font = '700 76px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(data.avatar || '🤡', cx, cy + 6);

      ctx.fillStyle = '#1E222B';
      ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(nickname, cx, 492);

      ctx.fillStyle = '#6B7280';
      ctx.font = '500 30px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText('“' + (data.excuse || SHAME_EXCUSES[0]) + '”', cx, 558);

      drawRoundedRect(ctx, 118, 624, w - 236, 92, 28);
      ctx.fillStyle = '#FF5E5B';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 32px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText('😂 已被全服嘲笑 ' + (Number(data.laughs) || 1) + ' 次', cx, 670);

      ctx.fillStyle = '#8A8F9B';
      ctx.font = '500 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText('第 ' + (Number(data.fatalPressure) || 300) + ' 下亲手把今日全服气球打爆', cx, 772);

      ctx.fillStyle = '#9CA3AF';
      ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(footerLabel, cx, h - 104);
      return;
    }

    // 单人极速爆破海报
    var burst = Boolean(data.burst);
    var burstMs = Number(data.burstMs) || DURATION_MS;
    var pressure = Math.max(0, Math.floor(Number(data.pressure !== undefined ? data.pressure : data.score) || 0));
    var rankScore = toRankScore(burst, burstMs, pressure);
    var tier = getTier(rankScore);
    var skin = getSkinById(data.skinId);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 顶部徽章
    drawRoundedRect(ctx, w / 2 - 140, 108, 280, 48, 24);
    ctx.fillStyle = '#F3F0EA';
    ctx.fill();
    ctx.fillStyle = '#6B7280';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(nickname + ' · ' + skin.name, w / 2, 132);

    // 中心气球 / 爆破
    var bcx = w / 2;
    var bcy = 316;
    ctx.strokeStyle = 'rgba(245, 183, 66, 0.45)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(bcx, bcy, 128, 0, Math.PI * 2);
    ctx.stroke();

    if (burst) {
      for (var s = 0; s < 12; s++) {
        var a = (Math.PI * 2 * s) / 12;
        ctx.strokeStyle = skin.shards[s % skin.shards.length];
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bcx + Math.cos(a) * 68, bcy + Math.sin(a) * 68);
        ctx.lineTo(bcx + Math.cos(a) * 116, bcy + Math.sin(a) * 116);
        ctx.stroke();
      }
      ctx.fillStyle = '#FF5E5B';
      ctx.font = '800 52px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText('BOOM!', bcx, bcy);
    } else {
      var grad = ctx.createRadialGradient(bcx - 28, bcy - 34, 14, bcx, bcy, 105);
      grad.addColorStop(0, skin.colorStart);
      grad.addColorStop(1, skin.colorEnd);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(bcx, bcy, 76, 88, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.ellipse(bcx - 26, bcy - 28, 16, 26, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 段位胶囊
    drawRoundedRect(ctx, w / 2 - 135, 476, 270, 50, 25);
    ctx.fillStyle = tier.bg;
    ctx.fill();
    ctx.fillStyle = tier.color;
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(tier.grade + ' · ' + tier.title, w / 2, 501);

    // 主成绩
    ctx.fillStyle = '#1E222B';
    ctx.font = '800 116px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(burst ? formatSeconds(burstMs) : (pressure + ' / 300'), w / 2, 608);

    // 副标题
    ctx.fillStyle = burst ? '#FF5E5B' : '#6B7280';
    ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(
      burst
        ? ('⚡ 极速打爆 300 气球 · 最高 ' + (Number(data.maxCombo) || 0) + ' 连 PERFECT')
        : ('10 秒计时结束 · 距离打爆还差 ' + Math.max(0, BALLOON_BURST_TAPS - pressure) + ' 气'),
      w / 2,
      694
    );

    // 底部宣言
    ctx.fillStyle = '#4B5563';
    ctx.font = '500 25px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('“' + (data.slogan || PRESET_SLOGANS[0]) + '”', w / 2, 782);

    ctx.fillStyle = '#9CA3AF';
    ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(footerLabel, w / 2, h - 104);
  }

  var api = {
    DURATION_MS: DURATION_MS,
    BALLOON_BURST_TAPS: BALLOON_BURST_TAPS,
    MAX_VALID_TAPS: MAX_VALID_TAPS,
    MAX_SECOND_TAPS: MAX_SECOND_TAPS,
    MIN_TAP_INTERVAL_MS: MIN_TAP_INTERVAL_MS,
    MIN_VALID_BURST_MS: MIN_VALID_BURST_MS,
    CHARGE_CONFIG: CHARGE_CONFIG,
    BOMB_PK_CONFIG: BOMB_PK_CONFIG,
    DAILY_BALLOON_CONFIG: DAILY_BALLOON_CONFIG,
    PRESET_SLOGANS: PRESET_SLOGANS,
    SHAME_EXCUSES: SHAME_EXCUSES,
    ROAST_REACTIONS: ROAST_REACTIONS,
    BALLOON_SKINS: BALLOON_SKINS,
    RANKS: RANKS,
    AI_PROFILES: AI_PROFILES,
    clamp: clamp,
    hashString: hashString,
    getShanghaiDateKey: getShanghaiDateKey,
    getMsUntilNextShanghaiMidnight: getMsUntilNextShanghaiMidnight,
    formatCountdownHms: formatCountdownHms,
    formatSeconds: formatSeconds,
    toRankScore: toRankScore,
    parseRankScore: parseRankScore,
    getTier: getTier,
    getSkinById: getSkinById,
    getUnlockedSkinIds: getUnlockedSkinIds,
    evaluateChargeRelease: evaluateChargeRelease,
    getChargeVisualState: getChargeVisualState,
    getBalloonMetrics: getBalloonMetrics,
    getHiddenBalloonVisual: getHiddenBalloonVisual,
    validateSpeedRun: validateSpeedRun,
    validateRun: validateRun,
    planAiBombTurn: planAiBombTurn,
    createDailyBalloonSeed: createDailyBalloonSeed,
    sanitizeNickname: sanitizeNickname,
    sanitizePostText: sanitizePostText,
    containsBlockedTerm: containsBlockedTerm,
    formatRelativeTime: formatRelativeTime,
    renderPoster: renderPoster
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.Tap10Core = api;
  }
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this));
