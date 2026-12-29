'use strict';

const config = require('../config');

function httpRequest(method, pathname, data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.apiBaseUrl.replace(/\/$/, '') + pathname,
      method,
      data: data || undefined,
      header: { 'content-type': 'application/json' },
      timeout: 8000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 500 && res.data) {
          resolve(res.data);
        } else {
          reject(new Error('HTTP ' + res.statusCode));
        }
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '网络请求失败'));
      }
    });
  });
}

function cloudCall(action, payload) {
  return new Promise((resolve, reject) => {
    if (!wx.cloud) {
      reject(new Error('当前未启用微信云开发'));
      return;
    }
    wx.cloud.callFunction({
      name: 'tap10-api',
      data: Object.assign({ action }, payload || {}),
      success(res) {
        resolve((res && res.result) || { ok: false, error: '云函数返回为空' });
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '云函数调用失败'));
      }
    });
  });
}

const api = {
  isCloudMode() {
    return config.backendMode === 'cloud';
  },

  isAuditSafeMode() {
    return Boolean(config.auditSafeMode);
  },

  getWsUrl() {
    return config.wsUrl || '';
  },

  bootstrap({ period, userId }) {
    if (this.isCloudMode()) {
      return cloudCall('bootstrap', { period: period || 'day', userId });
    }
    const q = '?period=' + encodeURIComponent(period || 'day') + '&userId=' + encodeURIComponent(userId || '');
    return httpRequest('GET', '/api/bootstrap' + q);
  },

  submitScore(payload) {
    const body = Object.assign({ platform: 'wechat' }, payload);
    if (this.isCloudMode()) {
      return cloudCall('submitScore', body);
    }
    return httpRequest('POST', '/api/score', body);
  },

  getLeaderboard({ period, userId, limit }) {
    if (this.isCloudMode()) {
      return cloudCall('getLeaderboard', { period: period || 'day', userId, limit: limit || 50 });
    }
    const q = '?period=' + encodeURIComponent(period || 'day') +
      '&userId=' + encodeURIComponent(userId || '') +
      '&limit=' + encodeURIComponent(limit || 50);
    return httpRequest('GET', '/api/leaderboard' + q);
  },

  getDailyBalloon({ userId }) {
    if (this.isCloudMode()) {
      return cloudCall('getDailyBalloon', { userId });
    }
    return httpRequest('GET', '/api/daily?userId=' + encodeURIComponent(userId || ''));
  },

  pumpDailyBalloon(payload) {
    if (this.isCloudMode()) {
      return cloudCall('pumpDailyBalloon', payload);
    }
    return httpRequest('POST', '/api/daily/pump', payload);
  },

  laughDailyCulprit(payload) {
    if (this.isCloudMode()) {
      return cloudCall('laughDailyCulprit', payload);
    }
    return httpRequest('POST', '/api/daily/laugh', payload);
  },

  postDailyRoast(payload) {
    const body = Object.assign({ auditSafeMode: this.isAuditSafeMode() }, payload);
    if (this.isCloudMode()) {
      return cloudCall('postDailyRoast', body);
    }
    return httpRequest('POST', '/api/daily/roast', body);
  },

  likeDailyRoast({ roastId, userId }) {
    if (this.isCloudMode()) {
      return cloudCall('likeDailyRoast', { roastId, userId });
    }
    return httpRequest('POST', '/api/daily/roast/' + encodeURIComponent(roastId) + '/like', { userId });
  },

  updateCulpritExcuse(payload) {
    const body = Object.assign({ auditSafeMode: this.isAuditSafeMode() }, payload);
    if (this.isCloudMode()) {
      return cloudCall('updateCulpritExcuse', body);
    }
    return httpRequest('POST', '/api/daily/excuse', body);
  }
};

module.exports = api;
