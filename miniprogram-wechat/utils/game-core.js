(function (root) {
  'use strict';

  var DURATION_MS = 10000;
  var MAX_VALID_TAPS = 220;
  var MAX_SECOND_TAPS = 26;
  var MIN_TAP_INTERVAL_MS = 26;

  var PRESET_SLOGANS = [
    '单手大拇指极限，不服来战',
    '10秒差点点冒烟，求超越',
    '手速还在热身，下把破百',
    '这把稳了，榜一等我',
    '大拇指已起飞，来PK！',
    '就差一点刷新个人纪录'
  ];

  var RANKS = [
    { min: 110, grade: 'SSS', title: '传说神指', color: '#7C3AED', bg: '#F3EEFF' },
    { min: 90, grade: 'SS', title: '音速指王', color: '#FF2E4D', bg: '#FFF0F3' },
    { min: 75, grade: 'S', title: '闪电残影', color: '#EA580C', bg: '#FFF4ED' },
    { min: 60, grade: 'A', title: '疾风连点', color: '#2563EB', bg: '#EFF6FF' },
    { min: 45, grade: 'B', title: '灵动拇指', color: '#059669', bg: '#ECFDF5' },
    { min: 0, grade: 'C', title: '萌新指尖', color: '#64748B', bg: '#F1F5F9' }
  ];

  var SHADOW_PRESETS = [
    {
      id: 'preset_warm',
      nickname: '热身标杆',
      badge: 'A',
      score: 62,
      splits: [6, 7, 6, 6, 7, 6, 6, 6, 6, 6],
      slogan: '先过 60 下门槛，稳住节奏！'
    },
    {
      id: 'preset_pro',
      nickname: '拇指猎手',
      badge: 'S',
      score: 80,
      splits: [8, 9, 8, 8, 8, 8, 8, 8, 7, 8],
      slogan: '每秒 8 下只是起步价'
    },
    {
      id: 'preset_master',
      nickname: '破百狂魔',
      badge: 'SS',
      score: 102,
      splits: [10, 11, 10, 10, 10, 10, 10, 10, 10, 11],
      slogan: '单手大拇指破百俱乐部守门员'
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

  function getTier(score) {
    var s = Math.max(0, Math.floor(Number(score) || 0));
    var idx = RANKS.length - 1;
    for (var i = 0; i < RANKS.length; i++) {
      if (s >= RANKS[i].min) {
        idx = i;
        break;
      }
    }
    var current = RANKS[idx];
    var next = idx > 0 ? RANKS[idx - 1] : null;
    return {
      grade: current.grade,
      title: current.title,
      color: current.color,
      bg: current.bg,
      min: current.min,
      nextScore: next ? next.min : null,
      nextTitle: next ? next.title : null
    };
  }

  function normalizeSplits(splits, totalScore) {
    var total = Math.max(0, Math.floor(Number(totalScore) || 0));
    var out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    if (Array.isArray(splits) && splits.length === 10) {
      var sum = 0;
      for (var i = 0; i < 10; i++) {
        var v = Math.max(0, Math.floor(Number(splits[i]) || 0));
        out[i] = v;
        sum += v;
      }
      if (sum === total) {
        return out;
      }
    }
    if (total === 0) return out;
    var base = Math.floor(total / 10);
    var rem = total % 10;
    for (var j = 0; j < 10; j++) {
      out[j] = base + (j < rem ? 1 : 0);
    }
    return out;
  }

  function validateRun(score, splits, durationMs) {
    var s = Number(score);
    if (!Number.isInteger(s) || s < 1 || s > MAX_VALID_TAPS) {
      return { ok: false, reason: '成绩超出人类单指有效范围（1~' + MAX_VALID_TAPS + '）' };
    }
    if (durationMs !== undefined && durationMs !== null) {
      var d = Number(durationMs);
      if (!isFinite(d) || d < 9200 || d > 11500) {
        return { ok: false, reason: '计时时长异常，请重新挑战' };
      }
    }
    if (splits !== undefined && splits !== null) {
      if (!Array.isArray(splits) || splits.length !== 10) {
        return { ok: false, reason: '节奏分段数据格式无效' };
      }
      var sum = 0;
      for (var i = 0; i < 10; i++) {
        var val = Number(splits[i]);
        if (!Number.isInteger(val) || val < 0 || val > MAX_SECOND_TAPS) {
          return { ok: false, reason: '单秒点击频率异常，疑似非手动点击' };
        }
        sum += val;
      }
      if (sum !== s) {
        return { ok: false, reason: '总点击数与分段统计不一致' };
      }
    }
    return { ok: true, reason: '' };
  }

  function analyzeRun(score, splits) {
    var s = Math.max(0, Math.floor(Number(score) || 0));
    var norm = normalizeSplits(splits, s);
    var peak = 0;
    var firstHalf = 0;
    var secondHalf = 0;
    for (var i = 0; i < 10; i++) {
      if (norm[i] > peak) peak = norm[i];
      if (i < 5) firstHalf += norm[i];
      else secondHalf += norm[i];
    }
    var avg = s / 10;
    var variance = 0;
    for (var j = 0; j < 10; j++) {
      var diff = norm[j] - avg;
      variance += diff * diff;
    }
    var std = Math.sqrt(variance / 10);
    var stability = s > 0 ? clamp(Math.round(100 - (std / Math.max(avg, 1)) * 100), 10, 100) : 0;
    var rhythmTag = '稳如节拍器';
    if (secondHalf > firstHalf + 4) {
      rhythmTag = '后程爆发型';
    } else if (firstHalf > secondHalf + 6) {
      rhythmTag = '开局猛冲型';
    } else if (peak >= 12) {
      rhythmTag = '极限狂飙型';
    }
    return {
      score: s,
      cps: Number((s / 10).toFixed(1)),
      peakCps: peak,
      stability: stability,
      rhythmTag: rhythmTag,
      tier: getTier(s),
      splits: norm
    };
  }

  function checksum2(str) {
    var hash = 2166136261;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = (hash * 16777619) >>> 0;
    }
    var hex = (hash % 1296).toString(36).toUpperCase();
    return hex.length < 2 ? '0' + hex : hex;
  }

  function encodeChallengeCode(score, splits) {
    var s = clamp(Math.floor(Number(score) || 0), 1, MAX_VALID_TAPS);
    var norm = normalizeSplits(splits, s);
    var body = '';
    for (var i = 0; i < 10; i++) {
      body += clamp(norm[i], 0, 35).toString(36).toUpperCase();
    }
    var payload = s + '-' + body;
    return 'T10-' + payload + '-' + checksum2(payload);
  }

  function decodeChallengeCode(input) {
    if (typeof input !== 'string') {
      return { ok: false, reason: '请输入有效的挑战码' };
    }
    var upper = input.toUpperCase();
    var match = upper.match(/T10-(\d{1,3})-([0-9A-Z]{10})-([0-9A-Z]{2})/);
    if (!match) {
      return { ok: false, reason: '未识别到挑战码（格式示例：T10-86-8998998989-4F）' };
    }
    var score = parseInt(match[1], 10);
    var body = match[2];
    var chk = match[3];
    var payload = score + '-' + body;
    if (checksum2(payload) !== chk) {
      return { ok: false, reason: '挑战码校验失败，请确认复制完整' };
    }
    var splits = [];
    var sum = 0;
    for (var i = 0; i < 10; i++) {
      var val = parseInt(body.charAt(i), 36);
      if (isNaN(val) || val < 0 || val > MAX_SECOND_TAPS) {
        return { ok: false, reason: '挑战码数据异常' };
      }
      splits.push(val);
      sum += val;
    }
    if (sum !== score || score < 1 || score > MAX_VALID_TAPS) {
      return { ok: false, reason: '挑战码成绩不合法' };
    }
    return {
      ok: true,
      score: score,
      splits: splits,
      rawCode: match[0],
      tier: getTier(score)
    };
  }

  function getShadowProgress(splits, elapsedMs) {
    var norm = Array.isArray(splits) && splits.length === 10 ? splits : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var ms = clamp(Number(elapsedMs) || 0, 0, DURATION_MS);
    var secFloat = ms / 1000;
    var fullSec = Math.floor(secFloat);
    var frac = secFloat - fullSec;
    var total = 0;
    for (var i = 0; i < fullSec && i < 10; i++) {
      total += norm[i];
    }
    if (fullSec < 10) {
      total += Math.floor(norm[fullSec] * frac);
    }
    return total;
  }

  function sanitizeNickname(name) {
    var raw = typeof name === 'string' ? name.replace(/[\r\n\t<>]/g, '').trim() : '';
    if (!raw) return '无名指尖';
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

  function sanitizePostText(text, auditSafeMode) {
    var raw = typeof text === 'string' ? text.replace(/[\r\n\t<>]/g, ' ').trim() : '';
    if (auditSafeMode) {
      for (var i = 0; i < PRESET_SLOGANS.length; i++) {
        if (raw === PRESET_SLOGANS[i]) return raw;
      }
      return PRESET_SLOGANS[0];
    }
    if (!raw) return PRESET_SLOGANS[0];
    if (raw.length > 60) raw = raw.slice(0, 60);
    if (containsBlockedTerm(raw)) {
      return '';
    }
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

  function renderPoster(ctx, width, height, info) {
    var w = width || 750;
    var h = height || 1000;
    var score = Math.max(0, Math.floor(Number(info && info.score) || 0));
    var analysis = analyzeRun(score, info && info.splits);
    var tier = analysis.tier;
    var nickname = sanitizeNickname(info && info.nickname);
    var slogan = (info && info.slogan) || PRESET_SLOGANS[0];
    var code = (info && info.challengeCode) || encodeChallengeCode(Math.max(1, score), analysis.splits);
    var pkSummary = info && info.pkSummary ? String(info.pkSummary) : '';
    var footerLabel = (info && info.footerLabel) || '十秒挑战 · 单手大拇指手速测试';

    ctx.fillStyle = '#F7F7F5';
    ctx.fillRect(0, 0, w, h);

    // Subtle warm top glow
    var grad = ctx.createRadialGradient(w * 0.5, h * 0.24, 20, w * 0.5, h * 0.24, w * 0.58);
    grad.addColorStop(0, 'rgba(255, 46, 77, 0.10)');
    grad.addColorStop(1, 'rgba(255, 46, 77, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Main white card
    drawRoundedRect(ctx, 44, 48, w - 88, h - 96, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 21, 24, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header pill
    drawRoundedRect(ctx, 84, 92, 224, 48, 24);
    ctx.fillStyle = '#141518';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAP 10 · 十秒挑战', 84 + 112, 92 + 25);

    // Nickname on top right
    ctx.fillStyle = '#64748B';
    ctx.font = '500 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(nickname, w - 84, 116);

    // Tier pill
    drawRoundedRect(ctx, w / 2 - 110, 188, 220, 52, 26);
    ctx.fillStyle = tier.bg;
    ctx.fill();
    ctx.fillStyle = tier.color;
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tier.grade + ' · ' + tier.title, w / 2, 215);

    // Giant score
    ctx.fillStyle = '#141518';
    ctx.font = '800 184px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(score), w / 2, 364);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('10 秒大拇指点击次数 · 均速 ' + analysis.cps + ' 次/秒', w / 2, 462);

    if (pkSummary) {
      drawRoundedRect(ctx, 96, 496, w - 192, 54, 16);
      ctx.fillStyle = '#FFF0F3';
      ctx.fill();
      ctx.fillStyle = '#FF2E4D';
      ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(pkSummary, w / 2, 524);
    }

    // 10-second sparkline bar chart
    var chartTop = pkSummary ? 584 : 538;
    var chartLeft = 96;
    var chartW = w - 192;
    var chartH = 148;
    drawRoundedRect(ctx, chartLeft - 16, chartTop - 16, chartW + 32, chartH + 56, 20);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();

    var maxSplit = Math.max(analysis.peakCps, 8);
    var gap = 14;
    var barW = (chartW - gap * 9) / 10;
    for (var i = 0; i < 10; i++) {
      var val = analysis.splits[i];
      var barH = Math.max(10, Math.round((val / maxSplit) * (chartH - 30)));
      var bx = chartLeft + i * (barW + gap);
      var by = chartTop + chartH - barH;
      drawRoundedRect(ctx, bx, by, barW, barH, 8);
      ctx.fillStyle = val === analysis.peakCps && val > 0 ? '#FF2E4D' : '#141518';
      ctx.fill();

      ctx.fillStyle = '#64748B';
      ctx.font = '600 20px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(val), bx + barW / 2, by - 14);
      ctx.fillText((i + 1) + 's', bx + barW / 2, chartTop + chartH + 20);
    }

    // Slogan & stats
    var quoteY = chartTop + chartH + 80;
    ctx.fillStyle = '#141518';
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('“' + slogan + '”', w / 2, quoteY);

    // Challenge code box
    var boxY = h - 188;
    drawRoundedRect(ctx, 84, boxY, w - 168, 76, 20);
    ctx.fillStyle = '#141518';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '500 20px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('复制挑战码 · 迎战TA的真实节奏', 110, boxY + 25);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 26px monospace';
    ctx.fillText(code, 110, boxY + 54);

    // Footer
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(footerLabel, w / 2, h - 76);
  }

  var api = {
    DURATION_MS: DURATION_MS,
    MAX_VALID_TAPS: MAX_VALID_TAPS,
    MAX_SECOND_TAPS: MAX_SECOND_TAPS,
    MIN_TAP_INTERVAL_MS: MIN_TAP_INTERVAL_MS,
    PRESET_SLOGANS: PRESET_SLOGANS,
    RANKS: RANKS,
    SHADOW_PRESETS: SHADOW_PRESETS,
    getTier: getTier,
    normalizeSplits: normalizeSplits,
    validateRun: validateRun,
    analyzeRun: analyzeRun,
    encodeChallengeCode: encodeChallengeCode,
    decodeChallengeCode: decodeChallengeCode,
    getShadowProgress: getShadowProgress,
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
