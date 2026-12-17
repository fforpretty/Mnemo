import type { MessageKey } from "../../i18n";
import type {
  ChapterEntryRelationshipView,
  EntryRelationshipView,
} from "../../types/relationship";

export type EntryRelationshipRow = {
  kind: "entry";
  relationship: EntryRelationshipView;
};

export type ChapterRelationshipRow = {
  kind: "chapter";
  relationship: ChapterEntryRelationshipView;
};

export type RelationshipRow = EntryRelationshipRow | ChapterRelationshipRow;

export type RelationshipDisplayItem =
  | {
      key: string;
      mode: "single";
      row: RelationshipRow;
    }
  | {
      key: string;
      mode: "mutual";
      outgoing: EntryRelationshipRow;
      incoming: EntryRelationshipRow;
    };

type TranslateFn = (
  key: MessageKey,
  params?: Record<string, string | number>,
) => string;

const KNOWN_TYPE_KEYS: Record<string, MessageKey> = {
  mentions: "knowledge.relationships.type.mentions",
  related_to: "knowledge.relationships.type.relatedTo",
  related: "knowledge.relationships.type.relatedTo",
};

const ACCEPTED_SUGGESTION_RE = /^Accepted suggestion \(([^)]+)\)$/i;

export function counterpartEntryId(row: EntryRelationshipRow): string {
  const rel = row.relationship;
  return rel.direction === "outgoing"
    ? rel.target_entry.id
    : rel.source_entry.id;
}

export function counterpartEntryName(row: EntryRelationshipRow): string {
  const rel = row.relationship;
  return rel.direction === "outgoing"
    ? rel.target_entry.name
    : rel.source_entry.name;
}

/**
 * Collapse entry↔entry out+in pairs with the same counterpart into one
 * “mutual” row. Prefer pairing edges that share the same relationship_type.
 */
export function groupRelationshipRows(
  rows: RelationshipRow[],
): RelationshipDisplayItem[] {
  const entryRows: EntryRelationshipRow[] = [];
  const chapterRows: ChapterRelationshipRow[] = [];
  for (const row of rows) {
    if (row.kind === "entry") {
      entryRows.push(row);
    } else {
      chapterRows.push(row);
    }
  }

  const byCounterpart = new Map<string, EntryRelationshipRow[]>();
  for (const row of entryRows) {
    const id = counterpartEntryId(row);
    const list = byCounterpart.get(id);
    if (list) {
      list.push(row);
    } else {
      byCounterpart.set(id, [row]);
    }
  }

  const items: RelationshipDisplayItem[] = [];

  for (const [, group] of byCounterpart) {
    const outgoing = group.filter(
      (row) => row.relationship.direction === "outgoing",
    );
    const incoming = group.filter(
      (row) => row.relationship.direction === "incoming",
    );
    const usedOut = new Set<string>();
    const usedIn = new Set<string>();

    const tryPair = (preferSameType: boolean) => {
      for (const out of outgoing) {
        if (usedOut.has(out.relationship.id)) {
          continue;
        }
        const match = incoming.find((inn) => {
          if (usedIn.has(inn.relationship.id)) {
            return false;
          }
          if (!preferSameType) {
            return true;
          }
          return (
            inn.relationship.relationship_type ===
            out.relationship.relationship_type
          );
        });
        if (!match) {
          continue;
        }
        usedOut.add(out.relationship.id);
        usedIn.add(match.relationship.id);
        items.push({
          key: `mutual-${out.relationship.id}-${match.relationship.id}`,
          mode: "mutual",
          outgoing: out,
          incoming: match,
        });
      }
    };

    tryPair(true);
    tryPair(false);

    for (const out of outgoing) {
      if (usedOut.has(out.relationship.id)) {
        continue;
      }
      items.push({
        key: `entry-${out.relationship.id}`,
        mode: "single",
        row: out,
      });
    }
    for (const inn of incoming) {
      if (usedIn.has(inn.relationship.id)) {
        continue;
      }
      items.push({
        key: `entry-${inn.relationship.id}`,
        mode: "single",
        row: inn,
      });
    }
  }

  for (const row of chapterRows) {
    items.push({
      key: `chapter-${row.relationship.id}`,
      mode: "single",
      row,
    });
  }

  return items;
}

export function localizeRelationshipType(
  type: string,
  translate: TranslateFn,
): string {
  const key = KNOWN_TYPE_KEYS[type.trim().toLowerCase()];
  return key ? translate(key) : type;
}

/** Hide or localize machine-written accept descriptions. */
export function displayRelationshipDescription(
  description: string | null | undefined,
  translate: TranslateFn,
): string | null {
  const trimmed = (description ?? "").trim();
  if (!trimmed) {
    return null;
  }
  const match = ACCEPTED_SUGGESTION_RE.exec(trimmed);
  if (!match) {
    return trimmed;
  }
  const code = match[1] ?? "";
  return translate("knowledge.relationships.acceptedSuggestion", {
    reason: localizeSuggestionReasonCode(code, translate),
  });
}

function localizeSuggestionReasonCode(
  code: string,
  translate: TranslateFn,
): string {
  switch (code) {
    case "chapter_mentions_name":
      return translate("knowledge.relationships.reasonShort.chapterMentions");
    case "other_mentions_name":
      return translate("knowledge.relationships.reasonShort.otherMentions");
    case "focus_mentions_name":
      return translate("knowledge.relationships.reasonShort.focusMentions");
    case "same_type":
      return translate("knowledge.relationships.reasonShort.sameType");
    case "shared_tags":
      return translate("knowledge.relationships.reasonShort.sharedTags");
    default:
      return code;
  }
}

export function rowsFromDisplayItem(
  item: RelationshipDisplayItem,
): RelationshipRow[] {
  if (item.mode === "single") {
    return [item.row];
  }
  return [item.outgoing, item.incoming];
}
