# Lancer 上线前检查报告

**检查日期**：2025-03  
**范围**：构建、清单、权限、i18n、安全、文档、体验、一致性

---

## 一、必须在上线前完成

### 1. 隐私政策日期占位符

- **位置**：`docs/PRIVACY_POLICY.md` 第 3 行  
- **问题**：`**Last updated:** [Add date, e.g. March 2025]` 仍为占位符  
- **建议**：改为实际发布日期，例如 `March 2025`，上线前必须替换。

### 2. 隐私政策托管 URL

- **问题**：Chrome Web Store 要求隐私政策为可公开访问的 URL  
- **建议**：将 `docs/PRIVACY_POLICY.md` 内容发布到 GitHub Pages 或其它稳定 URL，在商店 listing 中填写该链接。

### 3. 商店素材

- **截图**：需至少 1 张，建议 1280×800 或 640×400（新标签页、侧栏、设置面板等）  
- **可选**：Small promo 440×280、Marquee 1400×560  
- **清单**：见 `docs/launch-checklist-en.md`。

---

## 二、已修复

### 搜索空状态 XSS

- **位置**：`src/pages/newtab/main.ts`，`renderSearchResults` 中“无结果”提示  
- **问题**：用户输入 `q` 直接插入 `innerHTML`，未转义，存在 XSS 风险  
- **修复**：已改为 `t('searchEmpty', { query: escHtml(q) })`。

---

## 三、建议改进（非阻塞）

### 1. Popup 仅中文

- **位置**：`src/pages/popup/index.html`、`popup.ts`  
- **现状**：标题「待读列表」、按钮「当前加入」「全部加入」为硬编码中文  
- **影响**：使用英文/日文界面的用户打开 popup 会看到中文  
- **建议**：后续可为 popup 增加 i18n（根据 newtab 的 language 设置或 browser.i18n），或至少改为英文以统一对外形象。

### 2. loadData 中 getDefaultData 的 locale

- **位置**：`src/store/storage.ts`，`loadData()` 有已存数据时  
- **现状**：`return { ...getDefaultData('zh-CN'), ...parsed, settings }`，用 zh-CN 仅作默认结构  
- **说明**：逻辑正确（最终用 `parsed.groups`），但可读性上可改为 `getDefaultData(parsed.settings?.language ?? 'zh-CN')` 或保留现状并加注释，避免误读。

### 3. 错误处理与降级

- **init().catch(console.error)**：未捕获时仅打日志，用户无感知  
- **建议**：可在 newtab 挂载一个“加载失败，请刷新”的占位 UI（可选，非必须）。

### 4. 新标签页 index.html 初始占位文案

- **位置**：`src/pages/newtab/index.html`  
- **现状**：Search placeholder、New group、Settings 等为英文静态文案，由 `main.ts` 的 `updateUILocale()` 在加载后覆盖  
- **说明**：首帧可能短暂显示英文，再切为当前语言，可接受；若需首帧即正确语言，可考虑服务端/构建时按 locale 注入或保留现状。

---

## 四、构建与清单

| 检查项 | 状态 |
|--------|------|
| `npm run build` | ✅ 通过（tsc + vite build） |
| `dist/` 产出 | ✅ manifest、newtab、popup、assets、icons 正常 |
| manifest.json | ✅ MV3，name/version/description 正确 |
| chrome_url_overrides.newtab | ✅ `src/pages/newtab/index.html`（CRXJS 构建后路径在 dist 内正确） |
| permissions | ✅ storage, bookmarks, tabs |
| host_permissions | ✅ icon.horse, Google favicon 相关 |
| CSP | ✅ extension_pages 已配置 script/img/style/font 等 |
| icons | ✅ 16/48/128 引用 public/icons |

---

## 五、权限与文档一致性

| 权限/Host | 用途 | 文档 |
|-----------|------|------|
| storage | 链接组、设置、便签、待读、快捷链接 | ✅ 与 PRIVACY_POLICY、permission-justifications 一致 |
| bookmarks | 今日推荐书签 widget 只读 | ✅ 一致 |
| tabs | 待读：读当前/全部标签标题与 URL | ✅ 一致 |
| icon.horse / Google s2/www | 卡片 favicon | ✅ CSP 与 PRIVACY 中已说明 |

`docs/permission-justifications-en.md` 与 `docs/PRIVACY_POLICY.md` 描述与代码行为一致，可直接用于商店提交。

---

## 六、i18n

| 检查项 | 状态 |
|--------|------|
| 四语言 | ✅ zh-CN、zh-TW、en、ja 均有完整 messages |
| 设置/弹窗/Toast/空状态 | ✅ 使用 t()，无硬编码用户可见文案（除 popup） |
| 新标签页初始 HTML | 占位英文，由 JS 更新为当前语言，可接受 |
| 缺失 key 时回退 | ✅ `messages['zh-CN'][key] ?? key` |

---

## 七、安全

| 检查项 | 状态 |
|--------|------|
| 用户内容入 HTML | ✅ 卡片名/描述/URL、分组名、便签、待读标题/URL、每日一句、书签标题等均经 escHtml 或 escapeHtml |
| 链接 href | ✅ 使用 sanitizeHref（仅 http(s)/相对路径/#） |
| 搜索无结果文案 | ✅ 已改为 escHtml(q) |
| 无 eval / 非安全 innerHTML | ✅ 未发现 |

---

## 八、数据与逻辑

| 检查项 | 状态 |
|--------|------|
| 首次安装 | ✅ 无数据时 `loadData()` 返回 `getDefaultData(detectBrowserLocale())` |
| 切语言 | ✅ 不覆盖 groups；仅更新设置与 UI（方案 F） |
| 从预设恢复 | ✅ 设置页入口，预览 + 确认后覆盖，仅用户主动触发 |
| 导入/导出 | ✅ 覆盖与合并逻辑、失败提示、toast 正常 |
| 存储回退 | ✅ 无 chrome.storage 时使用 localStorage（开发/兼容） |

---

## 九、清单与上架步骤

- **清单**：按 `docs/launch-checklist-en.md` 逐项打勾（构建、测试 dist、素材、隐私政策 URL）  
- **商店文案**：Short/Detailed description、Category、Single purpose 见 `docs/web-store-listing-en.md`  
- **包体**：上传 **ZIP 的 `dist/` 目录内容**（不是 dist 文件夹本身），以当前 Chrome 后台说明为准。

---

## 十、总结

| 优先级 | 项 | 建议 |
|--------|----|------|
| P0 | 隐私政策日期 | 上线前改为实际日期 |
| P0 | 隐私政策 URL | 上线前提供可访问 URL 并填到商店 |
| P0 | 商店截图与素材 | 至少 1 张合规截图 |
| P1 | 搜索空状态 XSS | ✅ 已修复 |
| P2 | Popup 多语言/统一语言 | 可选，建议后续或先统一英文 |
| P2 | loadData 注释/可读性 | 可选 |
| P2 | 新标签加载失败 UI | 可选 |

完成上述 P0 项并再次在 `chrome://extensions` 加载 `dist/` 做一次人工回归后，即可按清单提交商店。
