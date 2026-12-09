# Mnemo

本地优先的桌面写作与知识管理工作室，面向小说作者与长文创作者。

名字是希腊神话提坦女神 **Mnemosyne（谟涅摩绪涅）** 的简称：记忆本身，也是九位缪斯之母。章节、人物、地点与设定应当留在创作者自己的机器上，而不是散落在云端文档里。

初始 MVP 是**小说创作工作区 + 项目知识库**。跑团管理、时间线等能力不在首个版本范围内。

## 它做什么

- 在本地管理写作项目、分卷与多层章节，用 Markdown 写作并自动保存
- 用同一套资料库维护角色、地点、事件等设定，并与章节建立关联
- 离线可用，数据归你所有，导出与备份由你控制

## 仓库结构

```
Mnemo/
├── README.md
├── LICENSE
├── .gitignore
├── .cursor/
│   └── rules/
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── ROADMAP.md
│   └── DECISIONS.md
├── src/              # React 前端
└── src-tauri/        # Rust / SQLite
```

## 本地运行

```bash
npm install
npm run tauri dev
```

更完整的产品说明见 [`docs/PRD.md`](docs/PRD.md)。重要技术选择见 [`docs/DECISIONS.md`](docs/DECISIONS.md)。

## 许可

[MIT](LICENSE)
