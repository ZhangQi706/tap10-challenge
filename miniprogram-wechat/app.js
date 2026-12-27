'use strict';

const config = require('./config');

App({
  globalData: {
    userId: '',
    nickname: '',
    bestScore: 0,
    thumbPos: 'right',
    hapticOn: true,
    safeTop: 44,
    capsuleBottom: 88,
    safeBottom: 20,
    cloudReady: false
  },

  onLaunch() {
    this._initSystemMetrics();
    this._initProfile();
    this._initCloud();
  },

  _initSystemMetrics() {
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const statusBar = (win && win.statusBarHeight) || 24;
      const safeBottom = win && win.safeArea
        ? Math.max(0, (win.screenHeight || win.windowHeight) - win.safeArea.bottom)
        : 16;
      this.globalData.safeTop = statusBar;
      this.globalData.capsuleBottom = menu && menu.bottom ? menu.bottom + 8 : statusBar + 48;
      this.globalData.safeBottom = safeBottom;
    } catch (_err) {
      // keep defaults
    }
  },

  _initProfile() {
    try {
      const saved = wx.getStorageSync('tap10_wx_profile_v1');
      if (saved && saved.userId) {
        this.globalData.userId = saved.userId;
        this.globalData.nickname = saved.nickname || '拇指玩家';
        this.globalData.bestScore = Number(saved.bestScore) || 0;
        this.globalData.thumbPos = saved.thumbPos || 'right';
        this.globalData.hapticOn = saved.hapticOn !== false;
        return;
      }
    } catch (_err) {
      // ignore
    }
    this.globalData.userId = 'wx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    this.globalData.nickname = '指尖选手' + String(Math.floor(100 + Math.random() * 900));
    this.saveProfile();
  },

  saveProfile() {
    try {
      wx.setStorageSync('tap10_wx_profile_v1', {
        userId: this.globalData.userId,
        nickname: this.globalData.nickname,
        bestScore: this.globalData.bestScore,
        thumbPos: this.globalData.thumbPos,
        hapticOn: this.globalData.hapticOn
      });
    } catch (_err) {
      // ignore
    }
  },

  _initCloud() {
    if (config.backendMode !== 'cloud') return;
    if (!wx.cloud) {
      console.warn('[tap10] 当前基础库不支持 wx.cloud，请升级基础库 >= 2.2.3');
      return;
    }
    try {
      wx.cloud.init({
        env: config.cloudEnvId || undefined,
        traceUser: true
      });
      this.globalData.cloudReady = true;
    } catch (err) {
      console.warn('[tap10] wx.cloud.init failed:', err);
    }
  }
});
