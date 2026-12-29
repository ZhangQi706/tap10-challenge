(function () {
  'use strict';

  var Core = window.Tap10Core;
  var AVATARS = ['😊', '🦊', '🐱', '🐶', '🐼', '🐰', '🐸', '🦁', '⚡', '👑'];
  var STORAGE_KEY = 'tap10_v3_profile';
  var PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  function $(id) {
    return document.getElementById(id);
  }

  // ============ Web Audio 跳一跳质感合成音效（零外部音频文件） ============
  var SoundEngine = (function () {
    var ctx = null;
    var enabled = true;
    var chargeOsc = null;
    var chargeGain = null;
    var sweetPinged = false;

    function ensureCtx() {
      if (!enabled) return null;
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    function setEnabled(flag) {
      enabled = Boolean(flag);
      if (!enabled) stopCharge();
    }

    function isEnabled() {
      return enabled;
    }

    function playTap(progress) {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      var baseFreq = 260 + Math.min(1, progress || 0) * 260;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.055);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    function startCharge() {
      stopCharge();
      var c = ensureCtx();
      if (!c) return;
      sweetPinged = false;
      var now = c.currentTime;
      chargeOsc = c.createOscillator();
      chargeGain = c.createGain();
      chargeOsc.type = 'triangle';
      chargeOsc.frequency.setValueAtTime(220, now);
      chargeGain.gain.setValueAtTime(0.001, now);
      chargeGain.gain.linearRampToValueAtTime(0.07, now + 0.14);
      chargeOsc.connect(chargeGain);
      chargeGain.connect(c.destination);
      chargeOsc.start(now);
    }

    function updateCharge(ratio, inSweet) {
      if (!chargeOsc || !ctx) return;
      var now = ctx.currentTime;
      var freq = 220 + Math.min(1, ratio) * 520;
      chargeOsc.frequency.setTargetAtTime(freq, now, 0.025);
      if (inSweet && !sweetPinged) {
        sweetPinged = true;
        playSweetCue();
      }
    }

    function playSweetCue() {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(987.77, now);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    function stopCharge() {
      sweetPinged = false;
      if (chargeGain && ctx) {
        try {
          chargeGain.gain.cancelScheduledValues(ctx.currentTime);
          chargeGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.015);
        } catch (_e) {}
      }
      if (chargeOsc) {
        try { chargeOsc.stop(ctx ? ctx.currentTime + 0.03 : 0); } catch (_e) {}
      }
      chargeOsc = null;
      chargeGain = null;
    }

    function playPerfect(combo) {
      var c = ensureCtx();
      if (!c) return;
      var idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, (combo || 1) - 1));
      var freq = PENTATONIC_HZ[idx];
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.14);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    function playOverheat() {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.22);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    function playBurst() {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      // Filtered noise explosion + sub punch
      var bufferSize = Math.floor(c.sampleRate * 0.32);
      var buffer = c.createBuffer(1, bufferSize, c.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }
      var noise = c.createBufferSource();
      noise.buffer = buffer;
      var filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(680, now);
      var ng = c.createGain();
      ng.gain.setValueAtTime(0.36, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      noise.connect(filter);
      filter.connect(ng);
      ng.connect(c.destination);
      noise.start(now);

      var sub = c.createOscillator();
      var sg = c.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(150, now);
      sub.frequency.exponentialRampToValueAtTime(36, now + 0.22);
      sg.gain.setValueAtTime(0.35, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      sub.connect(sg);
      sg.connect(c.destination);
      sub.start(now);
      sub.stop(now + 0.26);
    }

    function playLaugh() {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      [660, 880].forEach(function (f, i) {
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.055);
        g.gain.setValueAtTime(0.11, now + i * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.08);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(now + i * 0.055);
        osc.stop(now + i * 0.055 + 0.085);
      });
    }

    return {
      setEnabled: setEnabled,
      isEnabled: isEnabled,
      playTap: playTap,
      startCharge: startCharge,
      updateCharge: updateCharge,
      stopCharge: stopCharge,
      playPerfect: playPerfect,
      playOverheat: playOverheat,
      playBurst: playBurst,
      playLaugh: playLaugh
    };
  })();

  // ============ 全局状态 ============
  function loadProfile() {
    var fallback = {
      userId: 'web_' + Math.random().toString(36).slice(2, 10),
      nickname: '打气侠',
      avatar: '😊',
      thumbPos: 'right',
      skinId: 'classic',
      sound: true,
      stats: {
        burstCount: 0,
        bestBurstMs: null,
        maxCombo: 0,
        pkWins: 0
      }
    };
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return Object.assign(fallback, parsed, {
        stats: Object.assign(fallback.stats, (parsed && parsed.stats) || {})
      });
    } catch (_e) {
      return fallback;
    }
  }

  var profile = loadProfile();
  SoundEngine.setEnabled(profile.sound !== false);

  function saveProfile() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch (_e) {}
  }

  var activeTab = 'solo';
  var solo = {
    status: 'idle', // idle | playing | finished
    pressure: 0,
    startAt: 0,
    elapsedMs: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    pressing: false,
    pressStartAt: 0,
    rafId: null,
    lastResult: null,
    feedbackTimer: null
  };

  var pk = {
    mode: 'ai', // ai | local | online
    aiDiff: 'balanced',
    status: 'playing', // waiting | playing | finished
    secretLimit: 72,
    pressure: 0,
    turn: 0, // 0 = P1 (me), 1 = P2 (AI / P2 / remote)
    turnTaps: 0,
    p1Total: 0,
    p2Total: 0,
    pressing: false,
    pressStartAt: 0,
    chargeRaf: null,
    aiTimers: [],
    turnTimerId: null,
    turnRemainingMs: 12000,
    ws: null,
    roomCode: null,
    onlineState: null
  };

  var comm = {
    sub: 'daily',
    period: 'day',
    daily: null,
    leaderboard: null,
    countdownTimer: null,
    pollingTimer: null
  };

  var toastTimer = null;
  function showToast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add('hidden');
    }, 2200);
  }

  function vibrate(pattern) {
    if (navigator && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(pattern); } catch (_e) {}
    }
  }

  function triggerShake() {
    var shell = $('appShell');
    shell.classList.remove('screen-shake');
    void shell.offsetWidth;
    shell.classList.add('screen-shake');
  }

  function renderShards(containerEl, skinId) {
    var skin = Core.getSkinById(skinId);
    containerEl.innerHTML = '';
    for (var i = 0; i < 12; i++) {
      var s = document.createElement('span');
      s.className = 'shard';
      var angle = (Math.PI * 2 * i) / 12 + (Math.random() * 0.25 - 0.12);
      var dist = 76 + (i % 3) * 28;
      s.style.setProperty('--tx', Math.round(Math.cos(angle) * dist) + 'px');
      s.style.setProperty('--ty', Math.round(Math.sin(angle) * dist) + 'px');
      s.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 320) + 'deg');
      s.style.backgroundColor = skin.shards[i % skin.shards.length];
      containerEl.appendChild(s);
    }
  }

  function applySkinClasses(bodyEl, knotEl, skinId) {
    var skin = Core.getSkinById(skinId);
    bodyEl.className = 'balloon-body skin-' + skin.id;
    if (knotEl) knotEl.style.background = skin.knotColor;
  }

  function syncTopBarAndThumb() {
    var skin = Core.getSkinById(profile.skinId);
    $('skinEmoji').textContent = skin.emoji;
    $('skinName').textContent = skin.name;
    $('myAvatarChip').textContent = profile.avatar;
    $('myNameChip').textContent = profile.nickname;
    $('soundToggle').textContent = SoundEngine.isEnabled() ? '🔊' : '🔇';

    applySkinClasses($('soloBalloonBody'), $('soloBalloonKnot'), profile.skinId);

    var posClass = 'thumb-' + (profile.thumbPos || 'right');
    $('soloThumbDock').className = 'thumb-dock ' + posClass;
    $('pkThumbDock').className = 'thumb-dock pk-dock ' + posClass;

    if (profile.stats.bestBurstMs) {
      $('soloBestText').textContent = '最快 ' + Core.formatSeconds(profile.stats.bestBurstMs);
    } else {
      $('soloBestText').textContent = '目标 10s 内打爆';
    }
  }

  // ============ Tab 1: 单人极速打气核心逻辑 ============
  function showSoloFeedback(text, kind) {
    var el = $('soloFeedback');
    el.textContent = text;
    el.className = 'float-feedback show ' + (kind || '');
    if (solo.feedbackTimer) clearTimeout(solo.feedbackTimer);
    solo.feedbackTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 680);
  }

  function resetSoloChargeVisual() {
    $('soloRingWrap').classList.remove('sweet', 'danger');
    $('soloBtnShell').classList.remove('sweet', 'danger');
    $('soloBalloonScaler').classList.remove('charging');
    $('soloPumpBtn').classList.remove('pressing');
    $('soloChargeArc').style.strokeDashoffset = '691.15';
    $('soloBtnArc').style.strokeDashoffset = '314.16';
    $('soloBtnLabel').textContent = '打气';
    $('soloBtnSub').textContent = solo.status === 'playing' ? '短按/蓄力' : '按住蓄力';
  }

  function updateSoloBalloonUI() {
    var metrics = Core.getBalloonMetrics(solo.pressure, Core.BALLOON_BURST_TAPS, profile.skinId);
    var scaler = $('soloBalloonScaler');
    scaler.style.transform = 'scale(' + metrics.scale + ')';
    scaler.classList.toggle('danger-1', metrics.dangerLevel === 1);
    scaler.classList.toggle('danger-2', metrics.dangerLevel === 2);
    $('soloPressureText').textContent = metrics.pressure + ' / ' + Core.BALLOON_BURST_TAPS;
  }

  function resetSoloGame() {
    SoundEngine.stopCharge();
    if (solo.rafId) cancelAnimationFrame(solo.rafId);
    solo.rafId = null;
    solo.status = 'idle';
    solo.pressure = 0;
    solo.startAt = 0;
    solo.elapsedMs = 0;
    solo.combo = 0;
    solo.maxCombo = 0;
    solo.perfectCount = 0;
    solo.pressing = false;
    solo.pressStartAt = 0;

    $('soloTimer').textContent = '0.00s';
    $('soloTimer').classList.remove('urgent');
    $('soloBalloonScaler').classList.remove('popped', 'danger-1', 'danger-2');
    $('soloBurstLayer').classList.remove('show');
    $('soloHint').textContent = '短按狂点 +1 · 长按到金环松手暴冲';
    resetSoloChargeVisual();
    updateSoloBalloonUI();
  }

  function startSoloIfNeeded() {
    if (solo.status === 'idle') {
      solo.status = 'playing';
      solo.startAt = performance.now();
      $('soloHint').textContent = '金环亮起立即松手 = 连击暴冲！';
      tickSoloLoop();
    }
  }

  function tickSoloLoop() {
    if (solo.status !== 'playing') return;
    var now = performance.now();
    solo.elapsedMs = Math.min(Core.DURATION_MS, now - solo.startAt);
    $('soloTimer').textContent = Core.formatSeconds(solo.elapsedMs);
    $('soloTimer').classList.toggle('urgent', solo.elapsedMs >= 7500);

    if (solo.pressing) {
      var holdMs = now - solo.pressStartAt;
      var vis = Core.getChargeVisualState(holdMs);
      var ringLen = 691.15;
      var btnLen = 314.16;
      $('soloChargeArc').style.strokeDashoffset = String(ringLen * (1 - vis.ratio));
      $('soloBtnArc').style.strokeDashoffset = String(btnLen * (1 - vis.ratio));

      var isSweet = vis.zone === 'sweet';
      var isDanger = vis.zone === 'danger';
      $('soloRingWrap').classList.toggle('sweet', isSweet);
      $('soloRingWrap').classList.toggle('danger', isDanger);
      $('soloBtnShell').classList.toggle('sweet', isSweet);
      $('soloBtnShell').classList.toggle('danger', isDanger);

      if (isSweet) {
        $('soloBtnLabel').textContent = '松手!';
        $('soloBtnSub').textContent = '✨ 黄金暴冲';
      } else if (isDanger) {
        $('soloBtnLabel').textContent = '过压!';
        $('soloBtnSub').textContent = '快松手';
      } else if (vis.zone === 'charging') {
        $('soloBtnLabel').textContent = '蓄力…';
        $('soloBtnSub').textContent = '等金环亮起';
      }

      SoundEngine.updateCharge(vis.ratio, isSweet);

      // 自动过压炸膛
      if (holdMs >= Core.CHARGE_CONFIG.overheatAutoMs) {
        finishSoloPress(holdMs);
      }
    }

    if (solo.elapsedMs >= Core.DURATION_MS) {
      finishSoloRound(false);
      return;
    }

    solo.rafId = requestAnimationFrame(tickSoloLoop);
  }

  function beginSoloPress(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (solo.status === 'finished') return;
    startSoloIfNeeded();
    if (solo.pressing) return;
    solo.pressing = true;
    solo.pressStartAt = performance.now();
    $('soloPumpBtn').classList.add('pressing');
    $('soloBalloonScaler').classList.add('charging');
    SoundEngine.startCharge();
  }

  function finishSoloPress(overrideHoldMs) {
    if (!solo.pressing || solo.status !== 'playing') return;
    var holdMs = overrideHoldMs !== undefined ? overrideHoldMs : (performance.now() - solo.pressStartAt);
    solo.pressing = false;
    SoundEngine.stopCharge();
    resetSoloChargeVisual();

    var res = Core.evaluateChargeRelease(holdMs, solo.combo, 'solo');
    solo.combo = res.nextCombo;
    if (solo.combo > solo.maxCombo) solo.maxCombo = solo.combo;
    if (res.isPerfect) solo.perfectCount += 1;

    solo.pressure = Math.max(0, solo.pressure + res.gain);
    var metrics = Core.getBalloonMetrics(solo.pressure, Core.BALLOON_BURST_TAPS, profile.skinId);

    if (res.isOverheat) {
      SoundEngine.playOverheat();
      vibrate([30, 40, 30]);
      showSoloFeedback(res.label + ' 💨', 'overheat');
    } else if (res.isPerfect) {
      SoundEngine.playPerfect(solo.combo);
      vibrate(18);
      var suffix = solo.combo >= 2 ? ('\n' + solo.combo + ' 连击!') : '';
      showSoloFeedback(res.label + suffix, 'perfect');
    } else if (res.kind === 'tap') {
      SoundEngine.playTap(metrics.progress);
      vibrate(8);
      showSoloFeedback('+1', 'tap');
    } else {
      SoundEngine.playTap(metrics.progress);
      vibrate(12);
      showSoloFeedback(res.label, 'tap');
    }

    updateSoloBalloonUI();

    if (solo.pressure >= Core.BALLOON_BURST_TAPS) {
      finishSoloRound(true);
    }
  }

  function finishSoloRound(burst) {
    if (solo.status === 'finished') return;
    solo.status = 'finished';
    solo.pressing = false;
    SoundEngine.stopCharge();
    if (solo.rafId) cancelAnimationFrame(solo.rafId);
    solo.rafId = null;
    resetSoloChargeVisual();

    var finalMs = Math.max(Core.MIN_VALID_BURST_MS, Math.min(Core.DURATION_MS, Math.round(performance.now() - solo.startAt)));
    if (!burst) finalMs = Core.DURATION_MS;
    $('soloTimer').textContent = Core.formatSeconds(finalMs);

    var prevUnlocked = Core.getUnlockedSkinIds(profile.stats);
    if (burst) {
      SoundEngine.playBurst();
      vibrate([50, 30, 120]);
      triggerShake();
      renderShards($('soloShards'), profile.skinId);
      $('soloBalloonScaler').classList.add('popped');
      $('soloBurstLayer').classList.add('show');

      profile.stats.burstCount = (profile.stats.burstCount || 0) + 1;
      if (!profile.stats.bestBurstMs || finalMs < profile.stats.bestBurstMs) {
        profile.stats.bestBurstMs = finalMs;
      }
    } else {
      SoundEngine.playOverheat();
    }
    if (solo.maxCombo > (profile.stats.maxCombo || 0)) {
      profile.stats.maxCombo = solo.maxCombo;
    }
    saveProfile();
    syncTopBarAndThumb();

    var nextUnlocked = Core.getUnlockedSkinIds(profile.stats);
    var newlyUnlocked = nextUnlocked.filter(function (id) {
      return prevUnlocked.indexOf(id) === -1;
    });

    var rankScore = Core.toRankScore(burst, finalMs, solo.pressure);
    var tier = Core.getTier(rankScore);

    solo.lastResult = {
      burst: burst,
      burstMs: burst ? finalMs : null,
      pressure: solo.pressure,
      maxCombo: solo.maxCombo,
      perfectCount: solo.perfectCount,
      skinId: profile.skinId,
      tier: tier
    };

    // 异步上报极速榜
    apiJson('POST', '/api/score', {
      userId: profile.userId,
      nickname: profile.nickname,
      avatar: profile.avatar,
      burst: burst,
      burstMs: burst ? finalMs : null,
      pressure: Math.max(1, solo.pressure),
      maxCombo: solo.maxCombo,
      perfectCount: solo.perfectCount,
      skinId: profile.skinId,
      platform: 'web'
    }).then(function (res) {
      if (res && res.ok && res.rank) {
        $('resRankText').textContent = '#' + res.rank;
      }
    }).catch(function () {});

    setTimeout(function () {
      $('resTierPill').textContent = tier.grade + ' · ' + tier.title;
      $('resTierPill').style.background = tier.bg;
      $('resTierPill').style.color = tier.color;
      $('resMainScore').textContent = burst ? Core.formatSeconds(finalMs) : (solo.pressure + ' / 300');
      $('resSubText').textContent = burst
        ? '💥 气球爆破成功！用时越短排名越高'
        : ('10 秒到！距打爆只差 ' + Math.max(0, 300 - solo.pressure) + ' 气');
      $('resPerfects').textContent = String(solo.perfectCount);
      $('resMaxCombo').textContent = String(solo.maxCombo);
      $('resRankText').textContent = '--';

      var banner = $('resUnlockBanner');
      if (newlyUnlocked.length > 0) {
        var names = newlyUnlocked.map(function (id) {
          var sk = Core.getSkinById(id);
          return sk.emoji + ' ' + sk.name;
        }).join('、');
        banner.textContent = '🎉 解锁新气球皮肤：' + names;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }

      $('resultModal').classList.remove('hidden');
    }, burst ? 620 : 220);
  }

  // ============ Tab 2: 回合制心跳拆弹 PK ============
  function clearPkTimers() {
    for (var i = 0; i < pk.aiTimers.length; i++) clearTimeout(pk.aiTimers[i]);
    pk.aiTimers = [];
    if (pk.turnTimerId) {
      clearInterval(pk.turnTimerId);
      pk.turnTimerId = null;
    }
    if (pk.chargeRaf) {
      cancelAnimationFrame(pk.chargeRaf);
      pk.chargeRaf = null;
    }
  }

  function showPkFeedback(text, kind) {
    var el = $('pkFeedback');
    el.textContent = text;
    el.className = 'float-feedback show ' + (kind || '');
    clearTimeout(pk._fbTimer);
    pk._fbTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 800);
  }

  function getAiProfile(diff) {
    for (var i = 0; i < Core.AI_PROFILES.length; i++) {
      if (Core.AI_PROFILES[i].id === diff) return Core.AI_PROFILES[i];
    }
    return Core.AI_PROFILES[1];
  }

  function startLocalOrAiPk() {
    clearPkTimers();
    SoundEngine.stopCharge();
    pk.status = 'playing';
    pk.pressure = 0;
    pk.turn = 0;
    pk.turnTaps = 0;
    pk.p1Total = 0;
    pk.p2Total = 0;
    pk.pressing = false;
    pk.turnRemainingMs = Core.BOMB_PK_CONFIG.turnDurationMs;
    var span = Core.BOMB_PK_CONFIG.maxLimit - Core.BOMB_PK_CONFIG.minLimit + 1;
    pk.secretLimit = Core.BOMB_PK_CONFIG.minLimit + Math.floor(Math.random() * span);

    $('pkBalloonScaler').classList.remove('popped', 'danger-1', 'danger-2');
    $('pkBurstLayer').classList.remove('show');
    $('pkResultModal').classList.add('hidden');
    renderPkUI();
    startLocalTurnCountdown();
  }

  function startLocalTurnCountdown() {
    if (pk.turnTimerId) clearInterval(pk.turnTimerId);
    pk.turnRemainingMs = Core.BOMB_PK_CONFIG.turnDurationMs;
    pk.turnTimerId = setInterval(function () {
      if (pk.status !== 'playing' || pk.mode === 'online') return;
      pk.turnRemainingMs = Math.max(0, pk.turnRemainingMs - 250);
      renderPkTurnPill();
      if (pk.turnRemainingMs <= 0) {
        if (pk.turn === 0 || pk.mode === 'local') {
          if (pk.turnTaps === 0) {
            applyLocalPkPump(1, 'tap', '超时自动 +1');
          }
          if (pk.status === 'playing') {
            passLocalTurn();
          }
        }
      }
    }, 250);
  }

  function renderPkTurnPill() {
    if (pk.mode === 'online' && pk.onlineState) {
      var st = pk.onlineState;
      if (st.status !== 'playing') {
        $('pkTurnPill').textContent = st.status === 'countdown' ? '即将开局…' : '等待开始';
        return;
      }
      var myTurn = st.turnUserId === st.selfUserId;
      var sec = Math.ceil((st.turnRemainingMs || 0) / 1000);
      $('pkTurnPill').textContent = (myTurn ? '轮到你' : '对手回合') + ' · ' + (st.turnTaps || 0) + '/10 · ' + sec + 's';
      return;
    }
    var secLocal = Math.ceil(pk.turnRemainingMs / 1000);
    var label = pk.mode === 'local'
      ? (pk.turn === 0 ? '玩家一' : '玩家二')
      : (pk.turn === 0 ? '轮到你' : '对手思考中');
    $('pkTurnPill').textContent = label + ' · ' + pk.turnTaps + '/10 · ' + secLocal + 's';
  }

  function renderPkUI() {
    if (pk.mode === 'online') {
      renderOnlinePkUI();
      return;
    }
    var ai = getAiProfile(pk.aiDiff);
    $('pkP1Avatar').textContent = profile.avatar;
    $('pkP1Name').textContent = pk.mode === 'local' ? '玩家一' : profile.nickname;
    $('pkP1Pumps').textContent = '累计 ' + pk.p1Total + ' 气';

    $('pkP2Avatar').textContent = pk.mode === 'local' ? '😎' : ai.avatar;
    $('pkP2Name').textContent = pk.mode === 'local' ? '玩家二' : ai.name;
    $('pkP2Pumps').textContent = '累计 ' + pk.p2Total + ' 气';

    $('pkP1Card').classList.toggle('active', pk.turn === 0 && pk.status === 'playing');
    $('pkP2Card').classList.toggle('active', pk.turn === 1 && pk.status === 'playing');

    var vis = Core.getHiddenBalloonVisual(pk.pressure, pk.secretLimit, 'classic');
    var scaler = $('pkBalloonScaler');
    scaler.style.transform = 'scale(' + vis.scale + ')';
    scaler.classList.toggle('danger-1', vis.dangerLevel === 1);
    scaler.classList.toggle('danger-2', vis.dangerLevel === 2);

    $('pkPressurePill').textContent = '已充气 ' + pk.pressure + ' · 爆点 ???';
    $('pkTensionText').textContent = vis.tensionText;

    var canAct = pk.status === 'playing' && (pk.mode === 'local' || pk.turn === 0);
    $('pkPumpBtn').disabled = !canAct;
    $('pkBtnLabel').textContent = canAct ? '打气' : '等待';
    $('pkBtnSub').textContent = canAct ? '点+1 / 蓄力+12' : '对手打气中…';

    var canPass = canAct && pk.turnTaps >= Core.BOMB_PK_CONFIG.minTurnTaps;
    $('pkPassBtn').disabled = !canPass;
    $('pkPassBtn').classList.toggle('disabled', !canPass);
    renderPkTurnPill();
  }

  function applyLocalPkPump(gain, kind, label) {
    if (pk.status !== 'playing') return;
    pk.turnTaps += 1;
    pk.pressure += gain;
    if (pk.turn === 0) pk.p1Total += gain;
    else pk.p2Total += gain;

    var vis = Core.getHiddenBalloonVisual(pk.pressure, pk.secretLimit, 'classic');
    if (kind === 'perfect') {
      SoundEngine.playPerfect(3);
      vibrate(22);
      showPkFeedback(label, 'perfect');
    } else {
      SoundEngine.playTap(pk.pressure / pk.secretLimit);
      vibrate(10);
      showPkFeedback(label, 'tap');
    }

    renderPkUI();

    if (pk.pressure >= pk.secretLimit) {
      finishLocalPk(pk.turn);
      return;
    }

    if (pk.turnTaps >= Core.BOMB_PK_CONFIG.maxTurnTaps && (pk.mode === 'local' || pk.turn === 0)) {
      passLocalTurn();
    }
  }

  function passLocalTurn() {
    if (pk.status !== 'playing') return;
    pk.turn = 1 - pk.turn;
    pk.turnTaps = 0;
    SoundEngine.playTap(0.2);
    showPkFeedback(pk.turn === 1 ? '成功交棒给对手 →' : '轮到你拆弹！', 'tap');
    renderPkUI();
    startLocalTurnCountdown();

    if (pk.mode === 'ai' && pk.turn === 1) {
      scheduleAiTurn();
    }
  }

  function scheduleAiTurn() {
    clearPkTimers();
    startLocalTurnCountdown();
    var plan = Core.planAiBombTurn(pk.pressure, 78, pk.aiDiff);
    var delay = 520;
    plan.forEach(function (act) {
      var t = setTimeout(function () {
        if (pk.status !== 'playing' || pk.turn !== 1) return;
        var prefix = getAiProfile(pk.aiDiff).name + ' ';
        var label = act.kind === 'perfect' ? (prefix + '猛灌 +' + act.gain) : (prefix + '+' + act.gain);
        applyLocalPkPump(act.gain, act.kind, label);
      }, delay);
      pk.aiTimers.push(t);
      delay += act.delayMs;
    });
    var passT = setTimeout(function () {
      if (pk.status === 'playing' && pk.turn === 1) {
        passLocalTurn();
      }
    }, delay + 320);
    pk.aiTimers.push(passT);
  }

  function finishLocalPk(loserTurn) {
    clearPkTimers();
    pk.status = 'finished';
    SoundEngine.playBurst();
    vibrate([50, 30, 120]);
    triggerShake();
    renderShards($('pkShards'), 'bomb');
    $('pkBalloonScaler').classList.add('popped');
    $('pkBurstLayer').classList.add('show');

    var p1Won = loserTurn === 1;
    if (pk.mode === 'ai' && p1Won) {
      profile.stats.pkWins = (profile.stats.pkWins || 0) + 1;
      saveProfile();
    }

    setTimeout(function () {
      if (pk.mode === 'local') {
        $('pkResBadge').textContent = '💥 双人拆弹结果';
        $('pkResTitle').textContent = p1Won ? '玩家一获胜！' : '玩家二获胜！';
        $('pkResDesc').textContent = (p1Won ? '玩家二' : '玩家一') + '在第 ' + pk.pressure + ' 下把气球打爆了（隐藏爆点 ' + pk.secretLimit + '）';
      } else {
        $('pkResBadge').textContent = p1Won ? '🎉 拆弹成功' : '💥 被炸飞啦';
        $('pkResTitle').textContent = p1Won ? '你赢了！' : '气球在你手里炸了！';
        $('pkResDesc').textContent = p1Won
          ? (getAiProfile(pk.aiDiff).name + ' 在第 ' + pk.pressure + ' 下不幸引爆（爆点 ' + pk.secretLimit + '）')
          : ('你在第 ' + pk.pressure + ' 下把气球打爆了（隐藏爆点 ' + pk.secretLimit + '）');
      }
      $('pkResultModal').classList.remove('hidden');
    }, 620);
  }

  // PK 按钮按住蓄力逻辑（支持单人 AI、同屏双人、联机房间）
  function resetPkChargeVisual() {
    $('pkBtnShell').classList.remove('sweet', 'danger');
    $('pkPumpBtn').classList.remove('pressing');
    $('pkBtnArc').style.strokeDashoffset = '314.16';
    if (pk.chargeRaf) {
      cancelAnimationFrame(pk.chargeRaf);
      pk.chargeRaf = null;
    }
  }

  function tickPkCharge() {
    if (!pk.pressing) return;
    var holdMs = performance.now() - pk.pressStartAt;
    var vis = Core.getChargeVisualState(holdMs);
    $('pkBtnArc').style.strokeDashoffset = String(314.16 * (1 - vis.ratio));
    $('pkBtnShell').classList.toggle('sweet', vis.zone === 'sweet');
    $('pkBtnShell').classList.toggle('danger', vis.zone === 'danger');
    SoundEngine.updateCharge(vis.ratio, vis.zone === 'sweet');
    if (holdMs >= Core.CHARGE_CONFIG.overheatAutoMs) {
      finishPkPress(holdMs);
      return;
    }
    pk.chargeRaf = requestAnimationFrame(tickPkCharge);
  }

  function beginPkPress(e) {
    if (e && e.preventDefault) e.preventDefault();
    if ($('pkPumpBtn').disabled || pk.pressing) return;
    pk.pressing = true;
    pk.pressStartAt = performance.now();
    $('pkPumpBtn').classList.add('pressing');
    SoundEngine.startCharge();
    tickPkCharge();
  }

  function finishPkPress(overrideHoldMs) {
    if (!pk.pressing) return;
    var holdMs = overrideHoldMs !== undefined ? overrideHoldMs : (performance.now() - pk.pressStartAt);
    pk.pressing = false;
    SoundEngine.stopCharge();
    resetPkChargeVisual();

    if (pk.mode === 'online') {
      sendWs({ type: 'bomb_pump', holdMs: Math.round(holdMs) });
      return;
    }

    var outcome = Core.evaluateChargeRelease(holdMs, 0, 'bomb');
    applyLocalPkPump(Math.max(1, outcome.gain), outcome.kind, outcome.label);
  }

  // ============ 联机房间 WebSocket ============
  function connectWs() {
    if (pk.ws && (pk.ws.readyState === 0 || pk.ws.readyState === 1)) return;
    var proto = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    var url = proto + window.location.host + '/ws';
    try {
      pk.ws = new WebSocket(url);
    } catch (_e) {
      showToast('当前环境不支持实时联机');
      return;
    }
    pk.ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (_e) { return; }
      handleWsMessage(msg);
    };
    pk.ws.onclose = function () {
      pk.ws = null;
    };
  }

  function sendWs(payload) {
    connectWs();
    var data = Object.assign({
      userId: profile.userId,
      nickname: profile.nickname,
      avatar: profile.avatar
    }, payload);
    var attempt = function () {
      if (pk.ws && pk.ws.readyState === 1) {
        pk.ws.send(JSON.stringify(data));
      } else if (pk.ws && pk.ws.readyState === 0) {
        setTimeout(attempt, 120);
      }
    };
    attempt();
  }

  function handleWsMessage(msg) {
    if (msg.type === 'error') {
      showToast(msg.message || '联机操作失败');
      return;
    }
    if (msg.type === 'matching') {
      $('pkLobbyActions').classList.add('hidden');
      $('pkRoomBar').classList.remove('hidden');
      $('pkRoomTag').textContent = '匹配中';
      $('pkRoomStatus').textContent = msg.message || '正在寻找拆弹对手…';
      $('btnRoomReady').classList.add('hidden');
      return;
    }
    if (msg.type === 'left_room' || msg.type === 'match_cancelled') {
      pk.onlineState = null;
      $('pkLobbyActions').classList.remove('hidden');
      $('pkRoomBar').classList.add('hidden');
      renderOnlinePkUI();
      return;
    }
    if (msg.roomCode) {
      pk.onlineState = msg;
      $('pkLobbyActions').classList.add('hidden');
      $('pkRoomBar').classList.remove('hidden');
      $('pkRoomTag').textContent = '房号 ' + msg.roomCode;
      if (msg.type === 'match_start') {
        $('pkBalloonScaler').classList.remove('popped', 'danger-1', 'danger-2');
        $('pkBurstLayer').classList.remove('show');
        $('pkResultModal').classList.add('hidden');
      }
      if (msg.type === 'bomb_state' && msg.lastAction && msg.lastAction.label) {
        if (msg.lastAction.kind === 'perfect') SoundEngine.playPerfect(3);
        else SoundEngine.playTap(0.5);
        showPkFeedback(msg.lastAction.label, msg.lastAction.kind === 'perfect' ? 'perfect' : 'tap');
      }
      if (msg.type === 'match_result') {
        SoundEngine.playBurst();
        vibrate([50, 30, 120]);
        triggerShake();
        renderShards($('pkShards'), 'bomb');
        $('pkBalloonScaler').classList.add('popped');
        $('pkBurstLayer').classList.add('show');
        var iWon = msg.winnerId === msg.selfUserId;
        if (iWon) {
          profile.stats.pkWins = (profile.stats.pkWins || 0) + 1;
          saveProfile();
        }
        setTimeout(function () {
          $('pkResBadge').textContent = iWon ? '🎉 联机拆弹获胜' : '💥 联机被炸飞';
          $('pkResTitle').textContent = iWon ? '你赢了！' : '气球在你手里炸了！';
          $('pkResDesc').textContent = (msg.loserName || '对手') + ' 在第 ' + msg.pressure + ' 下引爆了气球（爆点 ' + msg.secretLimit + '）';
          $('pkResultModal').classList.remove('hidden');
        }, 620);
      }
      renderOnlinePkUI();
    }
  }

  function renderOnlinePkUI() {
    var st = pk.onlineState;
    if (!st) {
      $('pkP1Avatar').textContent = profile.avatar;
      $('pkP1Name').textContent = profile.nickname;
      $('pkP1Pumps').textContent = '等待进房';
      $('pkP2Avatar').textContent = '❓';
      $('pkP2Name').textContent = '待加入';
      $('pkP2Pumps').textContent = '--';
      $('pkTurnPill').textContent = '请匹配或建房';
      $('pkPressurePill').textContent = '联机心跳拆弹 · 爆点 ???';
      $('pkTensionText').textContent = '建房后把 4 位房号发给好友即可开玩';
      $('pkPumpBtn').disabled = true;
      $('pkPassBtn').disabled = true;
      $('pkPassBtn').classList.add('disabled');
      return;
    }

    var p1 = st.players[0] || { nickname: profile.nickname, avatar: profile.avatar, totalPumps: 0 };
    var p2 = st.players[1] || { nickname: '等待对手…', avatar: '❓', totalPumps: 0 };
    $('pkP1Avatar').textContent = p1.avatar || '😊';
    $('pkP1Name').textContent = p1.nickname;
    $('pkP1Pumps').textContent = '累计 ' + (p1.totalPumps || 0) + ' 气';
    $('pkP2Avatar').textContent = p2.avatar || '🦊';
    $('pkP2Name').textContent = p2.nickname;
    $('pkP2Pumps').textContent = '累计 ' + (p2.totalPumps || 0) + ' 气';

    $('pkP1Card').classList.toggle('active', Boolean(p1.isActiveTurn));
    $('pkP2Card').classList.toggle('active', Boolean(p2.isActiveTurn));

    var statusText = st.players.length < 2
      ? '把房号发给好友加入'
      : (st.status === 'waiting' ? '双方点击准备开局' : (st.status === 'countdown' ? ('倒计时 ' + (st.count || 3)) : '对战进行中'));
    $('pkRoomStatus').textContent = statusText;
    $('btnRoomReady').classList.toggle('hidden', st.status !== 'waiting' || st.players.length < 2);

    var scaler = $('pkBalloonScaler');
    scaler.style.transform = 'scale(' + (st.scale || 0.54) + ')';
    scaler.classList.toggle('danger-1', st.dangerLevel === 1);
    scaler.classList.toggle('danger-2', st.dangerLevel === 2);
    $('pkPressurePill').textContent = '已充气 ' + (st.pressure || 0) + ' · 爆点 ???';
    $('pkTensionText').textContent = st.tensionText || '隐藏爆破点，谁打爆谁输！';

    var myTurn = st.status === 'playing' && st.turnUserId === st.selfUserId;
    $('pkPumpBtn').disabled = !myTurn;
    $('pkBtnLabel').textContent = myTurn ? '打气' : '等待';
    $('pkBtnSub').textContent = myTurn ? '点+1 / 蓄力+12' : '对手回合';
    var canPass = myTurn && (st.turnTaps || 0) >= 1;
    $('pkPassBtn').disabled = !canPass;
    $('pkPassBtn').classList.toggle('disabled', !canPass);
    renderPkTurnPill();
  }

  // ============ Tab 3: 社区每日一颗大气球 & 极速榜 ============
  function apiJson(method, url, body) {
    var opts = { method: method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    return window.fetch(url, opts).then(function (res) {
      return res.json();
    });
  }

  function loadCommunityBootstrap() {
    var q = '?userId=' + encodeURIComponent(profile.userId) + '&period=' + encodeURIComponent(comm.period);
    apiJson('GET', '/api/bootstrap' + q).then(function (res) {
      if (!res || !res.ok) return;
      comm.daily = res.dailyBalloon;
      comm.leaderboard = res.leaderboard;
      renderDailyCommunity();
      renderLeaderboard();
    }).catch(function () {});
  }

  function refreshDailyOnly() {
    apiJson('GET', '/api/daily?userId=' + encodeURIComponent(profile.userId)).then(function (res) {
      if (res && res.ok && res.daily) {
        comm.daily = res.daily;
        renderDailyCommunity();
      }
    }).catch(function () {});
  }

  function refreshLeaderboard() {
    var q = '?period=' + encodeURIComponent(comm.period) + '&userId=' + encodeURIComponent(profile.userId);
    apiJson('GET', '/api/leaderboard' + q).then(function (res) {
      if (res && res.ok) {
        comm.leaderboard = res;
        renderLeaderboard();
      }
    }).catch(function () {});
  }

  function renderDailyCommunity() {
    var d = comm.daily;
    if (!d) return;

    $('dailyAliveCard').classList.toggle('hidden', Boolean(d.exploded));
    $('dailyShameCard').classList.toggle('hidden', !d.exploded);

    if (!d.exploded) {
      $('dailyBalloonNo').textContent = '今日全服气球 #' + d.balloonNo;
      $('dailyParticipants').textContent = (d.participants || 1) + ' 人冒险';
      $('dailyPressureText').textContent = '已充气 ' + d.pressure + ' 下 · 爆点 ???';
      $('dailyTensionText').textContent = d.tensionText + ' · 谁打爆谁挂王座被嘲笑！';

      var scaler = $('dailyBalloonScaler');
      scaler.style.transform = 'scale(' + (d.scale || 0.65) + ')';
      scaler.classList.toggle('danger-1', d.dangerLevel === 1);
      scaler.classList.toggle('danger-2', d.dangerLevel === 2);

      var btn = $('dailyPumpBtn');
      if (d.myCooldownMs > 0) {
        btn.disabled = true;
        btn.textContent = '⏳ 冷却中 ' + Math.ceil(d.myCooldownMs / 1000) + 's';
      } else {
        btn.disabled = false;
        btn.innerHTML = '🎈 冒险打一下 (<span id="dailyWaveRemain">' + d.myWaveRemaining + '</span>/' + d.myWaveLimit + ')';
      }
      $('dailyMyNote').textContent = '今日安全胆量值：' + (d.mySafePumps || 0) + ' 下 · 每轮限 10 下，打完冷却 1 分钟';
    } else if (d.culprit) {
      $('shameAvatar').textContent = d.culprit.avatar || '🤡';
      $('shameNickname').textContent = d.culprit.nickname;
      $('shameQuote').textContent = '“' + (d.culprit.excuse || Core.SHAME_EXCUSES[0]) + '”';
      $('shameFatal').textContent = '第 ' + d.culprit.fatalPressure + ' 下亲手把今日全服气球打爆';
      $('laughCount').textContent = Number(d.laughs || 0).toLocaleString();

      var isMeCulprit = d.culprit.userId === profile.userId;
      $('excusePicker').classList.toggle('hidden', !isMeCulprit);
      if (isMeCulprit) {
        var excEl = $('excuseChips');
        excEl.innerHTML = '';
        Core.SHAME_EXCUSES.forEach(function (line) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'chip-btn';
          b.textContent = line;
          b.onclick = function () {
            apiJson('POST', '/api/daily/excuse', {
              userId: profile.userId,
              excuse: line,
              auditSafeMode: true
            }).then(function (r) {
              if (r && r.ok && r.daily) {
                comm.daily = r.daily;
                renderDailyCommunity();
                showToast('已更新背锅宣言');
              }
            });
          };
          excEl.appendChild(b);
        });
      }
    }

    // 快捷弹幕 / 嘲笑评论标签
    var presets = d.exploded
      ? Core.ROAST_REACTIONS
      : ['好鼓了快爆了！', '我只敢摸1下溜了', '兄弟们先上我垫后', '手已经在抖了😂'];
    var qBar = $('quickRoastBar');
    qBar.innerHTML = '';
    presets.forEach(function (txt) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip-btn';
      chip.textContent = txt;
      chip.onclick = function () {
        apiJson('POST', '/api/daily/roast', {
          userId: profile.userId,
          nickname: profile.nickname,
          avatar: profile.avatar,
          text: txt,
          auditSafeMode: false
        }).then(function (r) {
          if (r && r.ok && r.daily) {
            comm.daily = r.daily;
            renderDailyCommunity();
            SoundEngine.playTap(0.7);
          } else if (r && r.error) {
            showToast(r.error);
          }
        });
      };
      qBar.appendChild(chip);
    });

    // 评论/冒险气泡流
    var feed = $('dailyFeedList');
    feed.innerHTML = '';
    var items = d.exploded ? (d.roasts || []) : (d.recentPumps || []).concat(d.roasts || []);
    items.slice(0, 12).forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'bubble-row';

      var ava = document.createElement('span');
      ava.className = 'bubble-ava';
      ava.textContent = item.avatar || '😊';

      var main = document.createElement('div');
      main.className = 'bubble-main';

      var pill = document.createElement('div');
      pill.className = 'bubble-pill';
      pill.textContent = item.text;

      var meta = document.createElement('div');
      meta.className = 'bubble-meta';

      var nameSpan = document.createElement('span');
      nameSpan.textContent = (item.nickname || '路人') + ' · ' + Core.formatRelativeTime(item.createdAt);
      meta.appendChild(nameSpan);

      if (item.id) {
        var likeBtn = document.createElement('button');
        likeBtn.type = 'button';
        likeBtn.className = 'bubble-like-btn' + (item.liked ? ' liked' : '');
        likeBtn.textContent = (item.liked ? '🔥 ' : '👍 ') + '+' + (item.likes || 0);
        likeBtn.onclick = function () {
          apiJson('POST', '/api/daily/roast/' + encodeURIComponent(item.id) + '/like', {
            userId: profile.userId
          }).then(function (r) {
            if (r && r.ok) {
              item.likes = r.likes;
              item.liked = r.liked;
              renderDailyCommunity();
            }
          });
        };
        meta.appendChild(likeBtn);
      }

      main.appendChild(pill);
      main.appendChild(meta);
      row.appendChild(ava);
      row.appendChild(main);
      feed.appendChild(row);
    });

    $('dailyCountdown').textContent = '🎈 明日新气球 ' + Core.formatCountdownHms(Core.getMsUntilNextShanghaiMidnight());
  }

  function renderLeaderboard() {
    var lb = comm.leaderboard;
    if (!lb) return;
    $('myRankBanner').textContent = lb.myRank
      ? ('我的排名：第 ' + lb.myRank + ' 名 · 最佳 ' + lb.myBest)
      : ('当前共 ' + (lb.totalPlayers || 0) + ' 位玩家上榜 · 快去打爆 300 气球！');

    var listEl = $('rankList');
    listEl.innerHTML = '';
    (lb.list || []).forEach(function (row) {
      var item = document.createElement('div');
      item.className = 'rank-row' + (row.userId === profile.userId ? ' is-me' : '');

      var num = document.createElement('div');
      num.className = 'rank-num';
      num.textContent = row.rank <= 3 ? ['🥇', '🥈', '🥉'][row.rank - 1] : String(row.rank);

      var ava = document.createElement('span');
      ava.className = 'bubble-ava';
      ava.textContent = row.avatar || '🎈';

      var info = document.createElement('div');
      info.className = 'rank-info';

      var nameRow = document.createElement('div');
      nameRow.className = 'rank-name';
      nameRow.textContent = row.nickname;

      var tierSpan = document.createElement('span');
      tierSpan.className = 'rank-tier';
      tierSpan.textContent = row.tier ? (row.tier.grade + ' ' + row.tier.title) : '';
      if (row.tier) {
        tierSpan.style.background = row.tier.bg;
        tierSpan.style.color = row.tier.color;
      }
      nameRow.appendChild(tierSpan);
      info.appendChild(nameRow);

      var scoreEl = document.createElement('div');
      scoreEl.className = 'rank-score' + (row.burst ? '' : ' unburst');
      scoreEl.textContent = row.burst ? ('⚡ ' + row.displayScore) : row.displayScore;

      item.appendChild(num);
      item.appendChild(ava);
      item.appendChild(info);
      item.appendChild(scoreEl);
      listEl.appendChild(item);
    });
  }

  function spawnLaughEmoji(clientX, clientY) {
    var span = document.createElement('span');
    span.className = 'floating-laugh';
    span.textContent = ['😂', '🤣', '🤡'][Math.floor(Math.random() * 3)];
    span.style.left = (clientX - 12 + (Math.random() * 26 - 13)) + 'px';
    span.style.top = (clientY - 16) + 'px';
    document.body.appendChild(span);
    setTimeout(function () {
      if (span.parentNode) span.parentNode.removeChild(span);
    }, 880);
  }

  // ============ 皮肤与设置弹窗 ============
  function openSkinModal() {
    var unlocked = Core.getUnlockedSkinIds(profile.stats);
    var grid = $('skinGrid');
    grid.innerHTML = '';
    Core.BALLOON_SKINS.forEach(function (skin) {
      var isUnlocked = unlocked.indexOf(skin.id) !== -1;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'skin-item' + (profile.skinId === skin.id ? ' selected' : '') + (isUnlocked ? '' : ' locked');
      card.innerHTML =
        '<span class="skin-emoji">' + skin.emoji + '</span>' +
        '<div class="skin-label">' + skin.name + (profile.skinId === skin.id ? ' ✓' : '') + '</div>' +
        '<div class="skin-cond">' + (isUnlocked ? '已解锁' : ('🔒 ' + skin.unlockText)) + '</div>';
      card.onclick = function () {
        if (!isUnlocked) {
          showToast('达成条件自动解锁：' + skin.unlockText);
          return;
        }
        profile.skinId = skin.id;
        saveProfile();
        syncTopBarAndThumb();
        openSkinModal();
        showToast('已换上「' + skin.name + '」');
      };
      grid.appendChild(card);
    });
    $('skinModal').classList.remove('hidden');
  }

  function openProfileModal() {
    $('nicknameInput').value = profile.nickname;
    var picker = $('avatarPicker');
    picker.innerHTML = '';
    AVATARS.forEach(function (em) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ava-opt' + (profile.avatar === em ? ' active' : '');
      b.textContent = em;
      b.onclick = function () {
        profile.avatar = em;
        openProfileModal();
      };
      picker.appendChild(b);
    });
    var btns = $('thumbPosSwitch').querySelectorAll('.seg-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-pos') === profile.thumbPos);
    }
    $('profileModal').classList.remove('hidden');
  }

  function openPoster(posterInfo) {
    var canvas = $('posterCanvas');
    var ctx = canvas.getContext('2d');
    Core.renderPoster(ctx, canvas.width, canvas.height, posterInfo);
    $('posterModal').classList.remove('hidden');
  }

  // ============ 切换 Tab 与事件绑定 ============
  function switchTab(tab) {
    activeTab = tab;
    var navItems = $('bottomNav').querySelectorAll('.nav-item');
    for (var i = 0; i < navItems.length; i++) {
      navItems[i].classList.toggle('active', navItems[i].getAttribute('data-tab') === tab);
    }
    $('viewSolo').classList.toggle('active', tab === 'solo');
    $('viewPk').classList.toggle('active', tab === 'pk');
    $('viewCommunity').classList.toggle('active', tab === 'community');

    if (tab !== 'solo') {
      SoundEngine.stopCharge();
    }
    if (tab === 'pk' && pk.mode !== 'online' && pk.pressure === 0 && pk.status !== 'playing') {
      startLocalOrAiPk();
    }
    if (tab === 'community') {
      loadCommunityBootstrap();
    }
  }

  function bindEvents() {
    // 底部 3 Tab
    var navItems = $('bottomNav').querySelectorAll('.nav-item');
    for (var i = 0; i < navItems.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          switchTab(btn.getAttribute('data-tab'));
        });
      })(navItems[i]);
    }

    // 顶部胶囊
    $('skinTrigger').addEventListener('click', openSkinModal);
    $('closeSkinModal').addEventListener('click', function () { $('skinModal').classList.add('hidden'); });
    $('profileTrigger').addEventListener('click', openProfileModal);
    $('closeProfileModal').addEventListener('click', function () { $('profileModal').classList.add('hidden'); });
    $('soundToggle').addEventListener('click', function () {
      profile.sound = !SoundEngine.isEnabled();
      SoundEngine.setEnabled(profile.sound);
      saveProfile();
      syncTopBarAndThumb();
    });

    // 大拇指位置切换
    var posBtns = $('thumbPosSwitch').querySelectorAll('.seg-btn');
    for (var p = 0; p < posBtns.length; p++) {
      (function (b) {
        b.addEventListener('click', function () {
          profile.thumbPos = b.getAttribute('data-pos');
          for (var k = 0; k < posBtns.length; k++) posBtns[k].classList.remove('active');
          b.classList.add('active');
          syncTopBarAndThumb();
        });
      })(posBtns[p]);
    }
    $('saveProfileBtn').addEventListener('click', function () {
      profile.nickname = Core.sanitizeNickname($('nicknameInput').value);
      saveProfile();
      syncTopBarAndThumb();
      $('profileModal').classList.add('hidden');
      showToast('设置已保存');
    });

    // Tab 1: 单人打气按钮（支持 Pointer + Touch 无延迟）
    var soloBtn = $('soloPumpBtn');
    if (window.PointerEvent) {
      soloBtn.addEventListener('pointerdown', beginSoloPress);
      window.addEventListener('pointerup', function () { finishSoloPress(); });
      window.addEventListener('pointercancel', function () { finishSoloPress(); });
    } else {
      soloBtn.addEventListener('touchstart', beginSoloPress, { passive: false });
      soloBtn.addEventListener('touchend', function () { finishSoloPress(); });
      soloBtn.addEventListener('mousedown', beginSoloPress);
      window.addEventListener('mouseup', function () { finishSoloPress(); });
    }

    // 键盘空格方便电脑端测试跳一跳蓄力手感
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && !e.repeat && activeTab === 'solo' && $('resultModal').classList.contains('hidden')) {
        beginSoloPress(e);
      }
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' && activeTab === 'solo') {
        finishSoloPress();
      }
    });

    // 单人结算浮卡按钮
    $('btnPlayAgain').addEventListener('click', function () {
      $('resultModal').classList.add('hidden');
      resetSoloGame();
    });
    $('btnGoPk').addEventListener('click', function () {
      $('resultModal').classList.add('hidden');
      resetSoloGame();
      switchTab('pk');
    });
    $('btnMakePoster').addEventListener('click', function () {
      var r = solo.lastResult || {};
      openPoster({
        mode: 'solo',
        nickname: profile.nickname,
        burst: r.burst,
        burstMs: r.burstMs,
        pressure: r.pressure,
        maxCombo: r.maxCombo,
        skinId: r.skinId || profile.skinId,
        footerLabel: '气球爆爆 · 单拇指蓄力极速打爆'
      });
    });

    // Tab 2: 拆弹 PK 模式切换
    var pkModeBtns = $('pkModeSwitch').querySelectorAll('.seg-btn');
    for (var m = 0; m < pkModeBtns.length; m++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var mode = btn.getAttribute('data-pkmode');
          pk.mode = mode;
          for (var j = 0; j < pkModeBtns.length; j++) pkModeBtns[j].classList.remove('active');
          btn.classList.add('active');
          $('pkAiBar').classList.toggle('hidden', mode === 'online');
          $('aiPills').classList.toggle('hidden', mode !== 'ai');
          $('pkOnlinePanel').classList.toggle('hidden', mode !== 'online');
          if (mode === 'online') {
            clearPkTimers();
            connectWs();
            renderOnlinePkUI();
          } else {
            startLocalOrAiPk();
          }
        });
      })(pkModeBtns[m]);
    }

    // AI 难度选择
    var aiBtns = $('aiPills').querySelectorAll('.ai-pill');
    for (var a = 0; a < aiBtns.length; a++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          pk.aiDiff = btn.getAttribute('data-diff');
          for (var j = 0; j < aiBtns.length; j++) aiBtns[j].classList.remove('active');
          btn.classList.add('active');
          startLocalOrAiPk();
        });
      })(aiBtns[a]);
    }
    $('pkRestartBtn').addEventListener('click', startLocalOrAiPk);

    // 联机按钮
    $('btnQuickMatch').addEventListener('click', function () { sendWs({ type: 'quick_match' }); });
    $('btnCreateRoom').addEventListener('click', function () { sendWs({ type: 'create_room' }); });
    $('btnJoinRoom').addEventListener('click', function () {
      var code = $('roomCodeInput').value.trim();
      if (!/^\d{4}$/.test(code)) {
        showToast('请输入 4 位数字房间号');
        return;
      }
      sendWs({ type: 'join_room', roomCode: code });
    });
    $('btnRoomReady').addEventListener('click', function () { sendWs({ type: 'ready', ready: true }); });
    $('btnLeaveRoom').addEventListener('click', function () { sendWs({ type: 'leave_room' }); });

    // PK 打气按钮 & 交棒按钮
    var pkBtn = $('pkPumpBtn');
    if (window.PointerEvent) {
      pkBtn.addEventListener('pointerdown', beginPkPress);
      window.addEventListener('pointerup', function () { finishPkPress(); });
      window.addEventListener('pointercancel', function () { finishPkPress(); });
    } else {
      pkBtn.addEventListener('touchstart', beginPkPress, { passive: false });
      pkBtn.addEventListener('touchend', function () { finishPkPress(); });
      pkBtn.addEventListener('mousedown', beginPkPress);
      window.addEventListener('mouseup', function () { finishPkPress(); });
    }

    $('pkPassBtn').addEventListener('click', function () {
      if ($('pkPassBtn').disabled) return;
      if (pk.mode === 'online') {
        sendWs({ type: 'bomb_pass' });
      } else {
        passLocalTurn();
      }
    });

    $('btnPkAgain').addEventListener('click', function () {
      $('pkResultModal').classList.add('hidden');
      if (pk.mode === 'online') {
        sendWs({ type: 'rematch' });
      } else {
        startLocalOrAiPk();
      }
    });
    $('btnPkCloseRes').addEventListener('click', function () {
      $('pkResultModal').classList.add('hidden');
    });

    // Tab 3: 社区子视图切换
    var subBtns = $('commSubSwitch').querySelectorAll('.seg-btn');
    for (var s = 0; s < subBtns.length; s++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          comm.sub = btn.getAttribute('data-sub');
          for (var j = 0; j < subBtns.length; j++) subBtns[j].classList.remove('active');
          btn.classList.add('active');
          $('panelDaily').classList.toggle('active', comm.sub === 'daily');
          $('panelRank').classList.toggle('active', comm.sub === 'rank');
          if (comm.sub === 'rank') refreshLeaderboard();
          else refreshDailyOnly();
        });
      })(subBtns[s]);
    }

    // 每日全服气球打气按钮
    $('dailyPumpBtn').addEventListener('click', function () {
      apiJson('POST', '/api/daily/pump', {
        userId: profile.userId,
        nickname: profile.nickname,
        avatar: profile.avatar,
        count: 1
      }).then(function (res) {
        if (res && res.daily) {
          comm.daily = res.daily;
          renderDailyCommunity();
        }
        if (res && res.ok) {
          if (res.triggeredExplosion) {
            SoundEngine.playBurst();
            vibrate([60, 40, 140]);
            triggerShake();
            showToast('💥 完蛋！今日全服气球被你亲手打爆，挂王座啦！');
          } else {
            SoundEngine.playTap((res.daily && res.daily.scale) || 0.7);
            vibrate(14);
          }
        } else if (res && res.error) {
          showToast(res.error);
        }
      }).catch(function () {
        showToast('网络波动，请稍后再试');
      });
    });

    // 😂 嘲笑按钮
    $('laughBtn').addEventListener('click', function (e) {
      SoundEngine.playLaugh();
      vibrate(10);
      spawnLaughEmoji(e.clientX || window.innerWidth / 2, e.clientY || 360);
      apiJson('POST', '/api/daily/laugh', { userId: profile.userId }).then(function (res) {
        if (res && res.ok && res.daily) {
          comm.daily = res.daily;
          renderDailyCommunity();
          if (res.capped) showToast('哈哈你已经嘲笑 20 次了，给TA留点面子吧😂');
        }
      }).catch(function () {});
    });

    $('shamePosterBtn').addEventListener('click', function () {
      var d = comm.daily;
      if (!d || !d.culprit) return;
      openPoster({
        mode: 'shame',
        nickname: d.culprit.nickname,
        avatar: d.culprit.avatar,
        excuse: d.culprit.excuse,
        laughs: d.laughs,
        fatalPressure: d.culprit.fatalPressure,
        footerLabel: '气球爆爆 · 每日全服一颗炸弹气球'
      });
    });

    // 排行榜周期切换
    var pBtns = $('rankPeriods').querySelectorAll('.period-chip');
    for (var r = 0; r < pBtns.length; r++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          comm.period = btn.getAttribute('data-period');
          for (var j = 0; j < pBtns.length; j++) pBtns[j].classList.remove('active');
          btn.classList.add('active');
          refreshLeaderboard();
        });
      })(pBtns[r]);
    }

    // 海报下载
    $('closePosterModal').addEventListener('click', function () { $('posterModal').classList.add('hidden'); });
    $('downloadPosterBtn').addEventListener('click', function () {
      var canvas = $('posterCanvas');
      var link = document.createElement('a');
      link.download = 'balloon-pop-poster.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    });
  }

  // 每秒更新明日气球倒计时与冷却倒计时
  function startBackgroundClock() {
    comm.countdownTimer = setInterval(function () {
      if (activeTab === 'community' && comm.daily) {
        $('dailyCountdown').textContent = '🎈 明日新气球 ' + Core.formatCountdownHms(Core.getMsUntilNextShanghaiMidnight());
        if (comm.daily.myCooldownMs > 0) {
          comm.daily.myCooldownMs = Math.max(0, comm.daily.myCooldownMs - 1000);
          if (comm.daily.myCooldownMs === 0) {
            refreshDailyOnly();
          } else {
            renderDailyCommunity();
          }
        }
      }
    }, 1000);
  }

  // 初始化
  syncTopBarAndThumb();
  bindEvents();
  resetSoloGame();
  startLocalOrAiPk();
  loadCommunityBootstrap();
  startBackgroundClock();
})();
