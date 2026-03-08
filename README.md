# Lancer

内网导航页 — 打开即用，零后端依赖。Chrome 新标签页扩展，替代默认新标签页为自定义导航 + 便签 + 时钟。

## 功能

- **导航分组**：分组管理书签，支持折叠、添加/编辑/删除
- **搜索**：按名称/URL/描述搜索导航，回车跳转搜索引擎（可配置 Google/Bing/百度）
- **便签**：侧栏待办式便签，支持完成/删除/清除已完成
- **时钟**：侧栏显示时间、日期、星期、周次
- **设置**：深色/浅色、网格背景、搜索引擎、数据导出/导入

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式（热更新）
npm run dev

# 构建生产包
npm run build
```

### 加载扩展

1. Chrome 地址栏输入 `chrome://extensions/`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择项目根目录（开发时）或构建后的 `dist/` 目录

## 注意事项

1. **图标**：需自行准备 `public/icons/icon16.png`、`icon48.png`、`icon128.png`，否则扩展使用默认图标。
2. **内网/离线**：若无法访问 Google Fonts，可在 `src/pages/newtab/style.css` 顶部改为本地字体或删除字体引用。
3. **上架 Web Store**：需单独提供隐私政策页（如 GitHub Pages），声明本扩展不收集用户数据。

## 技术栈

- TypeScript
- Vite + [@crxjs/vite-plugin](https://github.com/crxjs/chrome-extension-tools)
- Chrome Extension Manifest V3
- 数据存于 `chrome.storage.local`（开发时回退到 localStorage）
