/** English (US) — canonical key set for MessageKey. */
export const enUS = {
  "errors.generic": "Something went wrong. Please try again.",

  "errors.backup.validation":
    "Backup could not start. Check that the destination is a new file in an existing folder, and that it does not already exist.",
  "errors.backup.io":
    "Backup failed because the destination could not be written. Check disk space and folder permissions, then try again.",
  "errors.backup.database":
    "Backup failed while copying the database. Your current workspace was not changed. Try again, or choose a different destination.",
  "errors.backup.databaseUnavailable":
    "Backup is unavailable because the local database is not ready. Restart Mnemo and try again.",

  "errors.restore.validation":
    "Restore could not start. The selected file is not a valid or compatible Mnemo backup.",
  "errors.restore.aborted":
    "Restore did not finish. Your original database was not replaced and should still be usable.",
  "errors.restore.rolledBack":
    "Restore failed after the switch began, but Mnemo rolled back to your original database. Your workspace should be usable again.",
  "errors.restore.databaseUnavailable":
    "Restore failed and the database could not be recovered automatically. Do not close or repeatedly retry Mnemo. Keep your backup files and contact support for recovery help. Do not assume your data was restored safely.",
  "errors.restore.io":
    "Restore failed due to a file system error. If your workspace still opens normally, your original database was likely not replaced. Otherwise keep your backups and contact support.",
  "errors.restore.database":
    "Restore failed due to a database error. If your workspace still opens normally, your original database was likely not replaced. Otherwise keep your backups and contact support.",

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
    "The system credential store is unavailable. Check Windows Credential Manager access, then retry.",
  "errors.askAi.credentialInvalid":
    "The saved API key is invalid. Set a new key in Settings → AI Provider.",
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
    "Restore will replace your current local database with the selected backup. Mnemo creates a safety copy of the current database before switching. Back up your current data first if you are unsure. Continue?",
  "settings.data.restoreSuccess":
    "Restore succeeded. Applied migrations: {applied}; known migrations: {known}.",
  "settings.data.backupSuccess": "Backup succeeded.",
  "settings.data.title": "Data",
  "settings.data.description": "Local database backup and restore.",
  "settings.data.note":
    "Backup copies the live database to a file you choose. Restore replaces the live database from a backup after confirmation.",
  "settings.data.backup": "Backup",
  "settings.data.restore": "Restore",
  "settings.data.idle": "Backup / Restore idle.",
  "settings.data.backingUp": "Backing up…",
  "settings.data.restoring": "Restoring…",
  "settings.data.backupDialogTitle": "Backup database",
  "settings.data.restoreDialogTitle": "Restore database",
  "settings.data.sqliteFilter": "SQLite database",

  "settings.appearance.title": "Appearance",
  "settings.appearance.description":
    "Choose light, dark, or follow the system.",
  "settings.appearance.note":
    "Theme preference is stored on this device. With System, the UI follows the OS light/dark setting.",
  "settings.appearance.theme": "Theme",
  "settings.appearance.theme.light": "Light",
  "settings.appearance.theme.dark": "Dark",
  "settings.appearance.theme.system": "System",

  "settings.language.title": "Language",
  "settings.language.description": "Interface language preferences.",
  "settings.language.note":
    "Changes apply immediately to the interface. Your choice is remembered on this device.",
  "settings.language.label": "Language",
  "settings.language.aria": "Interface language",

  "settings.editor.title": "Editor",
  "settings.editor.description":
    "Markdown editor and autosave preferences.",
  "settings.editor.note":
    "With autosave off, chapters stay dirty until you save manually.",
  "settings.editor.autosaveEnabled": "Autosave",
  "settings.editor.autosaveHint":
    "When on, chapter edits save automatically after a short delay. When off, only manual save writes to disk.",
  "settings.editor.autosaveDelay": "Autosave delay (ms)",

  "settings.ai.sectionTitle": "AI Provider",
  "settings.ai.sectionDescription":
    "OpenAI-compatible provider metadata and API keys.",
  "settings.ai.note":
    "Configure OpenAI-compatible providers for project Q&A. API keys are stored in the system credential store, never in the local database or this UI.",
  "settings.ai.addProvider": "Add provider",
  "settings.ai.refresh": "Refresh",
  "settings.ai.loading": "Loading providers…",
  "settings.ai.empty.title": "No AI providers yet",
  "settings.ai.empty.description":
    "Add a provider with a base URL and model, then save an API key.",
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
    "Use the API root only (no /v1 or /chat/completions). HTTPS required except loopback HTTP.",
  "settings.ai.model": "Model",
  "settings.ai.supportsTools": "Enable Agent tool calling",
  "settings.ai.supportsToolsNote":
    "Only turn this on when the provider/model actually supports OpenAI-compatible tools. Default is off.",
  "settings.ai.editMetaNote":
    "Editing metadata does not change or reveal the saved API key.",
  "settings.ai.createMetaNote":
    "New providers start disabled. Set an API key after creating.",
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
    "Delete this AI provider configuration? Mnemo will also try to remove its API key from the system credential store. This cannot be undone.",
  "settings.ai.clearApiKeyConfirm":
    "Clear the saved API key for this provider? The configuration will remain, but AI requests will fail until you set a new key.",

  "settings.about.title": "About",
  "settings.about.description": "Application identity.",
  "settings.about.name": "Name",
  "settings.about.version": "Version",
  "settings.about.focus": "Focus",
  "settings.about.focusValue":
    "Local-first novel writing and knowledge workspace",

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

  "header.search": "Search",
  "header.askAi": "Ask AI",
  "header.agent.expand": "Agent",
  "agent.workspace.title": "Agent",
  "agent.workspace.aria": "Agent workspace",
  "agent.workspace.collapse": "Collapse",
  "agent.workspace.projectLoading": "Loading project…",
  "agent.workspace.noProject": "No project selected",
  "agent.workspace.hint":
    "Search this project as you type. Submit to run Agent tools (when enabled) or Ask AI.",
  "agent.workspace.hintUnbound":
    "Choose a project for content search, or submit with Agent tools enabled for global project metadata. Without tools, bind a project to use Ask AI.",
  "agent.workspace.placeholder":
    "Search or ask about this project… (Ctrl+Enter to submit)",
  "agent.workspace.placeholderUnbound":
    "Ask about projects (Agent tools) or select a project…",
  "agent.workspace.toolsUnsupportedUnbound":
    "The active AI provider does not support Agent tools. Bind a project to use read-only Ask AI, or enable tool calling in Settings.",
  "agent.workspace.journalTools": "Tools used: {count}",
  "agent.workspace.submit": "Submit",
  "agent.workspace.submitting": "Working…",
  "agent.proposal.aria": "Pending change proposal",
  "agent.proposal.riskWrite": "Change awaiting confirmation",
  "agent.proposal.riskDanger": "Dangerous change",
  "agent.proposal.confirm": "Confirm",
  "agent.proposal.reject": "Reject",
  "agent.proposal.working": "Applying…",
  "agent.proposal.strongConfirm":
    "I understand this is destructive and cannot be undone.",
  "agent.proposal.diffStats": "{added} line(s) added, {removed} line(s) removed",
  "agent.proposal.before": "Before",
  "agent.proposal.after": "After",
  "agent.proposal.failed": "Could not apply the change. Try again.",
  "agent.picker.title": "Select project",
  "agent.picker.search": "Search projects",
  "agent.picker.loading": "Loading projects…",
  "agent.picker.loadFailed": "Could not load projects. Try again.",
  "agent.picker.noResults": "No projects match your search.",
  "agent.picker.clear": "Clear project binding",
  "agent.picker.archived": "Archived",

  "home.lede":
    "Local-first writing and project knowledge. Open Writing to create or continue a project.",
  "home.recentProjects": "Recent projects",
  "home.loading": "Loading…",
  "home.empty.title": "No projects yet",
  "home.empty.description":
    "Create a project from the Writing page. Projects are stored in the local SQLite database.",
  "home.recentlyEdited": "Recently edited",
  "home.recentlyEdited.description":
    "Chapters and knowledge entries you open will appear here.",
  "home.nothingEdited": "Nothing edited yet.",

  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.create": "Create",
  "common.save": "Save",
  "common.saving": "Saving…",
  "common.edit": "Edit",
  "common.delete": "Delete",
  "common.retry": "Retry",
  "common.open": "Open",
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
    "Create a project to start organizing volumes and chapters. Data is saved locally in SQLite. Archived projects are hidden until you enable the filter above.",
  "writing.projects.emptyFiltered.title": "No projects found",
  "writing.projects.emptyFiltered.description":
    "There are no projects in the database, or none match this filter.",
  "writing.projects.noDescription": "No description",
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

  "writing.workspace.back": "← Back to projects",
  "writing.workspace.chapterNotFound": "Chapter not found in this project.",
  "writing.workspace.properties": "Properties",
  "writing.workspace.propertiesStatus": "Status: {status}",
  "writing.workspace.archivedNotice":
    "This project is archived. Editing is disabled.",
  "writing.workspace.aria.properties": "Chapter properties",

  "writing.tree.title": "Volumes & chapters",
  "writing.tree.aria": "Volumes and chapters",
  "writing.tree.newVolume": "New volume",
  "writing.tree.loading": "Loading structure…",
  "writing.tree.empty.title": "No volumes yet",
  "writing.tree.empty.description":
    "Create a volume, then add nested chapters underneath it.",
  "writing.tree.noChapters": "No chapters in this volume.",
  "writing.tree.expand": "Expand",
  "writing.tree.collapse": "Collapse",
  "writing.tree.moveUp": "Move up",
  "writing.tree.moveDown": "Move down",
  "writing.tree.addChild": "Add child",
  "writing.tree.addChapter": "Add chapter",
  "writing.tree.rename": "Rename",
  "writing.tree.childOf": "Child of “{title}”",
  "writing.tree.rootIn": "Root chapter in “{title}”",
  "writing.tree.editing": "Editing “{title}”",
  "writing.volume.create": "Create volume",
  "writing.volume.edit": "Edit volume",
  "writing.volume.titleRequired": "Volume title is required.",
  "writing.volume.deleteConfirm":
    "Delete volume “{title}”? This will permanently remove {count} chapter(s) in this volume.",
  "writing.volume.deleteConfirmUnsaved":
    "\n\nThe current chapter has unsaved Markdown. Confirming will discard that draft (already-saved content in SQLite for other chapters is unaffected; this volume’s chapters will be deleted).",
  "writing.chapter.create": "Create chapter",
  "writing.chapter.rename": "Rename chapter",
  "writing.chapter.titleRequired": "Chapter title is required.",
  "writing.chapter.deleteConfirm":
    "Delete chapter “{title}”? This will permanently remove {count} chapter(s) including nested children.",
  "writing.chapter.deleteConfirmUnsaved":
    "\n\nThe current chapter has unsaved Markdown. Confirming will discard that draft (content already saved in SQLite for chapters outside this delete is unaffected).",

  "writing.editor.aria": "Editor",
  "writing.editor.title": "Editor",
  "writing.editor.selectHint": "Select a chapter from the tree to edit.",
  "writing.editor.empty.title": "Select a chapter",
  "writing.editor.empty.description":
    "Choose a chapter from the tree to edit Markdown here.",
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
  "writing.related.outgoing": "Outgoing",
  "writing.related.incoming": "Incoming",
  "writing.related.unknownType": "Unknown type",
  "writing.related.deleteConfirm":
    "Delete {direction} relationship “{type}” with entry “{name}”?",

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
    "Open a project to manage its types and entries. This selection is independent from Writing.",

  "knowledge.workspace.back": "← Back to projects",
  "knowledge.workspace.aria.types": "Knowledge types",
  "knowledge.workspace.aria.tags": "Knowledge tags",
  "knowledge.workspace.aria.entries": "Knowledge entries",
  "knowledge.workspace.aria.detail": "Entry detail",
  "knowledge.workspace.archivedNotice":
    "This project is archived. Editing is disabled.",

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
  "knowledge.entries.saved": "Saved in SQLite",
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
  "knowledge.relationships.deleteConfirm":
    "Delete {direction} relationship “{type}” with {kind} “{name}”?",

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
  "askAi.subtitle": "Read-only Q&A for the current project",
  "askAi.question": "Question",
  "askAi.placeholder":
    "Ask about characters, plot, or notes in this project…",
  "askAi.aria.question": "Question for AI",
  "askAi.ask": "Ask",
  "askAi.asking": "Asking…",
  "askAi.hint":
    "Ask a question about this project's saved chapters and knowledge.",
  "askAi.noAnswer": "No answer returned.",
  "askAi.disclaimer":
    "AI suggestions may be inaccurate. Please verify against the cited project materials.",
  "askAi.aria.answer": "AI answer",
  "askAi.sources.title": "Sources",
  "askAi.sources.empty": "No sources were used for this answer.",
  "askAi.sources.opening": "Opening…",
  "askAi.sources.kind.chapter": "Chapter",
  "askAi.sources.kind.knowledge": "Knowledge",
} as const;

export type MessageKey = keyof typeof enUS;
