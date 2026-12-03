# 随手记账

PocketLedger（随手记账）是面向 iPhone 的中文个人记账 PWA，在 Windows 上开发和测试。当前包含核心记账、分类与预算、本月统计图表、JSON 备份恢复和记账成就。月份切换、搜索筛选及多月趋势尚未实现。产品需求见 [PRD.md](PRD.md)，阶段验收见 [DEVELOPMENT-PLAN.md](DEVELOPMENT-PLAN.md)。

## 功能

- 收入和支出记账：日期、金额、分类、备注，支持编辑和删除。
- 预设与自定义分类：收入、支出分类可新增、改名和归档，历史账单不会因分类归档而丢失。
- 月度预算：设置统一月度预算，自动计算当月支出、剩余预算、使用比例并提示超预算。
- 首页与统计：查看本月收支、余额、预算和分类占比。
- 本地数据：账单和设置保存在浏览器 IndexedDB，不依赖账号或云端同步。
- JSON 备份恢复：导出账单、分类、预算和设置；导入前校验并预览，支持合并或覆盖，失败时保留原数据。
- 记账成就：根据真实账单和预算计算累计记账、连续记录及理性消费进度。
- PWA：支持在 iPhone Safari 中添加到主屏幕，并缓存已访问的应用资源以便离线打开。

## 技术栈

- React 19 + TypeScript 7
- Vite 8
- `vite-plugin-pwa` + Workbox Service Worker
- IndexedDB（账本唯一数据存储）
- Node.js 24.x（本地开发和测试环境）

项目是静态前端，不包含后端、登录、账号体系、云端同步、分析脚本或第三方追踪。

## Windows 本地运行

建议使用 Node.js 24.x（本地测试使用 24.18.0）。在项目目录运行：

```powershell
npm ci
npm run dev
```

浏览器打开终端显示的本地地址，默认是 `http://localhost:5173/`。

运行备份恢复和记账成就自动测试：

```powershell
npm test
```

## 构建与 PWA 预览

```powershell
npm run build
npm run preview
```

预览地址默认是 `http://localhost:4173/`。本机 `localhost` 可用于 PWA 基础检查；iPhone 安装和离线验收需要部署到稳定的 HTTPS 地址后实测。

## iPhone 安装与离线使用

1. 将生产构建部署到固定的 HTTPS 地址。iPhone 的 `localhost` 指向手机本身，不能使用 Windows 本地预览地址安装正式应用。
2. 在 iPhone Safari 打开部署地址，等待首页完整加载；使用“分享 → 添加到主屏幕”，若系统显示“打开为 Web App”，保持开启，然后点击“添加”。
3. 从主屏幕上的「随手记账」图标打开应用，再开始建立正式账本。首次在线加载并完成静态资源缓存后，已访问过的应用可离线打开；账单保存在该应用的 IndexedDB 中。
4. Safari 标签页与主屏幕应用的本地数据可能分开。若此前已在 Safari 记账，先在 Safari 导出 JSON，再从主屏幕应用的「我的 → 备份与恢复」导入。定期手动备份，尤其是在更换设备、删除应用或更换部署域名前。

## Cloudflare Pages 部署

推荐使用 Git 仓库持续部署：

1. 将项目源代码推送到自己控制的 GitHub 仓库。`node_modules/`、`dist/` 和个人备份文件由 `.gitignore` 排除；推送前检查仓库中没有真实账单或密钥。
2. 登录 Cloudflare 控制台，进入 **Workers & Pages → Create application → Pages → Connect to Git**，授权并选择该仓库。
3. 构建设置选择 **Vite**（或手动设置），构建命令填写 `npm run build`，输出目录填写 `dist`，根目录保持项目根目录。构建环境使用 Node.js 24.x；如果平台默认版本不同，在 Pages 环境变量中设置 `NODE_VERSION=24.18.0`。
4. 发布成功后使用 Cloudflare 分配的固定 `*.pages.dev` HTTPS 地址在 iPhone Safari 测试安装、离线打开、账单持久化，以及 JSON 导入导出。后续提交推送到所连接的分支会触发新构建。

暂时不使用 GitHub 时，也可在 Pages 中选择 **Direct Upload**，先执行 `npm run build`，再上传 `dist/` 的内容。此方式更新版本需再次手动上传；选择创建方式前先确定维护方式。当前项目只有本地 Git 仓库，没有连接远程仓库，也尚未部署到 Cloudflare。

部署 URL 的域名或协议变化会使旧地址的本地账本无法从新地址直接读取。迁移前从旧地址导出 JSON，在新地址恢复；不要通过清除浏览器数据来处理应用更新。

## 目录

- `src/data/`：IndexedDB 结构、首次初始化、业务数据类型，以及人民币分和本地日期规则。
- `src/App.tsx`：五个主页面，以及账单、分类和预算交互。
- `src/BackupPage.tsx`：备份导出、文件选择、预览及恢复交互。
- `tests/`：备份校验、合并、覆盖与事务回滚测试。
- `src/styles.css`：移动端卡片布局与安全区域样式。
- `vite.config.ts`：Vite 与 PWA 配置。
- `public/`：主屏幕图标；`scripts/generate-icons.ps1` 可在 Windows 上重新生成三个尺寸的 PNG。

首次打开会写入 11 个固定 ID 的预设分类，以及默认人民币设置。页面不会生成模拟账单。正式账本应在 iPhone 添加到主屏幕后，从桌面图标打开并开始记录。浏览器清除网站数据可能删除本地账本；请定期手动导出 JSON 并确认文件已保存。iPhone Safari 与主屏幕 PWA 的文件保存、选择和恢复仍需实机验收。

## 许可证

项目尚未选择许可证，当前不包含 `LICENSE` 文件。
