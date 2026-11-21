# Lancer 界面质量审计报告

审计日期:2026-11-21 · 范围:newtab / sidepanel / popup 界面 + 全局样式
基准:`.impeccable.md` 设计上下文(简洁、可靠、零负担;双主题长期支持;无正式 WCAG 要求)

> 本报告只记录问题,不修改代码。修复请用对应命令(见每条建议)。

---

## Anti-Patterns Verdict(是否像 AI 生成)

**结论:Pass — 不像 AI 生成。** 逐项核对 frontend-design 的 DON'T 清单:

- 无 gradient 文字、无 hero metric 模板、无 AI 配色(青紫渐变/霓虹)。
- 玻璃态仅用于 3 个 modal 遮罩(`backdrop-filter: blur(4px)`),是有目的的层分离,非滥用。
- 无嵌套卡片、无大圆角轰炸(大圆角仅 2 处)。
- 字体、图标体系统一(Remix Icon + JetBrains Mono/Syne/Noto),符合设计上下文约定。

设计方向克制、一致,与"高效、安静、专业"的定位吻合。**无需 /bolder /quieter /colorize 之类重塑。**

---

## Executive Summary

- **共发现 11 项问题**:High 3 / Medium 5 / Low 3。
- **无 Critical 阻断项**;核心功能正常,构建通过。
- 最值得关注的 3 项:
  1. **浅色主题 accent / green 作为文字色对比度仅 ~3.2:1**(55 处使用),低于 WCAG AA 4.5:1。
  2. **浅色主题 text3 4.28–4.43:1**,略低于阈值。
  3. **`getQuotes()` 对 JSON.parse 结果无结构校验**,畸形 localStorage 数据会打挂名言组件。
- **质量评分(主观)**:8/10。深色主题刚刚修过对比度,很干净;浅色主题和历史遗留解析是主要短板。
- 设计上下文明确"暂不做正式无障碍",因此对比度问题标 High 但属"质量改进"而非上线阻断。

---

## Detailed Findings

### High Severity

#### H1. 浅色主题 accent / green 文字对比度不足
- **位置**:`style.css` 浅色 token `--accent:#3b82f6`(3.25–3.68:1)、`--green:#16a34a`(2.92–3.30:1);被 55 处 `color: var(--accent)` 引用,如 `.workspace-item.active`(line 346)、`.nav-card-add-placeholder:hover`(1213)。
- **影响**:浅色主题下,激活态标签、链接、图标文字发虚、难读;违反 WCAG 1.4.3(AA)。
- **标准**:WCAG AA 4.5:1(普通文字)。
- **建议**:把浅色 `--accent` 调深到约 `#2563eb`(对 #fff 约 5:1),`--green` 调到约 `#15803d`(约 4.8:1)。纯图标/边框可放宽到 3:1。
- **Suggested command**:`/normalize` 或 `/harden`

#### H2. 浅色主题 text3 对比度略低
- **位置**:`style.css:54` 浅色 `--text3:#6b7280`,对 bg 4.43:1、对 bg3 4.28:1。
- **影响**:placeholder、次要说明文字(10–11px)达不到 AA;深色主题对应值已修至 4.5:1+,浅色未同步。
- **标准**:WCAG AA 4.5:1。
- **建议**:浅色 `--text3` 调到约 `#5f6672`(对 bg3 约 5:1)。
- **Suggested command**:`/normalize`

#### H3. getQuotes() 缺少结构校验
- **位置**:`src/data/dailyWisdom.ts:68-75`,`JSON.parse(raw)` 直接返回,只 try/catch 语法错误。
- **影响**:若 localStorage 里 `lancer_quotes` 是 `null`/对象/结构错误,QuotesModal 里 `quotes.filter(...)` 会抛 TypeError,组件崩溃。虽然不是常见路径,但属于健壮性缺口。
- **建议**:解析后校验 `Array.isArray` 且逐项含 `text` 等字段,失败回退默认。
- **Suggested command**:`/harden`

### Medium Severity

#### M1. CountdownWidget 跨天刷新延迟最多 1 小时
- **位置**:`CountdownWidget.ts:33`,`setInterval(tick, 60min)`;天数计算基于日期。
- **影响**:跨过午夜后,"今天/已过期"状态最多晚 1 小时才更新。
- **建议**:按到下一个本地零点的剩余毫秒调度 `setTimeout`,再接 24h 周期。
- **Suggested command**:`/optimize`

#### M2. ClockWidget 每秒 8 次查询+写入,其中多数每天才变
- **位置**:`ClockWidget.ts:25,63-98`。日期/星期/周数/年度进度每天变一次,却每秒重查重写;隐藏时定时器仍跑。
- **影响**:1Hz 的无效 DOM 操作,长时间开启的新标签页有持续开销。
- **建议**:缓存节点引用;拆分"每秒"(时钟/秒)与"每分/每天"更新;不可见时暂停定时器。
- **Suggested command**:`/optimize`

#### M3. WorldClockWidget 每城市每 60s 新建 2 个 Intl.DateTimeFormat
- **位置**:`WorldClockWidget.ts:155,162,142-144`。formatter 构造成本高;另有构造与 mount 各调一次 `tick()` 的重复初始渲染。
- **影响**:城市多时每分钟有可观的 formatter 构造与 DOM 查询开销。
- **建议**:按 timezone 缓存 formatter;缓存 DOM 引用;去掉重复初始 tick。
- **Suggested command**:`/optimize`

#### M4. favicon 图片无懒加载、无结果缓存
- **位置**:`icon.ts:467-475,501-511`、`NavCard.ts:120`,外部 favicon `<img>` 无 `loading="lazy"`;配合全量 `renderGroups()` 反复重建。
- **影响**:大量卡片时重复创建/解码 favicon;HTTP 缓存缓解网络但 DOM/解码开销仍在。
- **建议**:加 `loading="lazy"`;对 (domain, source)→URL 做内存缓存;长期改为 diff 更新而非整组重建。
- **Suggested command**:`/optimize`

#### M5. renderGroups() 全量重建 + 区域 Sortable 曾泄漏(已修泄漏,重建仍在)
- **位置**:`main.ts:681` 每次 `area.innerHTML=''` 重建全部 group/card。区域 Sortable 实例已改为保存并 destroy(修复完成),但全量重建本身仍在。
- **影响**:搜索防抖、切工作区、改设置都会触发全量 DOM 重建;列表大时有卡顿。
- **建议**:按 group diff 更新 DOM,只增删变化的分组。
- **Suggested command**:`/optimize`

### Low Severity

#### L1. 若干触摸目标偏小
- **位置**:`.group-drag-handle`/`.group-collapse-btn` 18×18px(line 1254/1271),countdown 删除徽标 18×18px(4839)。
- **影响**:触控设备上难点;但这些是桌面 newtab 扩展的次要操作,优先级低。
- **建议**:扩大命中区(可用伪元素 padding),保持视觉尺寸。
- **Suggested command**:`/adapt`

#### L2. 硬编码颜色(浅色倒数日卡片/删除徽标)
- **位置**:`style.css:4816` `.countdown-item{background:#fff}`、4842 `#e53e3e`、621/649-650 角标 ash 色。
- **影响**:是"light 默认 + dark 覆盖"(4864)的有意模式,功能正确;但 `#e53e3e` 与 token `--red` 不一致,长期维护易漂移。
- **建议**:改用设计 token 或 semantic alias;ash 动画的中间色可接受。
- **Suggested command**:`/normalize`

#### L3. 备份版本号与应用版本号并存,易混淆
- **位置**:`data-io.ts` `BackupV2.version=2`(备份格式)与 `appData.version`(应用版本,如 1.0.8)。
- **影响**:纯内部,暂无用户可见问题;未来扩展备份格式时需留意两套 version。
- **建议**:注释明确两者区别(已有 `BackupV2` 注释),或重命名字段。
- **Suggested command**:`/clarify`(文档层面)

---

## Patterns & Systemic Issues

1. **双主题不对称**:深色主题对比度在上一轮已系统修复(全部 ≥4.5:1),浅色主题仍停留在旧值(accent/green/text3 偏低)。建议把浅色 token 也过一遍对比度,形成对称。
2. **定时器缺乏统一策略**:Clock/WorldClock/Countdown 各自用 setInterval,频率、缓存、可见性处理各不相同,存在重复 DOM 查询与无效写入。适合抽一个"按节奏更新"的工具。
3. **JSON.parse 后类型断言泛滥**:`storage.ts` 的同步记录上一轮已加 schema 校验,但 `dailyWisdom`、`loadNotes`、`getQuickLinks`、`loadWorkspaceData` 等本地加载器仍是裸断言。建议统一 schema 校验工具。
4. **widget 挂载逻辑在 newtab/sidepanel 重复**(~180 行,已出现功能分叉)。属架构性重复,非界面层,可在功能迭代时顺手抽取。

## Positive Findings

- **深色主题对比度优秀**:text/text2/text3/accent/green/red 在 bg/bg2/bg3 上全部 ≥4.5:1(上一轮修复成果)。
- **全局 `:focus-visible` 兜底**已覆盖所有交互元素;ConfirmModal 已有关注点管理(焦点归位、Escape、ARIA)。
- **i18n 四语言 key 完全一致**(各 415 key),无遗漏翻译;无硬编码英文 aria-label(工作区 aria-label 已走 t())。
- **设计 token 体系完整**,组件前缀规范(`.nav-card-*`/`.widget-*`/`.settings-*`),新代码沿用良好。
- **reducd-motion 全局降级**存在,所有动画自动适配。
- **AI slop 反模式基本为零**,界面克制、有专业感。

---

## Recommendations by Priority

1. **Immediate(本轮)**:H1/H2 浅色主题对比度——两组 token 调整,零风险,收益高。H3 `getQuotes` 结构校验,几行代码防崩溃。
2. **Short-term(下轮)**:M1 倒数日跨天调度、M2/M3 定时器与 formatter 缓存——纯性能,不影响外观。
3. **Medium-term**:M4/M5 全量重建与 favicon 优化(改动较大,需谨慎);L2 token 统一。
4. **Long-term**:模式层面的"统一 schema 校验"和"共享 SidebarController"重构;触摸目标(L1)在需要适配移动端时一并处理。

## Suggested Commands for Fixes

- `/normalize` — H1/H2 浅色 token 对比度对齐、L2 硬编码色归位(3 项)
- `/harden` — H3 JSON 结构校验、模式 3 的统一 schema 校验(2 项)
- `/optimize` — M1/M2/M3/M4/M5 性能与定时器优化(5 项)
- `/adapt` — L1 触摸目标(移动端适配时,1 项)
- `/polish` — 整体细节收尾(可选)
