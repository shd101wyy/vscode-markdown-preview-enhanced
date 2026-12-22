import { parseWikilinks, type WikilinkOccurrence } from 'crossnote';
import type { TextDocument } from 'vscode';

interface WikilinkIndex {
  version: number;
  all: readonly WikilinkOccurrence[];
  byLine: ReadonlyMap<number, readonly WikilinkOccurrence[]>;
}
const cache = new WeakMap<TextDocument, WikilinkIndex>();

/** Link, hover and completion share one parse of the unsaved buffer.
 * A closed document does not keep its source index alive. */
export function wikilinks(document: TextDocument): WikilinkIndex {
  const previous = cache.get(document);
  if (previous && previous.version === document.version) {
    return previous;
  }

  const all = parseWikilinks(document.getText());
  const byLine = new Map<number, WikilinkOccurrence[]>();
  for (const link of all) {
    const entries = byLine.get(link.line);
    if (entries) {
      entries.push(link);
    } else {
      byLine.set(link.line, [link]);
    }
  }
  const index = { version: document.version, all, byLine };
  cache.set(document, index);
  return index;
}
