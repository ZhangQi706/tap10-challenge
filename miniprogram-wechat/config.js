'use strict';

/**
 * 微信小程序运行配置（上架前按需修改）
 *
 * backendMode 说明：
 * - 'http' : 连接公网 Node.js 实时联机服务（支持 1v1 WebSocket 实时 PK + 排行榜 + 社区）
 *            正式版上架微信需在公众平台配置 request/socket 合法域名（已备案 HTTPS/WSS 域名）
 *            本地/体验版调试可先指向已部署的公网服务，或在开发者工具勾选“不校验合法域名”
 * - 'cloud': 连接微信云开发 CloudBase（cloudfunctions/tap10-api），无需自建服务器与域名备案，
 *            个人主体上架最省心！排行榜、社区、好友异步约战全走云函数，实时房间自动切换为约战挑战模式。
 *
 * auditSafeMode 说明：
 * - true : 个人主体过审安全模式——社区仅支持点选预设正能量快捷宣言，避免因自由 UGC 发帖被驳回。
 * - false: 企业主体完整社区模式——开放自由输入宣言，配合云函数 msgSecCheck 内容安全接口。
 */
module.exports = {
  backendMode: 'http', // 'http' | 'cloud'
  apiBaseUrl: 'https://tap10-challenge-vqhgjpdcwq-nw.a.run.app',
  wsUrl: 'wss://tap10-challenge-vqhgjpdcwq-nw.a.run.app/ws',
  cloudEnvId: '',                      // 使用 backendMode: 'cloud' 时填入你的微信云开发环境 ID
  auditSafeMode: true                  // 个人主体上架建议保持 true；企业主体可改为 false
};
