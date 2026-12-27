(function () {
  'use strict';

  var core = window.Tap10Core;
  if (!core) return;

  var STORAGE_KEY = 'tap10_h5_profile_v1';

  function loadProfile() {
    var fallback = {
      userId: 'u_' + Math.random().toString(36).slice(2, 10),
      nickname: '打气选手' + String(Math.floor(100 + Math.random() * 900)),
      bestScore: 0,
      thumbPos: 'right',
      soundOn: true
    };
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return Object.assign(fallback, parsed);
    } catch (_err) {
      return fallback;
    }
  }

  function saveProfile(p) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    } catch (_err) {
      // ignore
    }
  }

  var state = {
    profile: loadProfile(),
    activeTab: 'play',
    rankPeriod: 'day',
    onlineCount: 1,
    runStatus: 'idle', // idle | running | finished
    taps: 0,
    splits: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    startTime: 0,
    lastTapAt: 0,
    burstAtMs: null,
    rafId: null,
    finishedAt: 0,
    lastRun: null,
    shadowOpponent: null,
    leaderboard: [],
    myRank: null,
    posts: [],
    ws: null,
    wsConnected: false,
    pkMode: 'live',
    pkRoom: null,
    pkLocalTaps: 0,
    pkLastTapAt: 0,
    pkPoppedPlayed: false,
    audioCtx: null
  };

  function $(id) { return document.getElementById(id); }

  var els = {
    appRoot: $('appRoot'),
    displayNickname: $('displayNickname'),
    onlineCount: $('onlineCount'),
    btnEditName: $('btnEditName'),
    shadowBanner: $('shadowBanner'),
    shadowOpponentLabel: $('shadowOpponentLabel'),
    btnExitShadow: $('btnExitShadow'),
    shadowMeScore: $('shadowMeScore'),
    shadowMeBar: $('shadowMeBar'),
    shadowOppScore: $('shadowOppScore'),
    timerValue: $('timerValue'),
    timerFill: $('timerFill'),
    burstLiveBadge: $('burstLiveBadge'),
    balloonScaler: $('balloonScaler'),
    balloonBody: $('balloonBody'),
    balloonPct: $('balloonPct'),
    burstFx: $('burstFx'),
    burstTimeLabel: $('burstTimeLabel'),
    tapCount: $('tapCount'),
    pressureFill: $('pressureFill'),
    cpsReadout: $('cpsReadout'),
    bestReadout: $('bestReadout'),
    rankReadout: $('rankReadout'),
    hintLine: $('hintLine'),
    thumbAnchor: $('thumbAnchor'),
    tapHalo: $('tapHalo'),
    tapButton: $('tapButton'),
    tapButtonLabel: $('tapButtonLabel'),
    floatLayer: $('floatLayer'),
    btnSoundToggle: $('btnSoundToggle'),
    // PK
    pkModeSwitch: $('pkModeSwitch'),
    pkLivePane: $('pkLivePane'),
    pkShadowPane: $('pkShadowPane'),
    pkLobbyView: $('pkLobbyView'),
    pkMatchingView: $('pkMatchingView'),
    pkArenaView: $('pkArenaView'),
    btnQuickMatch: $('btnQuickMatch'),
    btnCreateRoom: $('btnCreateRoom'),
    inputRoomCode: $('inputRoomCode'),
    btnJoinRoom: $('btnJoinRoom'),
    btnCancelMatch: $('btnCancelMatch'),
    pkRoomCode: $('pkRoomCode'),
    btnCopyRoom: $('btnCopyRoom'),
    btnLeaveRoom: $('btnLeaveRoom'),
    pkMeBalloon: $('pkMeBalloon'),
    pkOppBalloon: $('pkOppBalloon'),
    pkMeName: $('pkMeName'),
    pkMeScore: $('pkMeScore'),
    pkMeState: $('pkMeState'),
    pkOppName: $('pkOppName'),
    pkOppScore: $('pkOppScore'),
    pkOppState: $('pkOppState'),
    pkTimer: $('pkTimer'),
    pkStatusText: $('pkStatusText'),
    pkDuelFill: $('pkDuelFill'),
    pkCenterControls: $('pkCenterControls'),
    btnPkReady: $('btnPkReady'),
    pkThumbAnchor: $('pkThumbAnchor'),
    pkTapHalo: $('pkTapHalo'),
    pkTapButton: $('pkTapButton'),
    pkTapLabel: $('pkTapLabel'),
    inputChallengeCode: $('inputChallengeCode'),
    btnStartCodePk: $('btnStartCodePk'),
    shadowPresetList: $('shadowPresetList'),
    // Rank
    rankPeriodSwitch: $('rankPeriodSwitch'),
    myRankTitle: $('myRankTitle'),
    myRankBest: $('myRankBest'),
    rankList: $('rankList'),
    // Community
    composerScoreTag: $('composerScoreTag'),
    btnPublishPost: $('btnPublishPost'),
    inputPostText: $('inputPostText'),
    sloganChips: $('sloganChips'),
    feedList: $('feedList'),
    // Modals
    resultSheet: $('resultSheet'),
    resTierPill: $('resTierPill'),
    resPbPill: $('resPbPill'),
    btnCloseResult: $('btnCloseResult'),
    resBurstBanner: $('resBurstBanner'),
    resPkBanner: $('resPkBanner'),
    resScore: $('resScore'),
    resCps: $('resCps'),
    resPeak: $('resPeak'),
    resRank: $('resRank'),
    resRhythmTag: $('resRhythmTag'),
    resSparkline: $('resSparkline'),
    btnPlayAgain: $('btnPlayAgain'),
    btnResultPost: $('btnResultPost'),
    btnResultInvite: $('btnResultInvite'),
    btnResultPoster: $('btnResultPoster'),
    nameModal: $('nameModal'),
    inputNickname: $('inputNickname'),
    btnCloseName: $('btnCloseName'),
    btnSaveNickname: $('btnSaveNickname'),
    posterModal: $('posterModal'),
    posterCanvas: $('posterCanvas'),
    btnClosePoster: $('btnClosePoster'),
    btnCopyChallengeCode: $('btnCopyChallengeCode'),
    btnDownloadPoster: $('btnDownloadPoster'),
    toast: $('toast')
  };

  var toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.add('hidden');
    }, 2200);
  }

  function ensureAudioCtx() {
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!state.audioCtx) state.audioCtx = new AudioCtx();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();
    return state.audioCtx;
  }

  function playPumpSound(taps) {
    if (!state.profile.soundOn) return;
    try {
      var ctx = ensureAudioCtx();
      if (!ctx) return;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var now = ctx.currentTime;
      var pitch = 240 + Math.min(540, (taps || 0) * 1.8);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 1.38, now + 0.036);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } catch (_err) {}
  }

  function playBalloonPopSound() {
    if (!state.profile.soundOn) return;
    try {
      var ctx = ensureAudioCtx();
      if (!ctx) return;
      var now = ctx.currentTime;
      // Crisp white noise burst for balloon POP
      var bufferSize = Math.floor(ctx.sampleRate * 0.16);
      var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.028));
      }
      var noise = ctx.createBufferSource();
      noise.buffer = buffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0.38, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);

      // Sub thump
      var osc = ctx.createOscillator();
      var g2 = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      g2.gain.setValueAtTime(0.28, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g2);
      g2.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (_err) {}
  }

  function vibrateTap(isBurst) {
    try {
      if (!navigator.vibrate) return;
      if (isBurst) navigator.vibrate([45, 25, 95]);
      else navigator.vibrate(10);
    } catch (_err) {}
  }

  function applyBalloonVisual(taps, burstAtMs) {
    var m = core.getBalloonMetrics(taps);
    els.pressureFill.style.width = m.pct + '%';
    els.balloonPct.textContent = m.pct + '%';

    if (m.burst) {
      els.balloonScaler.classList.add('hidden');
      els.burstFx.classList.remove('hidden');
      els.burstLiveBadge.classList.remove('hidden');
      if (burstAtMs) {
        els.burstTimeLabel.textContent = (burstAtMs / 1000).toFixed(2) + ' 秒打爆气球！继续冲榜';
      } else {
        els.burstTimeLabel.textContent = '气球爆掉了！继续冲榜';
      }
    } else {
      els.balloonScaler.classList.remove('hidden');
      els.burstFx.classList.add('hidden');
      els.burstLiveBadge.classList.add('hidden');
      els.balloonScaler.style.transform = 'scale(' + m.scale + ')';
      els.balloonBody.classList.toggle('danger-1', m.dangerLevel === 1);
      els.balloonBody.classList.toggle('danger-2', m.dangerLevel >= 2);
    }
  }

  function applyThumbPosition(pos) {
    var safe = (pos === 'left' || pos === 'center' || pos === 'right') ? pos : 'right';
    state.profile.thumbPos = safe;
    saveProfile(state.profile);

    var anchors = [els.thumbAnchor, els.pkThumbAnchor];
    for (var i = 0; i < anchors.length; i++) {
      anchors[i].classList.remove('pos-left', 'pos-center', 'pos-right');
      anchors[i].classList.add('pos-' + safe);
    }

    var btns = document.querySelectorAll('.pos-btn');
    for (var j = 0; j < btns.length; j++) {
      btns[j].classList.toggle('active', btns[j].getAttribute('data-pos') === safe);
    }
  }

  function updateSoundUI() {
    els.btnSoundToggle.textContent = state.profile.soundOn ? '音效 开' : '音效 关';
    els.btnSoundToggle.classList.toggle('active', state.profile.soundOn);
  }

  function updateHeaderUI() {
    els.displayNickname.textContent = state.profile.nickname;
    els.onlineCount.textContent = '在线 ' + state.onlineCount;
    els.bestReadout.textContent = '最佳 ' + state.profile.bestScore;
    els.rankReadout.textContent = state.myRank ? ('总榜 #' + state.myRank) : '未上榜';
    if (state.lastRun && state.lastRun.score > 0) {
      els.composerScoreTag.textContent = '附带战绩：' + state.lastRun.score + ' 下' + (state.lastRun.burst ? ' 💥已爆' : '');
    } else if (state.profile.bestScore > 0) {
      els.composerScoreTag.textContent = '附带最佳：' + state.profile.bestScore + ' 下';
    } else {
      els.composerScoreTag.textContent = '先打气一局即可晒战绩';
    }
  }

  function switchTab(tab) {
    if (state.runStatus === 'running') return;
    state.activeTab = tab;
    var panels = document.querySelectorAll('.tab-panel');
    for (var i = 0; i < panels.length; i++) {
      panels[i].classList.toggle('active', panels[i].id === 'panel-' + tab);
    }
    var items = document.querySelectorAll('.tab-item');
    for (var j = 0; j < items.length; j++) {
      items[j].classList.toggle('active', items[j].getAttribute('data-tab') === tab);
    }
    if (tab === 'rank') fetchLeaderboard(state.rankPeriod);
    if (tab === 'community') fetchPosts();
    if (tab === 'pk') ensureWebSocket();
  }

  // ===== SOLO & SHADOW RUN =====
  function resetSoloRun() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.runStatus = 'idle';
    state.taps = 0;
    state.splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    state.startTime = 0;
    state.lastTapAt = 0;
    state.burstAtMs = null;
    els.appRoot.classList.remove('running-mode');
    els.timerValue.textContent = '10.00';
    els.timerValue.classList.remove('urgent');
    els.timerFill.style.width = '100%';
    els.timerFill.classList.remove('urgent');
    els.tapCount.textContent = '0';
    els.cpsReadout.textContent = '0.0 下/秒';
    els.tapButtonLabel.textContent = '打气';
    applyBalloonVisual(0, null);
    els.hintLine.textContent = state.shadowOpponent
      ? '迎战 ' + state.shadowOpponent.nickname + '（' + state.shadowOpponent.score + '下），第 1 下即刻打气'
      : '每按一下气球变大一点，10秒内够 300 下就爆掉';
    if (state.shadowOpponent) {
      els.shadowMeScore.textContent = '0';
      els.shadowOppScore.textContent = '0';
      els.shadowMeBar.style.width = '50%';
    }
  }

  function setShadowOpponent(opp) {
    state.shadowOpponent = opp;
    if (opp) {
      els.shadowOpponentLabel.textContent = '影子比拼 · ' + opp.nickname + '（' + opp.score + '下）';
      els.shadowBanner.classList.remove('hidden');
    } else {
      els.shadowBanner.classList.add('hidden');
    }
    resetSoloRun();
    switchTab('play');
  }

  function triggerVisualTap(btnEl, haloEl, floatHost, count, justBurst) {
    btnEl.classList.add('pressed');
    setTimeout(function () { btnEl.classList.remove('pressed'); }, 45);

    haloEl.classList.remove('pulse');
    void haloEl.offsetWidth;
    haloEl.classList.add('pulse');

    if (floatHost && (count % 2 === 1 || justBurst)) {
      var span = document.createElement('span');
      span.className = 'float-plus';
      span.textContent = justBurst ? '💥300!' : '+1';
      span.style.left = (38 + Math.random() * 24) + '%';
      floatHost.appendChild(span);
      setTimeout(function () {
        if (span.parentNode) span.parentNode.removeChild(span);
      }, 390);
    }

    if (justBurst) {
      playBalloonPopSound();
      vibrateTap(true);
    } else {
      playPumpSound(count);
      vibrateTap(false);
    }
  }

  function handleSoloTap(e) {
    if (e && e.cancelable) e.preventDefault();
    if (state.runStatus === 'finished') return;

    var now = performance.now();
    if (state.runStatus === 'idle') {
      state.runStatus = 'running';
      state.startTime = now;
      state.taps = 0;
      state.splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      state.lastTapAt = 0;
      state.burstAtMs = null;
      els.appRoot.classList.add('running-mode');
      els.hintLine.textContent = '疯狂打气！冲刺 300 下把气球打爆';
      els.tapButtonLabel.textContent = '充气';
      tickSoloLoop();
    }

    if (now - state.lastTapAt < core.MIN_TAP_INTERVAL_MS) return;
    var elapsed = now - state.startTime;
    if (elapsed >= core.DURATION_MS) return;
    if (state.taps >= core.MAX_VALID_TAPS) return;

    var secIdx = Math.min(9, Math.max(0, Math.floor(elapsed / 1000)));
    if (state.splits[secIdx] >= core.MAX_SECOND_TAPS) return;

    state.lastTapAt = now;
    var prevTaps = state.taps;
    state.taps += 1;
    state.splits[secIdx] += 1;

    var justBurst = prevTaps < core.BALLOON_BURST_TAPS && state.taps >= core.BALLOON_BURST_TAPS;
    if (justBurst) {
      state.burstAtMs = elapsed;
      els.hintLine.textContent = '💥 气球爆掉了！剩余时间继续狂点刷高分';
      els.tapButtonLabel.textContent = '冲榜';
    }

    els.tapCount.textContent = String(state.taps);
    els.tapCount.classList.add('pop');
    setTimeout(function () { els.tapCount.classList.remove('pop'); }, 45);

    applyBalloonVisual(state.taps, state.burstAtMs);
    triggerVisualTap(els.tapButton, els.tapHalo, els.floatLayer, state.taps, justBurst);
  }

  function tickSoloLoop() {
    if (state.runStatus !== 'running') return;
    var elapsed = performance.now() - state.startTime;
    var remaining = Math.max(0, core.DURATION_MS - elapsed);
    els.timerValue.textContent = (remaining / 1000).toFixed(2);

    var pct = (remaining / core.DURATION_MS) * 100;
    els.timerFill.style.width = pct.toFixed(1) + '%';
    var urgent = remaining <= 3000;
    els.timerValue.classList.toggle('urgent', urgent);
    els.timerFill.classList.toggle('urgent', urgent);

    var cps = elapsed > 120 ? (state.taps / (elapsed / 1000)).toFixed(1) : '0.0';
    els.cpsReadout.textContent = cps + ' 下/秒';

    if (state.shadowOpponent) {
      var oppNow = core.getShadowProgress(state.shadowOpponent.splits, elapsed);
      els.shadowMeScore.textContent = String(state.taps);
      els.shadowOppScore.textContent = String(oppNow);
      var total = state.taps + oppNow;
      var ratio = total > 0 ? Math.max(12, Math.min(88, (state.taps / total) * 100)) : 50;
      els.shadowMeBar.style.width = ratio.toFixed(1) + '%';
    }

    if (remaining <= 0) {
      finishSoloRun();
      return;
    }
    state.rafId = requestAnimationFrame(tickSoloLoop);
  }

  function finishSoloRun() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.runStatus = 'finished';
    state.finishedAt = Date.now();
    els.appRoot.classList.remove('running-mode');
    els.timerValue.textContent = '0.00';
    els.timerFill.style.width = '0%';

    var score = state.taps;
    var splits = state.splits.slice();
    var analysis = core.analyzeRun(score, splits);
    var code = core.encodeChallengeCode(Math.max(1, score), splits);
    var isNewBest = score > state.profile.bestScore;
    if (isNewBest) {
      state.profile.bestScore = score;
      saveProfile(state.profile);
    }

    var pkSummary = '';
    if (state.shadowOpponent) {
      var diff = score - state.shadowOpponent.score;
      if (diff > 0) pkSummary = '战胜 ' + state.shadowOpponent.nickname + '（领先 +' + diff + ' 下）';
      else if (diff < 0) pkSummary = '惜败 ' + state.shadowOpponent.nickname + '（相差 ' + Math.abs(diff) + ' 下）';
      else pkSummary = '与 ' + state.shadowOpponent.nickname + ' 打成平手（' + score + ' 下）';
    }

    state.lastRun = {
      score: score,
      burst: analysis.burst,
      burstAtMs: state.burstAtMs,
      balloon: analysis.balloon,
      splits: splits,
      tier: analysis.tier,
      analysis: analysis,
      challengeCode: code,
      isNewBest: isNewBest,
      pkSummary: pkSummary,
      rank: state.myRank
    };

    renderResultSheet(state.lastRun);
    updateHeaderUI();

    if (score > 0) {
      submitScoreToServer(score, splits);
      if (state.shadowOpponent && state.shadowOpponent.challengeId) {
        apiPost('/api/challenges/' + encodeURIComponent(state.shadowOpponent.challengeId) + '/attempt', {
          userId: state.profile.userId,
          nickname: state.profile.nickname,
          score: score,
          splits: splits
        }).catch(function () {});
      }
    }
  }

  function renderResultSheet(run) {
    els.resTierPill.textContent = run.tier.grade + ' · ' + run.tier.title;
    els.resTierPill.style.background = run.tier.bg;
    els.resTierPill.style.color = run.tier.color;
    els.resPbPill.classList.toggle('hidden', !run.isNewBest);

    if (run.burst) {
      var timeInfo = run.burstAtMs ? ('（' + (run.burstAtMs / 1000).toFixed(2) + ' 秒爆破）') : '';
      els.resBurstBanner.textContent = '💥 恭喜！10 秒内成功打爆 300 下气球' + timeInfo;
      els.resBurstBanner.classList.add('popped');
    } else {
      els.resBurstBanner.textContent = '气球膨胀至 ' + run.balloon.pct + '% · 距打爆还差 ' + run.balloon.remaining + ' 下';
      els.resBurstBanner.classList.remove('popped');
    }

    if (run.pkSummary) {
      els.resPkBanner.textContent = run.pkSummary;
      els.resPkBanner.classList.remove('hidden');
    } else {
      els.resPkBanner.classList.add('hidden');
    }

    els.resScore.textContent = String(run.score);
    els.resCps.textContent = String(run.analysis.cps);
    els.resPeak.textContent = String(run.analysis.peakCps);
    els.resRank.textContent = run.rank ? ('#' + run.rank) : '同步中';
    els.resRhythmTag.textContent = run.analysis.rhythmTag;

    var maxVal = Math.max(run.analysis.peakCps, 10);
    var html = '';
    for (var i = 0; i < 10; i++) {
      var v = run.splits[i];
      var h = Math.max(6, Math.round((v / maxVal) * 36));
      var cls = v === run.analysis.peakCps && v > 0 ? 'sp-bar peak' : 'sp-bar';
      html += '<div class="sp-col"><div class="' + cls + '" style="height:' + h + 'px"></div><span class="sp-num">' + v + '</span></div>';
    }
    els.resSparkline.innerHTML = html;
    els.resultSheet.classList.remove('hidden');
  }

  // ===== REST API =====
  function apiGet(url) { return fetch(url).then(function (r) { return r.json(); }); }
  function apiPost(url, data) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (r) { return r.json(); });
  }

  function submitScoreToServer(score, splits) {
    apiPost('/api/score', {
      userId: state.profile.userId,
      nickname: state.profile.nickname,
      score: score,
      splits: splits,
      durationMs: core.DURATION_MS,
      platform: 'web'
    }).then(function (res) {
      if (res && res.ok) {
        state.myRank = res.rank;
        if (state.lastRun) {
          state.lastRun.rank = res.rank;
          els.resRank.textContent = res.rank ? ('#' + res.rank) : '--';
        }
        updateHeaderUI();
      }
    }).catch(function () {
      els.resRank.textContent = '离线';
    });
  }

  function fetchBootstrap() {
    apiGet('/api/bootstrap?period=' + encodeURIComponent(state.rankPeriod) + '&userId=' + encodeURIComponent(state.profile.userId))
      .then(function (res) {
        if (!res || !res.ok) return;
        state.onlineCount = res.onlineCount || 1;
        state.leaderboard = (res.leaderboard && res.leaderboard.list) || [];
        state.myRank = res.leaderboard ? res.leaderboard.myRank : null;
        state.posts = res.posts || [];
        updateHeaderUI();
        renderLeaderboard(res.leaderboard);
        renderPosts(state.posts);
      }).catch(function () {});
  }

  function fetchLeaderboard(period) {
    state.rankPeriod = period;
    var tabs = els.rankPeriodSwitch.querySelectorAll('.sub-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-period') === period);
    }
    apiGet('/api/leaderboard?period=' + encodeURIComponent(period) + '&userId=' + encodeURIComponent(state.profile.userId))
      .then(function (res) {
        if (!res || !res.ok) return;
        state.onlineCount = res.onlineCount || state.onlineCount;
        state.leaderboard = res.list || [];
        if (period === 'all' && res.myRank) state.myRank = res.myRank;
        updateHeaderUI();
        renderLeaderboard(res);
      }).catch(function () {
        els.rankList.innerHTML = '<div class="empty-tip">暂时无法连接排行榜，请稍后重试</div>';
      });
  }

  function renderLeaderboard(board) {
    if (!board) return;
    if (board.myRank) {
      els.myRankTitle.textContent = '第 ' + board.myRank + ' 名 / 共 ' + board.totalPlayers + ' 人';
      els.myRankBest.textContent = String(board.myBest);
    } else {
      els.myRankTitle.textContent = '完成一局即可上榜';
      els.myRankBest.textContent = state.profile.bestScore ? String(state.profile.bestScore) : '--';
    }
    var list = board.list || [];
    if (!list.length) {
      els.rankList.innerHTML = '<div class="empty-tip">本期还没有人上榜，快去抢占榜一！</div>';
      return;
    }
    els.rankList.innerHTML = '';
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      var card = document.createElement('div');
      card.className = 'list-card' + (row.userId === state.profile.userId ? ' is-me' : '');
      var topCls = row.rank === 1 ? ' top1' : (row.rank === 2 ? ' top2' : (row.rank === 3 ? ' top3' : ''));
      var tier = row.tier || core.getTier(row.score);
      var burstTag = row.score >= core.BALLOON_BURST_TAPS ? '💥已爆 · ' : '';
      var left = document.createElement('div');
      left.className = 'rank-left';
      left.innerHTML =
        '<div class="rank-num' + topCls + '">' + row.rank + '</div>' +
        '<div class="rank-info">' +
          '<div class="rank-name-row"><span class="rank-name"></span><span class="tier-tag"></span></div>' +
          '<div class="rank-sub">' + burstTag + (row.score / 10).toFixed(1) + ' 下/秒 · ' + core.formatRelativeTime(row.updatedAt) + '</div>' +
        '</div>';
      left.querySelector('.rank-name').textContent = row.nickname;
      var tag = left.querySelector('.tier-tag');
      tag.textContent = tier.grade;
      tag.style.background = tier.bg;
      tag.style.color = tier.color;

      var right = document.createElement('div');
      right.className = 'rank-right';
      var scoreEl = document.createElement('span');
      scoreEl.className = 'rank-score';
      scoreEl.textContent = String(row.score);
      right.appendChild(scoreEl);

      if (row.userId !== state.profile.userId) {
        var pkBtn = document.createElement('button');
        pkBtn.type = 'button';
        pkBtn.className = 'pk-mini-btn';
        pkBtn.textContent = '比拼';
        (function (r) {
          pkBtn.addEventListener('click', function () {
            setShadowOpponent({ nickname: r.nickname, score: r.score, splits: r.splits });
            showToast('开始影子比拼：vs ' + r.nickname);
          });
        })(row);
        right.appendChild(pkBtn);
      }

      card.appendChild(left);
      card.appendChild(right);
      els.rankList.appendChild(card);
    }
  }

  function fetchPosts() {
    apiGet('/api/posts?userId=' + encodeURIComponent(state.profile.userId))
      .then(function (res) {
        if (!res || !res.ok) return;
        state.posts = res.list || [];
        renderPosts(state.posts);
      }).catch(function () {});
  }

  function renderPosts(posts) {
    if (!posts || !posts.length) {
      els.feedList.innerHTML = '<div class="empty-tip">社区还没有动态，来晒出你的第一份打气战绩！</div>';
      return;
    }
    els.feedList.innerHTML = '';
    for (var i = 0; i < posts.length; i++) {
      var p = posts[i];
      var tier = p.tier || core.getTier(p.score);
      var card = document.createElement('article');
      card.className = 'feed-card';

      var head = document.createElement('div');
      head.className = 'feed-head';
      var platMap = { wechat: '微信小程序', xhs: '小红书小工具', web: 'H5', pk: '实时PK' };
      head.innerHTML =
        '<div class="feed-author">' +
          '<div class="avatar-circle"></div>' +
          '<div><div class="feed-name"></div><div class="feed-time"></div></div>' +
        '</div>' +
        '<span class="feed-score-pill"></span>';
      head.querySelector('.avatar-circle').textContent = p.nickname.slice(0, 1);
      head.querySelector('.feed-name').textContent = p.nickname;
      head.querySelector('.feed-time').textContent = core.formatRelativeTime(p.createdAt) + ' · ' + (platMap[p.platform] || '在线');
      var pill = head.querySelector('.feed-score-pill');
      pill.textContent = (p.score >= core.BALLOON_BURST_TAPS ? '💥 ' : '') + p.score + ' 下 · ' + tier.grade;
      pill.style.background = tier.bg;
      pill.style.color = tier.color;

      var textEl = document.createElement('div');
      textEl.className = 'feed-text';
      textEl.textContent = p.text;

      var bars = document.createElement('div');
      bars.className = 'feed-bars';
      var splits = core.normalizeSplits(p.splits, p.score);
      var maxS = Math.max.apply(null, splits.concat([10]));
      for (var k = 0; k < 10; k++) {
        var b = document.createElement('div');
        b.className = 'feed-bar' + (splits[k] === maxS ? ' peak' : '');
        b.style.height = Math.max(4, Math.round((splits[k] / maxS) * 20)) + 'px';
        bars.appendChild(b);
      }

      var foot = document.createElement('div');
      foot.className = 'feed-foot';

      var likeBtn = document.createElement('button');
      likeBtn.type = 'button';
      likeBtn.className = 'like-btn' + (p.liked ? ' liked' : '');
      likeBtn.textContent = (p.liked ? '♥ ' : '♡ ') + (p.likes || 0);
      (function (postItem, btn) {
        likeBtn.addEventListener('click', function () {
          apiPost('/api/posts/' + encodeURIComponent(postItem.id) + '/like', {
            userId: state.profile.userId
          }).then(function (res) {
            if (res && res.ok) {
              postItem.liked = res.liked;
              postItem.likes = res.likes;
              btn.className = 'like-btn' + (res.liked ? ' liked' : '');
              btn.textContent = (res.liked ? '♥ ' : '♡ ') + res.likes;
            }
          }).catch(function () {});
        });
      })(p, likeBtn);

      var battleBtn = document.createElement('button');
      battleBtn.type = 'button';
      battleBtn.className = 'pk-mini-btn';
      battleBtn.textContent = '⚡ 迎战TA';
      (function (postItem) {
        battleBtn.addEventListener('click', function () {
          setShadowOpponent({ nickname: postItem.nickname, score: postItem.score, splits: postItem.splits });
          showToast('已锁定对手 ' + postItem.nickname + '（' + postItem.score + '下）');
        });
      })(p);

      foot.appendChild(likeBtn);
      foot.appendChild(battleBtn);

      card.appendChild(head);
      card.appendChild(textEl);
      card.appendChild(bars);
      card.appendChild(foot);
      els.feedList.appendChild(card);
    }
  }

  function renderSloganChips() {
    els.sloganChips.innerHTML = '';
    for (var i = 0; i < core.PRESET_SLOGANS.length; i++) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'slogan-chip';
      chip.textContent = core.PRESET_SLOGANS[i];
      (function (txt) {
        chip.addEventListener('click', function () { els.inputPostText.value = txt; });
      })(core.PRESET_SLOGANS[i]);
      els.sloganChips.appendChild(chip);
    }
  }

  function renderShadowPresets() {
    els.shadowPresetList.innerHTML = '';
    for (var i = 0; i < core.SHADOW_PRESETS.length; i++) {
      var item = core.SHADOW_PRESETS[i];
      var tier = core.getTier(item.score);
      var card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML =
        '<div class="rank-left">' +
          '<div class="rank-num">' + item.badge + '</div>' +
          '<div class="rank-info">' +
            '<div class="rank-name">' + item.nickname + '</div>' +
            '<div class="rank-sub">' + item.slogan + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rank-right">' +
          '<span class="rank-score">' + item.score + '</span>' +
          '<button type="button" class="pk-mini-btn">挑战</button>' +
        '</div>';
      var badgeEl = card.querySelector('.rank-num');
      badgeEl.style.background = tier.bg;
      badgeEl.style.color = tier.color;
      (function (preset) {
        card.querySelector('.pk-mini-btn').addEventListener('click', function () {
          setShadowOpponent(preset);
        });
      })(item);
      els.shadowPresetList.appendChild(card);
    }
  }

  // ===== REALTIME WEBSOCKET 1v1 PK =====
  function ensureWebSocket() {
    if (state.ws && (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)) return;
    var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    var ws = new WebSocket(proto + '//' + window.location.host + '/ws');
    state.ws = ws;
    ws.addEventListener('open', function () { state.wsConnected = true; });
    ws.addEventListener('message', function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (_err) { return; }
      handleWsMessage(msg);
    });
    ws.addEventListener('close', function () { state.wsConnected = false; state.ws = null; });
  }

  function wsSend(payload) {
    ensureWebSocket();
    var msg = Object.assign({ userId: state.profile.userId, nickname: state.profile.nickname }, payload);
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify(msg));
    } else if (state.ws) {
      state.ws.addEventListener('open', function onOpen() {
        state.ws.removeEventListener('open', onOpen);
        state.ws.send(JSON.stringify(msg));
      });
    }
  }

  function showPkView(view) {
    els.pkLobbyView.classList.toggle('hidden', view !== 'lobby');
    els.pkMatchingView.classList.toggle('hidden', view !== 'matching');
    els.pkArenaView.classList.toggle('hidden', view !== 'arena');
  }

  function updateMiniBalloon(el, score) {
    var m = core.getBalloonMetrics(score);
    if (m.burst) {
      el.classList.add('burst');
      el.textContent = '💥';
      el.style.transform = 'scale(1.1)';
    } else {
      el.classList.remove('burst');
      el.textContent = '';
      el.style.transform = 'scale(' + m.scale + ')';
    }
  }

  function handleWsMessage(msg) {
    if (msg.onlineCount) { state.onlineCount = msg.onlineCount; updateHeaderUI(); }
    if (msg.type === 'error') { showToast(msg.message || '连接异常'); return; }
    if (msg.type === 'matching') { showPkView('matching'); return; }
    if (msg.type === 'match_cancelled' || msg.type === 'left_room') { state.pkRoom = null; showPkView('lobby'); return; }
    if (msg.type === 'room_update' || msg.type === 'opponent_left' || msg.type === 'countdown' || msg.type === 'match_start' || msg.type === 'match_tick' || msg.type === 'match_result') {
      state.pkRoom = msg;
      showPkView('arena');
      renderPkArena(msg);
      if (msg.type === 'opponent_left') showToast('对手已离开房间');
    }
  }

  function renderPkArena(msg) {
    els.pkRoomCode.textContent = msg.roomCode || '----';
    var players = msg.players || [];
    var me = null;
    var opp = null;
    for (var i = 0; i < players.length; i++) {
      if (players[i].userId === msg.selfUserId) me = players[i];
      else opp = players[i];
    }

    els.pkMeName.textContent = me ? me.nickname : state.profile.nickname;
    els.pkOppName.textContent = opp ? opp.nickname : '等待好友加入…';

    var myScore = me ? me.score : 0;
    var oppScore = opp ? opp.score : 0;
    if (msg.status === 'playing' && state.pkLocalTaps > myScore) myScore = state.pkLocalTaps;
    els.pkMeScore.textContent = String(myScore);
    els.pkOppScore.textContent = String(oppScore);
    updateMiniBalloon(els.pkMeBalloon, myScore);
    updateMiniBalloon(els.pkOppBalloon, oppScore);

    var total = myScore + oppScore;
    var ratio = total > 0 ? Math.max(10, Math.min(90, (myScore / total) * 100)) : 50;
    els.pkDuelFill.style.width = ratio.toFixed(1) + '%';

    if (msg.status === 'waiting') {
      state.pkLocalTaps = 0;
      state.pkPoppedPlayed = false;
      els.pkTimer.textContent = '10.00';
      els.pkMeState.textContent = me && me.ready ? '已准备' : '未准备';
      els.pkOppState.textContent = opp ? (opp.ready ? '已准备' : '未准备') : '空位';
      els.pkStatusText.textContent = opp ? '双方准备开打' : '分享房号邀好友';
      els.pkCenterControls.classList.remove('hidden');
      els.btnPkReady.textContent = me && me.ready ? '已准备，等对手…' : '准备开始';
      els.btnPkReady.disabled = Boolean(me && me.ready);
      els.pkTapButton.classList.add('disabled');
      els.pkTapLabel.textContent = '等';
      els.appRoot.classList.remove('running-mode');
    } else if (msg.status === 'countdown') {
      state.pkLocalTaps = 0;
      state.pkPoppedPlayed = false;
      els.pkTimer.textContent = String(msg.count || 3);
      els.pkStatusText.textContent = '即将开始';
      els.pkMeState.textContent = '蓄力中';
      els.pkOppState.textContent = '蓄力中';
      els.pkCenterControls.classList.add('hidden');
      els.pkTapButton.classList.add('disabled');
      els.pkTapLabel.textContent = String(msg.count || 3);
    } else if (msg.status === 'playing') {
      var rem = typeof msg.remainingMs === 'number' ? msg.remainingMs : core.DURATION_MS;
      els.pkTimer.textContent = (rem / 1000).toFixed(2);
      els.pkStatusText.textContent = '疯狂打气中';
      els.pkMeState.textContent = myScore >= core.BALLOON_BURST_TAPS ? '💥 已打爆' : '充气中';
      els.pkOppState.textContent = oppScore >= core.BALLOON_BURST_TAPS ? '💥 已打爆' : '充气中';
      els.pkCenterControls.classList.add('hidden');
      els.pkTapButton.classList.remove('disabled');
      els.pkTapLabel.textContent = '打气';
      els.appRoot.classList.add('running-mode');
    } else if (msg.status === 'finished') {
      els.pkTimer.textContent = '0.00';
      els.appRoot.classList.remove('running-mode');
      els.pkTapButton.classList.add('disabled');
      els.pkTapLabel.textContent = '完';
      var resText = '平局！旗鼓相当';
      if (!msg.isDraw && msg.winnerId) {
        resText = msg.winnerId === msg.selfUserId ? '你赢了！气球碾压' : '惜败对手，再来一局';
      }
      els.pkStatusText.textContent = resText;
      els.pkMeState.textContent = msg.winnerId === msg.selfUserId ? '胜者' : (msg.isDraw ? '平局' : '败北');
      els.pkOppState.textContent = opp && msg.winnerId === opp.userId ? '胜者' : (msg.isDraw ? '平局' : '败北');
      els.pkCenterControls.classList.remove('hidden');
      els.btnPkReady.disabled = false;
      els.btnPkReady.textContent = '再来一局';
      if (me && me.score > state.profile.bestScore) {
        state.profile.bestScore = me.score;
        saveProfile(state.profile);
        updateHeaderUI();
      }
    }
  }

  function handlePkTap(e) {
    if (e && e.cancelable) e.preventDefault();
    if (!state.pkRoom || state.pkRoom.status !== 'playing') return;
    var now = performance.now();
    if (now - state.pkLastTapAt < core.MIN_TAP_INTERVAL_MS) return;
    state.pkLastTapAt = now;
    state.pkLocalTaps += 1;
    var justBurst = !state.pkPoppedPlayed && state.pkLocalTaps >= core.BALLOON_BURST_TAPS;
    if (justBurst) state.pkPoppedPlayed = true;
    els.pkMeScore.textContent = String(state.pkLocalTaps);
    updateMiniBalloon(els.pkMeBalloon, state.pkLocalTaps);
    triggerVisualTap(els.pkTapButton, els.pkTapHalo, null, state.pkLocalTaps, justBurst);
    wsSend({ type: 'tap', delta: 1 });
  }

  // ===== POSTER & SHARE =====
  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg || '已复制');
      }).catch(function () { fallbackCopy(text, successMsg); });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(successMsg || '已复制'); } catch (_err) { showToast('复制失败'); }
    document.body.removeChild(ta);
  }

  function openPosterModal() {
    var run = state.lastRun;
    if (!run) return;
    var ctx = els.posterCanvas.getContext('2d');
    core.renderPoster(ctx, 750, 1000, {
      score: run.score,
      splits: run.splits,
      nickname: state.profile.nickname,
      slogan: els.inputPostText.value.trim() || (run.burst ? core.PRESET_SLOGANS[2] : core.PRESET_SLOGANS[0]),
      challengeCode: run.challengeCode,
      pkSummary: run.pkSummary,
      footerLabel: '10秒打气球 · 够 300 下气球就爆掉'
    });
    els.posterModal.classList.remove('hidden');
  }

  function bindEvents() {
    var tabBtns = document.querySelectorAll('.tab-item');
    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function () { switchTab(this.getAttribute('data-tab')); });
    }

    var hasPointer = typeof window.PointerEvent !== 'undefined';
    if (hasPointer) {
      els.tapButton.addEventListener('pointerdown', handleSoloTap);
      els.pkTapButton.addEventListener('pointerdown', handlePkTap);
    } else {
      els.tapButton.addEventListener('touchstart', handleSoloTap, { passive: false });
      els.tapButton.addEventListener('mousedown', handleSoloTap);
      els.pkTapButton.addEventListener('touchstart', handlePkTap, { passive: false });
      els.pkTapButton.addEventListener('mousedown', handlePkTap);
    }

    var posBtns = document.querySelectorAll('.pos-btn');
    for (var j = 0; j < posBtns.length; j++) {
      posBtns[j].addEventListener('click', function () { applyThumbPosition(this.getAttribute('data-pos')); });
    }

    els.btnSoundToggle.addEventListener('click', function () {
      state.profile.soundOn = !state.profile.soundOn;
      saveProfile(state.profile);
      updateSoundUI();
    });

    els.btnExitShadow.addEventListener('click', function () { setShadowOpponent(null); });

    function canDismissResult() { return Date.now() - state.finishedAt > 550; }
    els.btnCloseResult.addEventListener('click', function () {
      if (!canDismissResult()) return;
      els.resultSheet.classList.add('hidden');
      resetSoloRun();
    });
    els.btnPlayAgain.addEventListener('click', function () {
      if (!canDismissResult()) return;
      els.resultSheet.classList.add('hidden');
      resetSoloRun();
    });
    els.btnResultPost.addEventListener('click', function () {
      if (!canDismissResult()) return;
      els.resultSheet.classList.add('hidden');
      resetSoloRun();
      switchTab('community');
      els.inputPostText.focus();
    });
    els.btnResultInvite.addEventListener('click', function () {
      if (!canDismissResult() || !state.lastRun) return;
      var run = state.lastRun;
      apiPost('/api/challenges', {
        userId: state.profile.userId,
        nickname: state.profile.nickname,
        score: run.score,
        splits: run.splits
      }).then(function (res) {
        var shareUrl = window.location.origin + '/?challenge=' + (res && res.challenge ? res.challenge.id : '');
        var prefix = run.burst ? ('💥 我10秒打爆了300下气球（共' + run.score + '下）！') : ('我10秒给气球打了 ' + run.score + ' 下（进度' + run.balloon.pct + '%）！');
        copyText(prefix + '敢来比拼吗？挑战码：' + run.challengeCode + ' ' + shareUrl, '约战链接与挑战码已复制');
      }).catch(function () {
        copyText('我10秒给气球打了 ' + run.score + ' 下！挑战码：' + run.challengeCode, '挑战码已复制');
      });
    });
    els.btnResultPoster.addEventListener('click', function () { if (canDismissResult()) openPosterModal(); });
    els.btnClosePoster.addEventListener('click', function () { els.posterModal.classList.add('hidden'); });
    els.btnCopyChallengeCode.addEventListener('click', function () {
      if (state.lastRun) copyText(state.lastRun.challengeCode, '挑战码已复制');
    });
    els.btnDownloadPoster.addEventListener('click', function () {
      var a = document.createElement('a');
      a.download = 'tap10-balloon-' + (state.lastRun ? state.lastRun.score : 0) + '.png';
      a.href = els.posterCanvas.toDataURL('image/png');
      a.click();
      showToast('战绩海报已保存');
    });

    els.btnEditName.addEventListener('click', function () {
      els.inputNickname.value = state.profile.nickname;
      els.nameModal.classList.remove('hidden');
    });
    els.btnCloseName.addEventListener('click', function () { els.nameModal.classList.add('hidden'); });
    els.btnSaveNickname.addEventListener('click', function () {
      state.profile.nickname = core.sanitizeNickname(els.inputNickname.value);
      saveProfile(state.profile);
      updateHeaderUI();
      els.nameModal.classList.add('hidden');
      showToast('昵称已更新');
    });

    var pkTabs = els.pkModeSwitch.querySelectorAll('.sub-tab');
    for (var k = 0; k < pkTabs.length; k++) {
      pkTabs[k].addEventListener('click', function () {
        var mode = this.getAttribute('data-pkmode');
        state.pkMode = mode;
        for (var m = 0; m < pkTabs.length; m++) {
          pkTabs[m].classList.toggle('active', pkTabs[m].getAttribute('data-pkmode') === mode);
        }
        els.pkLivePane.classList.toggle('hidden', mode !== 'live');
        els.pkShadowPane.classList.toggle('hidden', mode !== 'shadow');
      });
    }

    els.btnQuickMatch.addEventListener('click', function () { wsSend({ type: 'quick_match' }); });
    els.btnCreateRoom.addEventListener('click', function () { wsSend({ type: 'create_room' }); });
    els.btnJoinRoom.addEventListener('click', function () {
      var code = els.inputRoomCode.value.trim();
      if (!/^\d{4}$/.test(code)) { showToast('请输入 4 位数字房间号'); return; }
      wsSend({ type: 'join_room', roomCode: code });
    });
    els.btnCancelMatch.addEventListener('click', function () { wsSend({ type: 'cancel_match' }); });
    els.btnCopyRoom.addEventListener('click', function () {
      if (state.pkRoom && state.pkRoom.roomCode) copyText(state.pkRoom.roomCode, '房间号 ' + state.pkRoom.roomCode + ' 已复制');
    });
    els.btnLeaveRoom.addEventListener('click', function () { wsSend({ type: 'leave_room' }); });
    els.btnPkReady.addEventListener('click', function () {
      if (!state.pkRoom) return;
      wsSend({ type: state.pkRoom.status === 'finished' ? 'rematch' : 'ready', ready: true });
    });

    els.btnStartCodePk.addEventListener('click', function () {
      var decoded = core.decodeChallengeCode(els.inputChallengeCode.value);
      if (!decoded.ok) { showToast(decoded.reason); return; }
      setShadowOpponent({ nickname: '挑战码对手', score: decoded.score, splits: decoded.splits });
      showToast('挑战码解析成功：目标 ' + decoded.score + ' 下！');
    });

    var rankTabs = els.rankPeriodSwitch.querySelectorAll('.sub-tab');
    for (var r = 0; r < rankTabs.length; r++) {
      rankTabs[r].addEventListener('click', function () { fetchLeaderboard(this.getAttribute('data-period')); });
    }

    els.btnPublishPost.addEventListener('click', function () {
      var score = state.lastRun ? state.lastRun.score : state.profile.bestScore;
      if (!score || score <= 0) {
        showToast('先打气一局再晒战绩吧');
        switchTab('play');
        return;
      }
      var splits = state.lastRun ? state.lastRun.splits : core.normalizeSplits(null, score);
      var text = els.inputPostText.value.trim() || (score >= core.BALLOON_BURST_TAPS ? core.PRESET_SLOGANS[2] : core.PRESET_SLOGANS[0]);
      apiPost('/api/posts', {
        userId: state.profile.userId,
        nickname: state.profile.nickname,
        score: score,
        splits: splits,
        text: text,
        platform: 'web'
      }).then(function (res) {
        if (!res || !res.ok) { showToast((res && res.error) || '发布失败'); return; }
        els.inputPostText.value = '';
        showToast('战绩已发布到社区！');
        fetchPosts();
      }).catch(function () { showToast('网络异常，稍后重试'); });
    });
  }

  function checkInviteChallengeFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      var cid = params.get('challenge');
      if (!cid) return;
      apiGet('/api/challenges/' + encodeURIComponent(cid)).then(function (res) {
        if (res && res.ok && res.challenge) {
          setShadowOpponent({
            nickname: res.challenge.nickname,
            score: res.challenge.score,
            splits: res.challenge.splits,
            challengeId: res.challenge.id
          });
          showToast('收到 ' + res.challenge.nickname + ' 的打气约战（' + res.challenge.score + '下）！');
        }
      }).catch(function () {});
    } catch (_err) {}
  }

  applyThumbPosition(state.profile.thumbPos);
  updateSoundUI();
  updateHeaderUI();
  applyBalloonVisual(0, null);
  renderSloganChips();
  renderShadowPresets();
  bindEvents();
  fetchBootstrap();
  ensureWebSocket();
  checkInviteChallengeFromUrl();
})();
