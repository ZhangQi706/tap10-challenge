(function () {
  'use strict';

  var Core = window.Tap10Core;
  var Bridge = window.XhsBridge;
  var AVATARS = ['😊', '🦊', '🐱', '🐶', '🐼', '🐰', '🐸', '🦁', '⚡', '👑'];
  var PROFILE_STORAGE_KEY = 'tap10_xhs_v3_profile';
  var DAILY_STORAGE_KEY = 'tap10_xhs_v3_daily';
  var PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  function $(id) {
    return document.getElementById(id);
  }

  // Web Audio 纯合成音效（零外部音频文件，严格符合小红书离线包规范）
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
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function setEnabled(flag) {
      enabled = Boolean(flag);
      if (!enabled) stopCharge();
    }

    function isEnabled() { return enabled; }

    function playTap(progress) {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      var f = 260 + Math.min(1, progress || 0) * 260;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.38, now + 0.055);
      g.gain.setValueAtTime(0.1, now);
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
      chargeGain.gain.linearRampToValueAtTime(0.065, now + 0.14);
      chargeOsc.connect(chargeGain);
      chargeGain.connect(c.destination);
      chargeOsc.start(now);
    }

    function updateCharge(ratio, inSweet) {
      if (!chargeOsc || !ctx) return;
      chargeOsc.frequency.setTargetAtTime(220 + Math.min(1, ratio) * 520, ctx.currentTime, 0.025);
      if (inSweet && !sweetPinged) {
        sweetPinged = true;
        playTap(0.95);
      }
    }

    function stopCharge() {
      sweetPinged = false;
      if (chargeOsc) {
        try { chargeOsc.stop(); } catch (_e) {}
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
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }

    function playOverheat() {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(230, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.2);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }

    function playBurst() {
      var c = ensureCtx();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.24);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.27);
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
      playBurst: playBurst
    };
  })();

  var profile = {
    nickname: '打气侠',
    avatar: '😊',
    thumbPos: 'right',
    skinId: 'classic',
    sound: true,
    stats: { burstCount: 0, bestBurstMs: null, maxCombo: 0, pkWins: 0 }
  };

  var dailyState = Core.createDailyBalloonSeed(Core.getShanghaiDateKey());
  dailyState.waveUsed = 0;
  dailyState.cooldownUntil = 0;
  dailyState.mySafePumps = 0;

  var activeTab = 'solo';
  var commSub = 'daily';
  var rankPeriod = 'day';

  var solo = {
    status: 'idle',
    pressure: 0,
    startAt: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    pressing: false,
    pressStartAt: 0,
    rafId: null,
    lastResult: null,
    fbTimer: null
  };

  var pk = {
    mode: 'ai',
    aiDiff: 'balanced',
    status: 'playing',
    secretLimit: 72,
    pressure: 0,
    turn: 0,
    turnTaps: 0,
    p1Total: 0,
    p2Total: 0,
    pressing: false,
    pressStartAt: 0,
    chargeRaf: null,
    aiTimers: [],
    turnTimer: null,
    turnRemainingMs: 12000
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

  function triggerShake() {
    var shell = $('appShell');
    shell.classList.remove('screen-shake');
    void shell.offsetWidth;
    shell.classList.add('screen-shake');
  }

  function persistProfile() {
    if (Bridge) Bridge.saveLocalData(PROFILE_STORAGE_KEY, profile);
  }

  function persistDaily() {
    if (Bridge) Bridge.saveLocalData(DAILY_STORAGE_KEY, dailyState);
  }

  function renderShards(containerEl, skinId) {
    var skin = Core.getSkinById(skinId);
    containerEl.innerHTML = '';
    for (var i = 0; i < 12; i++) {
      var s = document.createElement('span');
      s.className = 'shard';
      var angle = (Math.PI * 2 * i) / 12;
      var dist = 76 + (i % 3) * 24;
      s.style.setProperty('--tx', Math.round(Math.cos(angle) * dist) + 'px');
      s.style.setProperty('--ty', Math.round(Math.sin(angle) * dist) + 'px');
      s.style.setProperty('--rot', Math.round((i % 2 === 0 ? 1 : -1) * 140) + 'deg');
      s.style.backgroundColor = skin.shards[i % skin.shards.length];
      containerEl.appendChild(s);
    }
  }

  function syncTopAndThumb() {
    var skin = Core.getSkinById(profile.skinId);
    $('skinEmoji').textContent = skin.emoji;
    $('skinName').textContent = skin.name;
    $('myAvatarChip').textContent = profile.avatar;
    $('myNameChip').textContent = profile.nickname;
    $('soundToggle').textContent = SoundEngine.isEnabled() ? '🔊' : '🔇';

    $('soloBalloonBody').className = 'balloon-body skin-' + skin.id;
    $('soloBalloonKnot').style.background = skin.knotColor;

    var posClass = 'thumb-' + (profile.thumbPos || 'right');
    $('soloThumbDock').className = 'thumb-dock ' + posClass;
    $('pkThumbDock').className = 'thumb-dock pk-dock ' + posClass;

    $('soloBestText').textContent = profile.stats.bestBurstMs
      ? ('最快 ' + Core.formatSeconds(profile.stats.bestBurstMs))
      : '目标 10s 内打爆';
  }

  // ============ Tab 1: 单人极速打气 ============
  function showSoloFeedback(text, kind) {
    var el = $('soloFeedback');
    el.textContent = text;
    el.className = 'float-feedback show ' + (kind || '');
    if (solo.fbTimer) clearTimeout(solo.fbTimer);
    solo.fbTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 680);
  }

  function resetSoloChargeVisual() {
    $('soloRingWrap').classList.remove('sweet', 'danger');
    $('soloBtnShell').classList.remove('sweet', 'danger');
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
    solo.combo = 0;
    solo.maxCombo = 0;
    solo.perfectCount = 0;
    solo.pressing = false;

    $('soloTimer').textContent = '0.00s';
    $('soloTimer').classList.remove('urgent');
    $('soloBalloonScaler').classList.remove('popped', 'danger-1', 'danger-2');
    $('soloBurstLayer').classList.remove('show');
    $('soloHint').textContent = '短按狂点 +1 · 长按到金环松手暴冲';
    resetSoloChargeVisual();
    updateSoloBalloonUI();
  }

  function tickSolo() {
    if (solo.status !== 'playing') return;
    var now = performance.now();
    var elapsed = Math.min(Core.DURATION_MS, now - solo.startAt);
    $('soloTimer').textContent = Core.formatSeconds(elapsed);
    $('soloTimer').classList.toggle('urgent', elapsed >= 7500);

    if (solo.pressing) {
      var holdMs = now - solo.pressStartAt;
      var vis = Core.getChargeVisualState(holdMs);
      $('soloChargeArc').style.strokeDashoffset = String(691.15 * (1 - vis.ratio));
      $('soloBtnArc').style.strokeDashoffset = String(314.16 * (1 - vis.ratio));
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
      if (holdMs >= Core.CHARGE_CONFIG.overheatAutoMs) {
        finishSoloPress(holdMs);
      }
    }

    if (elapsed >= Core.DURATION_MS) {
      finishSoloRound(false);
      return;
    }
    solo.rafId = requestAnimationFrame(tickSolo);
  }

  function beginSoloPress(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (solo.status === 'finished') return;
    if (solo.status === 'idle') {
      solo.status = 'playing';
      solo.startAt = performance.now();
      $('soloHint').textContent = '金环亮起立即松手 = 连击暴冲！';
      if (Bridge) Bridge.setKeepScreenOn(true);
      tickSolo();
    }
    if (solo.pressing) return;
    solo.pressing = true;
    solo.pressStartAt = performance.now();
    $('soloPumpBtn').classList.add('pressing');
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
      if (Bridge) Bridge.vibrateBurst();
      showSoloFeedback(res.label + ' 💨', 'overheat');
    } else if (res.isPerfect) {
      SoundEngine.playPerfect(solo.combo);
      if (Bridge) Bridge.vibrateLight();
      showSoloFeedback(res.label + (solo.combo >= 2 ? ('\n' + solo.combo + ' 连击!') : ''), 'perfect');
    } else {
      SoundEngine.playTap(metrics.progress);
      if (Bridge) Bridge.vibrateLight();
      showSoloFeedback(res.kind === 'tap' ? '+1' : res.label, 'tap');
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
    if (Bridge) Bridge.setKeepScreenOn(false);

    var finalMs = burst
      ? Math.max(Core.MIN_VALID_BURST_MS, Math.min(Core.DURATION_MS, Math.round(performance.now() - solo.startAt)))
      : Core.DURATION_MS;
    $('soloTimer').textContent = Core.formatSeconds(finalMs);

    var prevUnlocked = Core.getUnlockedSkinIds(profile.stats);
    if (burst) {
      SoundEngine.playBurst();
      if (Bridge) Bridge.vibrateBurst();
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
    persistProfile();
    syncTopAndThumb();

    var nextUnlocked = Core.getUnlockedSkinIds(profile.stats);
    var newly = nextUnlocked.filter(function (id) { return prevUnlocked.indexOf(id) === -1; });
    var rankScore = Core.toRankScore(burst, finalMs, Math.max(1, solo.pressure));
    var tier = Core.getTier(rankScore);

    solo.lastResult = {
      burst: burst,
      burstMs: burst ? finalMs : null,
      pressure: solo.pressure,
      maxCombo: solo.maxCombo,
      perfectCount: solo.perfectCount,
      skinId: profile.skinId,
      rankScore: rankScore,
      tier: tier
    };

    $('resSyncText').textContent = '上传中…';
    if (Bridge) {
      Bridge.submitRankScore(rankScore).then(function (r) {
        $('resSyncText').textContent = (r && r.ok) ? '已上官方榜' : '本地记录';
      });
    }

    setTimeout(function () {
      $('resTierPill').textContent = tier.grade + ' · ' + tier.title;
      $('resTierPill').style.background = tier.bg;
      $('resTierPill').style.color = tier.color;
      $('resMainScore').textContent = burst ? Core.formatSeconds(finalMs) : (solo.pressure + ' / 300');
      $('resSubText').textContent = burst
        ? '💥 气球爆破成功！用时越短官方榜排名越高'
        : ('10 秒到！距打爆只差 ' + Math.max(0, 300 - solo.pressure) + ' 气');
      $('resPerfects').textContent = String(solo.perfectCount);
      $('resMaxCombo').textContent = String(solo.maxCombo);

      var banner = $('resUnlockBanner');
      if (newly.length) {
        banner.textContent = '🎉 解锁新皮肤：' + newly.map(function (id) {
          var sk = Core.getSkinById(id);
          return sk.emoji + ' ' + sk.name;
        }).join('、');
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
      $('resultModal').classList.remove('hidden');
    }, burst ? 580 : 200);
  }

  // ============ Tab 2: 拆弹 PK（AI + 同屏面对面双人） ============
  function clearPkTimers() {
    for (var i = 0; i < pk.aiTimers.length; i++) clearTimeout(pk.aiTimers[i]);
    pk.aiTimers = [];
    if (pk.turnTimer) { clearInterval(pk.turnTimer); pk.turnTimer = null; }
    if (pk.chargeRaf) { cancelAnimationFrame(pk.chargeRaf); pk.chargeRaf = null; }
  }

  function getAiProfile(diff) {
    for (var i = 0; i < Core.AI_PROFILES.length; i++) {
      if (Core.AI_PROFILES[i].id === diff) return Core.AI_PROFILES[i];
    }
    return Core.AI_PROFILES[1];
  }

  function showPkFeedback(text, kind) {
    var el = $('pkFeedback');
    el.textContent = text;
    el.className = 'float-feedback show ' + (kind || '');
    clearTimeout(pk._fb);
    pk._fb = setTimeout(function () { el.classList.remove('show'); }, 800);
  }

  function startPkRound() {
    clearPkTimers();
    SoundEngine.stopCharge();
    var span = Core.BOMB_PK_CONFIG.maxLimit - Core.BOMB_PK_CONFIG.minLimit + 1;
    pk.secretLimit = Core.BOMB_PK_CONFIG.minLimit + Math.floor(Math.random() * span);
    pk.status = 'playing';
    pk.pressure = 0;
    pk.turn = 0;
    pk.turnTaps = 0;
    pk.p1Total = 0;
    pk.p2Total = 0;
    pk.pressing = false;
    pk.turnRemainingMs = Core.BOMB_PK_CONFIG.turnDurationMs;

    $('pkBalloonScaler').classList.remove('popped', 'danger-1', 'danger-2');
    $('pkBurstLayer').classList.remove('show');
    $('pkResultModal').classList.add('hidden');
    renderPkUI();
    startPkCountdown();
  }

  function startPkCountdown() {
    if (pk.turnTimer) clearInterval(pk.turnTimer);
    pk.turnRemainingMs = Core.BOMB_PK_CONFIG.turnDurationMs;
    pk.turnTimer = setInterval(function () {
      if (pk.status !== 'playing') return;
      pk.turnRemainingMs = Math.max(0, pk.turnRemainingMs - 250);
      renderPkTurnPill();
      if (pk.turnRemainingMs <= 0 && (pk.turn === 0 || pk.mode === 'local')) {
        if (pk.turnTaps === 0) applyPkPump(1, 'tap', '超时 +1');
        if (pk.status === 'playing') passPkTurn();
      }
    }, 250);
  }

  function renderPkTurnPill() {
    var sec = Math.ceil(pk.turnRemainingMs / 1000);
    var label = pk.mode === 'local'
      ? (pk.turn === 0 ? '玩家一' : '玩家二')
      : (pk.turn === 0 ? '轮到你' : '对手中');
    $('pkTurnPill').textContent = label + ' · ' + pk.turnTaps + '/10 · ' + sec + 's';
  }

  function renderPkUI() {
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

    $('pkPressurePill').textContent = '已充气 ' + pk.pressure + ' · 爆点 ？？？';
    $('pkTensionText').textContent = vis.tensionText;

    var canAct = pk.status === 'playing' && (pk.mode === 'local' || pk.turn === 0);
    $('pkPumpBtn').disabled = !canAct;
    $('pkBtnLabel').textContent = canAct ? '打气' : '等待';
    $('pkBtnSub').textContent = canAct ? '点+1 / 蓄+12' : '对手中…';

    var canPass = canAct && pk.turnTaps >= 1;
    $('pkPassBtn').disabled = !canPass;
    $('pkPassBtn').classList.toggle('disabled', !canPass);
    renderPkTurnPill();
  }

  function applyPkPump(gain, kind, label) {
    if (pk.status !== 'playing') return;
    pk.turnTaps += 1;
    pk.pressure += gain;
    if (pk.turn === 0) pk.p1Total += gain;
    else pk.p2Total += gain;

    if (kind === 'perfect') {
      SoundEngine.playPerfect(3);
      if (Bridge) Bridge.vibrateLight();
      showPkFeedback(label, 'perfect');
    } else {
      SoundEngine.playTap(pk.pressure / pk.secretLimit);
      if (Bridge) Bridge.vibrateLight();
      showPkFeedback(label, 'tap');
    }

    renderPkUI();
    if (pk.pressure >= pk.secretLimit) {
      finishPkRound(pk.turn);
      return;
    }
    if (pk.turnTaps >= Core.BOMB_PK_CONFIG.maxTurnTaps && (pk.mode === 'local' || pk.turn === 0)) {
      passPkTurn();
    }
  }

  function passPkTurn() {
    if (pk.status !== 'playing') return;
    pk.turn = 1 - pk.turn;
    pk.turnTaps = 0;
    renderPkUI();
    startPkCountdown();
    if (pk.mode === 'ai' && pk.turn === 1) {
      var ai = getAiProfile(pk.aiDiff);
      var plan = Core.planAiBombTurn(pk.pressure, 78, pk.aiDiff);
      var delay = 520;
      plan.forEach(function (act) {
        pk.aiTimers.push(setTimeout(function () {
          if (pk.status !== 'playing' || pk.turn !== 1) return;
          applyPkPump(act.gain, act.kind, ai.name + ' +' + act.gain);
        }, delay));
        delay += act.delayMs;
      });
      pk.aiTimers.push(setTimeout(function () {
        if (pk.status === 'playing' && pk.turn === 1) passPkTurn();
      }, delay + 320));
    }
  }

  function finishPkRound(loserTurn) {
    clearPkTimers();
    pk.status = 'finished';
    SoundEngine.playBurst();
    if (Bridge) Bridge.vibrateBurst();
    triggerShake();
    renderShards($('pkShards'), 'bomb');
    $('pkBalloonScaler').classList.add('popped');
    $('pkBurstLayer').classList.add('show');

    var p1Won = loserTurn === 1;
    if (pk.mode === 'ai' && p1Won) {
      profile.stats.pkWins = (profile.stats.pkWins || 0) + 1;
      persistProfile();
    }

    setTimeout(function () {
      $('pkResBadge').textContent = p1Won ? '🎉 拆弹成功' : '💥 被炸飞啦';
      $('pkResTitle').textContent = pk.mode === 'local' ? (p1Won ? '玩家一获胜！' : '玩家二获胜！') : (p1Won ? '你赢了！' : '气球在你手里炸了！');
      $('pkResDesc').textContent = '气球在第 ' + pk.pressure + ' 下炸开（隐藏爆点 ' + pk.secretLimit + '）';
      $('pkResultModal').classList.remove('hidden');
    }, 580);
  }

  function beginPkPress(e) {
    if (e && e.preventDefault) e.preventDefault();
    if ($('pkPumpBtn').disabled || pk.pressing) return;
    pk.pressing = true;
    pk.pressStartAt = performance.now();
    $('pkPumpBtn').classList.add('pressing');
    SoundEngine.startCharge();
    var tick = function () {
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
      pk.chargeRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  function finishPkPress(overrideHoldMs) {
    if (!pk.pressing) return;
    var holdMs = overrideHoldMs !== undefined ? overrideHoldMs : (performance.now() - pk.pressStartAt);
    pk.pressing = false;
    SoundEngine.stopCharge();
    if (pk.chargeRaf) { cancelAnimationFrame(pk.chargeRaf); pk.chargeRaf = null; }
    $('pkBtnShell').classList.remove('sweet', 'danger');
    $('pkPumpBtn').classList.remove('pressing');
    $('pkBtnArc').style.strokeDashoffset = '314.16';

    var out = Core.evaluateChargeRelease(holdMs, 0, 'bomb');
    applyPkPump(Math.max(1, out.gain), out.kind, out.label);
  }

  // ============ Tab 3: 每日气球 + 小红书官方极速榜 ============
  function ensureTodayDaily() {
    var today = Core.getShanghaiDateKey();
    if (!dailyState || dailyState.dateKey !== today) {
      dailyState = Core.createDailyBalloonSeed(today);
      dailyState.waveUsed = 0;
      dailyState.cooldownUntil = 0;
      dailyState.mySafePumps = 0;
      persistDaily();
    }
    if (dailyState.cooldownUntil && Date.now() >= dailyState.cooldownUntil) {
      dailyState.waveUsed = 0;
      dailyState.cooldownUntil = 0;
    }
  }

  function renderDailyUI() {
    ensureTodayDaily();
    var d = dailyState;
    $('dailyAliveCard').classList.toggle('hidden', Boolean(d.exploded));
    $('dailyShameCard').classList.toggle('hidden', !d.exploded);

    var vis = Core.getHiddenBalloonVisual(d.pressure, d.secretLimit, 'classic');
    if (!d.exploded) {
      $('dailyBalloonNo').textContent = '今日气球 #' + d.balloonNo;
      $('dailyParticipants').textContent = (d.participants || 18) + ' 人冒险';
      $('dailyPressureText').textContent = '已充气 ' + d.pressure + ' 下 · 爆点 ？？？';
      $('dailyTensionText').textContent = vis.tensionText + ' · 谁打爆谁挂王座晒图！';

      var scaler = $('dailyBalloonScaler');
      scaler.style.transform = 'scale(' + vis.scale + ')';
      scaler.classList.toggle('danger-1', vis.dangerLevel === 1);
      scaler.classList.toggle('danger-2', vis.dangerLevel === 2);

      var coolMs = d.cooldownUntil ? Math.max(0, d.cooldownUntil - Date.now()) : 0;
      var rem = Math.max(0, Core.DAILY_BALLOON_CONFIG.maxPumpsPerWave - (d.waveUsed || 0));
      var btn = $('dailyPumpBtn');
      if (coolMs > 0) {
        btn.disabled = true;
        btn.textContent = '⏳ 冷却中 ' + Math.ceil(coolMs / 1000) + 's';
      } else {
        btn.disabled = false;
        btn.textContent = '🎈 冒险打一下 (' + rem + '/' + Core.DAILY_BALLOON_CONFIG.maxPumpsPerWave + ')';
      }
      $('dailyMyNote').textContent = '今日安全胆量值：' + (d.mySafePumps || 0) + ' 下 · 每轮限 10 下冷却 1 分钟';
    } else if (d.culprit) {
      $('shameAvatar').textContent = d.culprit.avatar || '🤡';
      $('shameNickname').textContent = d.culprit.nickname;
      $('shameQuote').textContent = '“' + (d.culprit.excuse || Core.SHAME_EXCUSES[0]) + '”';
      $('shameFatal').textContent = '第 ' + d.culprit.fatalPressure + ' 下亲手把今日气球打爆';
      $('laughCount').textContent = String(d.laughs || 1);

      var excEl = $('excuseChips');
      excEl.innerHTML = '';
      Core.SHAME_EXCUSES.forEach(function (line) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip-btn';
        b.textContent = line;
        b.onclick = function () {
          d.culprit.excuse = line;
          persistDaily();
          renderDailyUI();
          showToast('已更新背锅宣言');
        };
        excEl.appendChild(b);
      });
    }

    var presets = d.exploded ? Core.ROAST_REACTIONS : ['好鼓了谁敢再按？', '我只敢摸 1 下先溜', '感觉下一下必爆！'];
    var qBar = $('quickRoastBar');
    qBar.innerHTML = '';
    presets.forEach(function (txt) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip-btn';
      chip.textContent = txt;
      chip.onclick = function () {
        if (!Array.isArray(d.roasts)) d.roasts = [];
        d.roasts.unshift({ nickname: profile.nickname, avatar: profile.avatar, text: txt, createdAt: Date.now() });
        persistDaily();
        renderDailyUI();
        SoundEngine.playTap(0.7);
      };
      qBar.appendChild(chip);
    });

    var feed = $('dailyFeedList');
    feed.innerHTML = '';
    var list = d.exploded ? (d.roasts || []) : (d.recentPumps || []).concat(d.roasts || []);
    list.slice(0, 10).forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'bubble-row';
      row.innerHTML =
        '<span class="bubble-ava">' + (item.avatar || '😊') + '</span>' +
        '<div class="bubble-main">' +
        '<div class="bubble-pill"></div>' +
        '<div class="bubble-meta"></div>' +
        '</div>';
      row.querySelector('.bubble-pill').textContent = item.text;
      row.querySelector('.bubble-meta').textContent = (item.nickname || '路人') + ' · ' + Core.formatRelativeTime(item.createdAt);
      feed.appendChild(row);
    });

    $('dailyCountdown').textContent = '🎈 明日新气球 ' + Core.formatCountdownHms(Core.getMsUntilNextShanghaiMidnight());
  }

  function pumpDailyOnce() {
    ensureTodayDaily();
    var d = dailyState;
    if (d.exploded) return;
    if (d.cooldownUntil && Date.now() < d.cooldownUntil) {
      showToast('冷却中，休息一下再来冒险！');
      return;
    }
    d.waveUsed = (d.waveUsed || 0) + 1;
    if (d.waveUsed >= Core.DAILY_BALLOON_CONFIG.maxPumpsPerWave) {
      d.cooldownUntil = Date.now() + Core.DAILY_BALLOON_CONFIG.cooldownMs;
    }
    d.pressure += 1;

    if (d.pressure >= d.secretLimit) {
      d.exploded = true;
      d.culprit = {
        nickname: profile.nickname,
        avatar: profile.avatar,
        excuse: Core.SHAME_EXCUSES[0],
        fatalPressure: d.pressure,
        explodedAt: Date.now()
      };
      d.laughs = 1;
      d.roasts = [
        { nickname: '吃瓜群众', avatar: '🍉', text: '哈哈哈哈哈哈直接炸了', createdAt: Date.now() },
        { nickname: '刚溜走的路人', avatar: '🦊', text: '我刚摸完你就炸了😂', createdAt: Date.now() }
      ];
      SoundEngine.playBurst();
      if (Bridge) Bridge.vibrateBurst();
      triggerShake();
      showToast('💥 完蛋！你亲手打爆今日气球，挂王座啦！');
    } else {
      d.mySafePumps = (d.mySafePumps || 0) + 1;
      d.recentPumps.unshift({
        nickname: profile.nickname,
        avatar: profile.avatar,
        count: 1,
        text: '冒险打了 1 下安全撤退（累计 ' + d.mySafePumps + ' 下）',
        createdAt: Date.now()
      });
      d.recentPumps = d.recentPumps.slice(0, 15);
      SoundEngine.playTap(d.pressure / d.secretLimit);
      if (Bridge) Bridge.vibrateLight();
    }
    persistDaily();
    renderDailyUI();
  }

  function loadXhsLeaderboard(force) {
    var banner = $('myRankBanner');
    var listEl = $('rankList');
    if (!Bridge || !Bridge.isInXhsContainer()) {
      banner.textContent = '请在小红书 App 内打开以查看实时官方极速榜';
      listEl.innerHTML = '';
      if (profile.stats.bestBurstMs) {
        var r = document.createElement('div');
        r.className = 'rank-row';
        r.innerHTML = '<div class="rank-num">1</div><span class="bubble-ava">' + profile.avatar + '</span><div class="rank-info"><div class="rank-name"></div></div><div class="rank-score">⚡ ' + Core.formatSeconds(profile.stats.bestBurstMs) + '</div>';
        r.querySelector('.rank-name').textContent = profile.nickname + '（本地最佳）';
        listEl.appendChild(r);
      }
      return;
    }

    banner.textContent = '正在加载小红书官方极速榜…';
    Bridge.fetchLeaderboard(rankPeriod, force).then(function (res) {
      if (!res || !res.ok) {
        banner.textContent = res && res.reason === 'denied'
          ? '请开启「用户头像昵称」授权后查看官方极速榜'
          : '官方排行榜暂不可用，请升级小红书客户端至 9.51+';
        listEl.innerHTML = '';
        return;
      }
      var mine = res.mine || {};
      if (mine.rank) {
        var myParsed = Core.parseRankScore(mine.score);
        banner.textContent = '我的官方排名：第 ' + mine.rank + ' 名 · 最佳 ' + myParsed.label;
      } else {
        banner.textContent = '完成 1 局打气即可自动冲刺小红书官方榜！';
      }
      listEl.innerHTML = '';
      (res.rows || []).forEach(function (row, idx) {
        var parsed = Core.parseRankScore(row.score);
        var div = document.createElement('div');
        div.className = 'rank-row';
        div.innerHTML =
          '<div class="rank-num">' + (idx < 3 ? ['🥇', '🥈', '🥉'][idx] : String(idx + 1)) + '</div>' +
          '<div class="rank-info"><div class="rank-name"></div></div>' +
          '<div class="rank-score">' + (parsed.burst ? ('⚡ ' + parsed.label) : parsed.label) + '</div>';
        div.querySelector('.rank-name').textContent = row.nickname || row.name || ('小红薯 #' + (idx + 1));
        listEl.appendChild(div);
      });
    });
  }

  function buildPosterCanvas(info) {
    var canvas = $('posterCanvas');
    var ctx = canvas.getContext('2d');
    Core.renderPoster(ctx, canvas.width, canvas.height, info);
    return canvas;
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
          showToast('解锁条件：' + skin.unlockText);
          return;
        }
        profile.skinId = skin.id;
        persistProfile();
        syncTopAndThumb();
        openSkinModal();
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

  function switchTab(tab) {
    activeTab = tab;
    var items = $('bottomNav').querySelectorAll('.nav-item');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('active', items[i].getAttribute('data-tab') === tab);
    }
    $('viewSolo').classList.toggle('active', tab === 'solo');
    $('viewPk').classList.toggle('active', tab === 'pk');
    $('viewCommunity').classList.toggle('active', tab === 'community');
    if (tab === 'community') {
      renderDailyUI();
      if (commSub === 'rank') loadXhsLeaderboard(false);
    }
  }

  function bindEvents() {
    var navItems = $('bottomNav').querySelectorAll('.nav-item');
    for (var i = 0; i < navItems.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
      })(navItems[i]);
    }

    $('skinTrigger').addEventListener('click', openSkinModal);
    $('closeSkinModal').addEventListener('click', function () { $('skinModal').classList.add('hidden'); });
    $('profileTrigger').addEventListener('click', openProfileModal);
    $('closeProfileModal').addEventListener('click', function () { $('profileModal').classList.add('hidden'); });
    $('soundToggle').addEventListener('click', function () {
      profile.sound = !SoundEngine.isEnabled();
      SoundEngine.setEnabled(profile.sound);
      persistProfile();
      syncTopAndThumb();
    });

    var posBtns = $('thumbPosSwitch').querySelectorAll('.seg-btn');
    for (var p = 0; p < posBtns.length; p++) {
      (function (b) {
        b.addEventListener('click', function () {
          profile.thumbPos = b.getAttribute('data-pos');
          for (var k = 0; k < posBtns.length; k++) posBtns[k].classList.remove('active');
          b.classList.add('active');
          syncTopAndThumb();
        });
      })(posBtns[p]);
    }
    $('saveProfileBtn').addEventListener('click', function () {
      profile.nickname = Core.sanitizeNickname($('nicknameInput').value);
      persistProfile();
      syncTopAndThumb();
      $('profileModal').classList.add('hidden');
      showToast('设置已保存');
    });

    var soloBtn = $('soloPumpBtn');
    soloBtn.addEventListener('touchstart', beginSoloPress, { passive: false });
    soloBtn.addEventListener('touchend', function () { finishSoloPress(); });
    soloBtn.addEventListener('touchcancel', function () { finishSoloPress(); });
    soloBtn.addEventListener('mousedown', beginSoloPress);
    window.addEventListener('mouseup', function () { finishSoloPress(); });

    $('btnPlayAgain').addEventListener('click', function () {
      $('resultModal').classList.add('hidden');
      resetSoloGame();
    });
    $('btnPublishNote').addEventListener('click', function () {
      var r = solo.lastResult || {};
      var canvas = buildPosterCanvas({
        mode: 'solo',
        nickname: profile.nickname,
        burst: r.burst,
        burstMs: r.burstMs,
        pressure: r.pressure,
        maxCombo: r.maxCombo,
        skinId: r.skinId || profile.skinId,
        footerLabel: '小红书小工具 · 气球爆爆'
      });
      var title = r.burst ? ('我 ' + Core.formatSeconds(r.burstMs) + ' 打爆了 300 气球！') : '10秒打气球差一点就爆！';
      var content = '单大拇指长按黄金环暴冲太上头了！#气球爆爆 #解压小游戏 #手速挑战';
      if (Bridge) {
        Bridge.publishNote(canvas, title, content).then(function (res) {
          if (!res || !res.ok) showToast('请在小红书客户端内使用发笔记功能');
        });
      }
    });
    $('btnPostComment').addEventListener('click', function () {
      var r = solo.lastResult || {};
      var canvas = buildPosterCanvas({
        mode: 'solo',
        nickname: profile.nickname,
        burst: r.burst,
        burstMs: r.burstMs,
        pressure: r.pressure,
        maxCombo: r.maxCombo,
        skinId: r.skinId || profile.skinId,
        footerLabel: '小红书小工具 · 气球爆爆'
      });
      var txt = r.burst ? ('⚡ ' + Core.formatSeconds(r.burstMs) + ' 极速打爆 300 气球，谁来破我纪录？') : ('差一点就打爆气球了，气死！');
      if (Bridge) {
        Bridge.postToCommentArea(canvas, txt, { burst: r.burst, burstMs: r.burstMs }).then(function (res) {
          if (!res || !res.ok) showToast('请在小红书客户端内发评论晒图');
        });
      }
    });
    $('btnSavePoster').addEventListener('click', function () {
      var r = solo.lastResult || {};
      var canvas = buildPosterCanvas({
        mode: 'solo',
        nickname: profile.nickname,
        burst: r.burst,
        burstMs: r.burstMs,
        pressure: r.pressure,
        maxCombo: r.maxCombo,
        skinId: r.skinId || profile.skinId,
        footerLabel: '小红书小工具 · 气球爆爆'
      });
      if (Bridge) {
        Bridge.savePosterToAlbum(canvas).then(function (res) {
          showToast(res && res.ok ? '海报已保存到相册' : '请在小红书 App 内保存相册');
        });
      }
    });

    // Tab 2: 拆弹 PK
    var pkModeBtns = $('pkModeSwitch').querySelectorAll('.seg-btn');
    for (var m = 0; m < pkModeBtns.length; m++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          pk.mode = btn.getAttribute('data-pkmode');
          for (var j = 0; j < pkModeBtns.length; j++) pkModeBtns[j].classList.remove('active');
          btn.classList.add('active');
          $('aiPills').classList.toggle('hidden', pk.mode !== 'ai');
          startPkRound();
        });
      })(pkModeBtns[m]);
    }
    var aiBtns = $('aiPills').querySelectorAll('.ai-pill');
    for (var a = 0; a < aiBtns.length; a++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          pk.aiDiff = btn.getAttribute('data-diff');
          for (var j = 0; j < aiBtns.length; j++) aiBtns[j].classList.remove('active');
          btn.classList.add('active');
          startPkRound();
        });
      })(aiBtns[a]);
    }
    $('pkRestartBtn').addEventListener('click', startPkRound);

    var pkBtn = $('pkPumpBtn');
    pkBtn.addEventListener('touchstart', beginPkPress, { passive: false });
    pkBtn.addEventListener('touchend', function () { finishPkPress(); });
    pkBtn.addEventListener('touchcancel', function () { finishPkPress(); });
    pkBtn.addEventListener('mousedown', beginPkPress);
    window.addEventListener('mouseup', function () { finishPkPress(); });

    $('pkPassBtn').addEventListener('click', function () {
      if (!$('pkPassBtn').disabled) passPkTurn();
    });
    $('btnPkAgain').addEventListener('click', startPkRound);
    $('btnPkCloseRes').addEventListener('click', function () { $('pkResultModal').classList.add('hidden'); });

    // Tab 3: 社区
    var subBtns = $('commSubSwitch').querySelectorAll('.seg-btn');
    for (var s = 0; s < subBtns.length; s++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          commSub = btn.getAttribute('data-sub');
          for (var j = 0; j < subBtns.length; j++) subBtns[j].classList.remove('active');
          btn.classList.add('active');
          $('panelDaily').classList.toggle('active', commSub === 'daily');
          $('panelRank').classList.toggle('active', commSub === 'rank');
          if (commSub === 'rank') loadXhsLeaderboard(false);
          else renderDailyUI();
        });
      })(subBtns[s]);
    }

    $('dailyPumpBtn').addEventListener('click', pumpDailyOnce);
    $('laughBtn').addEventListener('click', function () {
      dailyState.laughs = (dailyState.laughs || 1) + 1;
      persistDaily();
      renderDailyUI();
      SoundEngine.playTap(0.8);
      if (Bridge) Bridge.vibrateLight();
    });
    $('shameNoteBtn').addEventListener('click', function () {
      var c = dailyState.culprit;
      if (!c) return;
      var canvas = buildPosterCanvas({
        mode: 'shame',
        nickname: c.nickname,
        avatar: c.avatar,
        excuse: c.excuse,
        laughs: dailyState.laughs,
        fatalPressure: c.fatalPressure,
        footerLabel: '小红书小工具 · 每日一颗炸弹气球'
      });
      if (Bridge) {
        Bridge.publishNote(canvas, '🤡 我把今日气球亲手打爆了！', '我就想再按一下结果直接炸了😂 快来嘲笑我 #气球爆爆 #今日背锅侠').then(function (res) {
          if (!res || !res.ok) showToast('请在小红书客户端内发笔记晒图');
        });
      }
    });

    var pBtns = $('rankPeriods').querySelectorAll('.period-chip');
    for (var r = 0; r < pBtns.length; r++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          rankPeriod = btn.getAttribute('data-period');
          for (var j = 0; j < pBtns.length; j++) pBtns[j].classList.remove('active');
          btn.classList.add('active');
          loadXhsLeaderboard(true);
        });
      })(pBtns[r]);
    }
  }

  async function init() {
    if (Bridge) {
      await Bridge.applySafeTop();
      var savedProf = await Bridge.loadLocalData(PROFILE_STORAGE_KEY);
      if (savedProf && savedProf.ok && savedProf.data) {
        profile = Object.assign(profile, savedProf.data, {
          stats: Object.assign(profile.stats, savedProf.data.stats || {})
        });
      }
      var savedDaily = await Bridge.loadLocalData(DAILY_STORAGE_KEY);
      if (savedDaily && savedDaily.ok && savedDaily.data && savedDaily.data.dateKey === Core.getShanghaiDateKey()) {
        dailyState = savedDaily.data;
      }
    }
    SoundEngine.setEnabled(profile.sound !== false);
    syncTopAndThumb();
    bindEvents();
    resetSoloGame();
    startPkRound();
    renderDailyUI();
    setInterval(function () {
      if (activeTab === 'community' && commSub === 'daily') {
        renderDailyUI();
      }
    }, 1000);
  }

  init();
})();
