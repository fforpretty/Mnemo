# OPALUS — Design System

**Version:** 1.3  
**Status:** Active contract  
**Visual direction:** Cream Gallery  
**Skill lineage:** ui-ux-pro-max — NFT Art Gallery / Museum elegance (adapted for desktop workbench; cream palette)

Product contract for UI. Runtime styles: `src/styles.css`, `design-system/opalus/tokens.css`.

**Hallmark is retired.** Do not use Hallmark (skill, lint, redesign, or audit) for OPALUS. UI guidance skill is **ui-ux-pro-max** only; see ADR-027 and ADR-032.

Related: `PRD.md`, `ARCHITECTURE.md`, `DECISIONS.md` (ADR-027, ADR-032), `ROADMAP.md`.

---

## 1. Product visual positioning

OPALUS is a **Windows desktop, local-first** writing and knowledge workspace.

**Cream Gallery** means:

- Exhibition quiet: cream “gallery walls,” espresso ink labels, generous whitespace.
- Content is the artwork (chapter / entry); chrome stays curatorial and thin.
- NFT/Museum *mood* (curated, minimal, art-forward)—**not** a landing page, minting UI, or neon Web3 dashboard.
- Tools (Search, Ask AI, Settings) stay secondary plaques, not the showpiece.

---

## 2. Design principles

1. **Curate** — Few surfaces, clear hierarchy, no decorative clutter.
2. **Cream first** — Warm paper/cream fields dominate light mode.
3. **Ink accent** — Near-black espresso for primary actions; bronze (`#A67C52`) sparingly.
4. **Quiet motion** — Soft fades only; honor `prefers-reduced-motion`.
5. **Local fonts** — System UI + Georgia/CJK serif for prose; no bundled webfonts.
6. **AI-secondary** — Ask AI remains a dialog.

### Out of direction

- Neon crypto / glassmorphism / aurora Web3 chrome.
- Marketing hero, CTA bands, minting flows.
- Loud teal/purple SaaS palettes.
- Pill clusters, emoji icons, heavy multi-layer shadows.
- **Hallmark** themes, floors, sloplint, or redesign flows (permanently retired — ADR-032).

---

## 3. Color (light)

| Role | Hex | Notes |
|---|---|---|
| Background | `#F3EBE0` | Gallery wall cream |
| Surface | `#F7F0E6` | Soft cream |
| Raised / editor | `#FFFAF3` | Exhibition panel |
| Sidebar | `#EBE2D4` | Deeper cream rail |
| Ink / primary | `#1C1917` | Espresso |
| Muted ink | `#7A7164` | Label grey-brown |
| Border | `#E0D4C4` | Soft linen line |
| CTA bronze | `#A67C52` | Rare emphasis |
| Danger | `#B42318` | Warm red |

Dark mode: espresso walls (`#171411`) with cream ink (`#F3EBE0`). Same token names.

---

## 4. Typography

| Role | Stack |
|---|---|
| UI | Segoe UI + CJK system sans |
| Prose | Georgia / Songti SC / SimSun / Noto Serif SC |

Page titles can use slightly larger, lighter weight. Brand / header labels may use restrained uppercase tracking (gallery plaque). Avoid all-caps body copy.

---

## 5. Layout norms

- App shell: cream sidebar + cream main (light); the Agent rail is resizable by dragging its left edge and its width is remembered.
- Writing / Knowledge: edge-to-edge panes; rails vs editor via cream steps, not nested cards.
- Panels & dialogs: one radius scale (cards 8px, panels 12px, chips pill), hairline borders, minimal shadow (dialogs and hovering cards only).
- Project rows: calm exhibition cards — a status chip, quiet metadata, and an explicit primary Open plus icon-only secondary actions.
- Groups (Settings) sit on a responsive auto-fit grid so wide windows stay tidy instead of stretching narrow fields.

---

## 6. Interaction

Visible `:focus-visible` ring (bronze). Disabled ≠ opacity-only. Form errors near fields. No glass blur scrims.

### Icons

Line icons only, from the in-house `components/Icon` set (24px grid, 1.7 stroke, `currentColor`). No emoji or text glyphs (`✎ × ↑ ↓`) as structural icons; icon-only controls always carry an `aria-label`.

### Copy tone

Write for writers, not engineers. Lead with the user's goal, keep sentences short, and avoid jargon (SQLite, JSON, Markdown tooling, credential store) in primary prompts and descriptions. Technical precision is still allowed inside rare edge-case errors.

---

## 7. Non-goals

- Shipping Google Fonts (Poiret One / Didact Gothic remain skill *references* only).
- Tailwind / shadcn without a new ADR.
- Turning Home into an NFT marketplace.

---

## Document history

| Version | Date | Note |
|---|---|---|
| 0.1 | 2026-12-11 | Editorial Workbench (superseded) |
| 1.0 | 2026-12-12 | Minimal Swiss Workbench |
| 1.1 | 2026-12-12 | Cream Gallery (NFT/Museum mood + cream) |
| 1.2 | 2026-12-13 | Unified radius/spacing tokens, SVG icon set, resizable Agent rail, clearer cards, friendlier copy |
