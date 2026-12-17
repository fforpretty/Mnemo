# OPALUS — Release Notes

## v0.4.0 Early Access (Windows x64)

**Installer:** `OPALUS_0.4.0_x64-setup.exe`  
**Compared to:** v0.3.5

### Highlights

- **Settings** — Sectioned layout (General, Editor, Workspace, AI & Agent, Data, About): autosave delay presets (1s / 2s / 5s / 10s), chapter body size and line spacing, Find match-case default, Writing/Knowledge pane defaults with **Reset layout**, Agent rail expand-by-default, and Data paths with **Open data folder**.
- **Agent transcript** — WRITE/DANGER changes show as durable **Operation** bubbles (awaiting confirm → accepted / cancelled / done / failed), not one-off flashes.
- **Restore to here** — Rewinds the chat and undoes later Agent content writes, with clearer notices when some changes conflict (e.g. target deleted) or only the chat is restored.
- **Agent → workspace refresh** — Writing outline and Knowledge stay in sync after Agent writes (including when the outline pane was collapsed).
- **Knowledge relationships** — Bidirectional entry links collapse into a single **Mutual** row; counterpart entry names are clickable; types like Mentions / Related are localized.
- **Relationship graph** — Reloads after relationship edits without a full flicker while the panel stays open.
- **Writing Import** — Multi-select `.txt` / `.md` / `.docx` / `.pdf` into one volume (selection order preserved), combined chapter preview, and partial-parse feedback when some files fail.

### Install

1. Download **`OPALUS_0.4.0_x64-setup.exe`** from this Release.
2. Run the installer. Unsigned build: if SmartScreen appears, use **More info → Run anyway** only if you trust this official Release.
3. WebView2 is required; first install may need network if WebView2 is missing.

### Notes

- Still Early Access: no code signing, no auto-updater, no cloud sync.
- Editor/workspace preference presets live in local storage and are **not** included in database backup/restore.
- Full behavior: [`USER_GUIDE.md`](./USER_GUIDE.md) · gaps: [`LIMITATIONS.md`](./LIMITATIONS.md) · help: [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md)

---

## v0.4.0 Early Access（简体中文）

**安装包：** `OPALUS_0.4.0_x64-setup.exe`  
**相对版本：** v0.3.5

### 主要更新

- **设置** — 分区布局（常规、编辑器、工作区、AI 与 Agent、数据、关于）：自动保存延迟预设（1/2/5/10 秒）、正文字号与行距、查找区分大小写默认值、写作/知识库面板默认与**重置布局**、默认展开 Agent 栏，以及数据路径与**打开数据文件夹**。
- **Agent 对话记录** — WRITE/DANGER 变更以持久的**操作**气泡呈现（待确认 → 已接受 / 已取消 / 已完成 / 失败），不再一闪即逝。
- **回到此处** — 撤回对话并同步撤销之后由 Agent 写入的内容；部分无法撤回（如目标已删除）或仅撤回对话时会给出更明确的提示。
- **Agent 后界面刷新** — Agent 写入后写作大纲与知识库会同步更新（大纲折叠时也能跟上）。
- **知识库关系** — 双向条目关系合并为**相互**一行；对方条目标题可点击打开；「提及 / 相关」等类型本地化显示。
- **关系图** — 关系编辑后可在保持面板打开的情况下软刷新，减少闪烁。
- **写作导入** — 支持多选 `.txt` / `.md` / `.docx` / `.pdf` 导入同一卷（保持选择顺序），合并预览章节，部分文件解析失败时给出提示。

### 安装

1. 从本 Release 下载 **`OPALUS_0.4.0_x64-setup.exe`**。
2. 运行安装程序。未签名：若出现 SmartScreen，仅在确认来自本仓库官方 Release 时选择 **更多信息 → 仍要运行**。
3. 需要 WebView2；若本机没有，首次安装可能需联网下载。

### 说明

- 仍为 Early Access：无代码签名、无自动更新、无云同步。
- 编辑器/工作区偏好保存在本地存储中，**不**包含在数据库备份/恢复内。
- 完整说明：[`USER_GUIDE.md`](./USER_GUIDE.md) · 限制：[`LIMITATIONS.md`](./LIMITATIONS.md) · 排障：[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md)

---

## v0.3.5 Early Access (Windows x64)

**Installer:** `OPALUS_0.3.5_x64-setup.exe`  
**Compared to:** v0.3.0

### Highlights

- **Editor context menus** — custom right-click menus in Writing (and related text fields) for cut / copy / paste / select all, find & replace, add selection to Agent chat, and **Open in Knowledge** when the selection matches an entry name.
- **Find & replace** — in-chapter find bar with match navigation, replace / replace all, and case sensitivity. Shortcuts: **Ctrl+F** (find), **Ctrl+H** (replace).
- **Undo / redo** — Writing editor history and Knowledge entry draft history (when the workspace exposes undo/redo).
- **Unified confirm dialogs** — destructive deletes (knowledge types, tags, entries, relationships) and Settings **Restore** use the in-app confirm UI; actions run only after you confirm.
- **Relationship graph** — neighbor dimming only while you interact with the graph column; leaving the column restores full node visibility (selection ring can remain).
- **Agent navigation tools** — when the Agent opens a project, chapter, or knowledge entry, the UI navigates to that place.
- **Home** — recently edited list capped at **5** items.

### Install

1. Download **`OPALUS_0.3.5_x64-setup.exe`** from this Release.
2. Run the installer. Unsigned build: if SmartScreen appears, use **More info → Run anyway** only if you trust this official Release.
3. WebView2 is required; first install may need network if WebView2 is missing.

### Notes

- Still Early Access: no code signing, no auto-updater, no cloud sync.
- Full behavior: [`USER_GUIDE.md`](./USER_GUIDE.md) · gaps: [`LIMITATIONS.md`](./LIMITATIONS.md) · help: [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md)

---

## v0.3.5 Early Access（简体中文）

**安装包：** `OPALUS_0.3.5_x64-setup.exe`  
**相对版本：** v0.3.0

### 主要更新

- **编辑器右键菜单** — 写作等文本区域使用应用内菜单：剪切 / 复制 / 粘贴 / 全选、查找替换、将选区加入 Agent 聊天；选区与知识条目名称匹配时可 **转到知识库**。
- **查找与替换** — 章节内查找栏，支持上/下一个、替换 / 全部替换、区分大小写。快捷键：**Ctrl+F**（查找）、**Ctrl+H**（替换）。
- **撤销 / 重做** — 写作编辑器历史，以及知识条目草稿历史（工作区提供撤销/重做入口时）。
- **统一确认对话框** — 删除知识类型 / 标签 / 条目 / 关系，以及设置中的 **恢复**，均使用应用内确认窗；确认后才执行。
- **关系图** — 仅在关系图栏目交互时虚化非邻接节点；离开该栏目后恢复全部节点正常显示（选中描边可保留）。
- **Agent 打开定位** — Agent 打开项目 / 章节 / 知识条目时，界面会跳转到对应位置。
- **首页** —「最近编辑」最多显示 **5** 条。

### 安装

1. 从本 Release 下载 **`OPALUS_0.3.5_x64-setup.exe`**。
2. 运行安装程序。未签名：若出现 SmartScreen，仅在确认来自本仓库官方 Release 时选择 **更多信息 → 仍要运行**。
3. 需要 WebView2；若本机没有，首次安装可能需联网下载。

### 说明

- 仍为 Early Access：无代码签名、无自动更新、无云同步。
- 完整说明：[`USER_GUIDE.md`](./USER_GUIDE.md) · 限制：[`LIMITATIONS.md`](./LIMITATIONS.md) · 排障：[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md)
