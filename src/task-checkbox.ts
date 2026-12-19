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
 * Math is skipped as crossnote reads it. Given the lines of the notebook's
 * markdown-it (`blockLinesOf`), a formula block is left to the parser, which
 * shows it as written; a block pair that starts a line where a block begins
 * and has no closer is prose, as the parser made no block of it; and a pair
 * that does not close on its line is looked for on the lines after it, up to
 * the end of its block, where crossnote's inline rule reads too — read as
 * the parser reads them, without the markers of a quote — and no further than
 * a hundred lines or 8 KB after its opener. Two `$` that are currency signs
 * (`R$ 10`, `$HOME or $PATH`) are prose, and a marker between them is still a
 * checkbox. Without the lines of the parser, a block pair with no closer on
 * its line runs on to the following lines: one written in the middle of a
 * line is left at a blank line, and one that starts a line to the end of the
 * note. A notebook that renders no math has none to skip (`mathDelimitersOf`).
 *
 * Code is not touched either. The lines the notebook's markdown-it shows as
 * it finds them — an indented code block, a fence, a raw HTML block, a `:::`
 * fence of code or of a diagram — are left to it (`blockLinesOf`), since
 * markdown is not read inside them; without the lines of the parser, a fence
 * is the scan's own to follow. The text of an inline `<code>` or `<pre>` is
 * left as written, up to its closing tag within the paragraph, which ends
 * where markdown-it begins a block, at a blank line or at a fence; and a code
 * span is read as markdown-it reads it: closed by a run of as many backticks,
 * on its line or on a later line of its block, and a character of the text
 * where no line of its block closes it. Without the lines of the parser,
 * nothing after a run that does not close on its line is made a checkbox, as
 * before. An unfinished `<!--` is a comment only over the lines of its block,
 * up to a line that closes it; where none does, it is text.
 *
 * Lines are counted as VS Code counts them, a lone `\r` being a line break
 * as well, so that a click edits the line and the column the note has.
 */

import {
  isDollarMathSpan,
  type Notebook,
  type NotebookConfig,
} from 'crossnote';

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
  /** An inline `<code>` or `<pre>` whose closing tag is on a later line. */
  codeTag: CodeTag | null;
  /** The backticks of a code span whose closing run is on a later line, or null. */
  codeTicks: string | null;
  /** Lines after this one that lie within a formula or a code span opened on it. */
  carryLines: number;
  inComment: boolean;
}

/** What the lines of the parser say about a line. */
interface BlockContext {
  /** A block begins on the line. */
  begins: boolean;
  /** The text after the line, up to the end of its block; none at its end. */
  after: () => string | undefined;
}

interface Fence {
  char: string;
  len: number;
}

/** The elements whose text markdown-it shows as written. */
const CLOSING_TAGS = {
  code: /<\/code\s*>/i,
  pre: /<\/pre\s*>/i,
};
type CodeTag = keyof typeof CLOSING_TAGS;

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
 * Index of the next run of exactly `len` backticks at or after `from`, as
 * markdown-it closes a code span — a run of another length is text; -1 when
 * there is none. The runs met on the way are appended to `met`, if there is
 * one.
 */
function backtickRun(
  text: string,
  from: number,
  len: number,
  met?: Array<[number, number]>,
): number {
  for (
    let i = text.indexOf('`', from);
    i !== -1;
    i = text.indexOf('`', i + 1)
  ) {
    let end = i;
    while (text[end + 1] === '`') {
      end += 1;
    }
    met?.push([i, end - i + 1]);
    if (end - i + 1 === len) {
      return i;
    }
    i = end;
  }
  return -1;
}

/**
 * Index of the first run of exactly `len` backticks at or after `from` among
 * `runs` (`[start, length]`, in order), as `backtickRun` met them; -1 when
 * there is none.
 */
function runOf(
  runs: Array<[number, number]>,
  from: number,
  len: number,
): number {
  const run = runs.find(([start, length]) => start >= from && length === len);
  return run ? run[0] : -1;
}

/** Whether an opener and a closer make a formula, as crossnote's inline rule reads them. */
function isMathSpan(
  src: string,
  open: number,
  close: number,
  pair: MathPair,
): boolean {
  // Two `$` are a formula only as `isDollarMathSpan` reads them.
  return (
    pair.open !== '$' ||
    pair.close !== '$' ||
    isDollarMathSpan(src, open, close)
  );
}

// How far an inline pair left open on a line is looked for on the lines
// after it: a formula that runs over a line break is short, and a long
// paragraph without a closer on its lines must not cost its square.
const LOOKAHEAD_LINES = 100;
const LOOKAHEAD_CHARACTERS = 8000;

// What markdown-it takes off the start of a line inside a quote before its
// content: the marker of each quote around it, with the space after it.
const QUOTE_MARKERS = /^(?:[ \t]{0,3}>[ \t]?)+/;

/**
 * Index of the next line break of `text` at or after `from` — `\n`, `\r\n`
 * or a lone `\r` — or -1 when there is none.
 */
function newlineAt(text: string, from: number): number {
  const lf = text.indexOf('\n', from);
  const cr = text.indexOf('\r', from);
  return cr !== -1 && (lf === -1 || cr < lf) ? cr : lf;
}

/** The length of the line break that begins `text` at `at`. */
function breakLength(text: string, at: number): number {
  return text[at] === '\r' && text[at + 1] === '\n' ? 2 : 1;
}

/**
 * The lines after a line of `markdown` that begins at `from` (the line
 * `lineNo` + 1), as one text, up to the end of its block: a blank line or a
 * line where the parser begins a block. The markers of a quote are taken off
 * as the parser takes them off, so that a formula is judged by its content.
 * None where no line follows.
 */
function restOfBlock(
  markdown: string,
  from: number,
  lineNo: number,
  lines: BlockLines,
): string | undefined {
  const parts: string[] = [];
  let at = from;
  let size = 0;
  for (let count = 0; count < LOOKAHEAD_LINES; count += 1) {
    const nl = newlineAt(markdown, at);
    const line = markdown.slice(at, nl === -1 ? markdown.length : nl);
    if (
      size >= LOOKAHEAD_CHARACTERS ||
      !line.trim() ||
      lines.beginnings.has(lineNo + 1 + count)
    ) {
      break;
    }
    parts.push(line.replace(QUOTE_MARKERS, ''));
    size += line.length + 1;
    if (nl === -1) {
      break;
    }
    at = nl + breakLength(markdown, nl);
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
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

/** What the notebook's markdown-it says about the lines of a note. */
export interface BlockLines {
  /** Lines it shows as written: an indented code block, a fence, a raw HTML block, a `:::` fence of code or of a diagram, a formula block. Markdown is not read inside them. */
  verbatim: ReadonlySet<number>;
  /** Lines where a block of the page begins: the paragraph of the line before ends there. */
  beginnings: ReadonlySet<number>;
}

/**
 * The lines of `markdown` (counted from 1) that the notebook's markdown-it
 * shows as it finds them, and those where it begins a block.
 */
export function blockLinesOf(md: Notebook['md'], markdown: string): BlockLines {
  const verbatim = new Set<number>();
  const beginnings = new Set<number>();
  for (const token of md.parse(markdown, {})) {
    if (!token.map) {
      continue;
    }
    beginnings.add(token.map[0] + 1);
    const isShownAsWritten =
      token.type === 'code_block' ||
      token.type === 'fence' ||
      token.type === 'html_block' ||
      token.type === 'colon_fence' ||
      token.type === 'math_block';
    if (isShownAsWritten) {
      for (let line = token.map[0] + 1; line <= token.map[1]; line += 1) {
        verbatim.add(line);
      }
    }
  }
  return { verbatim, beginnings };
}

/**
 * Index just after the closing tag of the HTML element `name` (`code`,
 * `pre`) at or after `from`, as markdown-it reads one — of any case, with
 * space before `>`; -1 when the line has none.
 */
function closingTag(line: string, name: CodeTag, from: number): number {
  const match = CLOSING_TAGS[name].exec(line.slice(from));
  return match ? from + match.index + match[0].length : -1;
}

/**
 * Replace task markers in `markdown` with checkbox `<input>` elements.
 * The source file is not changed; `data-checkbox-offset` is the index of
 * `[` on that source line so a click can edit the right token. The lines of
 * `lines` (`blockLinesOf`) are left as they are.
 */
export function renderTaskCheckboxes(
  markdown: string,
  math: MathDelimiters = {},
  lines?: BlockLines,
): string {
  if (!markdown) {
    return markdown;
  }

  const pairs = mathPairs(math);
  // The block after a line, for the scan of the line: where the next line
  // begins (`next`, -1 at the end of the note).
  const contextOf = lines
    ? (lineNo: number, next: number): BlockContext => ({
        begins: lines.beginnings.has(lineNo),
        after: () =>
          next === -1 ? undefined : restOfBlock(markdown, next, lineNo, lines),
      })
    : undefined;
  let out = '';
  let i = 0;
  let lineNo = 0;
  let fence: Fence | null = null;
  let inFrontMatter = false;
  let frontDelim: string | null = null;
  const state: ScanState = {
    mathClose: null,
    mathBounded: false,
    codeTag: null,
    inComment: false,
    carryLines: 0,
    codeTicks: null,
  };

  while (i <= markdown.length) {
    const nl = newlineAt(markdown, i);
    const end = nl === -1 ? markdown.length : nl;
    const newline =
      nl === -1 ? '' : markdown.slice(nl, nl + breakLength(markdown, nl));
    const line = markdown.slice(i, end);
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
      // With the lines of the parser a fence is shown as written by it;
      // without them it is the scan's own to follow.
      const opened = lines ? null : openingFence(line);
      const asWritten = lines?.verbatim.has(lineNo) ?? false;
      const begins = lines?.beginnings.has(lineNo) ?? false;
      // A blank line, a fence or a line where markdown-it begins a block
      // — one it shows as written is one — ends the paragraph an opener
      // was written in.
      if (opened || begins || !line.trim()) {
        if (state.mathBounded) {
          state.mathClose = null;
        }
        state.carryLines = 0;
        state.codeTicks = null;
        state.codeTag = null;
      }
      if (opened) {
        fence = opened;
      }
      if (opened || asWritten || state.carryLines > 0) {
        out += line + newline;
        state.carryLines -= 1;
      } else {
        out +=
          transformLine(
            line,
            lineNo,
            state,
            pairs,
            contextOf?.(lineNo, nl === -1 ? -1 : nl + newline.length),
          ) + newline;
      }
    }

    if (nl === -1) {
      break;
    }
    i = nl + newline.length;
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
  context?: BlockContext,
): string {
  // A pair whose closer is nowhere ahead on the line: no later opener of
  // the pair finds one either, so the line is searched for it only once.
  const exhausted = new Set<MathPair>();
  // A backtick run no line of the block closes: no later run of that length
  // on the line is closed either, so the block is searched once.
  const noRunAfter = new Set<number>();
  // The backtick runs of the line after the first one nothing closes: the
  // walk that found nothing found them all, and a later run is read from
  // them, as a line of runs nothing closes must not cost its square.
  let runs: Array<[number, number]> | null = null;
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (state.codeTicks !== null) {
      const closer = backtickRun(line, i, state.codeTicks.length);
      if (closer === -1) {
        out += line.slice(i);
        break;
      }
      const end = closer + state.codeTicks.length;
      out += line.slice(i, end);
      i = end;
      state.codeTicks = null;
      continue;
    }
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
    if (state.codeTag !== null) {
      const closer = closingTag(line, state.codeTag, i);
      if (closer === -1) {
        out += line.slice(i);
        break;
      }
      out += line.slice(i, closer);
      i = closer;
      state.codeTag = null;
      continue;
    }
    if (line[i] === '`') {
      let len = 1;
      while (line[i + len] === '`') {
        len += 1;
      }
      let closer: number;
      if (runs === null) {
        const met: Array<[number, number]> = [];
        closer = backtickRun(line, i + len, len, met);
        if (closer === -1) {
          runs = met;
        }
      } else {
        closer = runOf(runs, i + len, len);
      }
      if (closer !== -1) {
        const end = closer + len;
        out += line.slice(i, end);
        i = end;
        continue;
      }
      // A code span may close on a later line of its block, as a formula
      // does; where no line of the block closes it, the run is a character
      // of the text.
      const rest =
        context && !noRunAfter.has(len) ? (context.after() ?? '') : '';
      const far = backtickRun(rest, 0, len);
      if (far !== -1) {
        state.codeTicks = '`'.repeat(len);
        state.carryLines = rest.slice(0, far).split('\n').length - 1;
        out += line.slice(i);
        break;
      }
      if (!context) {
        out += line.slice(i);
        break;
      }
      noRunAfter.add(len);
      out += '`'.repeat(len);
      i += len;
      continue;
    }
    if (line.startsWith('<!--', i)) {
      // `<!-->` and `<!--->` are whole comments: their closer shares the
      // dashes of the opener.
      const end = line.indexOf('-->', i + 2);
      if (end !== -1) {
        out += line.slice(i, end + 3);
        i = end + 3;
        continue;
      }
      // A comment may close on a later line of its block. Where no line of
      // it does, markdown-it shows the opener as text.
      const rest = context ? context.after() : undefined;
      if (!context || (rest !== undefined && rest.includes('-->'))) {
        state.inComment = true;
        out += line.slice(i);
        break;
      }
      out += '<!--';
      i += 4;
      continue;
    }
    const pair = pairs.find(({ open }) => line.startsWith(open, i));
    if (pair && !exhausted.has(pair) && !isEscaped(line, i)) {
      const closer = findCloser(line, i + pair.open.length, pair.close);
      if (closer === -1) {
        exhausted.add(pair);
      }
      if (closer !== -1 && isMathSpan(line, i, closer, pair)) {
        const after = closer + pair.close.length;
        out += line.slice(i, after);
        i = after;
        continue;
      }
      if (closer === -1) {
        if (context) {
          // A block pair that starts a line where a block begins is the
          // parser's to show as written. The line is scanned, so the block
          // rule found no closer anywhere. Elsewhere the pair is read by the
          // inline rule, which closes it on a later line of its block or
          // not at all. The two characters before the opener go with it:
          // the rule reads them too.
          const parsers =
            pair.block && context.begins && STARTS_LINE.test(line.slice(0, i));
          const rest = parsers ? undefined : context.after();
          if (rest !== undefined) {
            const start = Math.max(0, i - 2);
            const span = line.slice(start) + '\n' + rest;
            const far = findCloser(
              span,
              i - start + pair.open.length,
              pair.close,
            );
            if (far !== -1 && isMathSpan(span, i - start, far, pair)) {
              state.mathClose = pair.close;
              state.mathBounded = true;
              state.carryLines = span.slice(0, far).split('\n').length - 2;
              out += line.slice(i);
              break;
            }
          }
        } else if (pair.block) {
          // Without the lines of the parser, a block pair runs on to the
          // following lines, as before.
          state.mathClose = pair.close;
          state.mathBounded = !STARTS_LINE.test(line.slice(0, i));
          out += line.slice(i);
          break;
        }
      }
    }
    if (line[i] === '<' && /[A-Za-z/!]/.test(line[i + 1] ?? '')) {
      const end = line.indexOf('>', i + 2);
      if (end === -1) {
        out += line.slice(i);
        break;
      }
      const tag = line.slice(i, end + 1);
      out += tag;
      i = end + 1;
      // The text of `<code>` and `<pre>` is shown as written; `<code/>`
      // opens the element all the same, as a browser reads it.
      const code = /^<(code|pre)[\s/>]/i.exec(tag);
      if (code) {
        const name = code[1].toLowerCase() as CodeTag;
        const closer = closingTag(line, name, i);
        if (closer === -1) {
          state.codeTag = name;
          out += line.slice(i);
          break;
        }
        out += line.slice(i, closer);
        i = closer;
      }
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
      // A marker followed by a colon may be a link reference definition
      // (`[x]: address`); a space is no label, so `[ ]: text` is prose.
      const definition = next === ':' && line[i + 1] !== ' ';
      if (
        next === '(' ||
        next === ']' ||
        definition ||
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
