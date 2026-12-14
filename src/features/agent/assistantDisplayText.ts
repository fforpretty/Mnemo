/**
 * Soften model reply markup for plain-text Agent bubbles.
 * Keeps content; unwraps common decorative Markdown the UI does not render.
 */
export function formatAssistantDisplayText(text: string): string {
  let out = text;
  // Unwrap **bold** / __bold__ (repeat for nested light cases).
  for (let i = 0; i < 3; i += 1) {
    const next = out
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1");
    if (next === out) {
      break;
    }
    out = next;
  }
  // ATX headings → plain line text
  out = out.replace(/^#{1,6}\s+/gm, "");
  // Lone decorative ** left from broken pairs
  out = out.replace(/\*\*/g, "");
  return out;
}
