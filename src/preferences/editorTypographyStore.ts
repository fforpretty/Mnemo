export const EDITOR_FONT_SCALE_STORAGE_KEY = "opalus.editor.fontScale";
export const EDITOR_LINE_HEIGHT_STORAGE_KEY = "opalus.editor.lineHeight";

export type EditorFontScale = "sm" | "md" | "lg";
export type EditorLineHeight = "compact" | "comfortable";

const FONT_SCALES: readonly EditorFontScale[] = ["sm", "md", "lg"];
const LINE_HEIGHTS: readonly EditorLineHeight[] = ["compact", "comfortable"];

const FONT_SCALE_CSS: Record<EditorFontScale, string> = {
  sm: "0.95",
  md: "1.08",
  lg: "1.2",
};

const LINE_HEIGHT_CSS: Record<EditorLineHeight, string> = {
  compact: "1.45",
  comfortable: "1.7",
};

let fontScale: EditorFontScale = "md";
let lineHeight: EditorLineHeight = "comfortable";
const fontListeners = new Set<(value: EditorFontScale) => void>();
const lineListeners = new Set<(value: EditorLineHeight) => void>();

export function isEditorFontScale(value: string): value is EditorFontScale {
  return (FONT_SCALES as readonly string[]).includes(value);
}

export function isEditorLineHeight(value: string): value is EditorLineHeight {
  return (LINE_HEIGHTS as readonly string[]).includes(value);
}

export function getEditorFontScale(): EditorFontScale {
  return fontScale;
}

export function getEditorLineHeight(): EditorLineHeight {
  return lineHeight;
}

export function applyEditorTypography(
  nextFont: EditorFontScale = fontScale,
  nextLine: EditorLineHeight = lineHeight,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null,
): void {
  if (!root) {
    return;
  }
  root.style.setProperty("--editor-font-scale", FONT_SCALE_CSS[nextFont]);
  root.style.setProperty("--editor-line-height", LINE_HEIGHT_CSS[nextLine]);
}

export function setEditorFontScaleState(value: EditorFontScale): void {
  if (fontScale === value) {
    return;
  }
  fontScale = value;
  for (const listener of fontListeners) {
    listener(value);
  }
}

export function setEditorLineHeightState(value: EditorLineHeight): void {
  if (lineHeight === value) {
    return;
  }
  lineHeight = value;
  for (const listener of lineListeners) {
    listener(value);
  }
}

export function subscribeEditorFontScale(
  listener: (value: EditorFontScale) => void,
): () => void {
  fontListeners.add(listener);
  return () => {
    fontListeners.delete(listener);
  };
}

export function subscribeEditorLineHeight(
  listener: (value: EditorLineHeight) => void,
): () => void {
  lineListeners.add(listener);
  return () => {
    lineListeners.delete(listener);
  };
}

export function readStoredEditorFontScale(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): EditorFontScale | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(EDITOR_FONT_SCALE_STORAGE_KEY);
    if (raw && isEditorFontScale(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

export function readStoredEditorLineHeight(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): EditorLineHeight | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(EDITOR_LINE_HEIGHT_STORAGE_KEY);
    if (raw && isEditorLineHeight(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStoredEditorFontScale(
  value: EditorFontScale,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(EDITOR_FONT_SCALE_STORAGE_KEY, value);
  } catch {
    // ignore
  }
}

export function writeStoredEditorLineHeight(
  value: EditorLineHeight,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(EDITOR_LINE_HEIGHT_STORAGE_KEY, value);
  } catch {
    // ignore
  }
}

export function resolveInitialEditorFontScale(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): EditorFontScale {
  return readStoredEditorFontScale(storage) ?? "md";
}

export function resolveInitialEditorLineHeight(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): EditorLineHeight {
  return readStoredEditorLineHeight(storage) ?? "comfortable";
}

export function setAndPersistEditorFontScale(value: EditorFontScale): void {
  writeStoredEditorFontScale(value);
  setEditorFontScaleState(value);
  applyEditorTypography(value, lineHeight);
}

export function setAndPersistEditorLineHeight(value: EditorLineHeight): void {
  writeStoredEditorLineHeight(value);
  setEditorLineHeightState(value);
  applyEditorTypography(fontScale, value);
}

export function bootstrapEditorTypography(): {
  fontScale: EditorFontScale;
  lineHeight: EditorLineHeight;
} {
  const nextFont = resolveInitialEditorFontScale();
  const nextLine = resolveInitialEditorLineHeight();
  setEditorFontScaleState(nextFont);
  setEditorLineHeightState(nextLine);
  applyEditorTypography(nextFont, nextLine);
  return { fontScale: nextFont, lineHeight: nextLine };
}
