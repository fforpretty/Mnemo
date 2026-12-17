export type TextRange = {
  from: number;
  to: number;
};

/** Minimal text-node surface for unit tests (mirrors ProseMirror text nodes). */
export type FindTextNode = {
  text: string;
  /** Document position at the start of this text node. */
  pos: number;
};

export type FindQueryOptions = {
  caseSensitive?: boolean;
};

export function normalizeFindNeedle(
  query: string,
  caseSensitive: boolean,
): string {
  const trimmed = query.replace(/\u00a0/g, " ");
  return caseSensitive ? trimmed : trimmed.toLocaleLowerCase();
}

/**
 * Collect plain-text matches within text nodes. Does not cross node boundaries
 * (same as typical editor find for inline text).
 */
export function collectTextMatches(
  nodes: readonly FindTextNode[],
  query: string,
  options: FindQueryOptions = {},
): TextRange[] {
  const caseSensitive = options.caseSensitive === true;
  const needle = normalizeFindNeedle(query, caseSensitive);
  if (!needle) {
    return [];
  }
  const matches: TextRange[] = [];
  for (const node of nodes) {
    const hay = caseSensitive
      ? node.text
      : node.text.toLocaleLowerCase();
    let idx = 0;
    while (idx <= hay.length - needle.length) {
      const found = hay.indexOf(needle, idx);
      if (found < 0) {
        break;
      }
      matches.push({
        from: node.pos + found,
        to: node.pos + found + needle.length,
      });
      idx = found + Math.max(1, needle.length);
    }
  }
  return matches;
}

/** Index of the first match at or after `pos`, wrapping to 0. */
export function nextMatchIndex(
  matches: readonly TextRange[],
  pos: number,
): number {
  if (matches.length === 0) {
    return -1;
  }
  const found = matches.findIndex((match) => match.from >= pos);
  return found >= 0 ? found : 0;
}

/** Index of the first match strictly before `pos`, wrapping to last. */
export function prevMatchIndex(
  matches: readonly TextRange[],
  pos: number,
): number {
  if (matches.length === 0) {
    return -1;
  }
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    if (matches[i]!.from < pos) {
      return i;
    }
  }
  return matches.length - 1;
}

/**
 * After replacing `replaced` with text of `replacementLength`, shift later
 * match ranges (used when applying replace-all from end to start is preferred;
 * kept for tests / incremental replace).
 */
export function shiftMatchesAfterReplace(
  matches: readonly TextRange[],
  replaced: TextRange,
  replacementLength: number,
): TextRange[] {
  const delta = replacementLength - (replaced.to - replaced.from);
  return matches
    .filter((match) => match.from !== replaced.from || match.to !== replaced.to)
    .map((match) => {
      if (match.from >= replaced.to) {
        return {
          from: match.from + delta,
          to: match.to + delta,
        };
      }
      return match;
    });
}
