/** English (US) — canonical key set for MessageKey. */
export const enUS = {
  "errors.generic": "Something went wrong. Please try again.",

  "errors.backup.validation":
    "Backup could not start. Pick a new file name that does not already exist, inside a folder that already exists.",
  "errors.backup.io":
    "Backup failed because the destination could not be written. Check disk space and folder permissions, then try again.",
  "errors.backup.database":
    "Backup failed while copying your data. Your current workspace was not changed. Try again, or save somewhere else.",
  "errors.backup.databaseUnavailable":
    "Backup is unavailable because the local database is not ready. Restart OPALUS and try again.",

  "errors.restore.validation":
    "Restore could not start. The selected file is not a valid or compatible OPALUS backup.",
  "errors.restore.aborted":
    "Restore did not finish. Your original database was not replaced and should still be usable.",
  "errors.restore.rolledBack":
    "Restore failed partway, but OPALUS rolled back to your original database. You should be able to keep working, and your workspace should be usable again.",
  "errors.restore.databaseUnavailable":
    "Restore failed and the database could not be recovered automatically. Do not close or repeatedly retry OPALUS. Keep your backup files and contact support for help. Do not assume your data was restored safely.",
  "errors.restore.io":
    "Restore failed because of a file system error. If OPALUS still opens normally, your original data was likely kept; otherwise keep your backups and contact support.",
  "errors.restore.database":
    "Restore failed because of a database error. If OPALUS still opens normally, your original data was likely kept; otherwise keep your backups and contact support.",

  "errors.askAi.generic":
    "Something went wrong while asking AI. Please try again.",
  "errors.askAi.timeout":
    "The AI service timed out. Please try again later.",
  "errors.askAi.http":
    "The AI service could not process the request. Check the service status or provider settings.",
  "errors.askAi.protocol":
    "The AI service returned a response that could not be understood.",
  "errors.askAi.responseTooLarge":
    "The AI service response exceeded the allowed size.",
  "errors.askAi.credentialUnavailable":
    "The system credential store is unavailable. Check Windows Credential Manager access, then try again.",
  "errors.askAi.credentialInvalid":
    "The saved API key is invalid. Enter a new one in Settings → AI Provider.",
  "errors.askAi.credentialFailed":
    "Could not read the API key from the system credential store. Try again from Settings.",
  "errors.askAi.notFound":
    "That project could not be found. It may have been removed.",
  "errors.askAi.databaseUnavailable":
    "The database is temporarily unavailable. Try again after restore finishes.",
  "errors.askAi.io":
    "Could not reach the AI service. Check the network or local provider address.",
  "errors.askAi.validation.noProvider":
    "No AI provider is enabled. Enable one in Settings → AI Provider.",
  "errors.askAi.validation.noApiKey":
    "No API key is saved for the enabled provider. Set a key in Settings → AI Provider.",
  "errors.askAi.validation.questionRequired":
    "Enter a question before asking.",
  "errors.askAi.validation.questionTooLong":
    "That question is too long. Shorten it and try again.",
  "errors.askAi.validation.invalidProject":
    "The current project is invalid. Re-open the project and try again.",
  "errors.askAi.validation.apiKeyRequired":
    "No API key is available for this request. Set a key in Settings → AI Provider.",
  "errors.askAi.validation.modelOrUrl":
    "The provider rejected the request. Check the model ID and base URL (for DeepSeek use deepseek-chat or deepseek-flash, not just deepseek).",
  "errors.askAi.validation.rateLimit":
    "The provider rate-limited the request. Try again shortly.",
  "errors.askAi.validation.generic":
    "The request could not be validated. Check your question and AI provider settings.",
  "errors.askAi.nav.chapter":
    "Could not open this chapter. If you have unsaved edits, save or discard them and try again.",
  "errors.askAi.nav.knowledgeEntry":
    "Could not open this knowledge entry. If you have unsaved edits, save or discard them and try again.",
  "errors.askAi.nav.unknownSource":
    "This source type cannot be opened.",
  "errors.askAi.nav.openFailed":
    "Could not open this source.",

  "errors.search.generic":
    "Something went wrong while searching. Please try again.",
  "errors.search.notFound":
    "That project could not be found. It may have been removed.",
  "errors.search.validation":
    "The search request could not be validated. Check filters and try again.",
  "errors.search.databaseUnavailable":
    "The database is temporarily unavailable. Try again after restore finishes.",
  "errors.search.database":
    "Search failed due to a database error. Please try again.",
  "errors.search.io":
    "Search failed due to a file system error. Please try again.",

  "errors.aiProvider.credentialUnavailable":
    "System credential store is unavailable. Check Windows Credential Manager access, then retry.",
  "errors.aiProvider.credentialInvalid":
    "The API key was rejected (empty, too long, or invalid for the system store).",
  "errors.aiProvider.credentialFailed":
    "Credential operation failed. Try again; if it persists, check system credential store status.",
  "errors.aiProvider.notFound":
    "That provider configuration no longer exists. Refresh the list.",
  "errors.aiProvider.databaseUnavailable":
    "Database is currently unavailable. Try again after restore finishes.",
  "errors.aiProvider.validation.generic":
    "Check the provider settings and try again.",

  "settings.data.restoreConfirm":
    "Restore will replace your current local database with the selected backup. OPALUS creates a safety copy of the current database before switching. Back up your current data first if you are unsure. Continue?",
  "settings.data.restoreSuccess":
    "Restore succeeded. Applied migrations: {applied}; known migrations: {known}.",
  "settings.data.backupSuccess": "Backup succeeded.",
  "settings.data.title": "Data",
  "settings.data.description": "Back up and restore your data.",
  "settings.data.note":
    "Backup saves a copy of your data to a file. Restore replaces your current data with a backup, and asks you to confirm first.",
  "settings.data.backup": "Backup",
  "settings.data.restore": "Restore",
  "settings.data.idle": "No backup or restore yet.",
  "settings.data.backingUp": "Backing up…",
  "settings.data.restoring": "Restoring…",
  "settings.data.backupDialogTitle": "Backup database",
  "settings.data.restoreDialogTitle": "Restore database",
  "settings.data.sqliteFilter": "SQLite database",

  "settings.appearance.title": "Appearance",
  "settings.appearance.description":
    "Choose light, dark, or follow the system.",
  "settings.appearance.note":
    "The theme only affects this computer. System follows your OS light/dark setting.",
  "settings.appearance.theme": "Theme",
  "settings.appearance.theme.light": "Light",
  "settings.appearance.theme.dark": "Dark",
  "settings.appearance.theme.system": "System",

  "settings.language.title": "Language",
  "settings.language.description": "Interface language preferences.",
  "settings.language.note":
    "The interface updates right away, and your choice is remembered on this computer.",
  "settings.language.label": "Language",
  "settings.language.aria": "Interface language",

  "settings.editor.title": "Editor",
  "settings.editor.description": "How your writing gets saved.",
  "settings.editor.note":
    "With autosave off, you can still save any time yourself.",
  "settings.editor.autosaveEnabled": "Autosave",
  "settings.editor.autosaveHint":
    "On: saving happens shortly after you pause. Off: nothing is written until you press Save.",
  "settings.editor.autosaveDelay": "Autosave delay (ms)",

  "settings.ai.sectionTitle": "AI Provider",
  "settings.ai.sectionDescription": "Set up an AI service and access key.",
  "settings.ai.allowRelationshipWrites": "Allow Agent to create relationships",
  "settings.ai.allowRelationshipWritesHint":
    "Off by default. When on, the Agent may propose creating or deleting knowledge/chapter links (still shown in the change list and undoable).",
  "settings.ai.note":
    "Add an AI service for project Q&A. Keys are kept safely in the system credential store — never in your local data or this screen.",
  "settings.ai.addProvider": "Add provider",
  "settings.ai.refresh": "Refresh",
  "settings.ai.loading": "Loading providers…",
  "settings.ai.empty.title": "No AI providers yet",
  "settings.ai.empty.description": "Add a service address and model, then enter a key.",
  "settings.ai.actionsIdle": "Provider actions idle.",
  "settings.ai.working": "Working…",
  "settings.ai.setApiKey": "Set API key",
  "settings.ai.clearKey": "Clear key",
  "settings.ai.enable": "Enable",
  "settings.ai.disable": "Disable",
  "settings.ai.enableWithoutKeyTitle": "Enable without API key",
  "settings.ai.enableWithoutKeyMessage":
    "This provider has no saved API key. Enable it anyway? AI requests will fail until a key is set.",
  "settings.ai.clearKeyTitle": "Clear API key",
  "settings.ai.deleteTitle": "Delete AI provider",
  "settings.ai.createTitle": "Add AI provider",
  "settings.ai.editTitle": "Edit AI provider",
  "settings.ai.displayName": "Display name",
  "settings.ai.baseUrl": "Base URL",
  "settings.ai.baseUrlPlaceholder": "https://api.openai.com",
  "settings.ai.baseUrlNote":
    "Enter just the service root URL (no /v1 or /chat/completions). Use HTTPS except for local addresses.",
  "settings.ai.model": "Model",
  "settings.ai.modelPlaceholder": "e.g. deepseek-chat",
  "settings.ai.modelNote": "Use the exact model ID from the provider docs.",
  "settings.ai.supportsTools": "Enable Agent tool calling",
  "settings.ai.supportsToolsNote": "Only enable this when the service truly supports tool calling. Off by default.",
  "settings.ai.toolsBadge": "Agent tools",
  "settings.ai.editMetaNote": "Editing these details won't change or reveal the saved key.",
  "settings.ai.createMetaNote": "New services start disabled — set a key after creating.",
  "settings.ai.fieldsRequired":
    "Display name, base URL, and model are required.",
  "settings.ai.setApiKeyTitle": "Set API key — {name}",
  "settings.ai.apiKey": "API key",
  "settings.ai.apiKeyNote":
    "The key is sent to the backend once and stored in the system credential store. It is never shown again in this app.",
  "settings.ai.apiKeyRequired": "API key is required.",
  "settings.ai.saveKey": "Save key",
  "settings.ai.created": "Provider created.",
  "settings.ai.updated": "Provider updated.",
  "settings.ai.keySaved": "API key saved.",
  "settings.ai.keyCleared": "API key cleared.",
  "settings.ai.enabledNamed": "Enabled “{name}”.",
  "settings.ai.disabledNamed": "Disabled “{name}”.",
  "settings.ai.deletedNamed": "Deleted “{name}”.",
  "settings.ai.credentialSaved": "API key saved",
  "settings.ai.credentialMissing": "No API key",
  "settings.ai.enabled": "Enabled",
  "settings.ai.disabled": "Disabled",
  "settings.ai.deleteProviderConfirm":
    "Delete this AI provider configuration? OPALUS will also try to remove its API key from the system credential store. This cannot be undone.",
  "settings.ai.clearApiKeyConfirm":
    "Clear the saved API key for this provider? The configuration will remain, but AI requests will fail until you set a new key.",

  "settings.about.title": "About",
  "settings.about.description": "Application identity.",
  "settings.about.name": "Name",
  "settings.about.version": "Version",
  "settings.about.focus": "Focus",
  "settings.about.focusValue":
    "Novel writing and knowledge workspace",

  "nav.home": "Home",
  "nav.home.description": "Workspace overview",
  "nav.writing": "Writing",
  "nav.writing.description": "Projects, volumes, and chapters",
  "writing.split.resizeVolumes": "Resize volumes pane",
  "writing.split.resizeProperties": "Resize properties pane",
  "nav.knowledge": "Knowledge",
  "nav.knowledge.description": "Characters, places, and lore",
  "nav.settings": "Settings",
  "nav.settings.description": "Appearance, editor, and data",
  "nav.aria.primary": "Primary",
  "nav.resize": "Resize navigation",
  "nav.collapse": "Hide navigation",
  "nav.expand": "Show navigation",
  "shell.panels.aria": "Panel visibility",

  "header.search": "Search",
  "header.askAi": "Ask AI",
  "header.agent.expand": "Show Agent",
  "agent.workspace.title": "Agent",
  "agent.workspace.aria": "Agent workspace",
  "agent.workspace.resize": "Resize Agent panel",
  "agent.workspace.collapse": "Hide Agent",
  "agent.workspace.projectLoading": "Loading project…",
  "agent.workspace.noProject": "Global",
  "agent.workspace.returnToGlobal": "Back to global",
  "agent.workspace.hint":
    "Type to search this project, then send to ask the AI.",
  "agent.workspace.placeholder": "Search or ask about this project…",
  "agent.workspace.placeholderUnbound": "Ask the Agent about any project…",
  "agent.workspace.toolsUnsupportedUnbound":
    "The current AI service doesn't support tool calling. Turn on tool calling in Settings.",
  "agent.workspace.journalTools": "Tools used: {count}",
  "agent.workspace.submit": "Submit",
  "agent.workspace.submitting": "Working",
  "agent.workspace.cancel": "Stop",
  "agent.workspace.cancelAria": "Stop the current Agent task",
  "agent.import.attachFile": "Attach file",
  "agent.import.clear": "Remove",
  "agent.import.attached": "Import attached: {label} ({chars} chars)",
  "agent.import.stagedHint":
    "Staged import \"{label}\" with staged_import_id={id} (~{chars} chars). Use get_staged_import_summary / apply_staged_import.",
  "agent.selection.addToChat": "Add to chat",
  "agent.selection.addToChatAria": "Add selected text to Agent chat",
  "agent.selection.title": "Selected excerpts",
  "agent.selection.chipPreview": "{label} · {chars} chars",
  "agent.selection.ariaChip": "Selected excerpt from {label}",
  "agent.selection.remove": "Remove",
  "agent.selection.max": "You can attach up to {max} excerpts.",
  "agent.selection.duplicate": "That excerpt is already attached.",
  "agent.selection.empty": "Select some text first.",
  "agent.chapterAttach.title": "Context chapters",
  "agent.chapterAttach.addCurrent": "Add current chapter",
  "agent.chapterAttach.open": "Open",
  "agent.chapterAttach.remove": "Remove",
  "agent.chapterAttach.max": "You can attach up to {max} chapters.",
  "agent.chapterAttach.duplicate": "That chapter is already attached.",
  "agent.chapterAttach.ariaChip": "Attached chapter: {title}",
  "agent.workspace.clearTranscript": "Delete chat",
  "agent.workspace.clearTranscriptTitle": "Delete this chat?",
  "agent.workspace.clearTranscriptMessage":
    "This deletes the current chat session and its history. This cannot be undone.",
  "agent.sessions.title": "Chats",
  "agent.sessions.new": "New chat",
  "agent.sessions.delete": "Delete chat",
  "agent.transcript.title": "Conversation",
  "agent.transcript.aria": "Agent global conversation",
  "agent.transcript.empty": "No messages yet. Send something to start.",
  "agent.transcript.you": "You",
  "agent.transcript.assistant": "Agent",
  "agent.transcript.scopeGlobal": "Global",
  "agent.transcript.scopeProject": "Project: {name}",
  "agent.transcript.toolOk": "Tool done: {tool}",
  "agent.transcript.toolErr": "Tool failed: {tool} ({code})",
  "agent.transcript.proposal": "Awaiting confirm: {summary}",
  "agent.transcript.proposalResolved": "Proposal: {status}",
  "agent.transcript.cancelled": "Stopped.",
  "agent.transcript.failed": "Couldn’t finish that request. Try again.",
  "agent.transcript.budgetExceeded":
    "This request used too many steps. Try a shorter ask.",
  "agent.transcript.toolsUnsupported":
    "The active AI provider doesn’t support Agent tools.",
  "agent.transcript.protocolToolCalls":
    "The model returned an incomplete or unreadable tool call (common when extracting too much at once). Try a smaller ask—e.g. characters only.",
  "agent.transcript.edit": "Edit & resend",
  "agent.transcript.editAria": "Edit this message",
  "agent.transcript.editCancel": "Cancel",
  "agent.transcript.editSubmit": "Send",
  "agent.transcript.restore": "Restore to here",
  "agent.transcript.rewindUndone": "Undid {count} content change(s).",
  "agent.transcript.rewindFailed": "Couldn’t restore to that message.",
  "agent.proposal.aria": "Pending change",
  "agent.proposal.riskWrite": "Suggested change",
  "agent.proposal.riskDanger": "Destructive change",
  "agent.proposal.confirm": "Confirm",
  "agent.proposal.reject": "Reject",
  "agent.proposal.working": "Applying…",
  "agent.proposal.strongConfirm":
    "I understand this is destructive and cannot be undone.",
  "agent.proposal.approveRemaining":
    "Also approve remaining destructive actions in this turn",
  "agent.proposal.diffStats": "{added} line(s) added, {removed} line(s) removed",
  "agent.proposal.before": "Before",
  "agent.proposal.after": "After",
  "agent.proposal.failed": "Could not apply the change. Try again.",
  "agent.review.aria": "Applied changes review",
  "agent.review.appliedCount": "{count} change(s) applied this turn",
  "agent.review.undoAll": "Undo all",
  "agent.review.undoOne": "Undo",
  "agent.review.dismiss": "Keep",
  "agent.review.working": "Undoing…",
  "agent.review.showMore": "Show {count} more",
  "agent.review.showLess": "Show less",
  "agent.review.failed": "Could not undo. The content may have changed.",
  "agent.picker.title": "Bind project",
  "agent.picker.search": "Search projects",
  "agent.picker.loading": "Loading projects…",
  "agent.picker.loadFailed": "Could not load projects. Try again.",
  "agent.picker.noResults": "No projects match your search.",
  "agent.picker.clear": "Back to global",
  "agent.picker.globalHint": "Stay unbound and use the global chat",
  "agent.picker.archived": "Archived",

  "home.greeting": "Welcome back",
  "home.lede": "Keep your story and notes in one place, ready whenever you are.",
  "home.recentProjects": "Recent projects",
  "home.loading": "Loading…",
  "home.empty.title": "No projects yet",
  "home.empty.description":
    "Head to Writing and create your first project — everything stays on your own computer.",
  "home.recentlyEdited": "Recently edited",
  "home.recentlyEdited.description":
    "Chapters and notes you've worked on lately show up here.",
  "home.recentlyEdited.kindChapter": "Chapter",
  "home.recentlyEdited.kindKnowledge": "Knowledge",
  "home.recentlyEdited.open": "Open",
  "home.recentlyEdited.opening": "Opening…",
  "home.nothingEdited": "Nothing edited recently.",

  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.create": "Create",
  "common.save": "Save",
  "common.saving": "Saving…",
  "common.edit": "Edit",
  "common.delete": "Delete",
  "common.retry": "Retry",
  "common.open": "Open",
  "common.askAgent": "Ask the Agent",
  "common.cut": "Cut",
  "common.copy": "Copy",
  "common.paste": "Paste",
  "common.selectAll": "Select all",
  "common.undo": "Undo",
  "common.redo": "Redo",
  "common.editMenu": "Edit menu",
  "common.name": "Name",
  "common.title": "Title",
  "common.description": "Description",
  "common.status": "Status",

  "project.status.active": "Active",
  "project.status.on_hold": "On hold",
  "project.status.completed": "Completed",
  "project.status.archived": "Archived",

  "chapter.status.draft": "Draft",
  "chapter.status.in_progress": "In progress",
  "chapter.status.completed": "Completed",

  "writing.projects.new": "New project",
  "writing.projects.showArchived": "Show archived projects",
  "writing.projects.loading": "Loading projects…",
  "writing.projects.empty.title": "No projects yet",
  "writing.projects.empty.description":
    "Create a project to start writing by volume and chapter. Archived projects stay hidden until you tick the filter above.",
  "writing.projects.emptyFiltered.title": "No projects found",
  "writing.projects.emptyFiltered.description":
    "Nothing matches the current filter.",
  "writing.projects.noDescription": "No description yet",
  "writing.projects.meta.created": "Created",
  "writing.projects.meta.updated": "Updated",
  "writing.projects.archive": "Archive",
  "writing.projects.archived": "Archived",
  "writing.projects.archiveTitle": "Archive project",
  "writing.projects.archiveConfirm":
    "Archive “{name}”? It will leave the active list but will not be deleted.",
  "writing.projects.delete": "Delete",
  "writing.projects.deleteTitle": "Delete project",
  "writing.projects.deleteConfirm":
    "Permanently delete “{name}”? Volumes, chapters, knowledge entries, and relationships under this project will be removed and cannot be recovered.",
  "writing.projects.opening": "Opening project…",
  "writing.projects.create": "Create project",
  "writing.projects.edit": "Edit project",
  "writing.projects.nameRequired": "Project name is required.",

  "writing.workspace.back": "Back to projects",
  "writing.workspace.chapterNotFound": "Chapter not found in this project.",
  "writing.workspace.properties": "Properties",
  "writing.workspace.propertiesStatus": "Status: {status}",
  "writing.workspace.archivedNotice":
    "This project is archived. Editing is disabled.",
  "writing.workspace.aria.properties": "Chapter properties",
  "writing.workspace.showProperties": "Show properties",
  "writing.workspace.hideProperties": "Hide properties",
  "writing.workspace.showOutline": "Show outline",
  "writing.workspace.hideOutline": "Hide outline",
  "writing.workspace.defaultVolume": "Drafts",
  "writing.workspace.defaultDocument": "Untitled",
  "writing.workspace.startWritingFailed":
    "Could not start a draft. Try again.",

  "writing.tree.title": "Outline",
  "writing.tree.aria": "Writing outline",
  "writing.tree.newDocument": "New document",
  "writing.tree.newVolume": "New volume",
  "writing.import.action": "Import",
  "writing.import.title": "Import text",
  "writing.import.description":
    "Create chapters from a file or pasted text. Supports .txt, .md, .docx, and .pdf (Word/PDF become plain text).",
  "writing.import.tabFile": "File",
  "writing.import.tabPaste": "Paste",
  "writing.import.fileFilter": "Text, Word, and PDF",
  "writing.export.action": "Export",
  "writing.export.project": "Export project as PDF",
  "writing.export.chapter": "Export chapter as PDF",
  "writing.export.dialogTitle": "Export PDF",
  "writing.export.fileFilter": "PDF",
  "writing.export.defaultName": "opalus-export",
  "writing.export.failed":
    "Could not export PDF. Check the destination path and try again.",
  "writing.import.chooseFile": "Choose file…",
  "writing.import.pasteLabel": "Paste body",
  "writing.import.pastePlaceholder": "Paste your draft here…",
  "writing.import.pasteAsMarkdown": "Treat as Markdown (enable heading split)",
  "writing.import.stagePaste": "Build preview",
  "writing.import.pastedLabel": "Pasted text",
  "writing.import.targetVolume": "Import into volume",
  "writing.import.splitHeadings": "Split into chapters by Markdown # / ## headings",
  "writing.import.previewCount": "Will create {count} chapter(s)",
  "writing.import.chars": "chars",
  "writing.import.apply": "Import",
  "writing.import.applying": "Importing…",
  "writing.import.parseFailed":
    "Could not parse the import. Check format, encoding, and file size.",
  "writing.import.applyFailed":
    "Import failed. Make sure the project is writable and the volume still exists.",
  "writing.import.pasteRequired": "Paste some text first.",
  "writing.import.needPreview": "Choose a file or build a paste preview first.",
  "writing.tree.loading": "Loading structure…",
  "writing.tree.empty.title": "No documents yet",
  "writing.tree.empty.description":
    "Start writing right away, or add a volume if you prefer a longer structured work.",
  "writing.tree.startWriting": "Start writing",
  "writing.tree.noChapters": "No chapters in this volume.",
  "writing.tree.expand": "Expand",
  "writing.tree.collapse": "Collapse",
  "writing.tree.moveUp": "Move up",
  "writing.tree.moveDown": "Move down",
  "writing.tree.dragReorder": "Drag to reorder or move to another volume",
  "writing.tree.addChild": "Add child",
  "writing.tree.addChapter": "Add chapter",
  "writing.tree.rename": "Rename",
  "writing.tree.childOf": "Child of “{title}”",
  "writing.tree.rootIn": "Root chapter in “{title}”",
  "writing.tree.editing": "Editing “{title}”",
  "writing.volume.create": "Create volume",
  "writing.volume.edit": "Edit volume",
  "writing.volume.titleRequired": "Volume title is required.",
  "writing.volume.deleteTitle": "Delete volume",
  "writing.volume.deleteConfirm":
    "Delete volume “{title}”? This will permanently remove {count} chapter(s) in this volume.",
  "writing.volume.deleteConfirmUnsaved":
    "\n\nThe current chapter has unsaved Markdown. Confirming will discard that draft (already-saved content in SQLite for other chapters is unaffected; this volume’s chapters will be deleted).",
  "writing.chapter.create": "Create chapter",
  "writing.chapter.rename": "Rename chapter",
  "writing.chapter.titleRequired": "Chapter title is required.",
  "writing.chapter.deleteTitle": "Delete chapter",
  "writing.chapter.deleteConfirm":
    "Delete chapter “{title}”? This will permanently remove {count} chapter(s) including nested children.",
  "writing.chapter.deleteConfirmUnsaved":
    "\n\nThe current chapter has unsaved Markdown. Confirming will discard that draft (content already saved in SQLite for chapters outside this delete is unaffected).",

  "writing.editor.aria": "Editor",
  "writing.editor.title": "Editor",
  "writing.editor.selectHint": "Select a chapter from the tree to edit.",
  "writing.editor.empty.title": "Ready when you are",
  "writing.editor.empty.description":
    "Open the outline or start a new document to begin writing.",
  "writing.editor.startWriting": "Start writing",
  "writing.editor.loading": "Loading chapter…",
  "writing.editor.archivedNotice":
    "This project is archived. Editing is disabled.",
  "writing.editor.noChapter": "No chapter",
  "writing.editor.status.saved": "Saved",
  "writing.editor.status.unsaved": "Unsaved",
  "writing.editor.status.saving": "Saving…",
  "writing.editor.status.failed": "Save failed",
  "writing.editor.archivedError": "Archived projects cannot be edited.",
  "writing.editor.chapterMismatch": "Chapter does not belong to this project.",
  "writing.editor.openInKnowledge": "Open in Knowledge",

  "writing.find.aria": "Find and replace",
  "writing.find.query": "Find",
  "writing.find.replaceWith": "Replace with",
  "writing.find.find": "Find",
  "writing.find.replace": "Replace",
  "writing.find.replaceAll": "Replace all",
  "writing.find.next": "Next match",
  "writing.find.prev": "Previous match",
  "writing.find.showReplace": "Replace",
  "writing.find.caseSensitive": "Match case",
  "writing.find.typeToSearch": "Type to search",
  "writing.find.noMatches": "No matches",
  "writing.find.matchStatus": "{current} of {total}",

  "writing.toolbar.aria": "Formatting",
  "writing.toolbar.bold": "Bold",
  "writing.toolbar.italic": "Italic",
  "writing.toolbar.strike": "Strike",
  "writing.toolbar.bullets": "Bullets",
  "writing.toolbar.numbers": "Numbers",
  "writing.toolbar.quote": "Quote",
  "writing.toolbar.code": "Code",
  "writing.toolbar.link": "Link",
  "writing.toolbar.table": "Table",
  "writing.toolbar.linkPrompt": "Link URL",

  "writing.leave.title": "Unsaved changes",
  "writing.leave.description":
    "You have unsaved edits. Save before leaving, discard the draft, or stay.",
  "writing.leave.descriptionQuit":
    "You have unsaved edits. Save before quitting, discard the draft, or stay in the app.",
  "writing.leave.saveLeave": "Save and leave",
  "writing.leave.discardLeave": "Discard and leave",
  "writing.leave.saveQuit": "Save and quit",
  "writing.leave.discardQuit": "Discard and quit",
  "writing.leave.stay": "Stay",
  "writing.leave.busy": "Saving…",

  "writing.related.title": "Related Knowledge",
  "writing.related.aria": "Related knowledge",
  "writing.related.selectChapter":
    "Select a chapter to manage related knowledge.",
  "writing.related.loading": "Loading relationships…",
  "writing.related.empty": "No related knowledge entries.",
  "writing.related.add": "Add related entry…",
  "writing.related.outgoing": "Chapter →",
  "writing.related.incoming": "→ Chapter",
  "writing.related.unknownType": "Unknown type",
  "writing.related.deleteTitle": "Delete relationship",
  "writing.related.deleteConfirm":
    "Delete {direction} relationship “{type}” with entry “{name}”?",
  "writing.related.suggestionsTitle": "Possible links",
  "writing.related.suggestionsAria": "Suggested related knowledge",
  "writing.related.suggestionsLoading": "Finding related items…",
  "writing.related.suggestionsEmpty": "No suggestions yet.",

  "writing.relationship.createFromChapter": "Add related knowledge",
  "writing.relationship.edit": "Edit relationship",
  "writing.relationship.createEntry": "Add entry relationship",
  "writing.relationship.createChapter": "Add chapter relationship",
  "writing.relationship.entry": "Knowledge entry",
  "writing.relationship.relatedEntry": "Related entry",
  "writing.relationship.chapter": "Chapter",
  "writing.relationship.direction": "Direction",
  "writing.relationship.type": "Relationship type",
  "writing.relationship.typePlaceholder": "e.g. related_to, mentions",
  "writing.relationship.typeRequired": "Relationship type is required.",
  "writing.relationship.selectEntry": "Select a knowledge entry.",
  "writing.relationship.selectChapter": "Select a chapter.",
  "writing.relationship.loadingEntries": "Loading entries…",
  "writing.relationship.noEntries": "No entries in this project",
  "writing.relationship.noOtherEntries": "No other entries",
  "writing.relationship.loadingChapters": "Loading chapters…",
  "writing.relationship.noChapters": "No chapters in this project",
  "writing.relationship.dir.chapterToEntry": "Chapter → entry",
  "writing.relationship.dir.entryToChapter": "Entry → chapter",
  "writing.relationship.dir.entryToEntry": "This entry → related entry",
  "writing.relationship.dir.entryFromEntry": "Related entry → this entry",
  "writing.relationship.dir.entryToChapterAlt": "This entry → chapter",
  "writing.relationship.dir.chapterToEntryAlt": "Chapter → this entry",

  "knowledge.builtin.character": "Character",
  "knowledge.builtin.location": "Location",
  "knowledge.builtin.event": "Event",
  "knowledge.builtin.object": "Object",
  "knowledge.builtin.organization": "Organization",
  "knowledge.builtin.worldRule": "World Rule",
  "knowledge.builtin.suffix": " (built-in)",

  "knowledge.page.note":
    "Open a project to manage its types and entries. This choice is separate from Writing.",

  "knowledge.workspace.back": "Back to projects",
  "knowledge.workspace.aria.types": "Knowledge types",
  "knowledge.workspace.aria.tags": "Knowledge tags",
  "knowledge.workspace.aria.entries": "Knowledge entries",
  "knowledge.workspace.aria.detail": "Entry detail",
  "knowledge.workspace.aria.graph": "Relationship graph",
  "knowledge.workspace.showFilters": "Show filters",
  "knowledge.workspace.hideFilters": "Hide filters",
  "knowledge.workspace.showEntries": "Show entries",
  "knowledge.workspace.hideEntries": "Hide entries",
  "knowledge.workspace.showDetail": "Show detail",
  "knowledge.workspace.hideDetail": "Hide detail",
  "knowledge.workspace.showGraph": "Show relationship graph",
  "knowledge.workspace.hideGraph": "Hide relationship graph",
  "knowledge.workspace.archivedNotice":
    "This project is archived. Editing is disabled.",
  "knowledge.graph.open": "Relationship graph",
  "knowledge.graph.title": "Relationship graph",
  "knowledge.graph.aria": "Project relationship network",
  "knowledge.graph.hint":
    "Hover or select a node to highlight its links. Drag to pin, double-click to release; scroll to zoom, drag empty space to pan.",
  "knowledge.graph.loading": "Loading graph…",
  "knowledge.graph.empty": "No relationships to show yet.",
  "knowledge.graph.includeSuggestions": "Show suggestions",
  "knowledge.graph.relayout": "Relayout",
  "knowledge.graph.pinnedHint": "Pinned — double-click to release",
  "knowledge.graph.unpin": "Unpin",
  "knowledge.graph.kind.entry": "Entry",
  "knowledge.graph.kind.chapter": "Chapter",
  "knowledge.graph.edge.formal": "Linked",
  "knowledge.graph.edge.suggested": "Suggested",
  "knowledge.graph.listTitle": "Connections",
  "knowledge.graph.listAria": "Relationship adjacency list",
  "knowledge.split.resizeFilters": "Resize filters pane",
  "knowledge.split.resizeDetail": "Resize detail pane",
  "knowledge.split.resizeGraph": "Resize relationship graph pane",
  "knowledge.split.resizeBodyTags": "Resize body and tags panels",
  "knowledge.split.resizeTagsRelationships":
    "Resize tags and relationships panels",

  "knowledge.types.title": "Types",
  "knowledge.types.new": "New type",
  "knowledge.types.loading": "Loading types…",
  "knowledge.types.all": "All types",
  "knowledge.types.builtin": "Built-in",
  "knowledge.types.custom": "Custom",
  "knowledge.types.emptyCustom": "No custom types yet.",
  "knowledge.types.selected": "Selected type",
  "knowledge.types.create": "Create custom type",
  "knowledge.types.edit": "Edit custom type",
  "knowledge.types.nameRequired": "Type name is required.",
  "knowledge.types.schemaBlocked":
    "This type’s field schema cannot be edited until the stored JSON is fixed. Saving is disabled so the schema is not overwritten.",
  "knowledge.types.schemaInvalidPrefix":
    "Stored schema is invalid and cannot be edited safely:",
  "knowledge.types.schemaInvalid":
    "Stored schema is invalid and cannot be edited safely: {reason}",
  "knowledge.types.deleteTitle": "Delete type",
  "knowledge.types.deleteConfirm": "Delete type “{name}”?",
  "knowledge.types.deleteConfirmWithEntries":
    "Delete type “{name}”? It has {count} entries. Entries using this type will also be deleted.",

  "knowledge.fields.title": "Custom fields",
  "knowledge.fields.aria": "Custom fields",
  "knowledge.fields.add": "Add field",
  "knowledge.fields.note":
    "Only entries of this custom type use these fields. Deleting a field here does not erase existing entry values.",
  "knowledge.fields.empty": "No custom fields yet.",
  "knowledge.fields.key": "Key",
  "knowledge.fields.label": "Display name",
  "knowledge.fields.type": "Type",
  "knowledge.fields.keyLocked": "Existing field keys cannot be changed",
  "knowledge.fields.moveUp": "Move up",
  "knowledge.fields.moveDown": "Move down",
  "knowledge.fields.remove": "Remove",
  "knowledge.fields.removeTitle": "Remove field",
  "knowledge.fields.type.text": "Text",
  "knowledge.fields.type.textarea": "Long text",
  "knowledge.fields.type.number": "Number",
  "knowledge.fields.type.boolean": "Boolean",
  "knowledge.fields.keyRequired": "Field {index}: key is required.",
  "knowledge.fields.labelRequired":
    "Field {index}: display name is required.",
  "knowledge.fields.duplicateKey": "Duplicate field key: {key}",

  "knowledge.entries.title": "Entries",
  "knowledge.entries.new": "New entry",
  "knowledge.entries.loading": "Loading entries…",
  "knowledge.entries.empty.title": "No entries",
  "knowledge.entries.empty.description":
    "Create a knowledge entry for this project.",
  "knowledge.entries.create": "Create knowledge entry",
  "knowledge.entries.nameRequired": "Entry name is required.",
  "knowledge.entries.selectType": "Select a knowledge type.",
  "knowledge.entries.deleteConfirm":
    "Delete entry “{name}”? This cannot be undone.",
  "knowledge.entries.deleteConfirmWithRelationships":
    "Delete entry “{name}”? It has {count} relationships, which will also be removed.",
  "knowledge.entries.deleteTitle": "Delete entry",
  "knowledge.entries.deleting": "Deleting…",
  "knowledge.entries.mismatch": "Entry does not belong to this project.",
  "knowledge.entries.loadingOne": "Loading entry…",
  "knowledge.entries.nothing.title": "Nothing selected",
  "knowledge.entries.nothing.description":
    "Select an entry to inspect and edit.",
  "knowledge.entries.detail": "Detail",
  "knowledge.entries.unsaved": "Unsaved changes",
  "knowledge.entries.saved": "Saved",
  "knowledge.entries.summary": "Summary",
  "knowledge.entries.content": "Content (Markdown)",
  "knowledge.entries.customFieldsBlocked":
    "Custom fields cannot be saved safely: {reason} Saving is disabled so the stored JSON is not overwritten.",
  "knowledge.entries.unsafeSave":
    "Cannot save while custom fields data is unsafe: {reason}",
  "knowledge.entries.customFields.typeNotFound":
    "The knowledge type for this entry could not be found.",
  "knowledge.entries.customFields.invalidSchema":
    "The knowledge type schema is invalid ({reason}).",
  "knowledge.entries.customFields.invalidData":
    "Stored custom fields data is invalid ({reason}).",

  "knowledge.schema.invalidJson": "Schema is not valid JSON.",
  "knowledge.schema.rootNotObject": "Schema root must be a JSON object.",
  "knowledge.schema.missingFields": "Schema must include a fields array.",
  "knowledge.schema.unsupportedProperty":
    "Schema contains an unsupported property.",
  "knowledge.schema.fieldsNotArray": "Schema fields must be an array.",
  "knowledge.schema.fieldNotObject": "Each schema field must be a JSON object.",
  "knowledge.schema.fieldMissingProperty":
    "A schema field is missing a required property.",
  "knowledge.schema.fieldPropertyNotString":
    "A schema field property must be a string.",
  "knowledge.schema.fieldPropertyEmpty":
    "A schema field property must not be empty.",
  "knowledge.schema.unsupportedType": "A schema field has an unsupported type.",
  "knowledge.schema.duplicateKey": "Schema has a duplicate field key.",
  "knowledge.schema.keyEmpty": "A schema field key must not be empty.",
  "knowledge.schema.labelEmpty": "A schema field display name must not be empty.",
  "knowledge.schema.generic": "Schema is invalid.",
  "knowledge.customFields.invalidJson": "Custom fields are not valid JSON.",
  "knowledge.customFields.rootNotObject":
    "Custom fields root must be a JSON object.",
  "knowledge.customFields.generic": "Custom fields data is invalid.",

  "knowledge.tags.title": "Tags",
  "knowledge.tags.new": "New tag",
  "knowledge.tags.loading": "Loading tags…",
  "knowledge.tags.all": "All tags",
  "knowledge.tags.empty": "No tags yet.",
  "knowledge.tags.selected": "Selected tag",
  "knowledge.tags.create": "Create tag",
  "knowledge.tags.rename": "Rename tag",
  "knowledge.tags.renameTitle": "Rename",
  "knowledge.tags.nameRequired": "Tag name is required.",
  "knowledge.tags.deleteTitle": "Delete tag",
  "knowledge.tags.deleteConfirm": "Delete tag “{name}”?",
  "knowledge.tags.deleteConfirmUsed":
    "Delete tag “{name}”? It is used by {entries}. Those entries will keep their content; only the tag link will be removed.",
  "knowledge.tags.entryCountOne": "1 entry",
  "knowledge.tags.entryCountMany": "{count} entries",
  "knowledge.tags.onEntry.empty": "No tags on this entry.",
  "knowledge.tags.onEntry.aria": "Entry tags",
  "knowledge.tags.add": "Add tag",
  "knowledge.tags.addPlaceholder": "Add tag…",
  "knowledge.tags.noMore": "No more tags to add",
  "knowledge.tags.remove": "Remove {name}",

  "knowledge.relationships.title": "Relationships",
  "knowledge.relationships.aria": "Entry relationships",
  "knowledge.relationships.loading": "Loading relationships…",
  "knowledge.relationships.empty": "No relationships on this entry.",
  "knowledge.relationships.addEntry": "Add entry relationship…",
  "knowledge.relationships.addChapter": "Add chapter relationship…",
  "knowledge.relationships.outgoing": "Outgoing",
  "knowledge.relationships.incoming": "Incoming",
  "knowledge.relationships.kind.entry": "Entry",
  "knowledge.relationships.kind.chapter": "Chapter",
  "knowledge.relationships.deleteTitle": "Delete relationship",
  "knowledge.relationships.deleteConfirm":
    "Delete {direction} relationship “{type}” with {kind} “{name}”?",

  "knowledge.suggestions.title": "Possible links",
  "knowledge.suggestions.aria": "Suggested relationships",
  "knowledge.suggestions.loading": "Finding related items…",
  "knowledge.suggestions.empty": "No suggestions yet.",
  "knowledge.suggestions.accept": "Link",
  "knowledge.suggestions.dismiss": "Dismiss",
  "knowledge.suggestions.kind.entry": "Entry",
  "knowledge.suggestions.kind.chapter": "Chapter",
  "knowledge.suggestions.reason.chapterMentionsName":
    "Chapter “{chapter_title}” mentions “{name}”",
  "knowledge.suggestions.reason.otherMentionsName":
    "“{other_name}” mentions “{name}”",
  "knowledge.suggestions.reason.focusMentionsName":
    "This entry mentions “{name}”",
  "knowledge.suggestions.reason.sameType":
    "Same knowledge type as “{other_name}”",
  "knowledge.suggestions.reason.sharedTags":
    "Shares {count} tag(s) with “{other_name}”",
  "knowledge.suggestions.reason.fallback": "Suggested link ({code})",

  "search.title": "Search project",
  "search.keyword": "Keyword",
  "search.placeholder": "Search chapters and knowledge…",
  "search.aria.keyword": "Search keyword",
  "search.loading": "Searching…",
  "search.hint": "Type a keyword to search this project.",
  "search.empty": "No results.",
  "search.kind.chapter": "Chapter",
  "search.kind.knowledge": "Knowledge",
  "search.field.title": "Title",
  "search.field.content": "Content",
  "search.field.name": "Name",
  "search.field.summary": "Summary",

  "askAi.title": "Ask AI",
  "askAi.subtitle": "Ask about this project",
  "askAi.question": "Question",
  "askAi.placeholder": "Ask about characters, plot, or notes…",
  "askAi.aria.question": "Question for AI",
  "askAi.ask": "Ask",
  "askAi.asking": "Asking…",
  "askAi.hint": "Ask about this project's saved chapters and notes.",
  "askAi.noAnswer": "No answer came back.",
  "askAi.disclaimer": "AI answers can be wrong — check them against the sources below.",
  "askAi.aria.answer": "AI answer",
  "askAi.sources.title": "Sources",
  "askAi.sources.empty": "No sources were used for this answer.",
  "askAi.sources.opening": "Opening…",
  "askAi.sources.kind.chapter": "Chapter",
  "askAi.sources.kind.knowledge": "Knowledge",
} as const;

export type MessageKey = keyof typeof enUS;
