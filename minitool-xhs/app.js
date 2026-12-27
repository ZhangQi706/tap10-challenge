(function () {
  'use strict';

  var core = window.Tap10Core;
  var bridge = window.XhsBridge;
  if (!core || !bridge) return;

  var STORAGE_KEY = 'tap10_xhs_state_v1';

  var state = {
    profile: {
      nickname: '小红薯打气手',
      bestScore: 0,
      thumbPos: 'right',
      vibeOn: true,
      history: []
    },
    selectedSlogan: core.PRESET_SLOGANS[0],
    activeTab: 'play',
    rankPeriod: 'day',
    runStatus: 'idle',
    taps: 0,
    splits: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    startTime: 0,
    lastTapAt: 0,
    burstAtMs: null,
    rafId: null,
    finishedAt: 0,
    lastRun: null,
    shadowOpponent: null,
    duoMode: false,
    duoStage: 0,
    duoP1: null
  };

  function $(id) { return document.getElementById(id); }

  var els = {
    appRoot: $('appRoot'),
    displayNickname: $('displayNickname'),
    envBadge: $('envBadge'),
    btnEditName: $('btnEditName'),
    shadowBanner: $('shadowBanner'),
    shadowLabel: $('shadowLabel'),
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
    myRankQuick: $('myRankQuick'),
    hintLine: $('hintLine'),
    thumbAnchor: $('thumbAnchor'),
    tapHalo: $('tapHalo'),
    tapButton: $('tapButton'),
    tapButtonLabel: $('tapButtonLabel'),
    btnVibeToggle: $('btnVibeToggle'),
    // PK
    pkSubTabs: $('pkSubTabs'),
    pkCodePane: $('pkCodePane'),
    pkDuoPane: $('pkDuoPane'),
    inputCode: $('inputCode'),
    btnStartCodePk: $('btnStartCodePk'),
    presetList: $('presetList'),
    duoP1Score: $('duoP1Score'),
    duoP2Score: $('duoP2Score'),
    duoStatusText: $('duoStatusText'),
    btnStartDuo: $('btnStartDuo'),
    // Rank
    rankPeriodTabs: $('rankPeriodTabs'),
    myRankSummary: $('myRankSummary'),
    myRankBest: $('myRankBest'),
    rankStatusNote: $('rankStatusNote'),
    btnRefreshRank: $('btnRefreshRank'),
    rankList: $('rankList'),
    // Community
    communityCodeVal: $('communityCodeVal'),
    sloganChips: $('sloganChips'),
    btnPostNote: $('btnPostNote'),
    btnPostComment: $('btnPostComment'),
    btnShareTool: $('btnShareTool'),
    btnSavePoster: $('btnSavePoster'),
    btnSyncCloud: $('btnSyncCloud'),
    cloudSyncHint: $('cloudSyncHint'),
    historyList: $('historyList'),
    // Result & modals
    resultSheet: $('resultSheet'),
    resTierPill: $('resTierPill'),
    resPbPill: $('resPbPill'),
    btnCloseResult: $('btnCloseResult'),
    resBurstBanner: $('resBurstBanner'),
    resPkBanner: $('resPkBanner'),
    resScore: $('resScore'),
    resCps: $('resCps'),
    resPeak: $('resPeak'),
    resSyncState: $('resSyncState'),
    resRhythmTag: $('resRhythmTag'),
    resSparkline: $('resSparkline'),
    btnPlayAgain: $('btnPlayAgain'),
    btnResComment: $('btnResComment'),
    btnResNote: $('btnResNote'),
    btnResPoster: $('btnResPoster'),
    nameModal: $('nameModal'),
    inputNickname: $('inputNickname'),
    btnCloseName: $('btnCloseName'),
    btnSaveNickname: $('btnSaveNickname'),
    posterModal: $('posterModal'),
    posterCanvas: $('posterCanvas'),
    btnClosePoster: $('btnClosePoster'),
    btnModalSaveAlbum: $('btnModalSaveAlbum'),
    btnModalPostNote: $('btnModalPostNote'),
    toast: $('toast')
  };

  var toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.add('hidden'); }, 2300);
  }

  function persistState() {
    bridge.saveLocalData(STORAGE_KEY, state.profile).catch(function () {});
  }

  function applyBalloonVisual(taps, burstAtMs) {
    var m = core.getBalloonMetrics(taps);
    els.pressureFill.style.width = m.pct + '%';
    els.balloonPct.textContent = m.pct + '%';
    if (m.burst) {
      els.balloonScaler.classList.add('hidden');
      els.burstFx.classList.remove('hidden');
      els.burstLiveBadge.classList.remove('hidden');
      els.burstTimeLabel.textContent = burstAtMs
        ? ((burstAtMs / 1000).toFixed(2) + ' 秒打爆气球！继续冲榜')
        : '气球爆掉了！继续冲榜';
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
    els.thumbAnchor.classList.remove('pos-left', 'pos-center', 'pos-right');
    els.thumbAnchor.classList.add('pos-' + safe);
    var btns = document.querySelectorAll('.pos-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-pos') === safe);
    }
    persistState();
  }

  function updateVibeUI() {
    els.btnVibeToggle.textContent = state.profile.vibeOn ? '震动 开' : '震动 关';
    els.btnVibeToggle.classList.toggle('active', state.profile.vibeOn);
  }

  function updateProfileUI() {
    els.displayNickname.textContent = state.profile.nickname;
    els.bestReadout.textContent = '最佳 ' + state.profile.bestScore;
    if (state.lastRun && state.lastRun.challengeCode) {
      els.communityCodeVal.textContent = state.lastRun.challengeCode;
    } else if (state.profile.history && state.profile.history.length > 0) {
      els.communityCodeVal.textContent = state.profile.history[0].challengeCode || '完成挑战生成';
    } else {
      els.communityCodeVal.textContent = '先完成一局 10 秒打气';
    }
    renderHistory();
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
    if (tab === 'rank') loadLeaderboard(state.rankPeriod, false);
  }

  // ===== BALLOON PUMP GAMEPLAY =====
  function resetRun() {
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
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

    if (state.duoMode && state.duoStage === 1) {
      els.hintLine.textContent = '【双人PK · 1P 回合】轻触下方打气圆圈立即开始';
    } else if (state.duoMode && state.duoStage === 2 && state.duoP1) {
      els.hintLine.textContent = '【双人PK · 2P 回合】目标超过 1P 的 ' + state.duoP1.score + ' 下！';
    } else if (state.shadowOpponent) {
      els.hintLine.textContent = '迎战 ' + state.shadowOpponent.nickname + '（' + state.shadowOpponent.score + '下），第 1 下即刻打气';
    } else {
      els.hintLine.textContent = '每按一下气球变大一点，10秒内够 300 下就爆掉';
    }

    if (state.shadowOpponent) {
      els.shadowMeScore.textContent = '0';
      els.shadowOppScore.textContent = '0';
      els.shadowMeBar.style.width = '50%';
    }
  }

  function setShadowOpponent(opp) {
    state.shadowOpponent = opp;
    if (opp) {
      els.shadowLabel.textContent = '影子比拼 · ' + opp.nickname + ' (' + opp.score + '下)';
      els.shadowBanner.classList.remove('hidden');
    } else {
      els.shadowBanner.classList.add('hidden');
    }
    resetRun();
    switchTab('play');
  }

  function handleTap(e) {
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
      els.tapButtonLabel.textContent = '充气';
      els.hintLine.textContent = '疯狂打气！冲刺 300 下把气球打爆';
      bridge.setKeepScreenOn(true);
      tickLoop();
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
      els.tapButtonLabel.textContent = '冲榜';
      els.hintLine.textContent = '💥 气球爆掉了！剩余时间继续狂点刷高分';
    }

    els.tapCount.textContent = String(state.taps);
    els.tapCount.classList.add('pop');
    setTimeout(function () { els.tapCount.classList.remove('pop'); }, 45);

    els.tapButton.classList.add('pressed');
    setTimeout(function () { els.tapButton.classList.remove('pressed'); }, 45);

    els.tapHalo.classList.remove('pulse');
    void els.tapHalo.offsetWidth;
    els.tapHalo.classList.add('pulse');

    applyBalloonVisual(state.taps, state.burstAtMs);

    if (state.profile.vibeOn) {
      if (justBurst) bridge.vibrateBurst();
      else bridge.vibrateLight();
    }
  }

  function tickLoop() {
    if (state.runStatus !== 'running') return;
    var elapsed = performance.now() - state.startTime;
    var remaining = Math.max(0, core.DURATION_MS - elapsed);
    els.timerValue.textContent = (remaining / 1000).toFixed(2);
    els.timerFill.style.width = ((remaining / core.DURATION_MS) * 100).toFixed(1) + '%';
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

    if (remaining <= 0) { finishRun(); return; }
    state.rafId = requestAnimationFrame(tickLoop);
  }

  function finishRun() {
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    state.runStatus = 'finished';
    state.finishedAt = Date.now();
    els.appRoot.classList.remove('running-mode');
    els.timerValue.textContent = '0.00';
    els.timerFill.style.width = '0%';
    bridge.setKeepScreenOn(false);

    var score = state.taps;
    var splits = state.splits.slice();

    if (state.duoMode && state.duoStage === 1) {
      state.duoP1 = { score: score, splits: splits };
      state.duoStage = 2;
      els.duoP1Score.textContent = score + ' 下';
      els.duoP2Score.textContent = '待挑战';
      els.duoStatusText.textContent = '1P 打气 ' + score + ' 下！请把手机交给 2P 迎战';
      els.btnStartDuo.textContent = '2P 立即迎战';
      showToast('1P 完成 ' + score + ' 下！请把手机递给 2P 选手');
      setShadowOpponent({ nickname: '1P 选手', score: score, splits: splits });
      return;
    }

    var pkSummary = '';
    if (state.duoMode && state.duoStage === 2 && state.duoP1) {
      var d = score - state.duoP1.score;
      els.duoP2Score.textContent = score + ' 下';
      if (d > 0) pkSummary = '双人打气PK · 2P 获胜（' + score + ' vs ' + state.duoP1.score + '）';
      else if (d < 0) pkSummary = '双人打气PK · 1P 获胜（' + state.duoP1.score + ' vs ' + score + '）';
      else pkSummary = '双人打气PK · 平局（' + score + ' vs ' + score + '）';
      els.duoStatusText.textContent = pkSummary;
      els.btnStartDuo.textContent = '再来一局双人PK';
      state.duoMode = false;
      state.duoStage = 0;
    } else if (state.shadowOpponent) {
      var diff = score - state.shadowOpponent.score;
      if (diff > 0) pkSummary = '战胜 ' + state.shadowOpponent.nickname + '（领先 +' + diff + ' 下）';
      else if (diff < 0) pkSummary = '惜败 ' + state.shadowOpponent.nickname + '（相差 ' + Math.abs(diff) + ' 下）';
      else pkSummary = '与 ' + state.shadowOpponent.nickname + ' 打成平手（' + score + ' 下）';
    }

    var analysis = core.analyzeRun(score, splits);
    var code = core.encodeChallengeCode(Math.max(1, score), splits);
    var isNewBest = score > state.profile.bestScore;
    if (isNewBest) state.profile.bestScore = score;

    if (score > 0) {
      state.profile.history.unshift({
        score: score,
        burst: analysis.burst,
        grade: analysis.tier.grade,
        challengeCode: code,
        splits: splits,
        createdAt: Date.now()
      });
      if (state.profile.history.length > 20) state.profile.history = state.profile.history.slice(0, 20);
      persistState();
    }

    state.lastRun = {
      score: score,
      burst: analysis.burst,
      burstAtMs: state.burstAtMs,
      balloon: analysis.balloon,
      splits: splits,
      analysis: analysis,
      tier: analysis.tier,
      challengeCode: code,
      isNewBest: isNewBest,
      pkSummary: pkSummary
    };

    renderResultSheet(state.lastRun);
    updateProfileUI();

    if (score > 0) {
      els.resSyncState.textContent = '提交中…';
      bridge.submitRankScore(score).then(function (res) {
        if (res && res.ok) {
          els.resSyncState.textContent = '已上榜';
          els.myRankQuick.textContent = '已上榜';
        } else if (res && res.reason === 'denied') {
          els.resSyncState.textContent = '需授权';
        } else {
          els.resSyncState.textContent = '仅本地';
        }
      });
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
    els.resRhythmTag.textContent = run.analysis.rhythmTag;

    var maxV = Math.max(run.analysis.peakCps, 10);
    var html = '';
    for (var i = 0; i < 10; i++) {
      var v = run.splits[i];
      var h = Math.max(6, Math.round((v / maxV) * 34));
      var cls = (v === run.analysis.peakCps && v > 0) ? 'sp-bar peak' : 'sp-bar';
      html += '<div class="sp-col"><div class="' + cls + '" style="height:' + h + 'px"></div><span class="sp-num">' + v + '</span></div>';
    }
    els.resSparkline.innerHTML = html;
    els.resultSheet.classList.remove('hidden');
  }

  // ===== LEADERBOARD (OFFICIAL XHS 9.51+) =====
  function loadLeaderboard(period, force) {
    state.rankPeriod = period;
    var tabs = els.rankPeriodTabs.querySelectorAll('.sub-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-period') === period);
    }
    els.rankStatusNote.textContent = '正在读取小红书榜单…';

    bridge.fetchLeaderboard(period, force).then(function (res) {
      if (!res || !res.ok) {
        if (res && res.reason === 'denied') {
          els.myRankSummary.textContent = '未授权头像昵称，无法查看公开榜';
          els.rankStatusNote.textContent = '请在小红书授权后重试';
        } else {
          els.myRankSummary.textContent = bridge.isInXhsContainer()
            ? '请升级小红书 App 至 9.51+ 查看公开榜'
            : '当前为浏览器预览，在小红书 App 内自动开启公开排行榜';
          els.rankStatusNote.textContent = '下方展示内置打气段位标杆（点击可直接影子PK）';
        }
        els.myRankBest.textContent = state.profile.bestScore ? String(state.profile.bestScore) : '--';
        renderFallbackBenchmarks();
        return;
      }

      var mine = res.mine || {};
      if (mine.status === 'EXACT') {
        els.myRankSummary.textContent = '第 ' + mine.rank + ' 名';
        els.myRankBest.textContent = String(mine.score);
        els.myRankQuick.textContent = '第 ' + mine.rank + ' 名';
      } else if (mine.status === 'OVER_LIMIT') {
        els.myRankSummary.textContent = '500 名以外 · 继续打爆气球';
        els.myRankBest.textContent = state.profile.bestScore ? String(state.profile.bestScore) : '--';
      } else {
        els.myRankSummary.textContent = '本期暂未上榜，快去打气挑战';
        els.myRankBest.textContent = state.profile.bestScore ? String(state.profile.bestScore) : '--';
      }

      els.rankStatusNote.textContent = '小红书官方实时公开榜 · 前 100 名';
      renderRankRows(res.rows || []);
    });
  }

  function renderRankRows(rows) {
    if (!rows.length) {
      els.rankList.innerHTML = '<div class="empty-tip">本期还没有薯友上榜，去打爆气球抢占榜一！</div>';
      return;
    }
    els.rankList.innerHTML = '';
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var tier = core.getTier(row.score);
      var burstTag = row.score >= core.BALLOON_BURST_TAPS ? '💥已爆 · ' : '';
      var topCls = row.rank === 1 ? ' top1' : (row.rank === 2 ? ' top2' : (row.rank === 3 ? ' top3' : ''));
      var card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML =
        '<div class="rank-left">' +
          '<div class="rank-num' + topCls + '">' + row.rank + '</div>' +
          '<div class="rank-info">' +
            '<div class="rank-name"></div>' +
            '<div class="rank-sub">' + burstTag + tier.grade + ' · ' + tier.title + ' · ' + (row.score / 10).toFixed(1) + ' 下/秒</div>' +
          '</div>' +
        '</div>' +
        '<div class="rank-right">' +
          '<span class="rank-score">' + row.score + '</span>' +
          '<button type="button" class="pk-mini-btn">比拼</button>' +
        '</div>';
      var nick = (typeof row.nickname === 'string' && row.nickname.trim()) ? row.nickname.trim() : '小红薯';
      card.querySelector('.rank-name').textContent = nick;
      (function (nameStr, sc) {
        card.querySelector('.pk-mini-btn').addEventListener('click', function () {
          setShadowOpponent({ nickname: nameStr, score: sc, splits: core.normalizeSplits(null, sc) });
        });
      })(nick, row.score);
      els.rankList.appendChild(card);
    }
  }

  function renderFallbackBenchmarks() {
    els.rankList.innerHTML = '';
    var list = core.SHADOW_PRESETS;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var tier = core.getTier(item.score);
      var card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML =
        '<div class="rank-left">' +
          '<div class="rank-num">' + (i + 1) + '</div>' +
          '<div class="rank-info">' +
            '<div class="rank-name"></div>' +
            '<div class="rank-sub">' + tier.grade + ' · ' + item.slogan + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rank-right">' +
          '<span class="rank-score">' + item.score + '</span>' +
          '<button type="button" class="pk-mini-btn">比拼</button>' +
        '</div>';
      card.querySelector('.rank-name').textContent = item.nickname;
      (function (preset) {
        card.querySelector('.pk-mini-btn').addEventListener('click', function () { setShadowOpponent(preset); });
      })(item);
      els.rankList.appendChild(card);
    }
  }

  // ===== POSTER & XHS NATIVE COMMUNITY ACTIONS =====
  function getBestOrLastRun() {
    if (state.lastRun && state.lastRun.score > 0) return state.lastRun;
    if (state.profile.history && state.profile.history.length > 0) {
      var latest = state.profile.history[0];
      var analysis = core.analyzeRun(latest.score, latest.splits);
      return {
        score: latest.score,
        burst: analysis.burst,
        balloon: analysis.balloon,
        splits: latest.splits,
        analysis: analysis,
        tier: analysis.tier,
        challengeCode: latest.challengeCode || core.encodeChallengeCode(latest.score, latest.splits),
        pkSummary: ''
      };
    }
    return null;
  }

  function drawCurrentPoster() {
    var run = getBestOrLastRun();
    if (!run) {
      showToast('先完成一局 10 秒打气再生成海报');
      switchTab('play');
      return null;
    }
    var ctx = els.posterCanvas.getContext('2d');
    core.renderPoster(ctx, 750, 1000, {
      score: run.score,
      splits: run.splits,
      nickname: state.profile.nickname,
      slogan: state.selectedSlogan,
      challengeCode: run.challengeCode,
      pkSummary: run.pkSummary,
      footerLabel: '小红书小工具 · 10秒打气球300下爆破'
    });
    return run;
  }

  function doPostNote() {
    var run = drawCurrentPoster();
    if (!run) return;
    var title = run.burst
      ? ('💥10秒打爆300下气球！我打了' + run.score + '下')
      : ('10秒给气球打了' + run.score + '下！谁能打爆300下');
    var content = (run.burst
      ? ('💥 我刚在「10秒打气球」成功打爆了 300 下气球，总计 ' + run.score + ' 下！\n')
      : ('我在「10秒打气球」打了 ' + run.score + ' 下（气球膨胀至 ' + run.balloon.pct + '%，差 ' + run.balloon.remaining + ' 下爆）！\n')) +
      state.selectedSlogan + '\n复制挑战码迎战我的打气节奏：' + run.challengeCode + ' #10秒打气球 #手速挑战';
    bridge.publishNote(els.posterCanvas, title, content).then(function (res) {
      showToast(res && res.ok ? '已打开小红书发布页' : '请在小红书 App 内使用一键发笔记');
    });
  }

  function doPostComment() {
    var run = drawCurrentPoster();
    if (!run) return;
    var draft = (run.burst
      ? ('💥 我10秒打爆了300下气球（共' + run.score + '下）！')
      : ('我10秒给气球打了 ' + run.score + ' 下（进度' + run.balloon.pct + '%）！')) +
      '复制挑战码来比拼：' + run.challengeCode;
    bridge.postToCommentArea(els.posterCanvas, draft, {
      score: run.score,
      burst: run.burst,
      grade: run.tier.grade,
      code: run.challengeCode
    }).then(function (res) {
      showToast(res && res.ok ? '已携带挑战码打开评论区' : '请在小红书笔记内打开以直达评论区');
    });
  }

  function doSaveAlbum() {
    var run = drawCurrentPoster();
    if (!run) return;
    bridge.savePosterToAlbum(els.posterCanvas).then(function (res) {
      showToast(res && res.ok ? '战绩海报已保存到相册' : '请在小红书 App 内授权相册保存');
    });
  }

  function doShareTool() {
    var run = getBestOrLastRun();
    if (run) drawCurrentPoster();
    bridge.shareCard(run ? els.posterCanvas : null).then(function (res) {
      showToast(res && res.ok ? '已拉起分享面板' : '全屏模式支持小红书原生分享');
    });
  }

  function renderPresets() {
    els.presetList.innerHTML = '';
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
      var badge = card.querySelector('.rank-num');
      badge.style.background = tier.bg;
      badge.style.color = tier.color;
      (function (preset) {
        card.querySelector('.pk-mini-btn').addEventListener('click', function () {
          state.duoMode = false;
          setShadowOpponent(preset);
        });
      })(item);
      els.presetList.appendChild(card);
    }
  }

  function renderSlogans() {
    els.sloganChips.innerHTML = '';
    for (var i = 0; i < core.PRESET_SLOGANS.length; i++) {
      var txt = core.PRESET_SLOGANS[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slogan-chip' + (txt === state.selectedSlogan ? ' active' : '');
      btn.textContent = txt;
      (function (s) {
        btn.addEventListener('click', function () { state.selectedSlogan = s; renderSlogans(); });
      })(txt);
      els.sloganChips.appendChild(btn);
    }
  }

  function renderHistory() {
    var list = state.profile.history || [];
    if (!list.length) {
      els.historyList.innerHTML = '<div class="empty-tip">暂无打气记录，去挑战打爆第一个气球吧</div>';
      return;
    }
    els.historyList.innerHTML = '';
    var maxShow = Math.min(8, list.length);
    for (var i = 0; i < maxShow; i++) {
      var item = list[i];
      var row = document.createElement('div');
      row.className = 'history-item';
      var burstFlag = item.score >= core.BALLOON_BURST_TAPS ? '💥 ' : '';
      row.innerHTML =
        '<span><strong>' + burstFlag + item.score + ' 下</strong> · ' + item.grade + '</span>' +
        '<span style="color:#94A3B8;font-size:12px;">' + core.formatRelativeTime(item.createdAt) + '</span>';
      els.historyList.appendChild(row);
    }
  }

  function bindEvents() {
    var tabItems = document.querySelectorAll('.tab-item');
    for (var i = 0; i < tabItems.length; i++) {
      tabItems[i].addEventListener('click', function () { switchTab(this.getAttribute('data-tab')); });
    }

    var hasPointer = typeof window.PointerEvent !== 'undefined';
    if (hasPointer) {
      els.tapButton.addEventListener('pointerdown', handleTap);
    } else {
      els.tapButton.addEventListener('touchstart', handleTap, { passive: false });
      els.tapButton.addEventListener('mousedown', handleTap);
    }

    var posBtns = document.querySelectorAll('.pos-btn');
    for (var j = 0; j < posBtns.length; j++) {
      posBtns[j].addEventListener('click', function () { applyThumbPosition(this.getAttribute('data-pos')); });
    }

    els.btnVibeToggle.addEventListener('click', function () {
      state.profile.vibeOn = !state.profile.vibeOn;
      updateVibeUI();
      persistState();
    });

    els.btnExitShadow.addEventListener('click', function () {
      state.duoMode = false;
      state.duoStage = 0;
      setShadowOpponent(null);
    });

    function canDismiss() { return Date.now() - state.finishedAt > 550; }
    els.btnCloseResult.addEventListener('click', function () { if (canDismiss()) { els.resultSheet.classList.add('hidden'); resetRun(); } });
    els.btnPlayAgain.addEventListener('click', function () { if (canDismiss()) { els.resultSheet.classList.add('hidden'); resetRun(); } });
    els.btnResComment.addEventListener('click', function () { if (canDismiss()) doPostComment(); });
    els.btnResNote.addEventListener('click', function () { if (canDismiss()) doPostNote(); });
    els.btnResPoster.addEventListener('click', function () {
      if (canDismiss() && drawCurrentPoster()) els.posterModal.classList.remove('hidden');
    });

    els.btnClosePoster.addEventListener('click', function () { els.posterModal.classList.add('hidden'); });
    els.btnModalSaveAlbum.addEventListener('click', doSaveAlbum);
    els.btnModalPostNote.addEventListener('click', doPostNote);

    els.btnEditName.addEventListener('click', function () {
      els.inputNickname.value = state.profile.nickname;
      els.nameModal.classList.remove('hidden');
    });
    els.btnCloseName.addEventListener('click', function () { els.nameModal.classList.add('hidden'); });
    els.btnSaveNickname.addEventListener('click', function () {
      state.profile.nickname = core.sanitizeNickname(els.inputNickname.value);
      updateProfileUI();
      persistState();
      els.nameModal.classList.add('hidden');
      showToast('昵称已更新');
    });

    var pkTabs = els.pkSubTabs.querySelectorAll('.sub-tab');
    for (var k = 0; k < pkTabs.length; k++) {
      pkTabs[k].addEventListener('click', function () {
        var mode = this.getAttribute('data-pkmode');
        for (var m = 0; m < pkTabs.length; m++) {
          pkTabs[m].classList.toggle('active', pkTabs[m].getAttribute('data-pkmode') === mode);
        }
        els.pkCodePane.classList.toggle('hidden', mode !== 'code');
        els.pkDuoPane.classList.toggle('hidden', mode !== 'duo');
      });
    }

    els.btnStartCodePk.addEventListener('click', function () {
      var decoded = core.decodeChallengeCode(els.inputCode.value);
      if (!decoded.ok) { showToast(decoded.reason); return; }
      state.duoMode = false;
      setShadowOpponent({ nickname: '挑战码薯友', score: decoded.score, splits: decoded.splits });
      showToast('挑战码解析成功：目标 ' + decoded.score + ' 下！');
    });

    els.btnStartDuo.addEventListener('click', function () {
      if (state.duoMode && state.duoStage === 2 && state.duoP1) {
        setShadowOpponent({ nickname: '1P 选手', score: state.duoP1.score, splits: state.duoP1.splits });
        return;
      }
      state.duoMode = true;
      state.duoStage = 1;
      state.duoP1 = null;
      els.duoP1Score.textContent = '进行中';
      els.duoP2Score.textContent = '--';
      setShadowOpponent(null);
      showToast('1P 选手请开始 10 秒打气');
    });

    var rankTabs = els.rankPeriodTabs.querySelectorAll('.sub-tab');
    for (var r = 0; r < rankTabs.length; r++) {
      rankTabs[r].addEventListener('click', function () { loadLeaderboard(this.getAttribute('data-period'), false); });
    }
    els.btnRefreshRank.addEventListener('click', function () { loadLeaderboard(state.rankPeriod, true); });

    els.btnPostNote.addEventListener('click', doPostNote);
    els.btnPostComment.addEventListener('click', doPostComment);
    els.btnShareTool.addEventListener('click', doShareTool);
    els.btnSavePoster.addEventListener('click', doSaveAlbum);

    els.btnSyncCloud.addEventListener('click', function () {
      var run = getBestOrLastRun();
      els.cloudSyncHint.textContent = '正在同步小红书云存储…';
      bridge.loadCloudRecords().then(function (res) {
        if (!res || !res.ok) {
          els.cloudSyncHint.textContent = '请在小红书 App 9.51+ 容器中使用云存储跨设备同步';
          showToast('当前环境暂不支持云同步');
          return;
        }
        var items = res.items || [];
        var maxCloud = state.profile.bestScore;
        for (var i = 0; i < items.length; i++) {
          var c = items[i] && items[i].content;
          if (c && Number(c.score) > maxCloud) maxCloud = Number(c.score);
        }
        if (maxCloud > state.profile.bestScore) {
          state.profile.bestScore = maxCloud;
          updateProfileUI();
          persistState();
        }
        if (run) {
          return bridge.syncRecordToCloud({
            score: run.score,
            burst: run.burst,
            splits: run.splits,
            challengeCode: run.challengeCode,
            updatedAt: Date.now()
          }).then(function (sRes) {
            els.cloudSyncHint.textContent = sRes && sRes.ok ? '已同步至小红书云存储' : '云端读取成功';
            showToast('云端战绩同步完成');
          });
        }
        els.cloudSyncHint.textContent = '已从云端恢复最佳成绩：' + state.profile.bestScore + ' 下';
        showToast('云端同步完成');
      });
    });
  }

  function init() {
    els.envBadge.textContent = bridge.isInXhsContainer() ? '小红书容器' : '小工具预览';
    bridge.applySafeTop();
    applyBalloonVisual(0, null);
    renderPresets();
    renderSlogans();
    bindEvents();

    bridge.loadLocalData(STORAGE_KEY).then(function (res) {
      if (res && res.ok && res.data) {
        state.profile = Object.assign(state.profile, res.data);
      }
      applyThumbPosition(state.profile.thumbPos);
      updateVibeUI();
      updateProfileUI();
    });
  }

  init();
})();
