# UI overhaul verification — Minimal Swiss Workbench

Contract: `docs/DESIGN_SYSTEM.md` v1.0 · Skill: `design-system/mnemo/MASTER.md`

## Pre-delivery (ui-ux-pro-max)

- [x] No emoji-as-icons in chrome (text / existing marks only)
- [x] Hover transitions ~150–200ms on buttons / nav / hits
- [x] Light + dark token parity (`:root` / `[data-theme="dark"]`)
- [x] `:focus-visible` ring via `--color-focus`
- [x] `prefers-reduced-motion` disables non-essential transitions
- [x] Dialog scrim uses `--color-scrim` (no backdrop blur)
- [x] Primary actions use teal, not orange CTA spray
- [ ] Manual: capture Home / Writing / Knowledge / Settings / Search / Ask AI × light+dark

## Automated

- `npm test`
- `npm run typecheck`
- `npm run build`

## Manual smoke

- Open project → edit chapter → save status
- Knowledge create/edit entry
- Search open hit
- Ask AI open (provider configured)
- Theme toggle light/dark
