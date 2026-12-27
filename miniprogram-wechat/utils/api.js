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

  bootstrap({ period, userId }) {
    if (this.isCloudMode()) {
      return cloudCall('bootstrap', { period, userId });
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

  listPosts({ userId, limit }) {
    if (this.isCloudMode()) {
      return cloudCall('listPosts', { userId, limit: limit || 30 });
    }
    const q = '?userId=' + encodeURIComponent(userId || '') + '&limit=' + encodeURIComponent(limit || 30);
    return httpRequest('GET', '/api/posts' + q);
  },

  createPost(payload) {
    const body = Object.assign({
      platform: 'wechat',
      auditSafeMode: this.isAuditSafeMode()
    }, payload);
    if (this.isCloudMode()) {
      return cloudCall('createPost', body);
    }
    return httpRequest('POST', '/api/posts', body);
  },

  toggleLike({ postId, userId }) {
    if (this.isCloudMode()) {
      return cloudCall('toggleLike', { postId, userId });
    }
    return httpRequest('POST', '/api/posts/' + encodeURIComponent(postId) + '/like', { userId });
  },

  createChallenge(payload) {
    if (this.isCloudMode()) {
      return cloudCall('createChallenge', payload);
    }
    return httpRequest('POST', '/api/challenges', payload);
  },

  getChallenge(id) {
    if (this.isCloudMode()) {
      return cloudCall('getChallenge', { id });
    }
    return httpRequest('GET', '/api/challenges/' + encodeURIComponent(id));
  },

  recordChallengeAttempt(id, payload) {
    if (this.isCloudMode()) {
      return cloudCall('recordChallengeAttempt', Object.assign({ id }, payload));
    }
    return httpRequest('POST', '/api/challenges/' + encodeURIComponent(id) + '/attempt', payload);
  }
};

module.exports = api;
