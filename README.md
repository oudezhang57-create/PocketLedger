# 随手记账

个人本地记账 PWA。当前已实现开发计划的**阶段 1：核心记账、分类与预算**。可新增、编辑、删除收支账单，管理分类和统一月预算；账单与设置保存在 IndexedDB。JSON 备份恢复、月份切换、搜索筛选及统计图表仍按后续阶段开发。产品需求见 [PRD.md](PRD.md)，阶段验收见 [DEVELOPMENT-PLAN.md](DEVELOPMENT-PLAN.md)。

## Windows 本地运行

需要 Node.js 20.19+ 或 22.12+。在项目目录运行：

```powershell
npm install
npm run dev
```

浏览器打开终端显示的本地地址，默认是 `http://localhost:5173/`。

## 构建与 PWA 预览

```powershell
npm run build
npm run preview
```

预览地址默认是 `http://localhost:4173/`。本机 `localhost` 可用于 PWA 基础检查；iPhone 安装和离线验收需要部署到稳定的 HTTPS 地址后实测。

## 目录

- `src/data/`：IndexedDB 结构、首次初始化、业务数据类型，以及人民币分和本地日期规则。
- `src/App.tsx`：五个主页面，以及账单、分类和预算交互。
- `src/styles.css`：移动端卡片布局与安全区域样式。
- `vite.config.ts`：Vite 与 PWA 配置。
- `public/`：主屏幕图标。

首次打开会写入 11 个固定 ID 的预设分类，以及默认人民币设置。页面不会生成模拟账单。正式账本应在 iPhone 添加到主屏幕后，从桌面图标打开并开始记录。浏览器清除网站数据可能删除本地账本；备份功能将在阶段 2 完成。
