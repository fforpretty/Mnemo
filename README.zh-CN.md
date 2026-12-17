# OPALUS

[English](README.md) | [简体中文](README.zh-CN.md)

**v0.3.5 Early Access** — 面向小说与长文作者的桌面写作与知识工作台。

OPALUS 帮你在同一处管理项目、章节与世界观设定。需要时，可在设置中接入你自己的 OpenAI 兼容模型服务，用可收起的 **Agent** 侧栏协助检索、提问与确认后的写入。

<p align="center">
  <img src="assets/brand/opalus-mark.png" alt="OPALUS 标志" width="128" />
</p>

## 状态（Early Access）

- **OPALUS v0.3.5 Early Access**，面向 **Windows x64**
- Windows 安装包：`OPALUS_0.3.5_x64-setup.exe`（在本仓库发布 **v0.3.5** GitHub Release 后可从 Releases 下载）
- **尚无代码签名** — 首次运行可能触发 Windows SmartScreen 警告
- **暂无**云同步、用户账户与自动更新
- 核心 **写作** 与 **知识库** 可 **离线** 使用
- **Agent** 需配置模型服务（远程服务还需网络）

已知限制见 [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md)。

## 功能

### 写作（Writing）

- 项目、卷与嵌套章节；Markdown 编辑器与自动保存
- 查找替换（**Ctrl+F** / **Ctrl+H**）、撤销/重做，以及应用内右键菜单（剪切/复制/粘贴、选区加入 Agent、匹配知识条目时转到知识库）
- 目录栏支持拖拽排序（含章节跨卷移动）
- 从 **.txt**、**.md**、**.docx**、**.pdf** 或粘贴导入（Word/PDF 转为纯文本）
- 导出整本项目或单章为 **PDF**（偏纯文本；在可用时使用系统 CJK 字体）

### 知识库（Knowledge）

- 内置与自定义知识类型、条目、标签与关系
- 项目 **关系图** 栏目；写作工作区可建立章节 ↔ 知识关联
- 破坏性删除在应用内确认后再执行

### Agent（侧栏）

- 多会话聊天保存在本地 SQLite（新建 / 切换 / 删除）
- 按项目名称提问与检索已保存内容（无需单独“绑定”步骤）
- 可 **打开** 项目 / 章节 / 知识条目并跳转到对应工作区
- 可附加文件或粘贴长文本；Agent 可提出导入与其它写入建议
- **WRITE** 立即应用并可在审阅条撤销；**DANGER** 仍需强确认

### 数据

- 设置页提供手动 **备份 / 恢复** 本地数据库（恢复前应用内确认）
- API Key 存放在 **Windows 凭据管理器**（不会以明文写入 SQLite）

## 安装（Windows x64）

1. 打开本仓库的 **GitHub Releases**，选择已发布的 **v0.3.5** Release。
2. 下载 **`OPALUS_0.3.5_x64-setup.exe`**。
3. 运行安装程序。若出现 **SmartScreen**（“Windows 已保护你的电脑”），仅在确认来自本仓库官方 Release 时，选择 **更多信息** → **仍要运行**。
4. 首次启动会在 `%APPDATA%\com.opalus.app\` 下创建本地数据库。

### 系统要求

- Windows **x64**
- **WebView2** 运行时。安装包使用 Tauri 的 **download bootstrapper**：若本机没有 WebView2，首次安装可能需要 **联网** 下载。
- 可选：访问远程 AI 服务时的网络

### 卸载

- 默认卸载会 **保留** 应用数据（含数据库）。
- 若选择 **删除应用数据**，通常会清除 `com.opalus.app` 的 Roaming / LocalAppData（数据库与常见日志）— 请视为破坏性操作。
- **凭据管理器中的 API Key 不一定随卸载删除**。卸载前尽量在设置中清除密钥。

## 隐私与安全

- **数据库：** `%APPDATA%\com.opalus.app\opalus.sqlite`
- **日志（常见位置）：** `%LOCALAPPDATA%\com.opalus.app\logs\`
- 写作与知识内容保存在本地 SQLite
- **Agent** 只会把进入提示词的材料（已保存的项目内容、你附加的暂存导入）发送到 **你配置的服务地址**
- 未保存的编辑器草稿默认不会进入模型上下文
- **API Key** 存放在 **Windows 凭据管理器**（服务名 `com.opalus.app.ai-provider`）

请勿在公开 Issue 中粘贴 API Key、完整书稿或在线数据库文件。

## 已知限制（摘要）

- 安装包未签名；SmartScreen 警告属预期现象
- 本发行版不提供 macOS / Linux 安装包
- 无云同步、账户、协作或自动更新
- Agent 检索为关键词匹配，非语义检索
- PDF 导入导出偏有损 / 纯文本
- Agent 的写入与危险操作必须经你确认

完整列表：[`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md)。

## v0.3.5 更新摘要

编辑器右键菜单、查找替换、撤销/重做、应用内删除/恢复确认、关系图失焦不再虚化全部节点、Agent 打开定位，以及首页最近编辑最多 5 条。完整说明：[`docs/user/RELEASE_NOTES.md`](docs/user/RELEASE_NOTES.md)。

## 用户文档

| 文档 | 用途 |
|------|------|
| [`docs/user/RELEASE_NOTES.md`](docs/user/RELEASE_NOTES.md) | 发行说明（中英双语，可直接用于 GitHub Releases） |
| [`docs/user/USER_GUIDE.md`](docs/user/USER_GUIDE.md) | 安装、写作、知识库、Agent、备份/恢复 |
| [`docs/user/TROUBLESHOOTING.md`](docs/user/TROUBLESHOOTING.md) | 安装、WebView2、SmartScreen、数据库、AI、备份/恢复 |
| [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md) | 明确的非目标与未完成项 |
| [`docs/user/screenshots/`](docs/user/screenshots/) | 本 Early Access 界面截图 |

## 从源码构建（开发者）

**技术栈：** React + TypeScript（Vite）· Tauri 2 + Rust + SQLite。

```bash
npm install
npm run tauri dev
```

发行 / NSIS 构建：

```bash
npm install
npm run tauri build
```

常见产物：

- `src-tauri/target/release/opalus.exe`
- `src-tauri/target/release/bundle/nsis/OPALUS_0.3.5_x64-setup.exe`

| 命令 | 用途 |
|------|------|
| `npm run tauri dev` | 开发运行 |
| `npm run typecheck` | TypeScript 检查 |
| `npm run test` | 前端 Vitest |
| `npm run tauri build` | 生产二进制 / NSIS |

Rust 测试：在 `src-tauri/` 下执行 `cargo test --lib`。

## 缺陷反馈与贡献

- **缺陷 / 反馈：** 在本仓库提交 GitHub Issue。请写明 OPALUS 版本、Windows 版本与可复现步骤（脱敏）。**不要**附带 API Key 或私密书稿。
- **安全相关：** 如有私密渠道请优先使用；切勿公开真实凭据。
- **贡献：** 欢迎尊重用户数据安全与 [`LIMITATIONS.md`](docs/user/LIMITATIONS.md) 的 PR。产品行为以用户文档为准；改动系统时参考 `docs/` 下的 ADR / 路线图。

## 许可证

[MIT](LICENSE)
