# Mnemo — Product Requirements Document

**Version:** 0.2  
**Status:** Aligned with architecture review  
**Project Type:** Open-source Desktop Application

## 1. Product Overview

Mnemo is an open-source, local-first writing and knowledge management application designed primarily for novelists and long-form writers.

It provides a unified workspace for managing writing projects, organizing chapters, maintaining worldbuilding knowledge, and connecting written content with structured reference materials.

Mnemo aims to become a personal writing and knowledge workspace rather than a simple text editor or AI story generator.

The initial MVP is a **novel writing workspace plus a project knowledge base**. Tabletop RPG campaign management, timelines, and similar adjacent workflows are out of MVP scope.

### Product Vision

Help writers organize their creative work, preserve their ideas, and maintain consistency across large and complex writing projects.

### Core Principles

- Local-first: Users can use the application without creating an account.
- Data ownership: Users retain control over their writing and knowledge.
- Structured organization: Writing content and reference knowledge are managed together.
- AI-assisted: AI helps users understand and manage their own creative materials.
- Extensible: The application should support future plugins, integrations, and cloud services after the local core is stable.
- Open-source: The project is developed transparently and welcomes community contributions.

## 2. Target Users

Primary users:

- Novelists
- Long-form fiction writers
- Worldbuilding enthusiasts
- Independent authors

The initial version focuses on individual writers rather than collaborative writing teams.

## 3. Core Modules

### 3.1 Writing Management

Users can create and manage multiple writing projects.

Core requirements:

- Create, rename, and archive projects.
- Organize projects into multiple volumes.
- Organize volumes into hierarchical chapters.
- Create, edit, and delete chapters.
- Write content using a Markdown editor.
- Automatically save editing changes to the local database.
- Track word counts.
- Display chapter and project progress.
- Search writing content.

The chapter hierarchy should support multiple nesting levels.

Chapter autosave must be unobtrusive: persist after a short idle period while typing, and also persist when the user switches chapter or closes the application. The editor should show save status. Unsaved or failed saves must not discard user content silently.

### 3.2 Knowledge Base

Users can create structured entries to manage information related to their writing projects.

Built-in knowledge types should include:

- Characters
- Locations
- Events
- Objects
- Organizations
- World Rules

Users must also be able to create custom knowledge types **within a project**. Built-in types are global and read-only. Knowledge entries always belong to one project. Cross-project knowledge sharing is not part of the MVP.

On a **custom** knowledge type, users may define a small set of typed custom fields (text, long text, number, boolean). Built-in types do not offer user-configurable field definitions. Entries of a custom type can then fill those fields; values are stored with the entry and must not be silently discarded when the type’s field list changes.

Each knowledge entry should support:

- Name
- Type
- Description
- Main content
- Tags
- Custom fields (values driven by the entry’s type schema when that type defines fields)
- Related entries
- Related writing content
- Creation and modification timestamps

The knowledge base should support search, filtering, editing, and linking.

### 3.3 Content Relationships

Writing content and knowledge entries should not exist in isolation.

Users should be able to associate chapters with relevant knowledge entries.

Examples:

- A chapter references several characters.
- A character is associated with multiple locations.
- An event is connected to multiple characters.
- A world rule is referenced by several chapters.

These relationships provide context for future AI features and help writers maintain consistency.

### 3.4 AI Assistant

AI is a **writing-assist** capability for managing and understanding the user's own creative materials. It is not an automatic novel-writing agent.

Core requirements (product direction):

- Read and retrieve relevant writing content.
- Read and retrieve knowledge base entries.
- Answer questions using the user's project context.
- Summarize chapters and knowledge entries.
- Help extract structured knowledge from writing content.
- Identify potential inconsistencies between chapters and established settings.

AI must distinguish between existing project information and generated suggestions.

AI must not silently overwrite, delete, or modify original writing content or knowledge entries.

Any operation that changes user data must require explicit user confirmation.

The AI provider should be replaceable. The application should support configurable API-based models, with local model integration considered for future versions.

AI integration follows after the writing and knowledge workflow is stable. It is not part of the first usable writing MVP, but it is part of the product.

**Phase 5 MVP (delivered through 5.4; ADR-023–026):**

- Project-scoped **read-only** Q&A over **saved** project materials (SQLite Markdown/text only—not unsaved editor drafts).
- Answers include **Sources** for materials actually placed in the model context; users should still verify against originals (the model is not guaranteed to cite correctly).
- Configurable OpenAI-compatible providers; API keys in the OS credential store (not SQLite); Settings → AI Provider for metadata and key set/clear.
- No automatic write-back into chapters or knowledge entries.
- No chat-history persistence in MVP (ephemeral Ask AI dialog).

Summarization, extraction, consistency checks, streaming, embeddings/agents, and any apply-to-document flows remain later and still require confirmation before changing user data.

### 3.5 Data Management

- Store user data locally in SQLite.
- Persist formal business data in SQLite from the moment those features exist. Do not use in-memory or temporary stores as a substitute.
- Support automatic saving of chapter content.
- Support manual backup and restoration.
- Avoid requiring an account for core functionality.
- Keep user data accessible through local files and manual backup.
- Avoid unnecessary external services.

## 4. Platform Requirements

Initial target:

- Windows desktop application.

Future possibilities:

- macOS
- Linux
- Cloud synchronization
- Multi-device access

## 5. MVP Scope

The first usable version should prioritize the following:

1. Desktop application initialization, including local SQLite and migrations.
2. Project management.
3. Volume and hierarchical chapter management.
4. Markdown editing and automatic saving to SQLite.
5. Knowledge base with built-in (global, read-only) and custom (per-project) types.
6. Relationships between chapters and knowledge entries.
7. Application settings persisted in SQLite (Phase 1 gap: Settings UI exists; SQLite AppSettings persistence not shipped yet).
8. Manual backup and restoration of local data.

AI integration should follow after the core writing and knowledge management workflow is stable.

## 6. Non-Goals for Initial Release

The following are explicitly outside the initial MVP scope:

- User registration and login.
- Cloud synchronization.
- Real-time collaborative editing.
- Social features.
- Public publishing platform.
- AI-generated full novels.
- Complex plugin marketplace.
- Mobile applications.
- Tabletop RPG campaign or session management.
- Timeline or chronology modules.
- Cross-project knowledge sharing.

## 7. UX Principles

- Clean and distraction-free interface.
- Clear navigation between projects, chapters, and knowledge.
- Efficient access to frequently used information.
- Minimal interruptions during writing.
- Consistent interaction patterns.
- Important user data must never be lost silently.

## 8. Success Criteria

The MVP should allow a writer to:

1. Create a writing project.
2. Organize it into volumes and nested chapters.
3. Write and automatically save Markdown content.
4. Create and manage characters, locations, events, and other knowledge entries for that project.
5. Connect chapters with related knowledge.
6. Close and reopen the application without losing data.
7. Change application settings and keep them after restart.
8. Back up and restore local project data.
