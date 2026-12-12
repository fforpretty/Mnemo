# Mnemo — Design System

**Version:** 0.1  
**Status:** Confirmed direction (Phase 6.1-B). Tokens and components are **not** implemented in CSS yet.  
**Visual direction:** Editorial Workbench

This document is the product design contract for UI polish. It does not change runtime behavior. Implementation lands in later Phase 6 / UI consistency work.

Related docs: `PRD.md` (product), `ARCHITECTURE.md` (stack), `DECISIONS.md` (ADRs), `ROADMAP.md` (schedule). Do not duplicate those concerns here.

---

## 1. Product visual positioning

Mnemo is a **Windows desktop, local-first** writing and knowledge workspace for novelists and long-form writers.

The UI should feel like a **quiet editorial workbench**: stable panes, readable prose, restrained chrome. Writers spend hours in the Writing and Knowledge workspaces; visual noise is a product defect.

**Editorial Workbench** means:

- Paper-like surfaces and calm neutrals are allowed when they serve reading and writing.
- Structure comes from hierarchy, spacing, and type—not from marketing composition.
- Tools (search, AI, settings) stay secondary to the manuscript and knowledge record.

---

## 2. Design principles

1. **Quiet** — Visual quiet; do not interrupt long creative sessions.
2. **Content-first** — Chapter body (and knowledge entry body) is the visual center.
3. **Desktop-native** — Prefer desktop tool layout and interaction habits over web SaaS patterns.
4. **Editorial** — Evoke an editing desk / writing tool, not a growth product.
5. **Restrained** — No unnecessary decoration, motion, or visual noise.
6. **AI-secondary** — AI is an assistive dialog/tool, never the home-screen identity.

### Explicitly out of direction

- SaaS dashboard aesthetics (stat strips, KPI cards, chart-first shells).
- Marketing landing-page aesthetics (hero, CTA bands, feature grids).
- AI chatbot home aesthetics (conversation-first chrome).
- Meaningless gradients, glassmorphism, nested decorative cards.
- Changing design only to satisfy Hallmark marketing-page gates.

---

## 3. Color system

### 3.1 Current palette analysis (as shipped)

Light (`:root` / `[data-theme="light"]`):

| Token today | Hex | Role today |
|---|---|---|
| `--bg` | `#f3f1ec` | App background (warm paper) |
| `--surface` | `#fbfaf7` | Soft surface |
| `--surface-raised` | `#ffffff` | Raised panel / dialog paper |
| `--sidebar-bg` | `#ebe7df` | Sidebar |
| `--text` | `#1c1b19` | Primary ink |
| `--text-muted` | `#5c5852` | Secondary ink |
| `--border` | `#d8d2c6` | Hairlines |
| `--accent` | `#2f4f4f` | Teal–slate accent |
| `--accent-soft` | `#d9e3e3` | Soft accent wash |
| `--danger` | `#9b1c1c` | Error / destructive |
| `--ok` | `#1f6b3a` | Success |

Dark (`[data-theme="dark"]`):

| Token today | Hex | Role today |
|---|---|---|
| `--bg` | `#161513` | App background |
| `--surface` | `#1e1c19` | Soft surface |
| `--surface-raised` | `#26231f` | Raised panel |
| `--sidebar-bg` | `#12110f` | Sidebar |
| `--text` | `#f0ece4` | Primary ink |
| `--text-muted` | `#a39e94` | Secondary ink |
| `--border` | `#3a3530` | Hairlines |
| `--accent` | `#8fb8b8` | Lighter teal–slate |
| `--accent-soft` | `#243333` | Soft accent wash |
| `--danger` | `#f0a0a0` | Error |
| `--ok` | `#7dca9a` | Success |

**Assessment:** The Teal / Slate accent lineage is appropriate for Editorial Workbench and should be **retained as the starting point**, not replaced for novelty. Warm neutrals support a paper metaphor; keep them if contrast and hierarchy stay clear. Gaps today: no dedicated focus color; some literals outside tokens (hover washes, dialog scrim, dirty-status fallback); dark surfaces sometimes omit explicit text color in the same rule.

### 3.2 Target token names (paired light / dark)

Future CSS should expose these names (values initially migrate from the table above; rename for clarity, do not invent a new brand overnight):

| Spec token | Maps from (approx.) | Purpose |
|---|---|---|
| `--color-bg` | `--bg` | App canvas |
| `--color-surface` | `--surface` | Default content surface |
| `--color-surface-secondary` | `--sidebar-bg` / softer panel | Secondary surface (sidebar, rails) |
| `--color-surface-raised` | `--surface-raised` | Panels, dialogs |
| `--color-ink` | `--text` | Primary text |
| `--color-ink-muted` | `--text-muted` | Secondary text, metadata |
| `--color-border` | `--border` | Borders and dividers |
| `--color-accent` | `--accent` | Selection, primary emphasis, links |
| `--color-accent-soft` | `--accent-soft` | Soft selection / hover wash |
| `--color-danger` | `--danger` | Errors, destructive |
| `--color-success` | `--ok` | Success / healthy status |
| `--color-focus` | *(new)* | Focus ring (may equal accent or a slightly brighter sibling) |
| `--color-scrim` | *(new; today literal)* | Dialog / modal backdrop |

**Rules:**

- Light and dark must define the **same token set**.
- No raw hex/rgb outside the token block after migration (except temporary migration notes).
- Accent usage stays sparse; selected tree rows and primary actions are enough.
- Dirty / error editor status uses `--color-danger`, never a one-off literal.

**Open (not locked):** Exact recalibration of cream warmth vs. contrast; whether `--color-focus` equals accent or a dedicated ring color. Decide during implementation with side-by-side screenshots.

---

## 4. Typography

### 4.1 Roles

| Role | Use | Notes |
|---|---|---|
| **UI font** | Shell, nav, buttons, forms, dialogs, lists | Reliable system sans |
| **Prose font** | Chapter body, long knowledge content | May differ from UI; must handle CJK + Latin |
| **Heading** | Page / panel titles | UI font; limited weight steps |
| **Body** | Descriptions, dialog copy, list secondary lines | UI font |
| **Metadata** | Timestamps, save status, counts | Smaller; muted ink; **sentence case** |
| **Small label** | Field labels, section labels in rails | Smaller; muted; **not** tracked uppercase by default |

### 4.2 Font recommendations (verify before locking)

**UI (default proposal):**

```text
"Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Noto Sans SC", system-ui, sans-serif
```

Rationale: Already close to current `Segoe UI` + system stack; works on Windows; no commercial webfont dependency.

**Prose — two candidate tracks (choose after measured reading sessions):**

| Track | Stack sketch | Pros | Cons |
|---|---|---|---|
| **A. Sans prose** | Same as UI, slightly larger / looser leading | Consistent; excellent CJK defaults | Less “editorial book” feel |
| **B. Serif prose (Latin) + system CJK** | e.g. `"Georgia", "Songti SC", "SimSun", serif` — **only after testing** | Editorial tone for English | Windows CJK serif quality varies; mixed scripts need care |

**Hard constraints:**

- Do not require commercial fonts the user may not have.
- Do not ship a large font download in MVP polish unless separately approved.
- Do not lock a prose face without **real Writing-workspace reading** (EN, ZH, mixed) at typical window sizes.
- Body line-height for prose: start evaluation at **1.6** (UI chrome may stay ~1.4–1.5).
- Writing measure: treat **~65–72ch** as a **verifiable recommendation**, not a hard product lock until tried in the three-pane layout.

### 4.3 Type scale (proposal)

Use rem based on a 16px root. Exact px are targets, not sacred.

| Step | Size | Typical use |
|---|---|---|
| `xs` | 12px | Rare meta; prefer 13px when possible |
| `sm` | 13–14px | Metadata, small labels |
| `md` | 14–15px | UI body, form controls |
| `lg` | 16px | Default chrome body |
| `prose` | 16–18px | Chapter / long entry body |
| `title` | 17–18px | Header / dialog titles |
| `brand` | ~17px | Sidebar wordmark |

Avoid uppercase + tracking as a hierarchy strategy. Wordmarks may keep mild tracking; metadata should not.

---

## 5. Spacing / radius / shadow

### 5.1 Spacing

Base unit: **4px**. Prefer these steps:

| Token | Value | Common use |
|---|---|---|
| `--space-1` | 4px | Tight gaps inside controls |
| `--space-2` | 8px | Compact stacks |
| `--space-3` | 12px | Default inner padding steps |
| `--space-4` | 16px | Panel padding, standard gaps |
| `--space-5` | 24px | Section separation |
| `--space-6` | 32px | Rare large separation |
| `--space-7` | 48px | Exceptional only |

Current CSS often uses rem fractions (`0.35rem`, `0.85rem`, …). Migration should snap toward this scale rather than inventing new micro-values.

### 5.2 Radius

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 4px | Small chips, compact controls |
| `--radius-md` | 6px | Buttons, inputs, tree rows (matches much of today) |
| `--radius-lg` | 8px | Panels, dialogs (matches `--radius` today) |

**Avoid** pill shapes (`999px`) except where the control is inherently a thin splitter/handle. Do not round primary buttons into pills.

### 5.3 Shadow

| Token | Guidance |
|---|---|
| `--shadow-none` | Default for most panels if border already separates |
| `--shadow-float` | Dialogs / popovers only; soft, short, low opacity |

Prefer border + surface step over shadow for in-flow panels. Current single `--shadow` on every `.panel` is heavier than needed for Editorial Workbench; implementation may keep hairline border and reserve shadow for dialogs.

---

## 6. Interaction states

Every interactive control documents these states:

| State | Requirement |
|---|---|
| **default** | Clear affordance without shouting |
| **hover** | Subtle surface or border change; use tokens |
| **active** | Pressed feedback (`:active`); must exist for buttons |
| **focus-visible** | Instant, visible ring via `--color-focus`; never `outline: none` without replacement |
| **disabled** | **Not opacity-only.** Change fill, ink, and `cursor`; keep `disabled` / `aria-disabled` |
| **loading** | Busy label or quiet progress; do not collapse layout |
| **error** | Text + color; associate with the field |
| **selected** | Accent soft wash + accent ink/weight; used in nav, trees, lists |

### Accessibility mandates

- Keyboard reachability for primary flows (nav, tree, dialogs, search, Ask AI).
- Visible focus for all interactive elements, including editor chrome (Milkdown surface may use a container focus treatment if the inner editor clears outline).
- Honor `prefers-reduced-motion: reduce` (no required motion; any transition is opacity/transform only and disabled under reduced motion).
- Light / dark: maintain readable contrast for ink on surfaces and accent on soft washes; verify dirty/error/success status colors in both themes.

---

## 7. Layout norms

### 7.1 App Shell

- Grid: sidebar + main.
- Main: header row + scrollable content.
- Content padding uses spacing scale; avoid competing max-width on writing panes (writing has its own measure inside the center column).

### 7.2 Sidebar

- Brand: compact mark + “Mnemo”; not a marketing hero.
- Nav: sentence-case labels; clear `aria-current`.
- Width: may remain user-stable; **not required to stay fixed at 220px forever**—collapsing or resizing is allowed later if it improves writing focus.
- Active state: `--color-accent-soft` + accent ink.

### 7.3 Header

- Primary: page title.
- Description: optional, muted; do not treat as mandatory marketing subtitle on every page.
- Actions: Search / Ask AI as secondary controls when project context exists; never dominate the shell.

### 7.4 Workspace

- Prefer split panes over card grids.
- One primary focus region per workspace.
- Empty / loading / error occupy the same geometric slot to avoid jumpiness.

### 7.5 Dialog

- Centered modal + scrim token.
- Width steps: default (~28rem) and wide (~40rem)—keep the existing two-step idea.
- Structure: title → body/form → right-aligned actions.
- Focus: trap and Escape behavior should be completed as polish work; visual system assumes a single dialog elevation language for Search, Ask AI, forms, and confirms.

### 7.6 Form

- Label above control.
- Full-width controls in dialogs.
- Shared input border/radius/background tokens.
- Settings, knowledge forms, and writing form dialogs share one recipe.

### 7.7 Empty / Loading / Error

- Short title + one supporting sentence.
- No illustration walls, emoji icons, or decorative empty art in MVP polish.
- Loading: quiet text or indeterminate fine progress; reserve space.
- Error: readable message; destructive actions still require confirmation patterns already used in-app.

---

## 8. Core page norms

### 8.1 Writing Workspace

- Keep the **three-pane** structure (tree / editor / related knowledge).
- Center pane is the visual center; side panes support, not compete.
- Split widths remain user-adjustable; do not force a fixed sidebar width as a design virtue.
- Prose width: validate ~65–72ch inside the center pane before locking.
- Save status: color + text only; **must not change control widths** in a way that shifts the toolbar layout.
- Editor focus treatment must remain visible at the workspace level.

### 8.2 Knowledge Workspace

- Clear hierarchy: type rail → entry list → entry detail.
- Relationships readable as ordinary rows (counterpart, type, description)—**not** uppercase tracked metadata for hierarchy.
- Tags as small chips with shared radius; remove actions always visible enough for pointer and keyboard users.

### 8.3 Settings

- Unified form norms (sections as panels, fields as `.field`-equivalent).
- Appearance / language / autosave controls that are **not** SQLite-persisted must remain honestly labeled as placeholders or incomplete (do not restyle them to look “shipped finished”).
- Data and AI provider sections are real capabilities; visual weight may match importance, but AI must not become the Settings “brand.”

### 8.4 Search and Ask AI

- Dialogs, not routes or home widgets.
- Shared dialog chrome; internal content may differ.
- Ask AI sources list is utilitarian (kind, title, open)—not a chat transcript product surface.

### 8.5 Home

- Quiet overview: recent projects + short guidance.
- Not a dashboard and not an AI prompt stage.

---

## 9. Hallmark applicability

Hallmark ([Nutlope/hallmark](https://github.com/Nutlope/hallmark)) is an **agent design skill**, not a Mnemo runtime dependency. Use it as a linting assistant for polish; do not redesign Mnemo into a Hallmark theme template.

### Apply

| Concern | Why |
|---|---|
| Token consistency | Prevents literal drift and theme bugs |
| Interaction states | Desktop quality and accessibility |
| Accessibility (focus, reduced motion, contrast) | Floor-quality requirements |
| Visual noise checks | Matches Quiet / Restrained |
| Layout & component consistency | Matches Phase 6 UI consistency |

### Do not apply mechanically

| Hallmark-oriented rule | Why it does not bind Mnemo |
|---|---|
| Landing / hero / CTA composition | App shell, not a marketing page |
| Conversion / email-capture endings | Not a product job |
| Forced theme catalog materials | Editorial Workbench is the locked direction |
| Ban-all uppercase | Wordmarks or rare OS-like acronyms may exist; **default** is sentence case for labels |
| Ban-all em dashes | Writing-tool copy may use dashes; do not rewrite user-facing prose for a web copy gate |
| Screen-word budgets meant for heroes | Irrelevant to dense workspaces |
| Stamp comments as a ship requirement | Optional for Hallmark runs; not a product artifact |

When Hallmark `sloplint` reports findings, triage against this document. Prefer **polish / restyle** of the workbench over full redesign.

---

## 10. Explicit non-goals (design)

- Replacing Teal/Slate with a trendy purple, terracotta, or stock indigo system for fashion.
- Introducing Tailwind/shadcn mid-polish solely because `ARCHITECTURE.md` still mentions them historically—the live UI is hand-authored CSS; any stack change needs a separate ADR.
- Glassmorphism, aurora backgrounds, glow accents, emoji-as-icon systems.
- Making Ask AI a persistent primary column.
- Card-in-card decoration and equal “feature tile” grids on Home.
- Shipping webfonts or paid font licenses without an explicit decision.

---

## 11. Implementation notes (for later phases)

Suggested order when UI work is authorized:

1. Token rename + light/dark parity + focus/scrim tokens (CSS only, behavior unchanged).
2. Global interaction states (`:focus-visible`, `:active`, disabled recipe, reduced motion).
3. App shell (sidebar / header hierarchy cleanup).
4. Writing workspace (prose measure trial, status stability, editor focus).
5. Knowledge workspace (metadata casing, relationship rows).
6. Dialog unification (forms, Search, Ask AI).
7. Settings visual alignment (keep honesty about persistence gaps).

Until then, this file is the source of truth for design intent. Code remains authoritative for current behavior.

---

## Document history

| Version | Date | Note |
|---|---|---|
| 0.1 | 2026-12-11 | Phase 6.1-B: Editorial Workbench locked; tokens proposed from current CSS analysis; no CSS migration yet |
`)