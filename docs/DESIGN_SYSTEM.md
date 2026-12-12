# Mnemo — Design System

**Version:** 1.0  
**Status:** Active contract (ui-ux-pro-max driven)  
**Visual direction:** Minimal Swiss Workbench  
**Skill source:** [ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) → `design-system/mnemo/MASTER.md`

This document is the product design contract. Runtime styles live in `src/styles.css` and `design-system/mnemo/tokens.css`. Do not invent a parallel palette in components.

Related: `PRD.md`, `ARCHITECTURE.md`, `DECISIONS.md` (ADR-027), `ROADMAP.md`.

---

## 1. Product visual positioning

Mnemo is a **Windows desktop, local-first** writing and knowledge workspace.

**Minimal Swiss Workbench** means:

- Clean geometric shell, high contrast type, sparse accent (teal).
- Dense app-shell layout for long sessions (density dial 8).
- Content-first panes; tools (Search, Ask AI, Settings) stay secondary.
- No marketing landing composition, glassmorphism, or emoji-as-icons.

Generated skill style: **Minimalism & Swiss Style**. Product match: Notes & Writing App + Productivity Tool + Knowledge Base.

---

## 2. Design principles

1. **Clarity** — Hierarchy from type, spacing, and selection wash—not decoration.
2. **Density** — Prefer compact desktop chrome; keep prose readable in the center pane.
3. **Quiet motion** — 150–200ms color/opacity only; honor `prefers-reduced-motion`.
4. **Desktop-native** — Side nav + header + workspaces; not mobile bottom-nav or hero CTAs.
5. **AI-secondary** — Ask AI is a dialog tool, never the home identity.
6. **Local-first fonts** — System UI stack for offline; Plus Jakarta Sans is a *reference* only (not bundled).

### Explicitly out of direction

- Landing / Product Demo / hero / CTA-band patterns from the skill (filtered).
- Glassmorphism, aurora, glow, neumorphism, pill clusters.
- Tailwind / shadcn mid-flight (hand-authored CSS only; see ADR-027).
- Hallmark or marketing-page agent skills as design authority.

---

## 3. Color system

Teal focus + optional orange CTA (skill palette), softened backgrounds/borders for long writing.

### 3.1 Light

| Token | Hex | Role |
|---|---|---|
| `--color-primary` / `--color-accent` | `#0D9488` | Selection, links, primary emphasis |
| `--color-on-primary` | `#FFFFFF` | Text on primary fill |
| `--color-secondary` | `#14B8A6` | Secondary emphasis |
| `--color-cta` | `#EA580C` | Rare high-emphasis CTA only |
| `--color-background` / `--color-bg` | `#F4F8F7` | App canvas |
| `--color-surface` | `#FAFCFC` | Soft surface / header |
| `--color-surface-raised` / `--color-card` | `#FFFFFF` | Panels, dialogs |
| `--color-surface-secondary` / `--color-muted` | `#E8F1F4` | Sidebar, rails |
| `--color-ink` / `--color-foreground` | `#134E4A` | Primary text |
| `--color-ink-muted` | `#475569` | Secondary text |
| `--color-border` | `#C8D9D6` | Hairlines (softened vs skill mint border) |
| `--color-accent-soft` | `#D5F5F0` | Selection / hover wash |
| `--color-danger` | `#DC2626` | Error / destructive |
| `--color-success` | `#0F766E` | Success |
| `--color-focus` / `--color-ring` | `#0D9488` | Focus ring |
| `--color-scrim` | `rgb(15 31 30 / 45%)` | Modal backdrop |

### 3.2 Dark

Same token names. Primary lifts to `#2DD4BF`; canvas `#0C1413`; raised `#1A2A28`; border `#2A3F3C`; ink `#E7F5F2`. See `design-system/mnemo/tokens.css`.

### 3.3 Rules

- Light and dark define the **same token set**.
- No raw hex in feature CSS after migration (use tokens).
- Primary buttons use **teal** (`--color-primary`), not orange, for daily actions.
- Orange `--color-cta` is reserved for exceptional emphasis (do not spray across chrome).
- Dirty / error editor status uses `--color-danger`.

---

## 4. Typography

| Role | Stack | Notes |
|---|---|---|
| UI | `Segoe UI`, `PingFang SC`, `Microsoft YaHei UI`, `Noto Sans SC`, `system-ui` | Offline-safe |
| Prose | Same as UI (Track A) | Evaluate serif later; not locked |
| Reference | Plus Jakarta Sans | Skill pairing; not shipped |

Scale (16px root): `xs` 12 · `sm` 13 · `md` 14 · `lg` 15 · `prose` 16–17 · `title` 17–18. Prose line-height ~1.6; chrome ~1.45. Sentence case for labels.

---

## 5. Spacing / radius / shadow / motion

**Density 8** (skill dial):

| Token | Value |
|---|---|
| `--space-xs` … `--space-3xl` | 2 / 4 / 8 / 12 / 16 / 24 / 32 px |

| Radius | Value | Use |
|---|---|---|
| `--radius-sm` | 4px | Chips |
| `--radius-md` | 6px | Buttons, rows |
| `--radius-lg` | 8px | Panels, dialogs |

| Shadow | Use |
|---|---|
| none / border | In-flow panels |
| `--shadow-float` / `--shadow-lg` | Dialogs / popovers only |

| Motion | Value |
|---|---|
| `--motion-fast` | 150ms |
| `--motion-base` | 200ms |

Under `prefers-reduced-motion: reduce`, disable non-essential transitions.

---

## 6. Interaction states

Every interactive control: default · hover · active · focus-visible · disabled (not opacity-only) · loading · error · selected.

**Skill UX mandates (applied):**

- Visible focus ring (`--color-focus`); never `outline: none` without replacement.
- Modal controls stay keyboard-reachable; focus not fully obscured.
- Form errors near fields; summary may complement but not replace inline errors.
- No emoji icons; SVG or text labels only.

---

## 7. Layout norms

### App shell

Sidebar + main; main = header + scrollable content. Dense padding from spacing scale.

### Sidebar

Compact brand + sentence-case nav; active = accent-soft + accent ink.

### Header

Page title; muted description optional; Search / Ask AI as secondary actions.

### Workspaces

Split panes over card grids. Writing: tree / editor / related knowledge. Knowledge: type rail → list → detail. Empty / loading / error share geometry.

### Dialog

Centered + scrim; default ~28rem / wide ~40rem; title → body → right-aligned actions. No backdrop blur (avoid glass).

### Form

Label above control; full-width in dialogs; shared field recipe.

---

## 8. Core page norms

| Surface | Norm |
|---|---|
| Writing | Three-pane; center is visual focus; stable save-status width |
| Knowledge | Clear rail hierarchy; tags as small chips; relationship rows plain |
| Settings | Unified panels; AI section not branded as the page hero |
| Search / Ask AI | Dialogs; utilitarian source lists |
| Home | Quiet recent projects + guidance; not a dashboard |

---

## 9. ui-ux-pro-max applicability

| Apply | Skip / filter |
|---|---|
| Style: Minimalism & Swiss | Landing “Product Demo + Features” pattern |
| Color / type / density dials | Glass / blur modal overlays |
| UX checklist (a11y, focus, forms) | Marketing hero / CTA bands |
| React stack list-key guidance | Bundled Google Fonts (offline) |

Agent workflow: read `design-system/mnemo/MASTER.md`, then this file (this file wins on product adaptations).

---

## 10. Explicit non-goals

- Replacing teal with purple / terracotta fashion palettes.
- Introducing Tailwind or shadcn without a new ADR.
- Making Ask AI a persistent primary column.
- Shipping webfont downloads in MVP polish.

---

## 11. Implementation order

1. Tokens (`tokens.css` + `styles.css` `:root`)
2. Shell + common controls
3. Writing + Knowledge
4. Home / Settings / Search / Ask AI
5. Skill pre-delivery checklist + screenshots

---

## Document history

| Version | Date | Note |
|---|---|---|
| 0.1 | 2026-12-11 | Editorial Workbench (superseded) |
| 1.0 | 2026-12-12 | Minimal Swiss Workbench via ui-ux-pro-max; Hallmark removed |
