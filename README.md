# 10秒打气球（Tap10）· 300下打爆挑战

一款**极简竖屏**的 10 秒给气球打气挑战游戏 / 实用小工具，专为手机单手握持人体工学设计：
- **每按一下气球变大一点，10 秒内够 300 下气球即刻爆裂**：实时显示气球膨胀百分比、气压进度条、临爆抖动预警与 `💥 BOOM!` 爆破碎片特效（H5 配合成爆破音效，微信/小红书触发长震动反馈）。
- **大拇指真实热区**：核心「打气」圆圈为 **88×88px（微信 `176rpx`，约 2.0cm 真实拇指指腹大小）**，默认落在手机下半区自然右手大拇指位，并支持一键切换 **左手 / 居中 / 右手**。
- **一套共享核心，四端可上架 / 可畅玩**：
  1. **`miniprogram-wechat/`**：微信小程序原生零构建代码（主包 `< 100 KB`，远低于 `2 MB` 限额），支持 **公网实时联机服务** 与 **微信云开发（免域名备案）** 双后端一键切换。
  2. **`cloudfunctions/tap10-api/`**：配套微信云开发云函数（含 `msgSecCheck` 内容安全检测、防作弊校验、排行榜、社区动态与好友异步约战）。
  3. **`minitool-xhs/` & `dist/tap10-xhs-minitool.zip`**：严格遵循小红书小工具（2026 年 12 月最新规范）的纯离线 H5 ZIP 包（约 `26 KB`，ES2017 / Chrome 61 兼容、零外网请求、零内联脚本），接入官方排行榜、云存储、发笔记、评论区约战、分享、相册保存、短/长震动与屏幕常亮。
  4. **`server/` & `web/`**：零外部依赖 Node.js 实时联机服务（HTTP REST + 原生 RFC 6455 WebSocket 1v1 同屏打气比拼）+ 同款手机竖屏 H5 网页版。

> **在线 H5 试玩 / 公网联机服务**：https://tap10-challenge-vqhgjpdcwq-nw.a.run.app

---

## 目录结构

```text
tap10-challenge/
├── shared/
│   └── game-core.js               # 三端共享核心（ES2017 兼容：段位、防作弊校验、挑战码编解码、影子节奏、Canvas 海报）
├── miniprogram-wechat/            # 【上架产物 1】微信小程序原生代码（直接导入微信开发者工具）
│   ├── project.config.json
│   ├── app.json / app.js / app.wxss
│   ├── config.js                  # 双后端开关（http / cloud）与个人过审合规开关（auditSafeMode）
│   ├── utils/                     # game-core.js / api.js / pk-ws.js
│   └── pages/
│       ├── index/                 # 主页面（挑战 / 比拼 / 排行 / 社区 + 结算弹层 + 微信转发约战）
│       └── about/                 # 玩法与隐私说明页
├── cloudfunctions/
│   └── tap10-api/                 # 微信云开发云函数（排行榜、社区、msgSecCheck、好友约战）
│       ├── index.js
│       ├── config.json
│       ├── package.json
│       └── database-schema.json   # 需创建的 3 个云数据库集合与索引说明
├── minitool-xhs/                  # 【上架产物 2】小红书小工具离线 H5 源码（ES2017 / Chrome 61）
│   ├── index.html
│   ├── style.css
│   ├── game-core.js
│   ├── xhs-sdk.js                 # 官方 window.xhs.miniTool 版本守卫封装（排行榜/云存储/发笔记/评论区/震动/常亮）
│   └── app.js
├── dist/
│   └── tap10-xhs-minitool.zip     # 已打包并通过合规校验的小红书小工具上传 ZIP（24 KB）
├── server/                        # 零依赖 Node.js 实时联机服务（REST + RFC 6455 WebSocket 1v1 PK）
│   ├── index.js
│   ├── store.js
│   ├── pk-manager.js
│   └── ws-lite.js
├── web/                           # 同款竖屏 H5 客户端（支持浏览器直接玩 + 实时双人 PK）
├── scripts/
│   ├── sync-shared.js             # 同步 shared/game-core.js 到各端
│   ├── build-xhs-zip.js           # 打包并回读校验 dist/tap10-xhs-minitool.zip
│   └── verify-all.js              # 微信 + 小红书双端合规静态审计
└── tests/
    ├── core.test.js
    └── server.test.js
```

---

## 一、微信小程序上架指南（`miniprogram-wechat/`）

### 方案 A：使用微信云开发上架（推荐国内个人主体，无需备案域名与服务器）
1. 打开 **微信开发者工具** → 导入项目，目录选择本仓库的 `miniprogram-wechat/`，填入你自己的小程序 **AppID**。
2. 在微信开发者工具顶部点击 **「云开发」** 开通免费/基础版云开发环境，记录环境 ID（如 `cloud1-xxxx`）。
3. 在云开发控制台 → **数据库** 中新建 3 个集合（详见 `cloudfunctions/tap10-api/database-schema.json`）：
   - `tap10_scores`
   - `tap10_posts`
   - `tap10_challenges`
4. 右键 `cloudfunctions/tap10-api` 目录 → 选择 **「上传并部署：云端安装依赖」**。
5. 修改 `miniprogram-wechat/config.js`：
   ```js
   module.exports = {
     backendMode: 'cloud',
     cloudEnvId: '你的云开发环境ID',
     auditSafeMode: true // 个人主体保持 true（预设宣言）；企业主体可改为 false 开放自由发帖
   };
   ```
6. 在微信开发者工具点击 **「上传」** → 前往 [微信公众平台](https://mp.weixin.qq.com/) 提交审核。类目建议选择 **「工具 > 效率」** 或 **「生活服务 / 娱乐测试」**（个人主体可用）。

### 方案 B：使用自建公网 Node.js 实时联机服务（支持 1v1 实时同屏 PK）
- `miniprogram-wechat/config.js` 默认已预填已部署的公网联机地址（`https://tap10-challenge-vqhgjpdcwq-nw.a.run.app`）。
- **开发者工具 / 体验版调试**：在开发者工具右上角「详情 → 本地设置」勾选「不校验合法域名」，或将该域名添加到体验版调试白名单即可立即测试 1v1 实时 WebSocket PK 与联网排行榜。
- **正式版上架微信**：微信正式版要求 `request合法域名` 与 `socket合法域名` 为**中国大陆已 ICP 备案的 HTTPS/WSS 域名**。如需正式版保留实时 WebSocket PK，可将 `server/` 部署到你已备案的云服务器/微信云托管，并替换 `config.js` 中的 `apiBaseUrl` 与 `wsUrl`。

---

## 二、小红书小工具上架指南（`dist/tap10-xhs-minitool.zip`）

小红书小工具运行在纯离线安全沙箱中（不能直接 `fetch`/连外部服务器），本包已严格按照小红书官方规范接入全部平台原生能力：
- **公开排行榜**：接入 `window.xhs.miniTool.submitScore` / `getRankList` / `getMyRank`（9.51+，支持日榜/周榜/月榜/总榜、45 秒分周期缓存与限流退避）。
- **社区与比拼闭环**：
  - **挑战码影子 PK**：每局自动生成紧凑防篡改挑战码（如 `T10-88-9999899899-XX`），支持一键通过 `interactionOpenApi` 带战绩图发到小红书评论区、或通过 `postNote` 发成图文笔记；薯友复制整段评论粘贴进小工具，即可与你的真实 10 秒每秒节奏同屏竞速！
  - **面对面双人 PK**：1P 与 2P 同机接力 10 秒对决并生成战绩海报。
  - **云端同步**：通过 `addCloudStorage` / `queryCloudStorage`（9.51+）实现同账号跨设备恢复成绩。
  - **手感与体验**：`getWindowInfo` 自动避让顶部胶囊、`vibrateShort` 轻震动反馈、`setKeepScreenOn` 防熄屏。

### 上传与发布步骤
1. 若修改过代码，在根目录运行 `npm run build` 重新生成并校验 `dist/tap10-xhs-minitool.zip`。
2. 登录 **小红书创作服务平台 → Builder Hub → 小工具**，上传 `dist/tap10-xhs-minitool.zip`（ZIP 根目录直接含 `index.html`，大小约 `24 KB`）。
3. **【重要 · 权限勾选（2026-12-22 权限新规）】**：
   - 务必在发布配置中勾选 **「用户头像昵称」**（排行榜 `submitScore` 必需，否则会被容器拦截）。
   - 如需使用保存相册能力，请按页面提示确认相册保存权限；本工具**不使用**摄像头、麦克风、定位或 AI 对话接口，无需勾选多余权限。
4. 在创服模拟器与 iOS / Android 真机扫码验证首屏、10 秒连点、排行榜与海报导出，确认无误后提交审核并挂载至笔记。

---

## 三、本地开发、打包与测试命令

环境要求：**Node.js >= 18**、**Python 3**（仅用于 `build:xhs` 打包 POSIX 路径 ZIP，全程零第三方 npm 依赖）。

```bash
# 同步共享核心 + 打包小红书 ZIP + 运行双端合规静态审计
npm run build

# 运行单元测试与 HTTP/WebSocket 1v1 PK 集成测试
npm test

# 本地启动联机服务端与 H5 预览（默认 http://127.0.0.1:8080）
npm start
```
