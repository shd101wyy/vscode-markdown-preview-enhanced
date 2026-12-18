/**
 * Decide whether the `$` at `open` and the `$` at `close` of `src` delimit
 * inline math, or are currency signs that stay text. A scan that reads a
 * line before crossnote renders it (the task checkbox scan) needs the same
 * answer crossnote gives, or it rewrites the inside of a formula.
 *
 * This is crossnote's `isDollarMathSpan`
 * (crossnote `src/custom-markdown-it-features/math.ts`) as the crossnote
 * release the extension pins has it. crossnote exports it from its package
 * entry since crossnote#701, in the release after the one pinned here: at
 * the next pin bump, import it from `crossnote` in place of this file. Until
 * then the parity test in `test/task-checkbox.test.js` runs crossnote's own
 * rule on the same samples, so a crossnote that decides differently fails
 * there.
 *
 * Without this, any two dollar signs in a paragraph form a formula, so
 * "R$ 10 … R$11" renders everything between them as math. The pair is not
 * math when:
 *
 * - the opener is glued to a letter or digit (`R$`, `US$`) — as in
 *   `@vscode/markdown-it-katex`, VS Code's built-in preview — unless it
 *   starts a TeX sub- or superscript or command (`H$_2$O`, `cm$^{-3}$`);
 * - the span is prose about an amount: it starts with one (`$5`, `$ 5`),
 *   has a space and no TeX (`$5 to $10`); `$5$`, `$2x$` and `$1+1=2$` are
 *   still formulas;
 * - the closer follows a space, as in Pandoc (`$ x $`, `$HOME or $PATH`),
 *   or precedes an amount (`$0.204 … US$ 0,0017`).
 */

// Read as whole code points, so a letter outside the BMP (two UTF-16 units)
// and a combining accent (`café` decomposed) both count.
const ENDS_WITH_WORD_CHAR = /[\p{L}\p{M}\p{N}]$/u;
// What a `$` glued to a word may still open: a TeX sub- or superscript, or
// a command — `H$_2$O`, `cm$^{-3}$`, `90$\degree$`.
const TEX_START = /^[\^_\\{]/;
// Text that reads as an amount right after a `$`: a digit, or a space
// (including a non-breaking one) and a digit — `$5`, `$ 5`.
const AMOUNT = /^(?:\d|\s\d)/;
// TeX that tells a formula from prose: `$1+1=2$`, `$0 \le x \le 1$`.
const TEX_CHARS = /[\\^_{}=+\-*/<>]/;
const SPACE = /\s/;

export function isDollarMathSpan(
  src: string,
  open: number,
  close: number,
): boolean {
  if (
    ENDS_WITH_WORD_CHAR.test(src.slice(Math.max(0, open - 2), open)) &&
    !TEX_START.test(src.slice(open + 1, open + 2))
  ) {
    return false;
  }
  const content = src.slice(open + 1, close);
  if (AMOUNT.test(content) && SPACE.test(content) && !TEX_CHARS.test(content)) {
    return false;
  }
  if (SPACE.test(src.charAt(close - 1))) {
    return false;
  }
  return !AMOUNT.test(src.slice(close + 1, close + 3));
}
