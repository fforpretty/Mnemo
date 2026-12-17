import type { ReactElement, SVGProps } from "react";

/**
 * Line-style icon set (24px grid, 1.7 stroke) rendered with currentColor.
 * Keeps icons consistent and themeable so no structural glyph/emoji is used.
 */
export type IconName =
  | "home"
  | "writing"
  | "knowledge"
  | "settings"
  | "search"
  | "sparkles"
  | "plus"
  | "pencil"
  | "trash"
  | "close"
  | "arrowLeft"
  | "arrowUp"
  | "arrowDown"
  | "chevronRight"
  | "chevronDown"
  | "check"
  | "database"
  | "appearance"
  | "editor"
  | "language"
  | "info"
  | "panel"
  | "sidebar"
  | "graph"
  | "grip"
  | "paperclip"
  | "download"
  | "upload";

type IconProps = {
  name: IconName;
  size?: number;
} & Omit<SVGProps<SVGSVGElement>, "name" | "size">;

const PATHS: Record<IconName, ReactElement> = {
  home: (
    <>
      <path d="M3.5 10.5 12 4l8.5 6.5" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M9.75 20v-5.5h4.5V20" />
    </>
  ),
  writing: (
    <>
      <path d="M4 20c0-5 3.5-9 9-12" />
      <path d="M4 20c5 0 9-3.5 12-9" />
      <path d="M14 5.5c1.8-1.3 3.7-1.3 4.5-.5s.8 2.7-.5 4.5" />
      <path d="M12.5 9.5c1.3-.9 2.7-1 3.4-.3" />
    </>
  ),
  knowledge: (
    <>
      <path d="M12 6.5C9.8 5 7.2 4.6 4 5v13c3.2-.4 5.8 0 8 1.5" />
      <path d="M12 6.5C14.2 5 16.8 4.6 20 5v13c-3.2-.4-5.8 0-8 1.5" />
      <path d="M12 6.5v13" />
    </>
  ),
  settings: (
    <>
      <path d="M4 8h8" />
      <circle cx="16" cy="8" r="2.3" />
      <path d="M20 16h-8" />
      <circle cx="8" cy="16" r="2.3" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4.5 4.5" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3.5 13.6 8 18 9.5 13.6 11 12 15.5 10.4 11 6 9.5 10.4 8Z" />
      <path d="M18.5 15.5 19.3 17.7 21.5 18.5 19.3 19.3 18.5 21.5 17.7 19.3 15.5 18.5 17.7 17.7Z" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  pencil: (
    <>
      <path d="M4 20h4l10-10-4-4L4 16Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V4.8h5V7" />
      <path d="M6.5 7 7.4 20h9.2L17.5 7" />
      <path d="M10.5 11v5M13.5 11v5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  arrowLeft: (
    <>
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </>
  ),
  arrowUp: (
    <>
      <path d="M12 19V5" />
      <path d="m6 11 6-6 6 6" />
    </>
  ),
  arrowDown: (
    <>
      <path d="M12 5v14" />
      <path d="m6 13 6 6 6-6" />
    </>
  ),
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.6" />
      <path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6" />
      <path d="M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6" />
    </>
  ),
  appearance: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
    </>
  ),
  editor: (
    <>
      <path d="M4 20h4l9.5-9.5-4-4L4 16Z" />
      <path d="m13 6 4 4" />
      <path d="M14 20h6" />
    </>
  ),
  language: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16" />
      <path d="M12 4c2.2 2.2 3.2 5 3.2 8s-1 5.8-3.2 8c-2.2-2.2-3.2-5-3.2-8S9.8 6.2 12 4Z" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </>
  ),
  panel: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M14.5 4.5v15" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15" />
    </>
  ),
  graph: (
    <>
      <circle cx="6.5" cy="7" r="2.2" />
      <circle cx="17.5" cy="6.5" r="2.2" />
      <circle cx="12" cy="17" r="2.2" />
      <path d="M8.4 8.2 10.4 14.8M15.6 8 13.4 14.8M8.7 7.2h6.6" />
    </>
  ),
  grip: (
    <>
      <path d="M9 5v14" />
      <path d="M15 5v14" />
    </>
  ),
  paperclip: (
    <>
      <path d="M16.5 7.5 9.2 14.8a3.2 3.2 0 0 1-4.5-4.5l8.6-8.6a4.5 4.5 0 0 1 6.4 6.4l-9.2 9.2a5.8 5.8 0 0 1-8.2-8.2l8.1-8.1" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10" />
      <path d="m8 10 4 4 4-4" />
      <path d="M5 18h14" />
    </>
  ),
  upload: (
    <>
      <path d="M12 20V10" />
      <path d="m8 14 4-4 4 4" />
      <path d="M5 6h14" />
    </>
  ),
};

export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
