# 内网导航 - 浏览器扩展

将新标签页替换为内网服务导航，支持分组、搜索、编辑、主题切换。

## 安装方法

### Chrome / Edge / Brave

1. 打开浏览器，地址栏输入：
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`

2. 开启右上角 **「开发者模式」**

3. 点击 **「加载已解压的扩展程序」**

4. 选择本文件夹 `intranet-nav-extension/`

5. 新建标签页即可看到导航页 🎉

## 功能说明

| 功能 | 说明 |
|------|------|
| ✎ 编辑 | 进入编辑模式，可增删改服务/分组，拖拽排序 |
| ✓ 保存 | 保存并退出编辑模式 |
| ⚙ 设置 | 修改标题、背景图、卡片尺寸，导出/导入配置 |
| Ctrl+K | 快速聚焦搜索框 |
| 主题 | 暗色 / 浅色 / 复古纸张 |
| 拖拽 | 编辑模式下拖拽卡片到其他分组 |

## 数据存储

数据保存在浏览器 `chrome.storage.local`，卸载扩展前可通过设置页导出 JSON 备份。

## 目录结构

```
intranet-nav-extension/
├── manifest.json     # 扩展配置
├── newtab.html       # 新标签页 HTML
├── app.js            # 主逻辑
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
