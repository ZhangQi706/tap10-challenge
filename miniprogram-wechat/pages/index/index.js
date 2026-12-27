'use strict';

const core = require('../../utils/game-core');
const api = require('../../utils/api');
const { WxPkClient } = require('../../utils/pk-ws');

const app = getApp();

function buildBars(splits, maxHeightRpx) {
  const norm = core.normalizeSplits(splits, splits.reduce((a, b) => a + b, 0));
  const peak = Math.max.apply(null, norm.concat([10]));
  return norm.map((v, idx) => ({
    idx,
    v,
    h: Math.max(8, Math.round((v / peak) * maxHeightRpx)),
    isPeak: v === peak && v > 0
  }));
}

Page({
  data: {
    safeTop: 44,
    safeBottom: 20,
    isCloudMode: false,
    auditSafeMode: true,
    activeTab: 'play',
    nickname: '打气选手',
    bestScore: 0,
    onlineCount: 1,
    myRank: null,
    thumbPos: 'right',
    hapticOn: true,
    // Solo balloon state
    runStatus: 'idle',
    taps: 0,
    balloonScale: 0.46,
    balloonPct: 0,
    balloonDanger: 0,
    balloonBurst: false,
    burstTimeText: '气球爆掉了！继续冲榜',
    timerText: '10.00',
    timerPct: 100,
    timerUrgent: false,
    cpsText: '0.0',
    hintText: '每按一下气球变大一点，10秒内够 300 下就爆掉',
    tapPop: false,
    tapPressed: false,
    shadowOpponent: null,
    shadowOppNow: 0,
    shadowBarPct: 50,
    // Result
    showResult: false,
    lastRun: null,
    // Name modal
    showNameModal: false,
    nameDraft: '',
    // PK
    pkTab: 'live',
    pkView: 'lobby',
    pkStatus: 'idle',
    pkRoomCode: '',
    joinCode: '',
    pkMeName: '我',
    pkOppName: '等待加入…',
    pkMeScore: 0,
    pkOppScore: 0,
    pkMeScale: 0.46,
    pkOppScale: 0.46,
    pkMeBurst: false,
    pkOppBurst: false,
    pkMeState: '未准备',
    pkOppState: '空位',
    pkTimerText: '10.00',
    pkStatusLabel: '等待对手',
    pkBarPct: 50,
    pkReadyBtnText: '准备开始',
    pkReadyDisabled: false,
    pkCircleLabel: '等',
    pkPressed: false,
    pkPop: false,
    challengeCodeInput: '',
    shadowPresets: [],
    // Rank
    rankPeriod: 'day',
    rankList: [],
    myRankSummary: '完成一局即可上榜',
    myPeriodBest: '--',
    // Community
    presetSlogans: core.PRESET_SLOGANS,
    postDraft: core.PRESET_SLOGANS[0],
    composerTag: '先打气一局即可晒战绩',
    posts: []
  },

  onLoad(options) {
    const g = app.globalData;
    const isCloud = api.isCloudMode();
    const presets = core.SHADOW_PRESETS.map((item) => {
      const t = core.getTier(item.score);
      return Object.assign({}, item, { tierBg: t.bg, tierColor: t.color });
    });

    this.setData({
      safeTop: g.safeTop,
      safeBottom: g.safeBottom,
      isCloudMode: isCloud,
      auditSafeMode: api.isAuditSafeMode(),
      pkTab: isCloud ? 'shadow' : 'live',
      nickname: g.nickname,
      bestScore: g.bestScore,
      thumbPos: g.thumbPos,
      hapticOn: g.hapticOn,
      shadowPresets: presets,
      composerTag: g.bestScore > 0 ? ('附带最佳：' + g.bestScore + ' 下') : '先打气一局即可晒战绩'
    });

    this._splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    this._startAt = 0;
    this._lastTapAt = 0;
    this._burstAtMs = null;
    this._finishedAt = 0;
    this._timer = null;
    this._pkLocalTaps = 0;
    this._pkLastTapAt = 0;
    this._pkBurstPlayed = false;
    this._pkClient = new WxPkClient();
    this._pkClient.onMessage = (msg) => this._handleWsMessage(msg);
    this._pkClient.onStatus = (status, err) => {
      if (status === 'error' && this.data.activeTab === 'pk' && this.data.pkTab === 'live') {
        wx.showToast({ title: err || '联机连接失败', icon: 'none' });
      }
    };

    this._bootstrap();
    this._handleLaunchParams(options || {});
  },

  onUnload() {
    this._clearSoloTimer();
    if (this._pkClient) this._pkClient.close();
    this._setKeepScreenOn(false);
  },

  _handleLaunchParams(options) {
    if (options.challenge) {
      api.getChallenge(options.challenge).then((res) => {
        if (res && res.ok && res.challenge) {
          this._startShadowOpponent({
            nickname: res.challenge.nickname,
            score: res.challenge.score,
            splits: res.challenge.splits,
            challengeId: res.challenge.id
          });
          wx.showToast({ title: '收到 ' + res.challenge.nickname + ' 的打气约战', icon: 'none' });
        }
      }).catch(() => {});
    } else if (options.room && !this.data.isCloudMode) {
      this.setData({ activeTab: 'pk', pkTab: 'live', joinCode: String(options.room) });
      this._wsSend({ type: 'join_room', roomCode: String(options.room) });
    }
  },

  _setKeepScreenOn(on) {
    try { wx.setKeepScreenOn({ keepScreenOn: Boolean(on) }); } catch (_err) {}
  },

  _vibrate(isBurst) {
    if (!this.data.hapticOn) return;
    try {
      if (isBurst) wx.vibrateLong({});
      else wx.vibrateShort({ type: 'light' });
    } catch (_err) {}
  },

  _bootstrap() {
    api.bootstrap({ period: this.data.rankPeriod, userId: app.globalData.userId })
      .then((res) => {
        if (!res || !res.ok) return;
        this.setData({
          onlineCount: res.onlineCount || 1,
          myRank: res.leaderboard ? res.leaderboard.myRank : this.data.myRank
        });
        if (res.leaderboard) this._applyLeaderboard(res.leaderboard);
        if (res.posts) this._applyPosts(res.posts);
      })
      .catch(() => {});
  },

  openAbout() {
    if (this.data.runStatus === 'running') return;
    wx.navigateTo({ url: '/pages/about/about' });
  },

  onSwitchTab(e) {
    if (this.data.runStatus === 'running' || this.data.pkStatus === 'playing') return;
    const tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    this.setData({ activeTab: tab });
    if (tab === 'rank') this._loadLeaderboard(this.data.rankPeriod);
    if (tab === 'community') this._loadPosts();
    if (tab === 'pk' && !this.data.isCloudMode) this._pkClient.connect();
  },

  setThumbPos(e) {
    const pos = e.currentTarget.dataset.pos;
    if (!pos) return;
    app.globalData.thumbPos = pos;
    app.saveProfile();
    this.setData({ thumbPos: pos });
  },

  toggleHaptic() {
    const next = !this.data.hapticOn;
    app.globalData.hapticOn = next;
    app.saveProfile();
    this.setData({ hapticOn: next });
  },

  openNameModal() {
    if (this.data.runStatus === 'running') return;
    this.setData({ showNameModal: true, nameDraft: this.data.nickname });
  },

  closeNameModal() { this.setData({ showNameModal: false }); },
  onNameDraftInput(e) { this.setData({ nameDraft: e.detail.value }); },

  saveNickname() {
    const clean = core.sanitizeNickname(this.data.nameDraft);
    app.globalData.nickname = clean;
    app.saveProfile();
    this.setData({ nickname: clean, showNameModal: false });
    wx.showToast({ title: '昵称已更新', icon: 'none' });
  },

  // ===== SOLO & SHADOW BALLOON PUMP =====
  _clearSoloTimer() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  },

  _resetSolo() {
    this._clearSoloTimer();
    this._splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    this._startAt = 0;
    this._lastTapAt = 0;
    this._burstAtMs = null;
    const opp = this.data.shadowOpponent;
    this.setData({
      runStatus: 'idle',
      taps: 0,
      balloonScale: 0.46,
      balloonPct: 0,
      balloonDanger: 0,
      balloonBurst: false,
      burstTimeText: '气球爆掉了！继续冲榜',
      timerText: '10.00',
      timerPct: 100,
      timerUrgent: false,
      cpsText: '0.0',
      shadowOppNow: 0,
      shadowBarPct: 50,
      hintText: opp
        ? ('迎战 ' + opp.nickname + '（' + opp.score + '下），第 1 下即刻打气')
        : '每按一下气球变大一点，10秒内够 300 下就爆掉'
    });
  },

  _startShadowOpponent(opp) {
    this.setData({ shadowOpponent: opp, activeTab: 'play' }, () => { this._resetSolo(); });
  },

  exitShadow() {
    this.setData({ shadowOpponent: null }, () => { this._resetSolo(); });
  },

  onSoloTapStart(e) {
    if (this.data.runStatus === 'finished') return;
    const now = Date.now();

    if (this.data.runStatus === 'idle') {
      this._startAt = now;
      this._lastTapAt = 0;
      this._burstAtMs = null;
      this._splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      this._setKeepScreenOn(true);
      this.setData({
        runStatus: 'running',
        taps: 0,
        hintText: '疯狂打气！冲刺 300 下把气球打爆'
      });
      this._clearSoloTimer();
      this._timer = setInterval(() => this._tickSolo(), 33);
    }

    if (now - this._lastTapAt < core.MIN_TAP_INTERVAL_MS) return;
    const elapsed = now - this._startAt;
    if (elapsed >= core.DURATION_MS) return;
    if (this.data.taps >= core.MAX_VALID_TAPS) return;

    const delta = Math.max(1, Math.min(3, (e && e.changedTouches && e.changedTouches.length) || 1));
    const secIdx = Math.min(9, Math.max(0, Math.floor(elapsed / 1000)));
    const allowedDelta = Math.min(
      delta,
      core.MAX_SECOND_TAPS - this._splits[secIdx],
      core.MAX_VALID_TAPS - this.data.taps
    );
    if (allowedDelta <= 0) return;

    this._lastTapAt = now;
    this._splits[secIdx] += allowedDelta;
    const prevTaps = this.data.taps;
    const nextTaps = prevTaps + allowedDelta;
    const m = core.getBalloonMetrics(nextTaps);
    const justBurst = prevTaps < core.BALLOON_BURST_TAPS && nextTaps >= core.BALLOON_BURST_TAPS;

    const patch = {
      taps: nextTaps,
      balloonScale: m.scale,
      balloonPct: m.pct,
      balloonDanger: m.dangerLevel,
      balloonBurst: m.burst,
      tapPressed: true,
      tapPop: true
    };
    if (justBurst) {
      this._burstAtMs = elapsed;
      patch.burstTimeText = (elapsed / 1000).toFixed(2) + ' 秒打爆气球！继续冲榜';
      patch.hintText = '💥 气球爆掉了！剩余时间继续狂点刷高分';
    }

    this._vibrate(justBurst);
    this.setData(patch);
    setTimeout(() => { this.setData({ tapPop: false }); }, 50);
  },

  onSoloTapEnd() {
    if (this.data.tapPressed) this.setData({ tapPressed: false });
  },

  _tickSolo() {
    if (this.data.runStatus !== 'running') return;
    const elapsed = Date.now() - this._startAt;
    const remaining = Math.max(0, core.DURATION_MS - elapsed);
    const update = {
      timerText: (remaining / 1000).toFixed(2),
      timerPct: Number(((remaining / core.DURATION_MS) * 100).toFixed(1)),
      timerUrgent: remaining <= 3000,
      cpsText: elapsed > 120 ? (this.data.taps / (elapsed / 1000)).toFixed(1) : '0.0'
    };

    if (this.data.shadowOpponent) {
      const oppNow = core.getShadowProgress(this.data.shadowOpponent.splits, elapsed);
      const total = this.data.taps + oppNow;
      update.shadowOppNow = oppNow;
      update.shadowBarPct = total > 0 ? Math.max(12, Math.min(88, Math.round((this.data.taps / total) * 100))) : 50;
    }

    this.setData(update);
    if (remaining <= 0) this._finishSolo();
  },

  _finishSolo() {
    this._clearSoloTimer();
    this._setKeepScreenOn(false);
    this._finishedAt = Date.now();

    const score = this.data.taps;
    const splits = this._splits.slice();
    const analysis = core.analyzeRun(score, splits);
    const code = core.encodeChallengeCode(Math.max(1, score), splits);
    const isNewBest = score > app.globalData.bestScore;
    if (isNewBest) {
      app.globalData.bestScore = score;
      app.saveProfile();
    }

    const burstSummary = analysis.burst
      ? ('💥 恭喜！10 秒内成功打爆 300 下气球' + (this._burstAtMs ? ('（' + (this._burstAtMs / 1000).toFixed(2) + ' 秒）') : ''))
      : ('气球膨胀至 ' + analysis.balloon.pct + '% · 距打爆还差 ' + analysis.balloon.remaining + ' 下');

    let pkSummary = '';
    const opp = this.data.shadowOpponent;
    if (opp) {
      const diff = score - opp.score;
      if (diff > 0) pkSummary = '战胜 ' + opp.nickname + '（领先 +' + diff + ' 下）';
      else if (diff < 0) pkSummary = '惜败 ' + opp.nickname + '（相差 ' + Math.abs(diff) + ' 下）';
      else pkSummary = '与 ' + opp.nickname + ' 打成平手（' + score + ' 下）';
    }

    const lastRun = {
      score,
      burst: analysis.burst,
      burstSummary,
      splits,
      tier: analysis.tier,
      analysis,
      challengeCode: code,
      isNewBest,
      pkSummary,
      rankText: this.data.myRank ? ('#' + this.data.myRank) : '同步中',
      bars: buildBars(splits, 68)
    };

    this.setData({
      runStatus: 'finished',
      timerText: '0.00',
      timerPct: 0,
      bestScore: app.globalData.bestScore,
      composerTag: '附带战绩：' + score + ' 下' + (analysis.burst ? ' 💥已爆' : ''),
      lastRun,
      showResult: true
    });

    if (score > 0) {
      api.submitScore({
        userId: app.globalData.userId,
        nickname: app.globalData.nickname,
        score,
        splits,
        durationMs: core.DURATION_MS
      }).then((res) => {
        if (res && res.ok) {
          this.setData({
            myRank: res.rank,
            'lastRun.rankText': res.rank ? ('#' + res.rank) : '--'
          });
        }
      }).catch(() => {
        this.setData({ 'lastRun.rankText': '离线' });
      });

      if (opp && opp.challengeId) {
        api.recordChallengeAttempt(opp.challengeId, {
          userId: app.globalData.userId,
          nickname: app.globalData.nickname,
          score,
          splits
        }).catch(() => {});
      }
    }
  },

  _canCloseResult() { return Date.now() - this._finishedAt > 550; },

  onCloseResult() {
    if (!this._canCloseResult()) return;
    this.setData({ showResult: false });
    this._resetSolo();
  },

  onPlayAgain() {
    if (!this._canCloseResult()) return;
    this.setData({ showResult: false });
    this._resetSolo();
  },

  onResultToCommunity() {
    if (!this._canCloseResult()) return;
    this.setData({ showResult: false, activeTab: 'community' });
    this._resetSolo();
    this._loadPosts();
  },

  onCopyMyChallengeCode() {
    if (!this.data.lastRun) return;
    const run = this.data.lastRun;
    const text = run.burst
      ? ('💥 我10秒打爆了300下气球（共' + run.score + '下）！敢来比拼吗？挑战码：' + run.challengeCode)
      : ('我10秒给气球打了 ' + run.score + ' 下（' + run.tier.title + '），谁能打爆 300 下？挑战码：' + run.challengeCode);
    wx.setClipboardData({
      data: text,
      success() { wx.showToast({ title: '挑战码已复制', icon: 'none' }); }
    });
  },

  // ===== LIVE PK =====
  switchPkTab(e) { this.setData({ pkTab: e.currentTarget.dataset.mode }); },
  onJoinCodeInput(e) { this.setData({ joinCode: e.detail.value }); },

  _wsSend(payload) {
    this._pkClient.send(Object.assign({
      userId: app.globalData.userId,
      nickname: app.globalData.nickname
    }, payload));
  },

  onQuickMatch() { this._wsSend({ type: 'quick_match' }); },
  onCreateRoom() { this._wsSend({ type: 'create_room' }); },
  onJoinRoom() {
    const code = String(this.data.joinCode || '').trim();
    if (!/^\d{4}$/.test(code)) { wx.showToast({ title: '请输入 4 位房间号', icon: 'none' }); return; }
    this._wsSend({ type: 'join_room', roomCode: code });
  },
  onCancelMatch() { this._wsSend({ type: 'cancel_match' }); },
  onLeaveRoom() { this._wsSend({ type: 'leave_room' }); this._setKeepScreenOn(false); },
  onPkReady() {
    const action = this.data.pkStatus === 'finished' ? 'rematch' : 'ready';
    this._wsSend({ type: action, ready: true });
  },

  onPkTapStart(e) {
    if (this.data.pkStatus !== 'playing') return;
    const now = Date.now();
    if (now - this._pkLastTapAt < core.MIN_TAP_INTERVAL_MS) return;
    const delta = Math.max(1, Math.min(3, (e && e.changedTouches && e.changedTouches.length) || 1));
    this._pkLastTapAt = now;
    this._pkLocalTaps += delta;
    const m = core.getBalloonMetrics(this._pkLocalTaps);
    const justBurst = !this._pkBurstPlayed && m.burst;
    if (justBurst) this._pkBurstPlayed = true;
    this._vibrate(justBurst);
    this.setData({
      pkMeScore: this._pkLocalTaps,
      pkMeScale: m.scale,
      pkMeBurst: m.burst,
      pkPressed: true,
      pkPop: true
    });
    setTimeout(() => this.setData({ pkPop: false }), 50);
    this._wsSend({ type: 'tap', delta });
  },

  onPkTapEnd() {
    if (this.data.pkPressed) this.setData({ pkPressed: false });
  },

  _handleWsMessage(msg) {
    if (msg.onlineCount) this.setData({ onlineCount: msg.onlineCount });
    if (msg.type === 'error') { wx.showToast({ title: msg.message || '房间异常', icon: 'none' }); return; }
    if (msg.type === 'matching') { this.setData({ pkView: 'matching', pkStatus: 'matching' }); return; }
    if (msg.type === 'match_cancelled' || msg.type === 'left_room') {
      this.setData({ pkView: 'lobby', pkStatus: 'idle', pkRoomCode: '' });
      return;
    }

    const players = msg.players || [];
    const me = players.find((p) => p.userId === msg.selfUserId);
    const opp = players.find((p) => p.userId !== msg.selfUserId);
    let myScore = me ? me.score : 0;
    const oppScore = opp ? opp.score : 0;
    if (msg.status === 'playing' && this._pkLocalTaps > myScore) myScore = this._pkLocalTaps;
    const myB = core.getBalloonMetrics(myScore);
    const oppB = core.getBalloonMetrics(oppScore);
    const total = myScore + oppScore;
    const barPct = total > 0 ? Math.max(10, Math.min(90, Math.round((myScore / total) * 100))) : 50;

    const patch = {
      pkView: 'arena',
      pkRoomCode: msg.roomCode || '',
      pkStatus: msg.status || 'waiting',
      pkMeName: me ? me.nickname : this.data.nickname,
      pkOppName: opp ? opp.nickname : '等待好友加入…',
      pkMeScore: myScore,
      pkOppScore: oppScore,
      pkMeScale: myB.scale,
      pkOppScale: oppB.scale,
      pkMeBurst: myB.burst,
      pkOppBurst: oppB.burst,
      pkBarPct: barPct
    };

    if (msg.status === 'waiting') {
      this._pkLocalTaps = 0;
      this._pkBurstPlayed = false;
      this._setKeepScreenOn(false);
      patch.pkTimerText = '10.00';
      patch.pkMeState = me && me.ready ? '已准备' : '未准备';
      patch.pkOppState = opp ? (opp.ready ? '已准备' : '未准备') : '空位';
      patch.pkStatusLabel = opp ? '双方准备开打' : '邀请好友进房';
      patch.pkReadyBtnText = me && me.ready ? '已准备，等对手…' : '准备开始';
      patch.pkReadyDisabled = Boolean(me && me.ready);
      patch.pkCircleLabel = '等';
    } else if (msg.status === 'countdown') {
      this._pkLocalTaps = 0;
      this._pkBurstPlayed = false;
      this._setKeepScreenOn(true);
      patch.pkTimerText = String(msg.count || 3);
      patch.pkStatusLabel = '即将开始';
      patch.pkMeState = '蓄力中';
      patch.pkOppState = '蓄力中';
      patch.pkCircleLabel = String(msg.count || 3);
    } else if (msg.status === 'playing') {
      const rem = typeof msg.remainingMs === 'number' ? msg.remainingMs : core.DURATION_MS;
      patch.pkTimerText = (rem / 1000).toFixed(2);
      patch.pkStatusLabel = '疯狂打气中';
      patch.pkMeState = myB.burst ? '💥 已打爆' : '充气中';
      patch.pkOppState = oppB.burst ? '💥 已打爆' : '充气中';
      patch.pkCircleLabel = '打气';
    } else if (msg.status === 'finished') {
      this._setKeepScreenOn(false);
      patch.pkTimerText = '0.00';
      patch.pkCircleLabel = '完';
      patch.pkStatusLabel = msg.isDraw
        ? '平局！旗鼓相当'
        : (msg.winnerId === msg.selfUserId ? '你赢了！气球碾压' : '惜败对手');
      patch.pkMeState = msg.winnerId === msg.selfUserId ? '胜者' : (msg.isDraw ? '平局' : '败北');
      patch.pkOppState = opp && msg.winnerId === opp.userId ? '胜者' : (msg.isDraw ? '平局' : '败北');
      patch.pkReadyBtnText = '再来一局';
      patch.pkReadyDisabled = false;
      if (me && me.score > app.globalData.bestScore) {
        app.globalData.bestScore = me.score;
        app.saveProfile();
        patch.bestScore = me.score;
      }
    }

    this.setData(patch);
    if (msg.type === 'opponent_left') wx.showToast({ title: '对手已离开房间', icon: 'none' });
  },

  // ===== SHADOW CODE PK =====
  onChallengeCodeInput(e) { this.setData({ challengeCodeInput: e.detail.value }); },
  onStartCodePk() {
    const decoded = core.decodeChallengeCode(this.data.challengeCodeInput);
    if (!decoded.ok) { wx.showToast({ title: decoded.reason, icon: 'none' }); return; }
    this._startShadowOpponent({ nickname: '挑战码对手', score: decoded.score, splits: decoded.splits });
  },
  onStartPresetPk(e) {
    const preset = this.data.shadowPresets[Number(e.currentTarget.dataset.idx)];
    if (preset) this._startShadowOpponent(preset);
  },

  // ===== LEADERBOARD =====
  onSwitchRankPeriod(e) {
    const period = e.currentTarget.dataset.period;
    if (period) this._loadLeaderboard(period);
  },
  _loadLeaderboard(period) {
    this.setData({ rankPeriod: period });
    api.getLeaderboard({ period, userId: app.globalData.userId })
      .then((res) => { if (res && res.ok) this._applyLeaderboard(res); })
      .catch(() => { wx.showToast({ title: '排行榜加载失败', icon: 'none' }); });
  },
  _applyLeaderboard(board) {
    const myId = app.globalData.userId;
    const list = (board.list || []).map((row) => ({
      rank: row.rank,
      userId: row.userId,
      nickname: row.nickname,
      score: row.score,
      splits: row.splits,
      tier: row.tier || core.getTier(row.score),
      burstTag: row.score >= core.BALLOON_BURST_TAPS ? '💥已爆 · ' : '',
      cps: (row.score / 10).toFixed(1),
      timeAgo: core.formatRelativeTime(row.updatedAt),
      isMe: row.userId === myId,
      topCls: row.rank === 1 ? 'top1' : (row.rank === 2 ? 'top2' : (row.rank === 3 ? 'top3' : ''))
    }));
    const patch = {
      rankList: list,
      myRankSummary: board.myRank ? ('第 ' + board.myRank + ' 名 / 共 ' + board.totalPlayers + ' 人') : '完成一局即可上榜',
      myPeriodBest: board.myBest ? String(board.myBest) : (app.globalData.bestScore ? String(app.globalData.bestScore) : '--')
    };
    if (board.period === 'all' && board.myRank) patch.myRank = board.myRank;
    this.setData(patch);
  },
  onPkFromRank(e) {
    const row = this.data.rankList[Number(e.currentTarget.dataset.idx)];
    if (row) this._startShadowOpponent({ nickname: row.nickname, score: row.score, splits: row.splits });
  },

  // ===== COMMUNITY =====
  _loadPosts() {
    api.listPosts({ userId: app.globalData.userId })
      .then((res) => { if (res && res.ok) this._applyPosts(res.list || []); })
      .catch(() => {});
  },
  _applyPosts(list) {
    const formatted = list.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      initial: String(p.nickname || '气').slice(0, 1),
      score: p.score,
      splits: p.splits,
      tier: p.tier || core.getTier(p.score),
      burstIcon: p.score >= core.BALLOON_BURST_TAPS ? '💥 ' : '',
      text: p.text,
      likes: p.likes || 0,
      liked: Boolean(p.liked),
      timeAgo: core.formatRelativeTime(p.createdAt),
      bars: buildBars(p.splits || core.normalizeSplits(null, p.score), 36)
    }));
    this.setData({ posts: formatted });
  },
  onPostDraftInput(e) { this.setData({ postDraft: e.detail.value }); },
  onPickSlogan(e) { this.setData({ postDraft: e.currentTarget.dataset.text }); },
  onPublishPost() {
    const score = this.data.lastRun ? this.data.lastRun.score : app.globalData.bestScore;
    if (!score || score <= 0) {
      wx.showToast({ title: '先打气一局再晒战绩', icon: 'none' });
      this.setData({ activeTab: 'play' });
      return;
    }
    const splits = this.data.lastRun ? this.data.lastRun.splits : core.normalizeSplits(null, score);
    api.createPost({
      userId: app.globalData.userId,
      nickname: app.globalData.nickname,
      score,
      splits,
      text: this.data.postDraft || core.PRESET_SLOGANS[0]
    }).then((res) => {
      if (!res || !res.ok) { wx.showToast({ title: (res && res.error) || '发布失败', icon: 'none' }); return; }
      wx.showToast({ title: '战绩已发布', icon: 'success' });
      this._loadPosts();
    }).catch(() => { wx.showToast({ title: '发布失败，请检查网络', icon: 'none' }); });
  },
  onToggleLike(e) {
    const postId = e.currentTarget.dataset.id;
    api.toggleLike({ postId, userId: app.globalData.userId }).then((res) => {
      if (!res || !res.ok) return;
      const posts = this.data.posts.map((p) => (p.id !== postId ? p : Object.assign({}, p, { likes: res.likes, liked: res.liked })));
      this.setData({ posts });
    }).catch(() => {});
  },
  onPkFromPost(e) {
    const post = this.data.posts[Number(e.currentTarget.dataset.idx)];
    if (post) this._startShadowOpponent({ nickname: post.nickname, score: post.score, splits: post.splits });
  },

  // ===== WECHAT SHARE =====
  onShareAppMessage() {
    if (this.data.pkRoomCode) {
      return {
        title: this.data.nickname + ' 邀你 10 秒双人打气球对决（房号 ' + this.data.pkRoomCode + '）',
        path: '/pages/index/index?room=' + this.data.pkRoomCode
      };
    }
    const score = this.data.lastRun ? this.data.lastRun.score : app.globalData.bestScore;
    if (score >= core.BALLOON_BURST_TAPS) {
      return {
        title: '💥 我 10 秒打爆了 300 下气球（' + score + ' 下），你敢挑战吗？',
        path: '/pages/index/index'
      };
    }
    if (score > 0) {
      return {
        title: '我 10 秒给气球打了 ' + score + ' 下，谁能在 10 秒内打爆 300 下？',
        path: '/pages/index/index'
      };
    }
    return {
      title: '10 秒打气球：每按一下变大一点，够 300 下就爆掉！',
      path: '/pages/index/index'
    };
  },

  onShareTimeline() {
    const score = this.data.bestScore || 0;
    return {
      title: score >= core.BALLOON_BURST_TAPS
        ? ('💥 我 10 秒打爆了 300 下气球（' + score + ' 下）！来比拼一下？')
        : '10 秒打气球 · 够 300 下气球就会爆掉！'
    };
  }
});
