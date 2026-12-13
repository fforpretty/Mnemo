import type { MessageKey } from "./en-US";

/** Simplified Chinese — must define every MessageKey. */
export const zhHans: Record<MessageKey, string> = {
  "errors.generic": "操作失败，请重试。",

  "errors.backup.validation":
    "无法开始备份。请确认目标是一个尚不存在的新文件，且所在文件夹已存在。",
  "errors.backup.io":
    "备份失败，无法写入目标位置。请检查磁盘空间和文件夹权限后重试。",
  "errors.backup.database":
    "复制数据库时备份失败。当前工作区未被修改。请重试，或更换目标路径。",
  "errors.backup.databaseUnavailable":
    "数据库未就绪，无法备份。请重启 Mnemo 后重试。",

  "errors.restore.validation":
    "无法开始恢复。所选文件不是有效或兼容的 Mnemo 备份。",
  "errors.restore.aborted":
    "恢复未完成。原始数据库未被替换，应仍可正常使用。",
  "errors.restore.rolledBack":
    "切换开始后恢复失败，但 Mnemo 已回滚到原始数据库。工作区应可再次使用。",
  "errors.restore.databaseUnavailable":
    "恢复失败，且无法自动恢复数据库。请勿关闭或反复重试 Mnemo。请保留备份文件并寻求恢复协助。不要假定数据已安全恢复。",
  "errors.restore.io":
    "恢复因文件系统错误失败。若工作区仍能正常打开，原始数据库可能未被替换；否则请保留备份并寻求协助。",
  "errors.restore.database":
    "恢复因数据库错误失败。若工作区仍能正常打开，原始数据库可能未被替换；否则请保留备份并寻求协助。",

  "errors.askAi.generic": "AI 问答出错，请重试。",
  "errors.askAi.timeout": "AI 服务超时，请稍后重试。",
  "errors.askAi.http":
    "AI 服务无法处理该请求。请检查服务状态或服务商设置。",
  "errors.askAi.protocol": "AI 服务返回了无法理解的响应。",
  "errors.askAi.responseTooLarge": "AI 服务响应超出允许大小。",
  "errors.askAi.credentialUnavailable":
    "系统凭据存储不可用。请检查 Windows 凭据管理器访问权限后重试。",
  "errors.askAi.credentialInvalid":
    "已保存的 API 密钥无效。请在「设置 → AI 服务商」中重新设置。",
  "errors.askAi.credentialFailed":
    "无法从系统凭据存储读取 API 密钥。请从设置中重试。",
  "errors.askAi.notFound": "找不到该项目，可能已被删除。",
  "errors.askAi.databaseUnavailable":
    "数据库暂时不可用。请待恢复完成后再试。",
  "errors.askAi.io":
    "无法连接 AI 服务。请检查网络或本地服务商地址。",
  "errors.askAi.validation.noProvider":
    "尚未启用 AI 服务商。请在「设置 → AI 服务商」中启用一个。",
  "errors.askAi.validation.noApiKey":
    "已启用的服务商未保存 API 密钥。请在「设置 → AI 服务商」中设置。",
  "errors.askAi.validation.questionRequired": "请先输入问题再提问。",
  "errors.askAi.validation.questionTooLong": "问题过长，请缩短后重试。",
  "errors.askAi.validation.invalidProject":
    "当前项目无效。请重新打开项目后重试。",
  "errors.askAi.validation.apiKeyRequired":
    "本次请求没有可用的 API 密钥。请在「设置 → AI 服务商」中设置。",
  "errors.askAi.validation.generic":
    "请求未通过校验。请检查问题与 AI 服务商设置。",
  "errors.askAi.nav.chapter":
    "无法打开该章节。若有未保存的修改，请先保存或放弃后再试。",
  "errors.askAi.nav.knowledgeEntry":
    "无法打开该知识条目。若有未保存的修改，请先保存或放弃后再试。",
  "errors.askAi.nav.unknownSource": "无法打开此来源类型。",
  "errors.askAi.nav.openFailed": "无法打开此来源。",

  "errors.search.generic": "搜索出错，请重试。",
  "errors.search.notFound": "找不到该项目，可能已被删除。",
  "errors.search.validation": "搜索请求未通过校验。请检查筛选条件后重试。",
  "errors.search.databaseUnavailable":
    "数据库暂时不可用。请待恢复完成后再试。",
  "errors.search.database": "搜索因数据库错误失败。请重试。",
  "errors.search.io": "搜索因文件系统错误失败。请重试。",

  "errors.aiProvider.credentialUnavailable":
    "系统凭据存储不可用。请检查 Windows 凭据管理器访问权限后重试。",
  "errors.aiProvider.credentialInvalid":
    "API 密钥被拒绝（为空、过长或不符合系统存储要求）。",
  "errors.aiProvider.credentialFailed":
    "凭据操作失败。请重试；若仍失败，请检查系统凭据存储状态。",
  "errors.aiProvider.notFound": "该服务商配置已不存在。请刷新列表。",
  "errors.aiProvider.databaseUnavailable":
    "数据库当前不可用。请待恢复完成后再试。",
  "errors.aiProvider.validation.generic": "请检查服务商设置后重试。",

  "settings.data.restoreConfirm":
    "恢复将用所选备份替换当前本地数据库。切换前 Mnemo 会创建当前数据库的安全副本。若不确定，请先备份当前数据。是否继续？",
  "settings.data.restoreSuccess":
    "恢复成功。已应用迁移：{applied}；已知迁移：{known}。",
  "settings.data.backupSuccess": "备份成功。",
  "settings.data.title": "数据",
  "settings.data.description": "本地数据库备份与恢复。",
  "settings.data.note":
    "备份会将当前数据库复制到你选择的文件。恢复会在确认后用备份替换当前数据库。",
  "settings.data.backup": "备份",
  "settings.data.restore": "恢复",
  "settings.data.idle": "备份 / 恢复空闲。",
  "settings.data.backingUp": "正在备份…",
  "settings.data.restoring": "正在恢复…",
  "settings.data.backupDialogTitle": "备份数据库",
  "settings.data.restoreDialogTitle": "恢复数据库",
  "settings.data.sqliteFilter": "SQLite 数据库",

  "settings.appearance.title": "外观",
  "settings.appearance.description": "选择浅色、深色，或跟随系统。",
  "settings.appearance.note":
    "主题偏好保存在本设备。选择「跟随系统」时，会随操作系统的浅色/深色模式切换。",
  "settings.appearance.theme": "主题",
  "settings.appearance.theme.light": "浅色",
  "settings.appearance.theme.dark": "深色",
  "settings.appearance.theme.system": "跟随系统",

  "settings.language.title": "语言",
  "settings.language.description": "界面语言偏好。",
  "settings.language.note":
    "更改会立即应用到界面。你的选择会保存在本设备。",
  "settings.language.label": "语言",
  "settings.language.aria": "界面语言",

  "settings.editor.title": "编辑器",
  "settings.editor.description": "Markdown 编辑器与自动保存偏好。",
  "settings.editor.note": "关闭自动保存后，章节仍可手动保存；未保存的更改会保持为草稿状态。",
  "settings.editor.autosaveEnabled": "自动保存",
  "settings.editor.autosaveHint":
    "开启后，编辑章节时会在短暂延迟后自动保存。关闭后仅在你手动保存时写入。",
  "settings.editor.autosaveDelay": "自动保存延迟（毫秒）",

  "settings.ai.sectionTitle": "AI 服务商",
  "settings.ai.sectionDescription":
    "OpenAI 兼容服务商元数据与 API 密钥。",
  "settings.ai.note":
    "为项目问答配置 OpenAI 兼容服务商。API 密钥保存在系统凭据存储中，不会写入本地数据库或本界面。",
  "settings.ai.addProvider": "添加服务商",
  "settings.ai.refresh": "刷新",
  "settings.ai.loading": "正在加载服务商…",
  "settings.ai.empty.title": "暂无 AI 服务商",
  "settings.ai.empty.description":
    "添加带有 Base URL 与模型的服务商，然后保存 API 密钥。",
  "settings.ai.actionsIdle": "服务商操作空闲。",
  "settings.ai.working": "处理中…",
  "settings.ai.setApiKey": "设置 API 密钥",
  "settings.ai.clearKey": "清除密钥",
  "settings.ai.enable": "启用",
  "settings.ai.disable": "禁用",
  "settings.ai.enableWithoutKeyTitle": "在无 API 密钥时启用",
  "settings.ai.enableWithoutKeyMessage":
    "此服务商尚未保存 API 密钥。仍要启用吗？在设置密钥前 AI 请求会失败。",
  "settings.ai.clearKeyTitle": "清除 API 密钥",
  "settings.ai.deleteTitle": "删除 AI 服务商",
  "settings.ai.createTitle": "添加 AI 服务商",
  "settings.ai.editTitle": "编辑 AI 服务商",
  "settings.ai.displayName": "显示名称",
  "settings.ai.baseUrl": "Base URL",
  "settings.ai.baseUrlPlaceholder": "https://api.openai.com",
  "settings.ai.baseUrlNote":
    "仅填写 API 根地址（不要带 /v1 或 /chat/completions）。除回环地址外须使用 HTTPS。",
  "settings.ai.model": "模型",
  "settings.ai.editMetaNote": "编辑元数据不会更改或显示已保存的 API 密钥。",
  "settings.ai.createMetaNote":
    "新服务商默认禁用。创建后请设置 API 密钥。",
  "settings.ai.fieldsRequired": "显示名称、Base URL 与模型均为必填。",
  "settings.ai.setApiKeyTitle": "设置 API 密钥 — {name}",
  "settings.ai.apiKey": "API 密钥",
  "settings.ai.apiKeyNote":
    "密钥会发送到后端一次并保存在系统凭据存储中，之后不会再在本应用中显示。",
  "settings.ai.apiKeyRequired": "请填写 API 密钥。",
  "settings.ai.saveKey": "保存密钥",
  "settings.ai.created": "已创建服务商。",
  "settings.ai.updated": "已更新服务商。",
  "settings.ai.keySaved": "已保存 API 密钥。",
  "settings.ai.keyCleared": "已清除 API 密钥。",
  "settings.ai.enabledNamed": "已启用「{name}」。",
  "settings.ai.disabledNamed": "已禁用「{name}」。",
  "settings.ai.deletedNamed": "已删除「{name}」。",
  "settings.ai.credentialSaved": "已保存 API 密钥",
  "settings.ai.credentialMissing": "无 API 密钥",
  "settings.ai.enabled": "已启用",
  "settings.ai.disabled": "已禁用",
  "settings.ai.deleteProviderConfirm":
    "删除此 AI 服务商配置？Mnemo 也会尝试从系统凭据存储中移除其 API 密钥。此操作无法撤销。",
  "settings.ai.clearApiKeyConfirm":
    "清除此服务商已保存的 API 密钥？配置将保留，但在设置新密钥前 AI 请求会失败。",

  "settings.about.title": "关于",
  "settings.about.description": "应用身份信息。",
  "settings.about.name": "名称",
  "settings.about.version": "版本",
  "settings.about.focus": "定位",
  "settings.about.focusValue": "本地优先的小说写作与知识工作区",

  "nav.home": "首页",
  "nav.home.description": "工作区概览",
  "nav.writing": "写作",
  "nav.writing.description": "项目、卷与章节",
  "writing.split.resizeVolumes": "调整卷面板宽度",
  "writing.split.resizeProperties": "调整属性面板宽度",
  "nav.knowledge": "知识库",
  "nav.knowledge.description": "角色、地点与设定",
  "nav.settings": "设置",
  "nav.settings.description": "外观、编辑器与数据",
  "nav.aria.primary": "主导航",

  "header.search": "搜索",
  "header.askAi": "AI 问答",
  "header.agent.expand": "Agent",
  "agent.workspace.title": "Agent",
  "agent.workspace.aria": "Agent 工作区",
  "agent.workspace.collapse": "收起",
  "agent.workspace.projectLoading": "正在加载项目…",
  "agent.workspace.noProject": "未选择项目",
  "agent.workspace.hint":
    "输入即搜索当前项目。点击「提问」才向 AI 发送只读问题。",
  "agent.workspace.hintUnbound":
    "请在 Agent 中选择项目，或在「写作」「知识库」打开项目，才能搜索材料或向 AI 提问。未选择项目时不会发起项目搜索或问答。",
  "agent.workspace.placeholder":
    "搜索或提问当前项目…（Ctrl+Enter 提问）",
  "agent.workspace.placeholderUnbound":
    "选择项目后即可搜索或提问…",
  "agent.picker.title": "选择项目",
  "agent.picker.search": "搜索项目",
  "agent.picker.loading": "正在加载项目…",
  "agent.picker.loadFailed": "无法加载项目列表，请重试。",
  "agent.picker.noResults": "没有匹配的项目。",
  "agent.picker.clear": "清除项目绑定",
  "agent.picker.archived": "已归档",

  "home.lede":
    "本地优先的写作与项目知识管理。打开「写作」以创建或继续项目。",
  "home.recentProjects": "最近项目",
  "home.loading": "加载中…",
  "home.empty.title": "暂无项目",
  "home.empty.description":
    "请在「写作」页面创建项目。项目保存在本地 SQLite 数据库中。",
  "home.recentlyEdited": "最近编辑",
  "home.recentlyEdited.description":
    "你打开过的章节与知识条目将显示在这里。",
  "home.nothingEdited": "还没有编辑记录。",

  "common.cancel": "取消",
  "common.close": "关闭",
  "common.create": "创建",
  "common.save": "保存",
  "common.saving": "保存中…",
  "common.edit": "编辑",
  "common.delete": "删除",
  "common.retry": "重试",
  "common.open": "打开",
  "common.name": "名称",
  "common.title": "标题",
  "common.description": "描述",
  "common.status": "状态",

  "project.status.active": "进行中",
  "project.status.on_hold": "暂停",
  "project.status.completed": "已完成",
  "project.status.archived": "已归档",

  "chapter.status.draft": "草稿",
  "chapter.status.in_progress": "写作中",
  "chapter.status.completed": "已完成",

  "writing.projects.new": "新建项目",
  "writing.projects.showArchived": "显示已归档项目",
  "writing.projects.loading": "正在加载项目…",
  "writing.projects.empty.title": "暂无项目",
  "writing.projects.empty.description":
    "创建项目以开始组织卷与章节。数据保存在本地 SQLite。已归档项目默认隐藏，可在上方开启筛选。",
  "writing.projects.emptyFiltered.title": "未找到项目",
  "writing.projects.emptyFiltered.description":
    "数据库中没有项目，或没有符合当前筛选条件的项目。",
  "writing.projects.noDescription": "无描述",
  "writing.projects.meta.created": "创建时间",
  "writing.projects.meta.updated": "更新时间",
  "writing.projects.archive": "归档",
  "writing.projects.archived": "已归档",
  "writing.projects.archiveTitle": "归档项目",
  "writing.projects.archiveConfirm":
    "归档「{name}」？它将离开活动列表，但不会被删除。",
  "writing.projects.delete": "删除",
  "writing.projects.deleteTitle": "删除项目",
  "writing.projects.deleteConfirm":
    "永久删除「{name}」？该项目下的卷、章节、知识条目与关系将被一并删除，且无法恢复。",
  "writing.projects.opening": "正在打开项目…",
  "writing.projects.create": "创建项目",
  "writing.projects.edit": "编辑项目",
  "writing.projects.nameRequired": "请填写项目名称。",

  "writing.workspace.back": "← 返回项目列表",
  "writing.workspace.chapterNotFound": "在此项目中找不到该章节。",
  "writing.workspace.properties": "属性",
  "writing.workspace.propertiesStatus": "状态：{status}",
  "writing.workspace.archivedNotice": "此项目已归档。编辑已禁用。",
  "writing.workspace.aria.properties": "章节属性",

  "writing.tree.title": "卷与章节",
  "writing.tree.aria": "卷与章节",
  "writing.tree.newVolume": "新建卷",
  "writing.tree.loading": "正在加载结构…",
  "writing.tree.empty.title": "暂无卷",
  "writing.tree.empty.description": "先创建卷，再在其下添加嵌套章节。",
  "writing.tree.noChapters": "此卷下暂无章节。",
  "writing.tree.expand": "展开",
  "writing.tree.collapse": "折叠",
  "writing.tree.moveUp": "上移",
  "writing.tree.moveDown": "下移",
  "writing.tree.addChild": "添加子章节",
  "writing.tree.addChapter": "添加章节",
  "writing.tree.rename": "重命名",
  "writing.tree.childOf": "「{title}」的子章节",
  "writing.tree.rootIn": "「{title}」下的根章节",
  "writing.tree.editing": "正在编辑「{title}」",
  "writing.volume.create": "创建卷",
  "writing.volume.edit": "编辑卷",
  "writing.volume.titleRequired": "请填写卷标题。",
  "writing.volume.deleteConfirm":
    "删除卷「{title}」？这将永久删除该卷中的 {count} 个章节。",
  "writing.volume.deleteConfirmUnsaved":
    "\n\n当前章节有未保存的 Markdown。确认后将丢弃该草稿（其他章节已保存到 SQLite 的内容不受影响；此卷下的章节将被删除）。",
  "writing.chapter.create": "创建章节",
  "writing.chapter.rename": "重命名章节",
  "writing.chapter.titleRequired": "请填写章节标题。",
  "writing.chapter.deleteConfirm":
    "删除章节「{title}」？这将永久删除 {count} 个章节（含嵌套子章节）。",
  "writing.chapter.deleteConfirmUnsaved":
    "\n\n当前章节有未保存的 Markdown。确认后将丢弃该草稿（删除范围外的已保存内容不受影响）。",

  "writing.editor.aria": "编辑器",
  "writing.editor.title": "编辑器",
  "writing.editor.selectHint": "从左侧树中选择章节以编辑。",
  "writing.editor.empty.title": "选择章节",
  "writing.editor.empty.description": "从左侧树中选择章节，在此编辑 Markdown。",
  "writing.editor.loading": "正在加载章节…",
  "writing.editor.archivedNotice": "此项目已归档。编辑已禁用。",
  "writing.editor.noChapter": "未选择章节",
  "writing.editor.status.saved": "已保存",
  "writing.editor.status.unsaved": "未保存",
  "writing.editor.status.saving": "保存中…",
  "writing.editor.status.failed": "保存失败",
  "writing.editor.archivedError": "已归档项目不可编辑。",
  "writing.editor.chapterMismatch": "该章节不属于当前项目。",

  "writing.toolbar.aria": "格式",
  "writing.toolbar.bold": "粗体",
  "writing.toolbar.italic": "斜体",
  "writing.toolbar.strike": "删除线",
  "writing.toolbar.bullets": "无序列表",
  "writing.toolbar.numbers": "有序列表",
  "writing.toolbar.quote": "引用",
  "writing.toolbar.code": "代码",
  "writing.toolbar.link": "链接",
  "writing.toolbar.table": "表格",
  "writing.toolbar.linkPrompt": "链接地址",

  "writing.leave.title": "未保存的更改",
  "writing.leave.description":
    "你有未保存的编辑。可先保存再离开、放弃草稿，或继续留在此处。",
  "writing.leave.descriptionQuit":
    "你有未保存的编辑。可先保存再退出、放弃草稿，或留在应用中。",
  "writing.leave.saveLeave": "保存并离开",
  "writing.leave.discardLeave": "放弃更改",
  "writing.leave.saveQuit": "保存并退出",
  "writing.leave.discardQuit": "放弃并退出",
  "writing.leave.stay": "继续编辑",
  "writing.leave.busy": "保存中…",

  "writing.related.title": "相关知识",
  "writing.related.aria": "相关知识",
  "writing.related.selectChapter": "选择章节以管理相关知识。",
  "writing.related.loading": "正在加载关系…",
  "writing.related.empty": "暂无相关知识条目。",
  "writing.related.add": "添加相关条目…",
  "writing.related.outgoing": "出边",
  "writing.related.incoming": "入边",
  "writing.related.unknownType": "未知类型",
  "writing.related.deleteConfirm":
    "删除与条目「{name}」的{direction}关系「{type}」？",

  "writing.relationship.createFromChapter": "添加相关知识",
  "writing.relationship.edit": "编辑关系",
  "writing.relationship.createEntry": "添加条目关系",
  "writing.relationship.createChapter": "添加章节关系",
  "writing.relationship.entry": "知识条目",
  "writing.relationship.relatedEntry": "相关条目",
  "writing.relationship.chapter": "章节",
  "writing.relationship.direction": "方向",
  "writing.relationship.type": "关系类型",
  "writing.relationship.typePlaceholder": "例如 related_to、mentions",
  "writing.relationship.typeRequired": "请填写关系类型。",
  "writing.relationship.selectEntry": "请选择知识条目。",
  "writing.relationship.selectChapter": "请选择章节。",
  "writing.relationship.loadingEntries": "正在加载条目…",
  "writing.relationship.noEntries": "此项目暂无条目",
  "writing.relationship.noOtherEntries": "没有其他条目",
  "writing.relationship.loadingChapters": "正在加载章节…",
  "writing.relationship.noChapters": "此项目暂无章节",
  "writing.relationship.dir.chapterToEntry": "章节 → 条目",
  "writing.relationship.dir.entryToChapter": "条目 → 章节",
  "writing.relationship.dir.entryToEntry": "当前条目 → 相关条目",
  "writing.relationship.dir.entryFromEntry": "相关条目 → 当前条目",
  "writing.relationship.dir.entryToChapterAlt": "当前条目 → 章节",
  "writing.relationship.dir.chapterToEntryAlt": "章节 → 当前条目",

  "knowledge.builtin.character": "角色",
  "knowledge.builtin.location": "地点",
  "knowledge.builtin.event": "事件",
  "knowledge.builtin.object": "物品",
  "knowledge.builtin.organization": "组织",
  "knowledge.builtin.worldRule": "世界规则",
  "knowledge.builtin.suffix": "（内置）",

  "knowledge.page.note":
    "打开项目以管理其类型与条目。此处选择与「写作」相互独立。",

  "knowledge.workspace.back": "← 返回项目列表",
  "knowledge.workspace.aria.types": "知识类型",
  "knowledge.workspace.aria.tags": "知识标签",
  "knowledge.workspace.aria.entries": "知识条目",
  "knowledge.workspace.aria.detail": "条目详情",
  "knowledge.workspace.archivedNotice": "此项目已归档。编辑已禁用。",

  "knowledge.types.title": "类型",
  "knowledge.types.new": "新建类型",
  "knowledge.types.loading": "正在加载类型…",
  "knowledge.types.all": "全部类型",
  "knowledge.types.builtin": "内置",
  "knowledge.types.custom": "自定义",
  "knowledge.types.emptyCustom": "暂无自定义类型。",
  "knowledge.types.selected": "已选类型",
  "knowledge.types.create": "创建自定义类型",
  "knowledge.types.edit": "编辑自定义类型",
  "knowledge.types.nameRequired": "请填写类型名称。",
  "knowledge.types.schemaBlocked":
    "该类型的字段结构无法编辑，需先修复已存储的 JSON。已禁用保存，以免覆盖结构。",
  "knowledge.types.schemaInvalidPrefix": "已存储的结构无效，无法安全编辑：",
  "knowledge.types.schemaInvalid":
    "已存储的结构无效，无法安全编辑：{reason}",
  "knowledge.types.deleteConfirm": "删除类型「{name}」？",
  "knowledge.types.deleteConfirmWithEntries":
    "删除类型「{name}」？它下有 {count} 个条目。使用该类型的条目也会被删除。",

  "knowledge.fields.title": "自定义字段",
  "knowledge.fields.aria": "自定义字段",
  "knowledge.fields.add": "添加字段",
  "knowledge.fields.note":
    "仅此自定义类型的条目使用这些字段。在此删除字段不会清除条目中已有的值。",
  "knowledge.fields.empty": "暂无自定义字段。",
  "knowledge.fields.key": "键名",
  "knowledge.fields.label": "显示名",
  "knowledge.fields.type": "类型",
  "knowledge.fields.keyLocked": "已有字段的键名不可更改",
  "knowledge.fields.moveUp": "上移",
  "knowledge.fields.moveDown": "下移",
  "knowledge.fields.remove": "移除",
  "knowledge.fields.removeTitle": "移除字段",
  "knowledge.fields.type.text": "文本",
  "knowledge.fields.type.textarea": "长文本",
  "knowledge.fields.type.number": "数字",
  "knowledge.fields.type.boolean": "布尔",
  "knowledge.fields.keyRequired": "字段 {index}：键名必填。",
  "knowledge.fields.labelRequired": "字段 {index}：显示名必填。",
  "knowledge.fields.duplicateKey": "重复的字段键名：{key}",

  "knowledge.entries.title": "条目",
  "knowledge.entries.new": "新建条目",
  "knowledge.entries.loading": "正在加载条目…",
  "knowledge.entries.empty.title": "暂无条目",
  "knowledge.entries.empty.description": "为此项目创建一个知识条目。",
  "knowledge.entries.create": "创建知识条目",
  "knowledge.entries.nameRequired": "请填写条目名称。",
  "knowledge.entries.selectType": "请选择知识类型。",
  "knowledge.entries.deleteConfirm": "删除条目「{name}」？此操作无法撤销。",
  "knowledge.entries.deleteConfirmWithRelationships":
    "删除条目「{name}」？它有 {count} 个关系，也将一并移除。",
  "knowledge.entries.deleteTitle": "删除条目",
  "knowledge.entries.deleting": "正在删除…",
  "knowledge.entries.mismatch": "该条目不属于当前项目。",
  "knowledge.entries.loadingOne": "正在加载条目…",
  "knowledge.entries.nothing.title": "未选择",
  "knowledge.entries.nothing.description": "选择一条目以查看和编辑。",
  "knowledge.entries.detail": "详情",
  "knowledge.entries.unsaved": "未保存的更改",
  "knowledge.entries.saved": "已保存到 SQLite",
  "knowledge.entries.summary": "摘要",
  "knowledge.entries.content": "正文（Markdown）",
  "knowledge.entries.customFieldsBlocked":
    "自定义字段无法安全保存：{reason} 已禁用保存，以免覆盖已存储的 JSON。",
  "knowledge.entries.unsafeSave": "自定义字段数据不安全，无法保存：{reason}",
  "knowledge.entries.customFields.typeNotFound":
    "找不到此条目的知识类型。",
  "knowledge.entries.customFields.invalidSchema":
    "知识类型结构无效（{reason}）。",
  "knowledge.entries.customFields.invalidData":
    "已存储的自定义字段数据无效（{reason}）。",

  "knowledge.schema.invalidJson": "结构不是有效的 JSON。",
  "knowledge.schema.rootNotObject": "结构根节点必须是 JSON 对象。",
  "knowledge.schema.missingFields": "结构必须包含 fields 数组。",
  "knowledge.schema.unsupportedProperty": "结构包含不支持的属性。",
  "knowledge.schema.fieldsNotArray": "结构的 fields 必须是数组。",
  "knowledge.schema.fieldNotObject": "每个结构字段必须是 JSON 对象。",
  "knowledge.schema.fieldMissingProperty": "某个结构字段缺少必填属性。",
  "knowledge.schema.fieldPropertyNotString": "某个结构字段属性必须是字符串。",
  "knowledge.schema.fieldPropertyEmpty": "某个结构字段属性不能为空。",
  "knowledge.schema.unsupportedType": "某个结构字段的类型不受支持。",
  "knowledge.schema.duplicateKey": "结构存在重复的字段键名。",
  "knowledge.schema.keyEmpty": "结构字段键名不能为空。",
  "knowledge.schema.labelEmpty": "结构字段显示名不能为空。",
  "knowledge.schema.generic": "结构无效。",
  "knowledge.customFields.invalidJson": "自定义字段不是有效的 JSON。",
  "knowledge.customFields.rootNotObject":
    "自定义字段根节点必须是 JSON 对象。",
  "knowledge.customFields.generic": "自定义字段数据无效。",

  "knowledge.tags.title": "标签",
  "knowledge.tags.new": "新建标签",
  "knowledge.tags.loading": "正在加载标签…",
  "knowledge.tags.all": "全部标签",
  "knowledge.tags.empty": "暂无标签。",
  "knowledge.tags.selected": "已选标签",
  "knowledge.tags.create": "创建标签",
  "knowledge.tags.rename": "重命名标签",
  "knowledge.tags.renameTitle": "重命名",
  "knowledge.tags.nameRequired": "请填写标签名称。",
  "knowledge.tags.deleteConfirm": "删除标签「{name}」？",
  "knowledge.tags.deleteConfirmUsed":
    "删除标签「{name}」？它被 {entries} 使用。这些条目的内容会保留，仅移除标签关联。",
  "knowledge.tags.entryCountOne": "1 个条目",
  "knowledge.tags.entryCountMany": "{count} 个条目",
  "knowledge.tags.onEntry.empty": "此条目暂无标签。",
  "knowledge.tags.onEntry.aria": "条目标签",
  "knowledge.tags.add": "添加标签",
  "knowledge.tags.addPlaceholder": "添加标签…",
  "knowledge.tags.noMore": "没有可添加的标签",
  "knowledge.tags.remove": "移除 {name}",

  "knowledge.relationships.title": "关系",
  "knowledge.relationships.aria": "条目关系",
  "knowledge.relationships.loading": "正在加载关系…",
  "knowledge.relationships.empty": "此条目暂无关系。",
  "knowledge.relationships.addEntry": "添加条目关系…",
  "knowledge.relationships.addChapter": "添加章节关系…",
  "knowledge.relationships.outgoing": "出边",
  "knowledge.relationships.incoming": "入边",
  "knowledge.relationships.kind.entry": "条目",
  "knowledge.relationships.kind.chapter": "章节",
  "knowledge.relationships.deleteConfirm":
    "删除与{kind}「{name}」的{direction}关系「{type}」？",

  "search.title": "搜索项目",
  "search.keyword": "关键词",
  "search.placeholder": "搜索章节与知识…",
  "search.aria.keyword": "搜索关键词",
  "search.loading": "正在搜索…",
  "search.hint": "输入关键词以搜索此项目。",
  "search.empty": "无结果。",
  "search.kind.chapter": "章节",
  "search.kind.knowledge": "知识",
  "search.field.title": "标题",
  "search.field.content": "正文",
  "search.field.name": "名称",
  "search.field.summary": "摘要",

  "askAi.title": "AI 问答",
  "askAi.subtitle": "针对当前项目的只读问答",
  "askAi.question": "问题",
  "askAi.placeholder": "询问本项目中的角色、情节或笔记…",
  "askAi.aria.question": "向 AI 提问",
  "askAi.ask": "提问",
  "askAi.asking": "正在提问…",
  "askAi.hint": "就本项目已保存的章节与知识提问。",
  "askAi.noAnswer": "未返回回答。",
  "askAi.disclaimer":
    "AI 建议可能不准确。请对照所引用来源中的项目材料核实。",
  "askAi.aria.answer": "AI 回答",
  "askAi.sources.title": "来源",
  "askAi.sources.empty": "本次回答未使用来源。",
  "askAi.sources.opening": "正在打开…",
  "askAi.sources.kind.chapter": "章节",
  "askAi.sources.kind.knowledge": "知识",
};
