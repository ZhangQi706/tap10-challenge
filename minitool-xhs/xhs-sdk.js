(function (root) {
  'use strict';

  /**
   * 小红书小工具官方容器能力封装（ES2017 / Chrome 61 兼容基线）
   * 严格遵循 https://miniapp-sandbox.xiaohongshu.com/minitool/doc 规范：
   * 1. buildVersion 忽略末 3 位编译序号（如 9462004 -> 9462）
   * 2. 所有端能力先判空、再校验最低客户端版本、再检测方法存在
   * 3. 容器 Storage 仅在客户端 >= 9.46.0 时使用，版本未知/缺 SDK/调用失败绝不回退浏览器存储
   * 4. 排行榜（submitScore / getRankList / getMyRank >= 9.51.0）带分周期缓存与退避重试
   * 5. 不含任何外部网络请求、eval 或已下线的关注弹窗接口
   */

  var cachedBuildVersion = undefined;
  var rankCache = {};
  var rankDenied = false;
  var rankPending = Promise.resolve();

  function readBuildVersion(launchOptions) {
    var miniToolEnv = launchOptions && launchOptions.miniToolEnv;
    var value = miniToolEnv && miniToolEnv.buildVersion;
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
    var num = Number(value);
    return Number.isSafeInteger(num) ? num : null;
  }

  function withTimeout(promise, ms) {
    var timer = null;
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        timer = setTimeout(function () {
          reject(new Error('客户端响应超时'));
        }, ms || 5000);
      })
    ]).then(function (val) {
      if (timer) clearTimeout(timer);
      return val;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  async function getBuildVersion() {
    if (cachedBuildVersion !== undefined) return cachedBuildVersion;
    var xhs = root.xhs;
    var syncVer = readBuildVersion(xhs && xhs.launchOptions);
    if (syncVer !== null) {
      cachedBuildVersion = syncVer;
      return syncVer;
    }
    var miniTool = xhs && xhs.miniTool;
    if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') {
      cachedBuildVersion = null;
      return null;
    }
    try {
      var opts = await withTimeout(miniTool.getLaunchOptions(), 3500);
      cachedBuildVersion = readBuildVersion(opts);
      return cachedBuildVersion;
    } catch (_err) {
      cachedBuildVersion = null;
      return null;
    }
  }

  function getClientVersion(buildVersion) {
    if (!Number.isSafeInteger(buildVersion) || buildVersion <= 0) return null;
    return Math.floor(buildVersion / 1000);
  }

  async function getMiniToolFor(minClientVersion, methodNames) {
    var xhs = root.xhs;
    var miniTool = xhs && xhs.miniTool;
    if (!miniTool) return null;
    for (var i = 0; i < methodNames.length; i++) {
      if (typeof miniTool[methodNames[i]] !== 'function') return null;
    }
    if (minClientVersion !== null && minClientVersion !== undefined) {
      var bv = await getBuildVersion();
      var cv = getClientVersion(bv);
      if (cv === null || cv < minClientVersion) return null;
    }
    return miniTool;
  }

  function isInXhsContainer() {
    return Boolean(root.xhs && root.xhs.miniTool);
  }

  // 1. 顶部安全区与胶囊按钮避让 (9.49+ / 9.55+ capsule)
  async function applySafeTop() {
    var api = await getMiniToolFor(9490, ['getWindowInfo']);
    if (!api) return null;
    try {
      var info = await withTimeout(api.getWindowInfo(), 3000);
      var menuButtons = (info && info.menuButtons) || {};
      var capsule = menuButtons.capsule;
      function isVisible(rect) {
        return Boolean(rect && rect.width > 0 && rect.height > 0 && isFinite(rect.bottom));
      }
      var rects = [];
      if (isVisible(capsule)) {
        rects.push(capsule);
      } else {
        var candidates = [menuButtons.back, menuButtons.me, menuButtons.share];
        for (var i = 0; i < candidates.length; i++) {
          if (isVisible(candidates[i])) rects.push(candidates[i]);
        }
      }
      var safeTop = (info && info.safeArea && info.safeArea.top) || 0;
      var contentTop = safeTop;
      for (var j = 0; j < rects.length; j++) {
        if (rects[j].bottom > contentTop) contentTop = rects[j].bottom;
      }
      document.documentElement.style.setProperty('--content-top', (contentTop + 8) + 'px');
      return info;
    } catch (_err) {
      return null;
    }
  }

  // 2. 容器本地缓存 Storage (9.46.0+，绝不违规回退浏览器存储)
  async function loadLocalData(key) {
    var api = await getMiniToolFor(9460, ['getStorage']);
    if (!api) return { ok: false, reason: 'unavailable', data: null };
    try {
      var res = await withTimeout(api.getStorage({ key: key }), 3000);
      var raw = res && res.data;
      if (raw === null || raw === undefined || raw === '') {
        return { ok: true, data: null };
      }
      return { ok: true, data: JSON.parse(raw) };
    } catch (_err) {
      return { ok: false, reason: 'failed', data: null };
    }
  }

  async function saveLocalData(key, value) {
    var serialized;
    try {
      serialized = JSON.stringify(value);
    } catch (_err) {
      return false;
    }
    var api = await getMiniToolFor(9460, ['setStorage']);
    if (!api) return false;
    try {
      var res = await withTimeout(api.setStorage({ key: key, data: serialized }), 3000);
      return Boolean(res && res.errMsg === 'setStorage:ok');
    } catch (_err) {
      return false;
    }
  }

  // 3. 震动反馈 (9.50+)
  async function vibrateLight() {
    var api = await getMiniToolFor(9500, ['vibrateShort']);
    if (!api) return;
    try {
      await api.vibrateShort({ type: 'light' });
    } catch (_err) {
      // ignore
    }
  }

  async function vibrateBurst() {
    var api = await getMiniToolFor(9500, ['vibrateLong']);
    if (!api) return;
    try {
      await api.vibrateLong({});
    } catch (_err) {
      // ignore
    }
  }

  // 4. 屏幕常亮 (9.55+)
  async function setKeepScreenOn(keepOn) {
    var api = await getMiniToolFor(9550, ['setKeepScreenOn']);
    if (!api) return;
    try {
      await api.setKeepScreenOn({ keepScreenOn: Boolean(keepOn) });
    } catch (_err) {
      // ignore
    }
  }

  // 5. 官方公开排行榜 (9.51+，需在创服上传配置勾选「用户头像昵称」权限)
  function waitMs(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  async function callRankApi(api, method, params) {
    if (rankDenied) throw new Error('排行榜未授权或暂不可用');
    try {
      return await withTimeout(api[method](params), 6000);
    } catch (err) {
      var code = err && err.errCode;
      if (code === 1005 || code === 10003) {
        rankDenied = true;
        rankCache = {};
      }
      throw err;
    }
  }

  function submitRankScore(score) {
    var next = rankPending.then(async function () {
      if (rankDenied) return { ok: false, reason: 'denied' };
      var api = await getMiniToolFor(9510, ['submitScore', 'getRankList', 'getMyRank']);
      if (!api) return { ok: false, reason: 'unavailable' };
      var s = Math.floor(Number(score) || 0);
      if (s < 1 || s > 10000) return { ok: false, reason: 'invalid' };
      try {
        var res = await callRankApi(api, 'submitScore', { board: 1, score: s });
        rankCache = {};
        return { ok: true, score: (res && res.score) || s };
      } catch (err) {
        return { ok: false, reason: rankDenied ? 'denied' : 'error', errCode: err && err.errCode };
      }
    });
    rankPending = next.catch(function () {});
    return next;
  }

  async function queryRankWithRetry(api, method, period) {
    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        return await callRankApi(api, method, { board: 1, period: period });
      } catch (err) {
        if (err && err.errCode === 2002 && attempt < 2) {
          await waitMs(500 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
  }

  async function fetchLeaderboard(period, forceRefresh) {
    var safePeriod = (period === 'day' || period === 'week' || period === 'month' || period === 'all') ? period : 'day';
    if (rankDenied) return { ok: false, reason: 'denied' };
    var api = await getMiniToolFor(9510, ['getRankList', 'getMyRank']);
    if (!api) return { ok: false, reason: 'unavailable' };

    await rankPending;
    var cached = rankCache[safePeriod];
    if (!forceRefresh && cached && cached.expires > Date.now()) {
      return cached.result;
    }
    try {
      var results = await Promise.all([
        queryRankWithRetry(api, 'getRankList', safePeriod),
        queryRankWithRetry(api, 'getMyRank', safePeriod)
      ]);
      var listRes = results[0];
      var myRes = results[1];
      var rows = (listRes && Array.isArray(listRes.data)) ? listRes.data : [];
      var out = { ok: true, rows: rows, mine: myRes || { status: 'NOT_PARTICIPATING' } };
      rankCache[safePeriod] = { result: out, expires: Date.now() + 45000 };
      return out;
    } catch (err) {
      return { ok: false, reason: rankDenied ? 'denied' : 'error', errCode: err && err.errCode };
    }
  }

  // 6. 跨设备云存储 (9.51+)
  async function syncRecordToCloud(record) {
    var api = await getMiniToolFor(9510, ['addCloudStorage', 'queryCloudStorage']);
    if (!api) return { ok: false, reason: 'unavailable' };
    try {
      var res = await withTimeout(api.addCloudStorage({
        collection: 'tap10_records',
        items: [{ content: record }]
      }), 5000);
      return { ok: true, data: res && res.data };
    } catch (err) {
      return { ok: false, reason: 'failed', error: (err && err.errMsg) || '' };
    }
  }

  async function loadCloudRecords() {
    var api = await getMiniToolFor(9510, ['queryCloudStorage']);
    if (!api) return { ok: false, reason: 'unavailable', items: [] };
    try {
      var res = await withTimeout(api.queryCloudStorage({ collection: 'tap10_records' }), 5000);
      return { ok: true, items: (res && Array.isArray(res.items)) ? res.items : [] };
    } catch (err) {
      return { ok: false, reason: 'failed', items: [] };
    }
  }

  // 7. 临时文件 + 保存相册 + 发笔记 + 评论区互动 + 分享
  async function canvasToTempFile(canvas) {
    var dataUrl = canvas.toDataURL('image/png');
    var api = await getMiniToolFor(null, ['writeTempFile']);
    if (!api) return { filePath: dataUrl, isTemp: false };
    try {
      var res = await withTimeout(api.writeTempFile({ data: dataUrl }), 5000);
      if (res && res.filePath) {
        return { filePath: res.filePath, isTemp: true };
      }
    } catch (_err) {
      // fall back to dataUrl
    }
    return { filePath: dataUrl, isTemp: false };
  }

  async function savePosterToAlbum(canvas) {
    var api = await getMiniToolFor(9420, ['saveImageToPhotosAlbum']);
    if (!api) return { ok: false, reason: 'unavailable' };
    try {
      var media = await canvasToTempFile(canvas);
      await withTimeout(api.saveImageToPhotosAlbum({ filePath: media.filePath }), 6000);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'failed', message: (err && err.errMsg) || '保存失败' };
    }
  }

  async function publishNote(canvas, title, content) {
    var api = await getMiniToolFor(9430, ['postNote']);
    if (!api) return { ok: false, reason: 'unavailable' };
    try {
      var media = await canvasToTempFile(canvas);
      await withTimeout(api.postNote({
        title: String(title || '10秒手速挑战').slice(0, 20),
        content: String(content || '').slice(0, 1000),
        pageType: 'photo_publish',
        mediaInfo: {
          image_resources: [{ url: media.filePath }]
        }
      }), 8000);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'failed', message: (err && err.errMsg) || '拉起发布页失败' };
    }
  }

  async function postToCommentArea(canvas, draftText, snapshotObj) {
    var api = await getMiniToolFor(9490, ['interactionOpenApi']);
    if (!api) return { ok: false, reason: 'unavailable' };
    try {
      var media = await canvasToTempFile(canvas);
      var snapJson = JSON.stringify(snapshotObj || {}).slice(0, 1800);
      var payload = {
        action: 'post_comment',
        content: String(draftText || '').slice(0, 200),
        miniToolSnapshotInfo: snapJson
      };
      if (media.isTemp) {
        payload.imagePath = media.filePath;
      }
      var res = await withTimeout(api.interactionOpenApi({
        payload: payload,
        saveToAlbum: true
      }), 6000);
      return { ok: true, result: res };
    } catch (err) {
      return { ok: false, reason: 'failed', message: (err && err.errMsg) || '拉起评论区失败' };
    }
  }

  async function shareCard(canvas) {
    var api = await getMiniToolFor(9530, ['share']);
    if (!api) return { ok: false, reason: 'unavailable' };
    try {
      if (canvas) {
        var media = await canvasToTempFile(canvas);
        await withTimeout(api.share({ type: 'image', image_resource: media.filePath }), 6000);
      } else {
        await withTimeout(api.share({ type: 'card' }), 6000);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'failed', errCode: err && err.errCode };
    }
  }

  root.XhsBridge = {
    isInXhsContainer: isInXhsContainer,
    getBuildVersion: getBuildVersion,
    applySafeTop: applySafeTop,
    loadLocalData: loadLocalData,
    saveLocalData: saveLocalData,
    vibrateLight: vibrateLight,
    vibrateBurst: vibrateBurst,
    setKeepScreenOn: setKeepScreenOn,
    submitRankScore: submitRankScore,
    fetchLeaderboard: fetchLeaderboard,
    syncRecordToCloud: syncRecordToCloud,
    loadCloudRecords: loadCloudRecords,
    savePosterToAlbum: savePosterToAlbum,
    publishNote: publishNote,
    postToCommentArea: postToCommentArea,
    shareCard: shareCard
  };
})(window);
