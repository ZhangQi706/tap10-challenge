'use strict';

const Core = require('../../utils/game-core');
const api = require('../../utils/api');

const PROFILE_KEY = 'tap10_wx_v3_profile';
const AVATAR_OPTIONS = ['😊', '🦊', '🐱', '🐶', '🐼', '🐰', '🐸', '🦁', '⚡', '👑'];

function loadProfile() {
  const def = {
    userId: 'wx_' + Math.random().toString(36).slice(2, 10),
    nickname: '打气侠',
    avatar: '😊',
    thumbPos: 'right',
    skinId: 'classic',
    stats: { burstCount: 0, bestBurstMs: null, maxCombo: 0, pkWins: 0 }
  };
  try {
    const raw = wx.getStorageSync(PROFILE_KEY);
    if (raw && typeof raw === 'object') {
      return Object.assign(def, raw, { stats: Object.assign(def.stats, raw.stats || {}) });
    }
  } catch (_e) {}
  return def;
}

Page({
  data: {
    safeTopPx: 44,
    capsuleRightPad: 100,
    isCloudMode: api.isCloudMode(),
    activeTab: 'solo',
    screenShake: false,

    userId: '',
    nickname: '打气侠',
    avatar: '😊',
    thumbPos: 'right',
    skinId: 'classic',
    activeSkin: Core.BALLOON_SKINS[0],
    bestBurstText: '目标 10s 内打爆',

    // Solo
    soloTimerText: '0.00s',
    soloUrgent: false,
    soloPressure: 0,
    soloScale: 0.52,
    soloDanger: 0,
    soloPopped: false,
    soloPressing: false,
    soloZone: 'idle',
    soloChargeDeg: 0,
    soloRingColor: '#F5B742',
    soloBtnLabel: '打气',
    soloBtnSub: '按住蓄力',
    soloHint: '短按狂点 +1 · 长按到金环松手暴冲',
    soloFeedbackText: '',
    soloFeedbackClass: '',
    showResultModal: false,
    lastResult: { tier: Core.RANKS[5], mainScore: '0.00s', subText: '', perfectCount: 0, maxCombo: 0, rankText: '--', unlockText: '' },

    // PK
    pkMode: 'ai',
    aiDiff: 'balanced',
    pkP1Name: '打气侠',
    pkP2Name: '节奏达人',
    pkP2Avatar: '🦊',
    pkP1Total: 0,
    pkP2Total: 0,
    pkP1Active: true,
    pkP2Active: false,
    pkTurnLabel: '轮到你 · 0/10 · 12s',
    pkPressure: 0,
    pkScale: 0.54,
    pkDanger: 0,
    pkPopped: false,
    pkTensionText: '每回合打 1~10 下后交棒 · 打爆即出局',
    pkFeedbackText: '',
    pkFeedbackClass: '',
    pkCanAct: true,
    pkCanPass: false,
    pkPressing: false,
    pkZone: 'idle',
    pkChargeDeg: 0,
    pkRingColor: '#F5B742',
    pkRoomCode: '',
    pkRoomStatusText: '',
    pkShowReady: false,
    roomInput: '',
    showPkResult: false,
    pkResBadge: '',
    pkResTitle: '',
    pkResDesc: '',

    // Community
    commSub: 'daily',
    daily: null,
    dailyCooldownSec: 0,
    dailyCountdownText: '--:--:--',
    isMeCulprit: false,
    shameExcuses: Core.SHAME_EXCUSES,
    quickRoasts: Core.ROAST_REACTIONS,
    dailyFeed: [],
    rankPeriod: 'day',
    myRankBanner: '我的极速纪录：暂未上榜',
    rankList: [],

    // Modals
    showSkinModal: false,
    skinCards: [],
    showProfileModal: false,
    draftName: '打气侠',
    draftAvatar: '😊',
    avatarOptions: AVATAR_OPTIONS
  },

  onLoad() {
    this._profile = loadProfile();
    this._initSafeArea();
    this._syncProfileToData();
    this._resetSolo();
    this._startLocalPk();
    this._loadCommunity();
    this._clockTimer = setInterval(() => this._onSecondTick(), 1000);
  },

  onUnload() {
    this._clearSoloTimers();
    this._clearPkTimers();
    if (this._clockTimer) clearInterval(this._clockTimer);
    if (this._socket) {
      try { this._socket.close(); } catch (_e) {}
    }
  },

  onShareAppMessage() {
    if (this.data.activeTab === 'community' && this.data.daily && this.data.daily.exploded && this.data.daily.culprit) {
      return {
        title: '😂 今日全服气球被「' + this.data.daily.culprit.nickname + '」打爆挂墙啦，快来嘲笑！',
        path: '/pages/index/index'
      };
    }
    const best = this._profile.stats.bestBurstMs
      ? ('我 ' + Core.formatSeconds(this._profile.stats.bestBurstMs) + ' 打爆了 300 气球，敢来破纪录吗？')
      : '10 秒极速打爆气球 + 拆弹 PK，你能扛住第几下？';
    return { title: best, path: '/pages/index/index' };
  },

  _initSafeArea() {
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const cap = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const top = cap ? cap.top : ((win.statusBarHeight || 24) + 6);
      const rightPad = cap && win.windowWidth ? (win.windowWidth - cap.left + 8) : 96;
      this.setData({ safeTopPx: top, capsuleRightPad: rightPad });
    } catch (_e) {}
  },

  _saveProfile() {
    try { wx.setStorageSync(PROFILE_KEY, this._profile); } catch (_e) {}
  },

  _syncProfileToData() {
    const p = this._profile;
    const skin = Core.getSkinById(p.skinId);
    const unlocked = Core.getUnlockedSkinIds(p.stats);
    const skinCards = Core.BALLOON_SKINS.map((s) => Object.assign({}, s, { unlocked: unlocked.indexOf(s.id) !== -1 }));
    this.setData({
      userId: p.userId,
      nickname: p.nickname,
      avatar: p.avatar,
      thumbPos: p.thumbPos || 'right',
      skinId: skin.id,
      activeSkin: skin,
      skinCards,
      bestBurstText: p.stats.bestBurstMs ? ('最快 ' + Core.formatSeconds(p.stats.bestBurstMs)) : '目标 10s 内打爆'
    });
  },

  _vibrate(level) {
    try {
      if (level === 'burst') wx.vibrateLong();
      else wx.vibrateShort({ type: level || 'light' });
    } catch (_e) {}
  },

  _shake() {
    this.setData({ screenShake: true });
    setTimeout(() => this.setData({ screenShake: false }), 320);
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
    if (tab === 'community') this._loadCommunity();
  },

  // ============ Tab 1: 单人极速打气 ============
  _clearSoloTimers() {
    if (this._soloTimer) {
      clearInterval(this._soloTimer);
      this._soloTimer = null;
    }
  },

  _resetSolo() {
    this._clearSoloTimers();
    this._soloStatus = 'idle';
    this._soloStartAt = 0;
    this._soloPressure = 0;
    this._soloCombo = 0;
    this._soloMaxCombo = 0;
    this._soloPerfects = 0;
    this._soloPressStart = 0;
    this._soloPressing = false;
    this.setData({
      soloTimerText: '0.00s',
      soloUrgent: false,
      soloPressure: 0,
      soloScale: 0.52,
      soloDanger: 0,
      soloPopped: false,
      soloPressing: false,
      soloZone: 'idle',
      soloChargeDeg: 0,
      soloRingColor: '#F5B742',
      soloBtnLabel: '打气',
      soloBtnSub: '按住蓄力',
      soloHint: '短按狂点 +1 · 长按到金环松手暴冲',
      soloFeedbackText: ''
    });
  },

  onSoloTouchStart() {
    if (this._soloStatus === 'finished') return;
    if (this._soloStatus === 'idle') {
      this._soloStatus = 'playing';
      this._soloStartAt = Date.now();
      this.setData({ soloHint: '金环亮起立即松手 = 连击暴冲！' });
      this._soloTimer = setInterval(() => this._tickSolo(), 33);
    }
    if (this._soloPressing) return;
    this._soloPressing = true;
    this._soloPressStart = Date.now();
    this.setData({ soloPressing: true });
  },

  onSoloTouchEnd(e) {
    if (!this._soloPressing || this._soloStatus !== 'playing') return;
    const holdMs = Date.now() - this._soloPressStart;
    const touches = (e && e.changedTouches && e.changedTouches.length) ? e.changedTouches.length : 1;
    this._finishSoloPress(holdMs, touches);
  },

  _tickSolo() {
    if (this._soloStatus !== 'playing') return;
    const now = Date.now();
    const elapsed = Math.min(Core.DURATION_MS, now - this._soloStartAt);
    const patch = {
      soloTimerText: Core.formatSeconds(elapsed),
      soloUrgent: elapsed >= 7500
    };

    if (this._soloPressing) {
      const holdMs = now - this._soloPressStart;
      const vis = Core.getChargeVisualState(holdMs);
      patch.soloChargeDeg = Math.round(vis.ratio * 360);
      patch.soloZone = vis.zone;
      patch.soloRingColor = vis.zone === 'danger' ? '#EF4444' : '#F5B742';
      if (vis.zone === 'sweet') {
        patch.soloBtnLabel = '松手!';
        patch.soloBtnSub = '✨ 黄金暴冲';
      } else if (vis.zone === 'danger') {
        patch.soloBtnLabel = '过压!';
        patch.soloBtnSub = '快松手';
      } else if (vis.zone === 'charging') {
        patch.soloBtnLabel = '蓄力…';
        patch.soloBtnSub = '等金环亮起';
      }
      if (holdMs >= Core.CHARGE_CONFIG.overheatAutoMs) {
        this.setData(patch);
        this._finishSoloPress(holdMs, 1);
        return;
      }
    }

    this.setData(patch);
    if (elapsed >= Core.DURATION_MS) {
      this._finishSoloRound(false);
    }
  },

  _finishSoloPress(holdMs, touchCount) {
    this._soloPressing = false;
    const res = Core.evaluateChargeRelease(holdMs, this._soloCombo, 'solo');
    this._soloCombo = res.nextCombo;
    if (this._soloCombo > this._soloMaxCombo) this._soloMaxCombo = this._soloCombo;
    if (res.isPerfect) this._soloPerfects += 1;

    const gain = res.kind === 'tap' ? Math.min(4, touchCount || 1) : res.gain;
    this._soloPressure = Math.max(0, this._soloPressure + gain);
    const metrics = Core.getBalloonMetrics(this._soloPressure, Core.BALLOON_BURST_TAPS, this._profile.skinId);

    if (res.isOverheat) this._vibrate('heavy');
    else if (res.isPerfect) this._vibrate('medium');
    else this._vibrate('light');

    const fbText = res.isPerfect && this._soloCombo >= 2 ? (res.label + ' ×' + this._soloCombo) : (res.kind === 'tap' ? ('+' + gain) : res.label);
    const fbClass = res.isOverheat ? 'overheat' : (res.isPerfect ? 'perfect' : 'tap');

    this.setData({
      soloPressing: false,
      soloZone: 'idle',
      soloChargeDeg: 0,
      soloRingColor: '#F5B742',
      soloBtnLabel: '打气',
      soloBtnSub: '短按/蓄力',
      soloPressure: metrics.pressure,
      soloScale: metrics.scale,
      soloDanger: metrics.dangerLevel,
      soloFeedbackText: fbText,
      soloFeedbackClass: fbClass
    });

    if (this._soloPressure >= Core.BALLOON_BURST_TAPS) {
      this._finishSoloRound(true);
    }
  },

  _finishSoloRound(burst) {
    if (this._soloStatus === 'finished') return;
    this._soloStatus = 'finished';
    this._soloPressing = false;
    this._clearSoloTimers();

    const finalMs = burst
      ? Math.max(Core.MIN_VALID_BURST_MS, Math.min(Core.DURATION_MS, Date.now() - this._soloStartAt))
      : Core.DURATION_MS;

    const prevUnlocked = Core.getUnlockedSkinIds(this._profile.stats);
    if (burst) {
      this._vibrate('burst');
      this._shake();
      this._profile.stats.burstCount = (this._profile.stats.burstCount || 0) + 1;
      if (!this._profile.stats.bestBurstMs || finalMs < this._profile.stats.bestBurstMs) {
        this._profile.stats.bestBurstMs = finalMs;
      }
    }
    if (this._soloMaxCombo > (this._profile.stats.maxCombo || 0)) {
      this._profile.stats.maxCombo = this._soloMaxCombo;
    }
    this._saveProfile();
    this._syncProfileToData();

    const nextUnlocked = Core.getUnlockedSkinIds(this._profile.stats);
    const newly = nextUnlocked.filter((id) => prevUnlocked.indexOf(id) === -1);
    const unlockText = newly.length
      ? ('🎉 解锁新皮肤：' + newly.map((id) => Core.getSkinById(id).emoji + ' ' + Core.getSkinById(id).name).join('、'))
      : '';

    const rankScore = Core.toRankScore(burst, finalMs, this._soloPressure);
    const tier = Core.getTier(rankScore);

    this.setData({
      soloTimerText: Core.formatSeconds(finalMs),
      soloPopped: burst,
      soloPressing: false,
      soloChargeDeg: 0
    });

    api.submitScore({
      userId: this._profile.userId,
      nickname: this._profile.nickname,
      avatar: this._profile.avatar,
      burst,
      burstMs: burst ? finalMs : null,
      pressure: Math.max(1, this._soloPressure),
      maxCombo: this._soloMaxCombo,
      perfectCount: this._soloPerfects,
      skinId: this._profile.skinId
    }).then((res) => {
      if (res && res.ok && res.rank) {
        this.setData({ 'lastResult.rankText': '#' + res.rank });
      }
    }).catch(() => {});

    setTimeout(() => {
      this.setData({
        showResultModal: true,
        lastResult: {
          tier,
          mainScore: burst ? Core.formatSeconds(finalMs) : (this._soloPressure + ' / 300'),
          subText: burst ? '💥 气球爆破成功！用时越短排名越高' : ('10 秒到！距打爆只差 ' + Math.max(0, 300 - this._soloPressure) + ' 气'),
          perfectCount: this._soloPerfects,
          maxCombo: this._soloMaxCombo,
          rankText: '--',
          unlockText
        }
      });
    }, burst ? 560 : 200);
  },

  onPlayAgain() {
    this.setData({ showResultModal: false });
    this._resetSolo();
  },

  onGoPk() {
    this.setData({ showResultModal: false, activeTab: 'pk' });
    this._resetSolo();
  },

  // ============ Tab 2: 拆弹 PK ============
  _clearPkTimers() {
    if (this._pkTurnTimer) { clearInterval(this._pkTurnTimer); this._pkTurnTimer = null; }
    if (this._pkChargeTimer) { clearInterval(this._pkChargeTimer); this._pkChargeTimer = null; }
    if (this._aiTimers) {
      this._aiTimers.forEach((t) => clearTimeout(t));
      this._aiTimers = [];
    }
  },

  switchPkMode(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ pkMode: mode });
    if (mode === 'online') {
      this._clearPkTimers();
      this._connectSocket();
    } else {
      this._startLocalPk();
    }
  },

  selectAiDiff(e) {
    this.setData({ aiDiff: e.currentTarget.dataset.diff });
    this._startLocalPk();
  },

  restartLocalPk() {
    this._startLocalPk();
  },

  _startLocalPk() {
    this._clearPkTimers();
    const span = Core.BOMB_PK_CONFIG.maxLimit - Core.BOMB_PK_CONFIG.minLimit + 1;
    this._pkSecret = Core.BOMB_PK_CONFIG.minLimit + Math.floor(Math.random() * span);
    this._pkPressure = 0;
    this._pkTurn = 0;
    this._pkTurnTaps = 0;
    this._pkP1Total = 0;
    this._pkP2Total = 0;
    this._pkStatus = 'playing';
    this._pkTurnRemMs = Core.BOMB_PK_CONFIG.turnDurationMs;
    this._aiTimers = [];
    this._renderLocalPk();
    this._startLocalTurnTimer();
  },

  _startLocalTurnTimer() {
    if (this._pkTurnTimer) clearInterval(this._pkTurnTimer);
    this._pkTurnRemMs = Core.BOMB_PK_CONFIG.turnDurationMs;
    this._pkTurnTimer = setInterval(() => {
      if (this._pkStatus !== 'playing' || this.data.pkMode === 'online') return;
      this._pkTurnRemMs = Math.max(0, this._pkTurnRemMs - 300);
      this._renderLocalPk();
      if (this._pkTurnRemMs <= 0 && (this._pkTurn === 0 || this.data.pkMode === 'local')) {
        if (this._pkTurnTaps === 0) this._applyLocalPkPump(1, 'tap', '超时 +1');
        if (this._pkStatus === 'playing') this._passLocalTurn();
      }
    }, 300);
  },

  _getAiInfo() {
    return Core.AI_PROFILES.find((a) => a.id === this.data.aiDiff) || Core.AI_PROFILES[1];
  },

  _renderLocalPk() {
    const isLocal = this.data.pkMode === 'local';
    const ai = this._getAiInfo();
    const vis = Core.getHiddenBalloonVisual(this._pkPressure, this._pkSecret, 'classic');
    const canAct = this._pkStatus === 'playing' && (isLocal || this._pkTurn === 0);
    const sec = Math.ceil(this._pkTurnRemMs / 1000);
    const who = isLocal ? (this._pkTurn === 0 ? '玩家一' : '玩家二') : (this._pkTurn === 0 ? '轮到你' : '对手中');
    this.setData({
      pkP1Name: isLocal ? '玩家一' : this._profile.nickname,
      pkP2Name: isLocal ? '玩家二' : ai.name,
      pkP2Avatar: isLocal ? '😎' : ai.avatar,
      pkP1Total: this._pkP1Total,
      pkP2Total: this._pkP2Total,
      pkP1Active: this._pkTurn === 0 && this._pkStatus === 'playing',
      pkP2Active: this._pkTurn === 1 && this._pkStatus === 'playing',
      pkTurnLabel: who + ' · ' + this._pkTurnTaps + '/10 · ' + sec + 's',
      pkPressure: this._pkPressure,
      pkScale: vis.scale,
      pkDanger: vis.dangerLevel,
      pkPopped: this._pkStatus === 'finished',
      pkTensionText: vis.tensionText,
      pkCanAct: canAct,
      pkCanPass: canAct && this._pkTurnTaps >= 1
    });
  },

  onPkTouchStart() {
    if (!this.data.pkCanAct || this._pkPressing) return;
    this._pkPressing = true;
    this._pkPressStart = Date.now();
    this.setData({ pkPressing: true });
    this._pkChargeTimer = setInterval(() => {
      if (!this._pkPressing) return;
      const holdMs = Date.now() - this._pkPressStart;
      const vis = Core.getChargeVisualState(holdMs);
      this.setData({
        pkChargeDeg: Math.round(vis.ratio * 360),
        pkZone: vis.zone,
        pkRingColor: vis.zone === 'danger' ? '#EF4444' : '#F5B742'
      });
      if (holdMs >= Core.CHARGE_CONFIG.overheatAutoMs) {
        this._finishPkPress(holdMs);
      }
    }, 33);
  },

  onPkTouchEnd() {
    if (!this._pkPressing) return;
    this._finishPkPress(Date.now() - this._pkPressStart);
  },

  _finishPkPress(holdMs) {
    this._pkPressing = false;
    if (this._pkChargeTimer) { clearInterval(this._pkChargeTimer); this._pkChargeTimer = null; }
    this.setData({ pkPressing: false, pkChargeDeg: 0, pkZone: 'idle' });

    if (this.data.pkMode === 'online') {
      this._sendSocket({ type: 'bomb_pump', holdMs: Math.round(holdMs) });
      return;
    }
    const out = Core.evaluateChargeRelease(holdMs, 0, 'bomb');
    this._applyLocalPkPump(Math.max(1, out.gain), out.kind, out.label);
  },

  _applyLocalPkPump(gain, kind, label) {
    if (this._pkStatus !== 'playing') return;
    this._pkTurnTaps += 1;
    this._pkPressure += gain;
    if (this._pkTurn === 0) this._pkP1Total += gain;
    else this._pkP2Total += gain;

    this._vibrate(kind === 'perfect' ? 'medium' : 'light');
    this.setData({ pkFeedbackText: label, pkFeedbackClass: kind === 'perfect' ? 'perfect' : 'tap' });
    this._renderLocalPk();

    if (this._pkPressure >= this._pkSecret) {
      this._finishLocalPk(this._pkTurn);
      return;
    }
    if (this._pkTurnTaps >= Core.BOMB_PK_CONFIG.maxTurnTaps && (this.data.pkMode === 'local' || this._pkTurn === 0)) {
      this._passLocalTurn();
    }
  },

  onPkPass() {
    if (!this.data.pkCanPass) return;
    if (this.data.pkMode === 'online') {
      this._sendSocket({ type: 'bomb_pass' });
    } else {
      this._passLocalTurn();
    }
  },

  _passLocalTurn() {
    if (this._pkStatus !== 'playing') return;
    this._pkTurn = 1 - this._pkTurn;
    this._pkTurnTaps = 0;
    this._renderLocalPk();
    this._startLocalTurnTimer();
    if (this.data.pkMode === 'ai' && this._pkTurn === 1) {
      const plan = Core.planAiBombTurn(this._pkPressure, 78, this.data.aiDiff);
      let delay = 520;
      const ai = this._getAiInfo();
      plan.forEach((act) => {
        const t = setTimeout(() => {
          if (this._pkStatus !== 'playing' || this._pkTurn !== 1) return;
          this._applyLocalPkPump(act.gain, act.kind, ai.name + ' +' + act.gain);
        }, delay);
        this._aiTimers.push(t);
        delay += act.delayMs;
      });
      this._aiTimers.push(setTimeout(() => {
        if (this._pkStatus === 'playing' && this._pkTurn === 1) this._passLocalTurn();
      }, delay + 320));
    }
  },

  _finishLocalPk(loserTurn) {
    this._clearPkTimers();
    this._pkStatus = 'finished';
    this._vibrate('burst');
    this._shake();
    this._renderLocalPk();
    const p1Won = loserTurn === 1;
    if (this.data.pkMode === 'ai' && p1Won) {
      this._profile.stats.pkWins = (this._profile.stats.pkWins || 0) + 1;
      this._saveProfile();
      this._syncProfileToData();
    }
    setTimeout(() => {
      this.setData({
        showPkResult: true,
        pkResBadge: p1Won ? '🎉 拆弹成功' : '💥 被炸飞啦',
        pkResTitle: this.data.pkMode === 'local' ? (p1Won ? '玩家一获胜！' : '玩家二获胜！') : (p1Won ? '你赢了！' : '气球在你手里炸了！'),
        pkResDesc: '气球在第 ' + this._pkPressure + ' 下轰然炸开（隐藏爆点 ' + this._pkSecret + '）'
      });
    }, 520);
  },

  onPkPlayAgain() {
    this.setData({ showPkResult: false });
    if (this.data.pkMode === 'online') this._sendSocket({ type: 'rematch' });
    else this._startLocalPk();
  },

  closePkResult() {
    this.setData({ showPkResult: false });
  },

  // 联机房间 Socket
  _connectSocket() {
    if (this._socket) return;
    const url = api.getWsUrl();
    if (!url) return;
    const sock = wx.connectSocket({ url });
    this._socket = sock;
    sock.onMessage((res) => {
      let msg;
      try { msg = JSON.parse(res.data); } catch (_e) { return; }
      this._handleSocketMsg(msg);
    });
    sock.onClose(() => { this._socket = null; });
  },

  _sendSocket(payload) {
    this._connectSocket();
    const data = Object.assign({ userId: this._profile.userId, nickname: this._profile.nickname, avatar: this._profile.avatar }, payload);
    setTimeout(() => {
      if (this._socket) this._socket.send({ data: JSON.stringify(data) });
    }, 100);
  },

  onRoomInput(e) { this.setData({ roomInput: e.detail.value }); },
  onQuickMatch() { this._sendSocket({ type: 'quick_match' }); },
  onCreateRoom() { this._sendSocket({ type: 'create_room' }); },
  onJoinRoom() { this._sendSocket({ type: 'join_room', roomCode: this.data.roomInput }); },
  onRoomReady() { this._sendSocket({ type: 'ready', ready: true }); },
  onLeaveRoom() { this._sendSocket({ type: 'leave_room' }); },

  _handleSocketMsg(msg) {
    if (msg.type === 'error') {
      wx.showToast({ title: msg.message || '操作失败', icon: 'none' });
      return;
    }
    if (msg.type === 'left_room' || msg.type === 'match_cancelled') {
      this.setData({ pkRoomCode: '', pkCanAct: false, pkCanPass: false });
      return;
    }
    if (msg.roomCode) {
      const p1 = msg.players[0] || { nickname: this._profile.nickname, totalPumps: 0 };
      const p2 = msg.players[1] || { nickname: '等待对手', avatar: '❓', totalPumps: 0 };
      const myTurn = msg.status === 'playing' && msg.turnUserId === msg.selfUserId;
      this.setData({
        pkRoomCode: msg.roomCode,
        pkRoomStatusText: msg.players.length < 2 ? '把房号发给好友' : (msg.status === 'waiting' ? '点击准备开局' : '对局进行中'),
        pkShowReady: msg.status === 'waiting' && msg.players.length >= 2,
        pkP1Name: p1.nickname,
        pkP1Total: p1.totalPumps || 0,
        pkP1Active: Boolean(p1.isActiveTurn),
        pkP2Name: p2.nickname,
        pkP2Avatar: p2.avatar || '🦊',
        pkP2Total: p2.totalPumps || 0,
        pkP2Active: Boolean(p2.isActiveTurn),
        pkPressure: msg.pressure || 0,
        pkScale: msg.scale || 0.54,
        pkDanger: msg.dangerLevel || 0,
        pkPopped: msg.status === 'finished',
        pkTensionText: msg.tensionText || '谁打爆谁输！',
        pkCanAct: myTurn,
        pkCanPass: myTurn && (msg.turnTaps || 0) >= 1,
        pkTurnLabel: msg.status === 'playing' ? ((myTurn ? '轮到你' : '对手中') + ' · ' + (msg.turnTaps || 0) + '/10') : '等待中'
      });
      if (msg.type === 'match_result') {
        this._vibrate('burst');
        this._shake();
        const iWon = msg.winnerId === msg.selfUserId;
        this.setData({
          showPkResult: true,
          pkResBadge: iWon ? '🎉 联机拆弹获胜' : '💥 被炸飞啦',
          pkResTitle: iWon ? '你赢了！' : '气球在你手里炸了！',
          pkResDesc: (msg.loserName || '对手') + ' 在第 ' + msg.pressure + ' 下引爆（爆点 ' + msg.secretLimit + '）'
        });
      }
    }
  },

  // ============ Tab 3: 社区每日背锅气球 & 极速榜 ============
  switchCommSub(e) {
    const sub = e.currentTarget.dataset.sub;
    this.setData({ commSub: sub });
    if (sub === 'rank') this._loadLeaderboard();
    else this._loadDaily();
  },

  switchRankPeriod(e) {
    this.setData({ rankPeriod: e.currentTarget.dataset.period });
    this._loadLeaderboard();
  },

  _loadCommunity() {
    api.bootstrap({ period: this.data.rankPeriod, userId: this._profile.userId }).then((res) => {
      if (!res || !res.ok) return;
      if (res.dailyBalloon) this._applyDaily(res.dailyBalloon);
      if (res.leaderboard) this._applyLeaderboard(res.leaderboard);
    }).catch(() => {});
  },

  _loadDaily() {
    api.getDailyBalloon({ userId: this._profile.userId }).then((res) => {
      if (res && res.ok && res.daily) this._applyDaily(res.daily);
    }).catch(() => {});
  },

  _loadLeaderboard() {
    api.getLeaderboard({ period: this.data.rankPeriod, userId: this._profile.userId }).then((res) => {
      if (res && res.ok) this._applyLeaderboard(res);
    }).catch(() => {});
  },

  _applyDaily(d) {
    const items = (d.exploded ? (d.roasts || []) : (d.recentPumps || []).concat(d.roasts || [])).slice(0, 12).map((item) =>
      Object.assign({}, item, { timeText: Core.formatRelativeTime(item.createdAt) })
    );
    this.setData({
      daily: d,
      dailyCooldownSec: Math.ceil((d.myCooldownMs || 0) / 1000),
      dailyCountdownText: Core.formatCountdownHms(Core.getMsUntilNextShanghaiMidnight()),
      isMeCulprit: Boolean(d.exploded && d.culprit && d.culprit.userId === this._profile.userId),
      quickRoasts: d.exploded ? Core.ROAST_REACTIONS : Core.PRESET_SLOGANS.slice(4),
      dailyFeed: items
    });
  },

  _applyLeaderboard(lb) {
    const list = (lb.list || []).map((row) =>
      Object.assign({}, row, { rankLabel: row.rank <= 3 ? ['🥇', '🥈', '🥉'][row.rank - 1] : String(row.rank) })
    );
    this.setData({
      myRankBanner: lb.myRank ? ('我的排名：第 ' + lb.myRank + ' 名 · 最佳 ' + lb.myBest) : ('当前 ' + (lb.totalPlayers || 0) + ' 位玩家上榜'),
      rankList: list
    });
  },

  onPumpDaily() {
    if (this.data.daily && this.data.daily.myCooldownMs > 0) return;
    api.pumpDailyBalloon({
      userId: this._profile.userId,
      nickname: this._profile.nickname,
      avatar: this._profile.avatar,
      count: 1
    }).then((res) => {
      if (res && res.daily) this._applyDaily(res.daily);
      if (res && res.ok) {
        if (res.triggeredExplosion) {
          this._vibrate('burst');
          this._shake();
          wx.showToast({ title: '💥 完蛋！你把今日气球打爆挂王座啦', icon: 'none' });
        } else {
          this._vibrate('light');
        }
      } else if (res && res.error) {
        wx.showToast({ title: res.error, icon: 'none' });
      }
    }).catch(() => wx.showToast({ title: '网络开小差了', icon: 'none' }));
  },

  onLaughCulprit() {
    this._vibrate('light');
    api.laughDailyCulprit({ userId: this._profile.userId }).then((res) => {
      if (res && res.ok && res.daily) this._applyDaily(res.daily);
    }).catch(() => {});
  },

  onPickExcuse(e) {
    const excuse = e.currentTarget.dataset.text;
    api.updateCulpritExcuse({ userId: this._profile.userId, excuse }).then((res) => {
      if (res && res.ok && res.daily) {
        this._applyDaily(res.daily);
        wx.showToast({ title: '宣言已更新', icon: 'none' });
      }
    }).catch(() => {});
  },

  onQuickRoast(e) {
    const text = e.currentTarget.dataset.text;
    api.postDailyRoast({
      userId: this._profile.userId,
      nickname: this._profile.nickname,
      avatar: this._profile.avatar,
      text
    }).then((res) => {
      if (res && res.ok && res.daily) this._applyDaily(res.daily);
    }).catch(() => {});
  },

  onLikeRoast(e) {
    const roastId = e.currentTarget.dataset.id;
    api.likeDailyRoast({ roastId, userId: this._profile.userId }).then(() => this._loadDaily()).catch(() => {});
  },

  _onSecondTick() {
    if (this.data.activeTab === 'community' && this.data.daily) {
      const nextCool = Math.max(0, (this.data.daily.myCooldownMs || 0) - 1000);
      this.setData({
        dailyCountdownText: Core.formatCountdownHms(Core.getMsUntilNextShanghaiMidnight()),
        'daily.myCooldownMs': nextCool,
        dailyCooldownSec: Math.ceil(nextCool / 1000)
      });
    }
  },

  // 皮肤与设置
  openSkinModal() { this.setData({ showSkinModal: true }); },
  closeSkinModal() { this.setData({ showSkinModal: false }); },
  onPickSkin(e) {
    const id = e.currentTarget.dataset.id;
    const unlocked = Core.getUnlockedSkinIds(this._profile.stats);
    if (unlocked.indexOf(id) === -1) {
      const sk = Core.getSkinById(id);
      wx.showToast({ title: sk.unlockText, icon: 'none' });
      return;
    }
    this._profile.skinId = id;
    this._saveProfile();
    this._syncProfileToData();
    wx.showToast({ title: '已切换皮肤', icon: 'none' });
  },

  openProfileModal() {
    this.setData({
      showProfileModal: true,
      draftName: this._profile.nickname,
      draftAvatar: this._profile.avatar
    });
  },
  closeProfileModal() { this.setData({ showProfileModal: false }); },
  onNameInput(e) { this.setData({ draftName: e.detail.value }); },
  onPickAvatar(e) { this.setData({ draftAvatar: e.currentTarget.dataset.ava }); },
  onPickThumbPos(e) {
    this._profile.thumbPos = e.currentTarget.dataset.pos;
    this.setData({ thumbPos: this._profile.thumbPos });
  },
  onSaveProfile() {
    this._profile.nickname = Core.sanitizeNickname(this.data.draftName);
    this._profile.avatar = this.data.draftAvatar;
    this._saveProfile();
    this._syncProfileToData();
    this.setData({ showProfileModal: false });
    wx.showToast({ title: '已保存', icon: 'none' });
  }
});
