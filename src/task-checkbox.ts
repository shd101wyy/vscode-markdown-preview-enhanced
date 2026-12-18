/**
 * Render `[ ]`, `[x]`, and `[X]` as checkboxes anywhere on a line, and
 * toggle the exact source token a click refers to.
 *
 * This matches Obsidian's Table Checkbox Renderer: a table cell (or any
 * other spot on the line) can hold several checkboxes, and each click
 * updates that occurrence. `[X]` is included because GFM and the existing
 * list-item checkboxes already treat it as checked. Markers such as
 * `[/]` and `[-]` are left as text — they are not task markers in that
 * plugin or in GFM, and a single character in brackets shows up in
 * ordinary prose.
 *
 * Math is skipped as crossnote reads it: a block pair such as `$$…$$` runs
 * from its opener to its closer, on to the following lines when the line
 * has none, and an inline pair such as `$…$` has to open and close on one
 * line — where a paragraph ends is not visible from the line, and crossnote
 * closes one on a later line of the same paragraph. Two `$` that are
 * currency signs (`R$ 10`, `$HOME or $PATH`) are prose, and a marker
 * between them is still a checkbox. An opener that is written in the middle
 * of a line, as an escaped bracket `\[` is, is closed within its paragraph:
 * the scan leaves that math at a blank line, so one such opener cannot
 * swallow the rest of the note. A notebook that renders no math has none
 * to skip (`mathDelimitersOf`).
 */

import type { NotebookConfig } from 'crossnote';

import { isDollarMathSpan } from './dollar-math-span';

const TASK_MARKER = /^[ xX]$/;

/** `NotebookConfig.mathBlockDelimiters` and `mathInlineDelimiters`. */
export interface MathDelimiters {
  block?: string[][];
  inline?: string[][];
}

interface MathPair {
  open: string;
  close: string;
  /** A block pair with no closer on its line goes on to the next line. */
  block: boolean;
}

interface ScanState {
  /** The closer of the math the scan is inside, or null outside math. */
  mathClose: string | null;
  /** The math was opened inside a line, so a blank line ends it. */
  mathBounded: boolean;
  inComment: boolean;
}

interface Fence {
  char: string;
  len: number;
}

// What may stand before a block of math at the start of a line: spaces,
// quote markers and list markers with the space that makes them markers.
const STARTS_LINE = /^(?:[ \t>]|[-*+][ \t]+|\d{1,9}[.)][ \t]+)*$/;

/**
 * The delimiter pairs to skip — a block pair before an inline one, as
 * crossnote's math rules try them — with crossnote's defaults for a config
 * that lists none. A list that is not one is not read: the scan must not
 * fail a preview over a malformed config.
 */
function mathPairs(math: MathDelimiters): MathPair[] {
  const pair =
    (block: boolean) =>
    ([open, close]: string[]) => ({
      open,
      close,
      block,
    });
  const list = (given: unknown, fallback: string[][]): string[][] =>
    Array.isArray(given) ? given.filter(Array.isArray) : fallback;
  return [
    ...list(math.block, [['$$', '$$']]).map(pair(true)),
    ...list(math.inline, [['$', '$']]).map(pair(false)),
  ].filter(
    ({ open, close }) =>
      typeof open === 'string' && typeof close === 'string' && open && close,
  );
}

/**
 * Index of the first `close` at or after `from`, skipping the character
 * after a backslash as crossnote's math rules do; -1 when there is none.
 */
function findCloser(line: string, from: number, close: string): number {
  for (let i = from; i < line.length; i += 1) {
    if (line.startsWith(close, i)) {
      return i;
    }
    if (line[i] === '\\') {
      i += 1;
    }
  }
  return -1;
}

/**
 * The math for `renderTaskCheckboxes` to skip: the delimiter pairs of a
 * notebook's config, and none when the notebook renders no math
 * (`mathRenderingOption: 'None'`) — there a marker is prose.
 */
export function mathDelimitersOf(
  config?: Partial<
    Pick<
      NotebookConfig,
      'mathRenderingOption' | 'mathBlockDelimiters' | 'mathInlineDelimiters'
    >
  >,
): MathDelimiters {
  if (config?.mathRenderingOption === 'None') {
    return { block: [], inline: [] };
  }
  return {
    block: config?.mathBlockDelimiters,
    inline: config?.mathInlineDelimiters,
  };
}

/**
 * Replace task markers in `markdown` with checkbox `<input>` elements.
 * The source file is not changed; `data-checkbox-offset` is the index of
 * `[` on that source line so a click can edit the right token.
 */
export function renderTaskCheckboxes(
  markdown: string,
  math: MathDelimiters = {},
): string {
  if (!markdown) {
    return markdown;
  }

  const pairs = mathPairs(math);
  let out = '';
  let i = 0;
  let lineNo = 0;
  let fence: Fence | null = null;
  let inFrontMatter = false;
  let frontDelim: string | null = null;
  const state: ScanState = {
    mathClose: null,
    mathBounded: false,
    inComment: false,
  };

  while (i <= markdown.length) {
    const nl = markdown.indexOf('\n', i);
    const end = nl === -1 ? markdown.length : nl;
    let lineEnd = end;
    let newline = '';
    if (nl !== -1) {
      if (lineEnd > i && markdown[lineEnd - 1] === '\r') {
        lineEnd -= 1;
        newline = '\r\n';
      } else {
        newline = '\n';
      }
    }
    const line = markdown.slice(i, lineEnd);
    lineNo += 1;

    if (lineNo === 1 && /^(---|\+\+\+)[ \t]*$/.test(line)) {
      inFrontMatter = true;
      frontDelim = line.trim();
      out += line + newline;
    } else if (inFrontMatter) {
      if (frontDelim && line.trim() === frontDelim) {
        inFrontMatter = false;
      }
      out += line + newline;
    } else if (fence) {
      if (isClosingFence(line, fence)) {
        fence = null;
      }
      out += line + newline;
    } else {
      const opened = openingFence(line);
      // A blank line or a fence ends the paragraph an opener was written in.
      if (state.mathBounded && (opened || !line.trim())) {
        state.mathClose = null;
      }
      if (opened) {
        fence = opened;
        out += line + newline;
      } else {
        out += transformLine(line, lineNo, state, pairs) + newline;
      }
    }

    if (nl === -1) {
      break;
    }
    i = nl + 1;
  }

  return out;
}

/**
 * Toggle the task marker at `offset` (the index of `[`).
 * `[ ]` becomes `[x]`; `[x]` and `[X]` become `[ ]`.
 * Without `offset`, the first `[ ]` on the line is checked, or the first
 * `[x]`/`[X]` is cleared — the historical list-item behavior.
 * Returns undefined when nothing on the line matches.
 */
export function toggleTaskCheckboxLine(
  line: string,
  offset?: number,
): string | undefined {
  if (offset !== undefined) {
    if (!Number.isInteger(offset) || offset < 0 || offset + 3 > line.length) {
      return undefined;
    }
    const token = line.slice(offset, offset + 3);
    if (!isTaskToken(token)) {
      return undefined;
    }
    const next = token[1] === 'x' || token[1] === 'X' ? '[ ]' : '[x]';
    return line.slice(0, offset) + next + line.slice(offset + 3);
  }

  const unchecked = line.indexOf('[ ]');
  if (unchecked >= 0) {
    return line.slice(0, unchecked) + '[x]' + line.slice(unchecked + 3);
  }
  const checked = line.search(/\[[xX]\]/);
  if (checked >= 0) {
    return line.slice(0, checked) + '[ ]' + line.slice(checked + 3);
  }
  return undefined;
}

function isTaskToken(token: string): boolean {
  return (
    token.length === 3 &&
    token[0] === '[' &&
    token[2] === ']' &&
    TASK_MARKER.test(token[1])
  );
}

function openingFence(line: string): Fence | null {
  const match = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match) {
    return null;
  }
  if (match[1][0] === '`' && match[2].includes('`')) {
    return null;
  }
  return { char: match[1][0], len: match[1].length };
}

function isClosingFence(line: string, fence: Fence): boolean {
  const match = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  if (!match) {
    return false;
  }
  return match[1][0] === fence.char && match[1].length >= fence.len;
}

function isEscaped(line: string, index: number): boolean {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && line[i] === '\\'; i--) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

/** A checkbox that sits where a GFM task-list marker sits, so list CSS applies. */
function isLeadingTask(line: string, index: number): boolean {
  return /^(?:[ \t]{0,3}>)*[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+$/.test(
    line.slice(0, index),
  );
}

function checkboxHtml(
  lineNo: number,
  offset: number,
  marker: string,
  leading: boolean,
): string {
  const classes = ['task-list-item-checkbox', 'mpe-task-checkbox'];
  if (leading) {
    classes.push('mpe-task-checkbox-leading');
  }
  const checked = marker === 'x' || marker === 'X';
  const state = marker === ' ' ? 'blank' : marker;
  return `<input type="checkbox" class="${classes.join(' ')}" data-source-line="${lineNo}" data-checkbox-offset="${offset}" data-task-state="${state}"${checked ? ' checked' : ''}>`;
}

function transformLine(
  line: string,
  lineNo: number,
  state: ScanState,
  pairs: MathPair[],
): string {
  // A pair whose closer is nowhere ahead on the line: no later opener of
  // the pair finds one either, so the line is searched for it only once.
  const exhausted = new Set<MathPair>();
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (state.inComment) {
      if (line.startsWith('-->', i)) {
        state.inComment = false;
        out += '-->';
        i += 3;
        continue;
      }
      out += line[i];
      i += 1;
      continue;
    }
    if (state.mathClose !== null) {
      const closer = findCloser(line, i, state.mathClose);
      if (closer === -1) {
        out += line.slice(i);
        break;
      }
      const after = closer + state.mathClose.length;
      out += line.slice(i, after);
      i = after;
      state.mathClose = null;
      continue;
    }
    if (line[i] === '`') {
      let len = 1;
      while (line[i + len] === '`') {
        len += 1;
      }
      const ticks = '`'.repeat(len);
      const closer = line.indexOf(ticks, i + len);
      if (closer === -1) {
        out += line.slice(i);
        break;
      }
      const end = closer + len;
      out += line.slice(i, end);
      i = end;
      continue;
    }
    if (line.startsWith('<!--', i)) {
      const end = line.indexOf('-->', i + 4);
      if (end === -1) {
        state.inComment = true;
        out += line.slice(i);
        break;
      }
      out += line.slice(i, end + 3);
      i = end + 3;
      continue;
    }
    const pair = pairs.find(({ open }) => line.startsWith(open, i));
    if (pair && !exhausted.has(pair) && !isEscaped(line, i)) {
      const closer = findCloser(line, i + pair.open.length, pair.close);
      if (closer === -1) {
        exhausted.add(pair);
      }
      // Two `$` are a formula only as `isDollarMathSpan` reads them.
      const isMath =
        closer !== -1 &&
        (pair.open !== '$' ||
          pair.close !== '$' ||
          isDollarMathSpan(line, i, closer));
      if (isMath) {
        const after = closer + pair.close.length;
        out += line.slice(i, after);
        i = after;
        continue;
      }
      if (closer === -1 && pair.block) {
        state.mathClose = pair.close;
        state.mathBounded = !STARTS_LINE.test(line.slice(0, i));
        out += line.slice(i);
        break;
      }
    }
    if (line[i] === '<' && /[A-Za-z/!]/.test(line[i + 1] ?? '')) {
      const end = line.indexOf('>', i + 2);
      if (end === -1) {
        out += line.slice(i);
        break;
      }
      out += line.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (
      line[i] === '[' &&
      i + 2 < line.length &&
      line[i + 2] === ']' &&
      TASK_MARKER.test(line[i + 1])
    ) {
      const next = line[i + 3];
      const prev = line[i - 1];
      if (
        next === '(' ||
        next === ']' ||
        next === ':' ||
        prev === '!' ||
        prev === '[' ||
        prev === ']' ||
        isEscaped(line, i)
      ) {
        out += line[i];
        i += 1;
        continue;
      }
      out += checkboxHtml(lineNo, i, line[i + 1], isLeadingTask(line, i));
      i += 3;
      continue;
    }
    out += line[i];
    i += 1;
  }
  return out;
}
