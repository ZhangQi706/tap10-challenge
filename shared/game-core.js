(function (root) {
  'use strict';

  var DURATION_MS = 10000;
  var BALLOON_BURST_TAPS = 300;
  var MAX_VALID_TAPS = 600;
  var MAX_SECOND_TAPS = 80;
  var MIN_TAP_INTERVAL_MS = 6;

  var PRESET_SLOGANS = [
    '10秒给气球打气，谁能打爆300下？',
    '气球快撑爆了，大拇指冒烟啦',
    '💥 成功在10秒内打爆气球！不服来战',
    '就差一点把气球打爆，求超越',
    '单手大拇指极限打气，来PK！',
    '手速热身完毕，下把必爆气球'
  ];

  var RANKS = [
    { min: 300, grade: 'SSS', title: '爆破神指', color: '#7C3AED', bg: '#F3EEFF' },
    { min: 220, grade: 'SS', title: '临爆大师', color: '#FF2E4D', bg: '#FFF0F3' },
    { min: 150, grade: 'S', title: '疾风打气王', color: '#EA580C', bg: '#FFF4ED' },
    { min: 100, grade: 'A', title: '涡轮拇指', color: '#2563EB', bg: '#EFF6FF' },
    { min: 60, grade: 'B', title: '灵动充气手', color: '#059669', bg: '#ECFDF5' },
    { min: 0, grade: 'C', title: '萌新打气筒', color: '#64748B', bg: '#F1F5F9' }
  ];

  var SHADOW_PRESETS = [
    {
      id: 'preset_warm',
      nickname: '热身充气手',
      badge: 'B',
      score: 85,
      splits: [8, 9, 9, 8, 9, 8, 9, 8, 9, 8],
      slogan: '先热身打到 85 下，感受气球膨胀！'
    },
    {
      id: 'preset_pro',
      nickname: '高压打气王',
      badge: 'S',
      score: 180,
      splits: [18, 19, 18, 18, 18, 18, 18, 18, 17, 18],
      slogan: '气球已经鼓成大胖子，离爆破只差一步'
    },
    {
      id: 'preset_burst',
      nickname: '爆破传奇',
      badge: 'SSS',
      score: 305,
      splits: [30, 31, 31, 30, 31, 30, 31, 30, 30, 31],
      slogan: '💥 10 秒内成功打爆 300 下气球！'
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

  function getBalloonMetrics(taps) {
    var count = Math.max(0, Math.floor(Number(taps) || 0));
    var progress = clamp(count / BALLOON_BURST_TAPS, 0, 1);
    var burst = count >= BALLOON_BURST_TAPS;
    // Perceptual ease curve so early taps grow noticeably while final 200->300 swells dramatically
    var visualRatio = Math.pow(progress, 0.78);
    var scale = Number((0.46 + visualRatio * 0.94).toFixed(3));
    var dangerLevel = 0;
    if (burst) dangerLevel = 3;
    else if (count >= 240) dangerLevel = 2;
    else if (count >= 150) dangerLevel = 1;

    var colorStart = '#FF6B85';
    var colorEnd = '#FF2E4D';
    if (dangerLevel === 1) {
      colorStart = '#FF6B5B';
      colorEnd = '#FF2848';
    } else if (dangerLevel >= 2) {
      colorStart = '#FF5238';
      colorEnd = '#E1112C';
    }

    return {
      taps: count,
      target: BALLOON_BURST_TAPS,
      remaining: Math.max(0, BALLOON_BURST_TAPS - count),
      progress: progress,
      pct: Math.min(100, Math.round(progress * 100)),
      scale: scale,
      burst: burst,
      dangerLevel: dangerLevel,
      colorStart: colorStart,
      colorEnd: colorEnd
    };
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
      return { ok: false, reason: '成绩超出有效范围（1~' + MAX_VALID_TAPS + '）' };
    }
    if (durationMs !== undefined && durationMs !== null) {
      var d = Number(durationMs);
      if (!isFinite(d) || d < 9200 || d > 11500) {
        return { ok: false, reason: '计时时长异常，请重新打气' };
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
          return { ok: false, reason: '单秒打气频率异常，疑似非手动操作' };
        }
        sum += val;
      }
      if (sum !== s) {
        return { ok: false, reason: '总打气数与分段统计不一致' };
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
    var burst = s >= BALLOON_BURST_TAPS;
    var rhythmTag = '稳压打气手';
    if (burst) {
      rhythmTag = '💥 气球爆破成功';
    } else if (secondHalf > firstHalf + 8) {
      rhythmTag = '后程加压爆发';
    } else if (firstHalf > secondHalf + 10) {
      rhythmTag = '开局狂轰猛打';
    } else if (peak >= 24) {
      rhythmTag = '高压极速泵';
    }
    return {
      score: s,
      burst: burst,
      balloon: getBalloonMetrics(s),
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

  function toHex2(n) {
    var h = clamp(Math.floor(Number(n) || 0), 0, 255).toString(16).toUpperCase();
    return h.length < 2 ? '0' + h : h;
  }

  function encodeChallengeCode(score, splits) {
    var s = clamp(Math.floor(Number(score) || 0), 1, MAX_VALID_TAPS);
    var norm = normalizeSplits(splits, s);
    // Use 20-char hex (2 chars per second, supports up to 80 taps/sec)
    var body = '';
    for (var i = 0; i < 10; i++) {
      body += toHex2(norm[i]);
    }
    var payload = s + '-' + body;
    return 'T10-' + payload + '-' + checksum2(payload);
  }

  function decodeChallengeCode(input) {
    if (typeof input !== 'string') {
      return { ok: false, reason: '请输入有效的挑战码' };
    }
    var upper = input.toUpperCase();
    // Support both v2 (20-char hex) and v1 (10-char base36)
    var match = upper.match(/T10-(\d{1,3})-([0-9A-F]{20}|[0-9A-Z]{10})-([0-9A-Z]{2})/);
    if (!match) {
      return { ok: false, reason: '未识别到挑战码（请直接粘贴整段含 T10-... 的文本）' };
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
    if (body.length === 20) {
      for (var i = 0; i < 10; i++) {
        var val = parseInt(body.slice(i * 2, i * 2 + 2), 16);
        if (isNaN(val) || val < 0 || val > MAX_SECOND_TAPS) {
          return { ok: false, reason: '挑战码分段数据异常' };
        }
        splits.push(val);
        sum += val;
      }
    } else {
      for (var j = 0; j < 10; j++) {
        var val1 = parseInt(body.charAt(j), 36);
        if (isNaN(val1) || val1 < 0 || val1 > MAX_SECOND_TAPS) {
          return { ok: false, reason: '挑战码分段数据异常' };
        }
        splits.push(val1);
        sum += val1;
      }
    }
    if (sum !== score || score < 1 || score > MAX_VALID_TAPS) {
      return { ok: false, reason: '挑战码成绩不合法' };
    }
    return {
      ok: true,
      score: score,
      burst: score >= BALLOON_BURST_TAPS,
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
    if (!raw) return '无名打气手';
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

  function drawPosterBalloon(ctx, cx, cy, balloon) {
    if (balloon.burst) {
      // Popped burst shockwave & shards
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 46, 77, 0.25)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 86, 0, Math.PI * 2);
      ctx.stroke();

      var shardColors = ['#FF2E4D', '#F59E0B', '#7C3AED', '#FF6B85', '#141518'];
      for (var i = 0; i < 12; i++) {
        var angle = (Math.PI * 2 * i) / 12;
        var r1 = 56;
        var r2 = 96 + (i % 2) * 18;
        ctx.strokeStyle = shardColors[i % shardColors.length];
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
        ctx.stroke();
      }
      ctx.fillStyle = '#FF2E4D';
      ctx.font = '800 44px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BOOM!', cx, cy);
      ctx.restore();
      return;
    }

    var rx = 46 + balloon.progress * 44;
    var ry = rx * 1.14;
    ctx.save();
    var grad = ctx.createRadialGradient(cx - rx * 0.28, cy - ry * 0.3, rx * 0.12, cx, cy, ry * 1.1);
    grad.addColorStop(0, balloon.colorStart);
    grad.addColorStop(1, balloon.colorEnd);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gloss highlight
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.32, cy - ry * 0.32, rx * 0.18, ry * 0.28, -0.4, 0, Math.PI * 2);
    ctx.fill();

    // Balloon knot
    ctx.fillStyle = balloon.colorEnd;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy + ry - 2);
    ctx.lineTo(cx + 10, cy + ry - 2);
    ctx.lineTo(cx, cy + ry + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function renderPoster(ctx, width, height, info) {
    var w = width || 750;
    var h = height || 1000;
    var score = Math.max(0, Math.floor(Number(info && info.score) || 0));
    var analysis = analyzeRun(score, info && info.splits);
    var tier = analysis.tier;
    var balloon = analysis.balloon;
    var nickname = sanitizeNickname(info && info.nickname);
    var slogan = (info && info.slogan) || (balloon.burst ? PRESET_SLOGANS[2] : PRESET_SLOGANS[0]);
    var code = (info && info.challengeCode) || encodeChallengeCode(Math.max(1, score), analysis.splits);
    var pkSummary = info && info.pkSummary ? String(info.pkSummary) : '';
    var footerLabel = (info && info.footerLabel) || '10秒打气球 · 够 300 下就爆掉';

    ctx.fillStyle = '#F7F7F5';
    ctx.fillRect(0, 0, w, h);

    // Card
    drawRoundedRect(ctx, 44, 46, w - 88, h - 92, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 21, 24, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top badge
    drawRoundedRect(ctx, 84, 88, 250, 46, 23);
    ctx.fillStyle = '#141518';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 23px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('10秒打气球 · 300爆破', 84 + 125, 88 + 24);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 25px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(nickname, w - 84, 112);

    // Visual balloon graphic
    drawPosterBalloon(ctx, w / 2, 246, balloon);

    // Tier pill
    drawRoundedRect(ctx, w / 2 - 125, 366, 250, 48, 24);
    ctx.fillStyle = tier.bg;
    ctx.fill();
    ctx.fillStyle = tier.color;
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tier.grade + ' · ' + tier.title, w / 2, 391);

    // Giant score
    ctx.fillStyle = '#141518';
    ctx.font = '800 132px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(score) + ' / 300', w / 2, 488);

    var subLine = balloon.burst
      ? ('💥 10 秒内成功打爆气球！均速 ' + analysis.cps + ' 下/秒')
      : ('气球膨胀至 ' + balloon.pct + '% · 距打爆还差 ' + balloon.remaining + ' 下');
    ctx.fillStyle = balloon.burst ? '#FF2E4D' : '#64748B';
    ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(subLine, w / 2, 560);

    if (pkSummary) {
      drawRoundedRect(ctx, 96, 586, w - 192, 48, 16);
      ctx.fillStyle = '#FFF0F3';
      ctx.fill();
      ctx.fillStyle = '#FF2E4D';
      ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(pkSummary, w / 2, 611);
    }

    // 10s rhythm bars
    var chartTop = pkSummary ? 656 : 614;
    var chartLeft = 96;
    var chartW = w - 192;
    var chartH = 112;
    drawRoundedRect(ctx, chartLeft - 14, chartTop - 12, chartW + 28, chartH + 46, 18);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();

    var maxSplit = Math.max(analysis.peakCps, 10);
    var gap = 14;
    var barW = (chartW - gap * 9) / 10;
    for (var i = 0; i < 10; i++) {
      var val = analysis.splits[i];
      var barH = Math.max(8, Math.round((val / maxSplit) * (chartH - 24)));
      var bx = chartLeft + i * (barW + gap);
      var by = chartTop + chartH - barH;
      drawRoundedRect(ctx, bx, by, barW, barH, 7);
      ctx.fillStyle = val === analysis.peakCps && val > 0 ? '#FF2E4D' : '#141518';
      ctx.fill();
      ctx.fillStyle = '#64748B';
      ctx.font = '600 18px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(val), bx + barW / 2, by - 12);
      ctx.fillText((i + 1) + 's', bx + barW / 2, chartTop + chartH + 18);
    }

    // Quote
    ctx.fillStyle = '#141518';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('“' + slogan + '”', w / 2, h - 208);

    // Challenge code
    var boxY = h - 172;
    drawRoundedRect(ctx, 84, boxY, w - 168, 72, 18);
    ctx.fillStyle = '#141518';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '500 19px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('复制挑战码 · 迎战TA的打气节奏', 108, boxY + 23);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 21px monospace';
    ctx.fillText(code, 108, boxY + 50);

    // Footer
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 21px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(footerLabel, w / 2, h - 72);
  }

  var api = {
    DURATION_MS: DURATION_MS,
    BALLOON_BURST_TAPS: BALLOON_BURST_TAPS,
    MAX_VALID_TAPS: MAX_VALID_TAPS,
    MAX_SECOND_TAPS: MAX_SECOND_TAPS,
    MIN_TAP_INTERVAL_MS: MIN_TAP_INTERVAL_MS,
    PRESET_SLOGANS: PRESET_SLOGANS,
    RANKS: RANKS,
    SHADOW_PRESETS: SHADOW_PRESETS,
    getBalloonMetrics: getBalloonMetrics,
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
