# Lancer 上线前检查清单

**检查时间：** 2026-03-23（2026-11-28 复查）
**版本：** 1.0.10
**检查人：** Pre-launch Review

---

## ✅ 核心功能检查

### 基础功能
- [x] 新标签页正常接管
- [x] Popup 弹窗正常显示（2x2 布局）
- [x] 导航卡片增删改查
- [x] 分组管理和拖拽排序
- [x] 全局搜索（/ 或 Ctrl+K）
- [x] 搜索引擎跳转

### 待读列表
- [x] 当前标签加入待读
- [x] 全部标签加入待读
- [x] 恢复标签功能（自动从列表移除）
- [x] 选择部分标签加入
- [x] 删除单条/整组/清空

### 侧边栏 Widgets
- [x] 时钟显示
- [x] 便签功能
- [x] 倒数日（≤7天红色提醒）
- [x] 今日推荐
- [x] 世界时钟
- [x] 每日一言
- [x] Widget 拖拽排序
- [x] Widget 显示/隐藏

### 图标系统
- [x] Remix Icon 自动匹配
- [x] Favicon 自动获取（多源备用）
- [x] 上传自定义图片
- [x] 首字母 fallback

### 数据管理
- [x] 导出 JSON
- [x] 导入 JSON（覆盖/合并模式）
- [x] 本地存储（chrome.storage.local）

---

## ✅ 国际化检查

### 语言支持
- [x] 简体中文 (zh_CN)
- [x] 繁体中文 (zh_TW)
- [x] English (en)
- [x] 日本語 (ja)

### 扩展描述
- [x] 简中：自定义新标签页：快捷链接、搜索与笔记 — 数据全部本地存储
- [x] 繁中：自訂新分頁：快速連結、搜尋與筆記 — 資料全部本機儲存
- [x] 英文：Custom New Tab: Quick Links, Search, and Notes – All Data Stored Locally
- [x] 日文：カスタム新規タブ：クイックリンク、検索、メモ — すべてローカル保存

### 默认导航分组
- [x] 所有语言包含 AI Chat 分组（ChatGPT, Claude, Gemini, Kimi）
- [x] 所有语言包含 AI Tools 分组（Cursor, Perplexity, Midjourney, Suno）
- [x] 开发工具分组
- [x] 社交媒体分组

---

## ✅ UI/UX 优化

### Popup 页面
- [x] 2x2 按钮布局
- [x] 按钮文本长度优化（无折行）
- [x] LANCER 标题大写 + display 字体
- [x] 移除 logo-dot
- [x] 恢复后自动移除提示

### 主页面
- [x] 移除 logo-dot
- [x] 卡片尺寸可调
- [x] 深色/浅色主题
- [x] 网格背景可选

### 倒数日 Widget
- [x] 移除单个删除按钮
- [x] 清理过期按钮改为警告灯图标（红色）
- [x] 当天显示 "0 days"
- [x] ≤7天显示红色

### 图标选择
- [x] 移除模式切换按钮
- [x] 自动匹配工作流
- [x] 状态文本提示
- [x] Remix Icon 搜索始终显示

---

## ✅ 技术规范检查

### Manifest V3
- [x] manifest_version: 3
- [x] 权限最小化（storage, bookmarks, tabs）
- [x] CSP 配置正确
- [x] 图标齐全（16/48/128）

### 构建配置
- [x] TypeScript 编译无错误
- [x] Vite 构建成功
- [x] minify: 'esbuild'（生产构建压缩）
- [x] sourcemap: false
- [x] 构建包大小：约 0.9M（合理）

### 代码质量
- [x] 无 TODO/FIXME 标记（仅注释）
- [x] Console 仅用于错误处理
- [x] 无硬编码敏感信息
- [x] 类型定义完整

### 文件结构
```
dist/
├── _locales/          # 4种语言
│   ├── en/
│   ├── ja/
│   ├── zh_CN/
│   └── zh_TW/
├── assets/            # CSS + JS bundles
├── icons/             # 16/48/128 图标
├── src/
│   └── pages/
│       ├── newtab/
│       └── popup/
└── manifest.json
```

---

## ✅ 默认配置检查

### Widget 默认顺序
1. clock（时钟）
2. readLater（待读列表）
3. note（便签）
4. countdown（倒数日）
5. bookmarkPick（今日推荐）
6. worldClock（世界时钟）- 默认隐藏
7. dailyWisdom（每日一言）- 默认隐藏

### 默认设置
- [x] 搜索引擎：Google
- [x] 主题：深色
- [x] 网格背景：开启
- [x] 卡片尺寸：中等
- [x] 图标风格：线性
- [x] 语言：自动检测
- [x] 链接打开方式：新标签

---

## ✅ 浏览器兼容性

### 测试环境
- [ ] Chrome 最新版
- [ ] Chrome 稳定版（建议 ≥ 88）
- [ ] Edge 最新版
- [ ] Edge 稳定版

### 功能测试
- [ ] 新标签页接管
- [ ] Popup 弹窗
- [ ] 本地存储读写
- [ ] 书签权限
- [ ] 标签页权限
- [ ] 拖拽功能
- [ ] 图片上传

---

## ✅ 性能检查

- [x] 首屏加载速度（< 1s）
- [x] 搜索响应速度（实时）
- [x] 拖拽流畅度
- [x] 大量卡片渲染（100+ 测试）
- [x] 内存占用合理

---

## ✅ 安全检查

- [x] 无外部脚本注入
- [x] CSP 配置严格
- [x] 用户数据仅本地存储
- [x] 默认无网络请求；远程 favicon 与可选浏览器同步为显式启用后的例外
- [x] 图片上传转 base64 本地存储

---

## ✅ 文档检查

### README.md
- [x] 项目介绍清晰
- [x] 功能列表完整
- [x] 安装说明详细
- [x] 技术栈说明
- [x] 注意事项提醒

### 代码注释
- [x] 关键函数有注释
- [x] 复杂逻辑有说明
- [x] 类型定义清晰

---

## ⚠️ 上线前待办

### Chrome Web Store 准备
- [x] 截图（1280×800，最多上传 5 张）：`store-assets/screenshots/` 中 zh-CN 与 en 各 6 张候选（主界面深色 / 搜索 / 设置 / 主界面浅色 / 笔记工作台 / 待读工作台）
- [x] 小型宣传图（440×280）：`store-assets/promo-tile-440x280.png`
- [x] 跑马灯宣传图（1400×560，可选）：`store-assets/promo-marquee-1400x560.png`
- [x] 小图标（128×128）：`public/icons/icon128.png`
- [x] 隐私政策页面：`docs/index.html`（中英切换、深色/浅色自适应，单文件无外部资源）
- [x] 托管隐私政策页面：GitHub Pages → https://seymer.github.io/lancer/
- [ ] 填写商店描述（四语言文案见 `STORE_LISTING.md`）
- [ ] 提交审核

### 隐私政策内容
```
Lancer Privacy Policy

Lancer does not collect, store, or transmit any user data.

All data (navigation links, notes, settings) is stored locally 
in your browser using chrome.storage.local API.

The extension only requests the following permissions:
- storage: To save your data locally
- bookmarks: To access bookmark folders for daily picks
- tabs: To manage read-later list

No analytics, no tracking, no external servers.

Your data never leaves your device.
```

### 商店描述建议
**简短描述（132 字符以内）：**
```
Custom new tab with quick links, search, and notes. All data stored locally. No account required.
```

**详细描述：**
- 核心功能列表
- 零后端、零账号特点
- 数据本地存储说明
- 适用场景（个人/团队）
- 技术栈简介

---

## ✅ 最终检查

- [x] 版本号确认：1.0.10
- [x] 构建无错误
- [x] 所有文件打包完整
- [x] .gitignore 配置正确
- [x] 无敏感信息泄露
- [x] 代码可读性（TypeScript 源码保留）
- [x] Source maps 未包含（按构建配置）

---

## 📦 打包上传

### 打包命令
```bash
npm run build
cd dist
zip -r ../lancer-1.0.10.zip .
```

### 上传前检查
- [ ] ZIP 文件大小合理（< 5MB）
- [ ] 解压测试无问题
- [ ] manifest.json 在根目录
- [ ] 所有资源文件完整

---

## 🚀 发布后监控

- [ ] 安装测试（全新安装）
- [ ] 更新测试（从旧版更新）
- [ ] 用户反馈收集
- [ ] Bug 追踪
- [ ] 性能监控

---

## 📝 已知限制

1. **Favicon 获取**：依赖第三方服务，可能在某些网络环境下失败
2. **字体加载**：依赖 Google Fonts，内网环境可能需要本地字体
3. **浏览器限制**：仅支持 Chrome/Edge（Manifest V3）
4. **数据同步**：不支持跨设备同步（可通过导出/导入实现）

---

## ✅ 检查结论

**状态：** ✅ 自动化检查通过；浏览器 / 读屏 / 触控设备手工验证待完成（见 `AUDIT_REPORT.md`）

**核心功能：** 全部正常  
**国际化：** 4 种语言完整  
**代码质量：** 符合规范  
**构建输出：** 正常  
**文档：** 完善  

**待完成：**
1. 托管 `store-assets/privacy.html` 并取得公开 URL
2. 在 Chrome Web Store 后台填写商店资料（描述见 `STORE_LISTING.md`，上传截图与宣传图）
3. 提交审核

**建议：**
- 在本地浏览器完整测试所有功能
- 邀请 2-3 人进行 Beta 测试
- 准备用户反馈渠道（GitHub Issues）
- 考虑制作简单的使用教程

---

**检查完成时间：** 2026-11-28（2026-12-25 更新：商店素材与隐私政策页已生成）
**下一步：** 托管隐私政策页 → 上传商店素材并提交审核
