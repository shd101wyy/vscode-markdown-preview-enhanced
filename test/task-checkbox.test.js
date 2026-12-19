/* global suite, test, suiteSetup, suiteTeardown */

/**
 * Unit tests for src/task-checkbox.ts.
 *
 * Checkboxes match Obsidian's Table Checkbox Renderer: `[ ]` and `[x]`
 * anywhere on a line, including several in one table row, each mapped
 * back to its own source token.
 */

const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

// The default math delimiters of the extension's settings (package.json),
// which the notebook's config carries unless a config.js says otherwise.
const MPE_MATH = {
  block: [
    ['$$', '$$'],
    ['\\[', '\\]'],
  ],
  inline: [
    ['$', '$'],
    ['\\(', '\\)'],
  ],
};

let renderTaskCheckboxes;
let mathDelimitersOf;
let blockLinesOf;
let toggleTaskCheckboxLine;
let tmpFile;

function countOf(text, part) {
  return text.split(part).length - 1;
}

function inputAt(html, offset) {
  const marker = `data-checkbox-offset="${offset}"`;
  assert.ok(html.includes(marker), `missing checkbox at offset ${offset}`);
  const at = html.indexOf(marker);
  const start = html.lastIndexOf('<input', at);
  const end = html.indexOf('>', at);
  return html.slice(start, end + 1);
}

// How many `<pre>`/`<code>` elements of a rendered page hold a checkbox.
function checkboxesInCode(page) {
  return [...page.matchAll(/<(pre|code)\b[^>]*>([\s\S]*?)<\/\1>/g)].filter(
    (match) => /<input|&lt;input/.test(match[2]),
  ).length;
}

suite('task checkboxes', function () {
  this.timeout(15000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, '..', 'src', 'task-checkbox.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      write: false,
      logLevel: 'silent',
    });
    tmpFile = path.join(__dirname, '.task-checkbox.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    const loaded = require(tmpFile);
    renderTaskCheckboxes = loaded.renderTaskCheckboxes;
    mathDelimitersOf = loaded.mathDelimitersOf;
    blockLinesOf = loaded.blockLinesOf;
    toggleTaskCheckboxLine = loaded.toggleTaskCheckboxLine;
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  test('renders an unchecked checkbox in the middle of a line', function () {
    const html = renderTaskCheckboxes('foo [ ] bar');
    const box = inputAt(html, 4);
    assert.ok(!box.includes(' checked'));
    assert.ok(box.includes('data-task-state="blank"'));
    assert.ok(box.includes('data-source-line="1"'));
    assert.ok(html.startsWith('foo '));
    assert.ok(html.endsWith(' bar'));
  });

  test('renders a checked checkbox for [x] and [X]', function () {
    for (const marker of ['x', 'X']) {
      const html = renderTaskCheckboxes(`foo [${marker}] bar`);
      const box = inputAt(html, 4);
      assert.ok(box.includes(' checked'));
      assert.ok(box.includes(`data-task-state="${marker}"`));
    }
  });

  test('maps every checkbox on a table row to its own source offset', function () {
    const line = '| [ ] foo | bar [x] |';
    const html = renderTaskCheckboxes(line);
    const first = inputAt(html, 2);
    const second = inputAt(html, 16);
    assert.ok(!first.includes(' checked'));
    assert.ok(second.includes(' checked'));
    assert.ok(!first.includes('mpe-task-checkbox-leading'));
    assert.ok(!second.includes('mpe-task-checkbox-leading'));
    assert.strictEqual(
      toggleTaskCheckboxLine(line, 2),
      '| [x] foo | bar [x] |',
    );
    assert.strictEqual(
      toggleTaskCheckboxLine(line, 16),
      '| [ ] foo | bar [ ] |',
    );
  });

  test('renders several checkboxes in one cell', function () {
    const line = '| [ ] foo [x] bar [ ] |';
    const html = renderTaskCheckboxes(line);
    assert.ok(html.includes('data-checkbox-offset="2"'));
    assert.ok(html.includes('data-checkbox-offset="10"'));
    assert.ok(html.includes('data-checkbox-offset="18"'));
    assert.strictEqual(
      toggleTaskCheckboxLine(line, 10),
      '| [ ] foo [ ] bar [ ] |',
    );
  });

  test('keeps a link in the same cell and still checks the checkbox', function () {
    const line = '| [docs](a.md) | [ ] |';
    const html = renderTaskCheckboxes(line);
    assert.ok(html.includes('[docs](a.md)'));
    assert.ok(html.includes(`data-checkbox-offset="${line.indexOf('[ ]')}"`));
    assert.ok(!html.includes('data-checkbox-offset="2"'));
  });

  test('gives a list-item checkbox the leading class', function () {
    const html = renderTaskCheckboxes('- [ ] milk');
    const box = inputAt(html, 2);
    assert.ok(box.includes('mpe-task-checkbox-leading'));
    const quoted = renderTaskCheckboxes('> - [ ] milk');
    assert.ok(inputAt(quoted, 4).includes('mpe-task-checkbox-leading'));
  });

  test('leaves code, links, images, wikilinks, and escapes as text', function () {
    const samples = [
      'see `[ ]` please',
      'see [x](http://example.com)',
      'see ![x](pic.png)',
      'see [[x]]',
      '[x]: http://example.com',
      'see \\[ ]',
      'callout [!NOTE]',
      'progress [/] and cancelled [-]',
    ];
    for (const sample of samples) {
      assert.strictEqual(renderTaskCheckboxes(sample), sample);
    }
  });

  test('leaves markers inside fenced code and converts the one after', function () {
    const markdown = ['```', '[ ]', '```', 'done [ ]'].join('\n');
    const html = renderTaskCheckboxes(markdown);
    assert.ok(html.startsWith('```\n[ ]\n```\n'));
    assert.ok(html.includes('data-source-line="4"'));
    assert.ok(html.includes('data-checkbox-offset="5"'));
  });

  test('leaves front matter and math and comments alone', function () {
    const markdown = [
      '---',
      'tags: [ ]',
      '---',
      '$$',
      '[ ]',
      '$$',
      '<!--',
      '[x]',
      '-->',
      'real [ ]',
    ].join('\n');
    const html = renderTaskCheckboxes(markdown);
    assert.ok(html.includes('tags: [ ]'));
    assert.ok(html.includes('$$\n[ ]\n$$'));
    assert.ok(html.includes('<!--\n[x]\n-->'));
    assert.ok(html.includes('data-source-line="10"'));
    assert.strictEqual(
      toggleTaskCheckboxLine('real [ ]', 'real [ ]'.indexOf('[ ]')),
      'real [x]',
    );
  });

  test('issue repro: no marker of the note is a checkbox (#2525)', function () {
    // The note of the report: `$…$` on a line, `\[ … \]` over lines and on
    // a line, and `$$ … $$` over lines.
    const lines = [
      '$[x]$',
      '',
      '$\\mathbb E [x]$',
      '',
      '\\[',
      '[x]',
      '\\]',
      '',
      '\\[\\mathbb E [x]\\]',
      '',
      '$$',
      '[x]',
      '$$',
      '',
      'real [ ]',
    ];
    const html = renderTaskCheckboxes(lines.join('\n'), MPE_MATH);
    // Before the fix every formula but the `$$` block held an `<input …>`.
    assert.ok(html.startsWith(lines.slice(0, 13).join('\n')), html);
    assert.strictEqual(html.match(/<input/g).length, 1);
    assert.ok(html.includes('data-source-line="15"'));
  });

  test('leaves inline math on a line alone and checks the markers around it', function () {
    for (const formula of [
      '$[X]$',
      '$x + [ ]$',
      '$a\\$[x]b$',
      '$$a + [x]$$ done',
      '\\( [ ] \\)',
    ]) {
      assert.strictEqual(
        renderTaskCheckboxes(formula, MPE_MATH),
        formula,
        formula,
      );
    }
    const line = '[x] $a+b$ [ ]';
    const html = renderTaskCheckboxes(line);
    assert.ok(html.includes('$a+b$'));
    assert.ok(inputAt(html, 0).includes(' checked'));
    assert.ok(inputAt(html, line.lastIndexOf('[ ]')));
    const after = '\\(a+b\\) [x]';
    assert.ok(inputAt(renderTaskCheckboxes(after, MPE_MATH), 8));
  });

  test('still checks a marker between currency dollar signs', function () {
    const row = '| Burger | $5 [x] | Pizza | $8 [ ] |';
    const html = renderTaskCheckboxes(row, MPE_MATH);
    assert.ok(inputAt(html, row.indexOf('[x]')).includes(' checked'));
    assert.ok(inputAt(html, row.indexOf('[ ]')));
    for (const prose of [
      'R$ 10 [x]',
      '$HOME or $PATH [x]',
      '$x $ [x]',
      '$5 [ ] $10',
      '$5$ [ ]',
      'cm$^{-3}$ [ ]',
      '\\$[x]\\$',
    ]) {
      const output = renderTaskCheckboxes(prose, MPE_MATH);
      assert.strictEqual(
        output.match(/<input/g).length,
        1,
        `${prose}: ${output}`,
      );
      assert.ok(inputAt(output, prose.search(/\[[ xX]\]/)), prose);
    }
  });

  test('follows the math delimiters of the notebook config', function () {
    // With crossnote's own defaults (`$…$` and `$$…$$` alone) the pairs of
    // the extension's settings are prose, and their markers are checked.
    const plain = renderTaskCheckboxes('\\( [ ] \\)\n\n\\[ [x] \\]');
    assert.strictEqual(plain.match(/<input/g).length, 2);
    // A pair of the config's own.
    const custom = { inline: [['<<', '>>']] };
    const line = '<< [ ] >> [x]';
    assert.ok(
      renderTaskCheckboxes(line, custom).endsWith(
        `<input type="checkbox" class="task-list-item-checkbox mpe-task-checkbox" data-source-line="1" data-checkbox-offset="${line.indexOf('[x]')}" data-task-state="x" checked>`,
      ),
    );
  });

  test('a config of delimiters that is not a list is not read', function () {
    assert.strictEqual(
      renderTaskCheckboxes('$[x]$', { block: '$$', inline: 5 }),
      '$[x]$',
    );
    assert.ok(
      renderTaskCheckboxes('$$[x]$$', {
        block: [['$$'], '$$'],
        inline: [],
      }).includes('<input'),
    );
    // A pair whose closer is not a string: the line is scanned as prose.
    const typed = renderTaskCheckboxes('$$[x]$$ then [ ]', {
      block: [['$$', 123]],
      inline: [],
    });
    assert.strictEqual(typed.match(/<input/g).length, 2, typed);
    assert.ok(typed.includes('then <input type="checkbox"'));
  });

  test('an opener written inside a line does not swallow the rest of the note', function () {
    // `\[` is also how prose escapes a bracket. crossnote closes such an
    // opener within its paragraph; at the start of a line it opens a block
    // that runs to its closer, wherever that is.
    const stray = ['use \\[ to escape', '', 'done [x]', '', 'later [ ]'];
    assert.strictEqual(
      renderTaskCheckboxes(stray.join('\n'), MPE_MATH).match(/<input/g).length,
      2,
    );
    // A bullet with no space after it is not a list marker: `-$$` opens no
    // block, and the scan leaves that math at the blank line.
    const bullet = ['-$$ [x] tail', '', 'after [ ]'];
    assert.strictEqual(
      renderTaskCheckboxes(bullet.join('\n'), MPE_MATH).match(/<input/g).length,
      1,
    );
    assert.ok(
      renderTaskCheckboxes('- $$\n[x]\n$$\nafter [ ]', MPE_MATH).includes(
        'after <input type="checkbox"',
      ),
    );
    const block = ['\\[', 'a + b', '', '[x] + c', '\\]', 'after [ ]'];
    const kept = renderTaskCheckboxes(block.join('\n'), MPE_MATH);
    assert.ok(kept.startsWith('\\[\na + b\n\n[x] + c\n\\]'), kept);
    assert.strictEqual(kept.match(/<input/g).length, 1);
    // Inside its paragraph the math still runs over the lines …
    assert.strictEqual(
      renderTaskCheckboxes('text $$x\n+ [x]$$\n[y] [ ]').match(/<input/g)
        .length,
      1,
    );
    // … and a fence ends the paragraph.
    const fenced = ['text $$x', '```', 'code', '```', 'after [ ]'];
    assert.ok(
      inputAt(renderTaskCheckboxes(fenced.join('\n')), 6).includes(
        'data-source-line="5"',
      ),
    );
  });

  test('a line of openers that have no closer is scanned once', function () {
    // Every `\(` would search the rest of the line for `\)`: quadratic, and
    // seconds of the extension host on a long line.
    const line = '\\('.repeat(30000) + ' [x]';
    const started = Date.now();
    const html = renderTaskCheckboxes(line, MPE_MATH);
    assert.ok(inputAt(html, line.indexOf('[x]')).includes(' checked'));
    assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`);
  });

  test('no math is skipped when the notebook renders none', function () {
    const config = {
      mathRenderingOption: 'None',
      mathBlockDelimiters: MPE_MATH.block,
      mathInlineDelimiters: MPE_MATH.inline,
    };
    assert.ok(
      renderTaskCheckboxes('$$\n[ ]\n$$', mathDelimitersOf(config)).includes(
        '<input',
      ),
    );
    const katex = { ...config, mathRenderingOption: 'KaTeX' };
    assert.strictEqual(
      renderTaskCheckboxes('$$\n[ ]\n$$', mathDelimitersOf(katex)),
      '$$\n[ ]\n$$',
    );
    assert.strictEqual(
      renderTaskCheckboxes('\\( [x] \\)', mathDelimitersOf(katex)),
      '\\( [x] \\)',
    );
    // No notebook yet: crossnote's own defaults.
    assert.strictEqual(
      renderTaskCheckboxes('$[x]$', mathDelimitersOf(undefined)),
      '$[x]$',
    );
  });

  test('issue repro: a marker inside code is not a checkbox (#2527)', async function () {
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-code-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const lines = [
        'text',
        '',
        '    code with [x] here',
        '',
        '<pre>literal [x]</pre>',
        '',
        'see <code>a [x] b</code> and [ ] after',
      ];
      const markdown = lines.join('\n');
      const scanned = renderTaskCheckboxes(
        markdown,
        MPE_MATH,
        blockLinesOf(notebook.md, markdown),
      );
      // Before the fix the code block read `code with <input …> here`, and
      // the other two held a checkbox element.
      assert.ok(scanned.startsWith(lines.slice(0, 6).join('\n') + '\n'));
      assert.ok(scanned.includes('<code>a [x] b</code> and <input'));
      assert.strictEqual(scanned.match(/<input/g).length, 1);
      assert.strictEqual(checkboxesInCode(notebook.renderMarkdown(scanned)), 0);
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('leaves what markdown-it shows as written, and checks the rest', async function () {
    // Each sample goes through the scan with the lines markdown-it shows as
    // written, then through crossnote: no code element of the page holds a
    // checkbox, and the markers outside code are the number given.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-code-'),
    );
    const samples = [
      // [markdown, markers checked outside code]
      ['text\n\n    code with [x] here\n\nafter [ ]', 1],
      ['para\n    [x] continued\n', 1], // a lazy continuation is prose
      ['- item\n\n      code [x]\n', 0], // six columns under a bullet: code
      ['- item\n\n    para [x]\n', 1], // four: a paragraph of the item
      ['10. item\n\n    para [x]\n\n      code [ ]\n', 2],
      ['text\n\n\ttab [x] code\n', 0],
      ['- a\n    - b [ ]\n', 1], // a nested list item is prose
      ['> quote\n\n    code [x]\n', 0],
      ['<pre>literal [x]</pre>\n\nafter [ ]', 1],
      ['<pre>a [x]</pre> then [ ]\n\nafter [ ]', 1], // the line is one block
      ['<pre>\na [x]\n\nb [ ]\n</pre>\nafter [ ]', 1],
      ['<div>\n[x] in a div\n</div>\n\nafter [ ]', 1],
      ['<table><tr><td>[x]</td></tr></table>\n\nafter [ ]', 1],
      ['<script>\nvar a = "[x]";\n</script>\n\nafter [ ]', 1],
      ['<!-- c -->\n\n    code [x]\n', 0],
      ['---\na:\n\n    [ ] b\n---\n\nafter [ ]', 1], // front matter
      // An inline element: its text is left as written, up to its closing
      // tag within the paragraph.
      ['see <code>a [x] b</code> and [ ] after', 1],
      ['see <CODE CLASS="x">a [x]</CODE> and [ ]', 1],
      ['<pre><code>a [x]</code></pre> then [ ]', 0], // one HTML block
      ['<pre><code>a [x]</code></pre> then [ ]\n\nafter [ ]', 1],
      ['<code>a\nb [x]</code>\n\nafter [ ]', 1],
      ['<kbd>[x]</kbd> and [ ]', 2], // not a code element
      ['a <b>bold</b> [x]', 1],
      // A block of raw HTML interrupts a paragraph: the line before it is prose.
      ['para [ ]\n<pre>a [x]</pre>\n', 1],
      // An inline `<pre>` is a code element too; a closer may carry space.
      ['see <pre>a [x] b</pre> and [ ]', 1],
      ['see <code>a [x] </code > and [ ]', 1],
      ['see <code>a [x] </CODE> and [ ]', 1], // markdown-it reads any case
      ['</code> text <code>a [x]</code> and [ ]', 1], // a stray closer
      // An element left open ends with its paragraph, a fence or a block.
      ['<code>a [x]\n<pre>b [x]</pre>\n[x] after', 1],
      ['<code>a [x]\n```\n[ ] in a fence\n```\nafter [ ]', 1],
      // An opener written inside a line ends with its paragraph.
      ['use \\[ to escape\n<pre>b [x]</pre>\n[x] after', 1],
      // A `:::` fence of code or of a diagram is code; of anything else, a div of markdown.
      [':::mermaid\ngraph TD\nA --> B[x]\n:::\n\nafter [ ]', 1],
      [':::puml\n[x] -> [ ]\n:::\n', 0],
      [':::python\na [x] b\n:::\n', 1],
      // The paragraph of an element left open ends where markdown-it
      // begins a block, with or without a blank line before it.
      ['see <code>a [x]\ncontinued [ ] here\n\nafter [ ]', 1],
      ['see <code>a [x]\n### heading\n[ ] after', 1],
      ['see <code>a [x]\n***\n[ ] after', 1],
      ['see <code>a [x]\n- item [ ]\n', 1],
      ['see <code>a [x]\n> quote [ ]\n', 1],
      ['> see <code>a [x]\n>\n> more [ ]', 1],
      ['use \\[ to escape\n### heading\n[x] after', 1],
    ];
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      for (const [markdown, checked] of samples) {
        const scanned = renderTaskCheckboxes(
          markdown,
          MPE_MATH,
          blockLinesOf(notebook.md, markdown),
        );
        const page = notebook.renderMarkdown(scanned);
        assert.strictEqual(
          checkboxesInCode(page),
          0,
          `${JSON.stringify(markdown)}: a checkbox in code: ${JSON.stringify(page)}`,
        );
        assert.strictEqual(
          (scanned.match(/<input/g) ?? []).length,
          checked,
          `${JSON.stringify(markdown)}: ${JSON.stringify(scanned)}`,
        );
      }
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('agrees with crossnote on whether a marker is inside math', async function () {
    // `isDollarMathSpan` is crossnote's own (imported since crossnote
    // 0.9.48). crossnote's parser is asked about each sample, so the scan's
    // use of the rule — where it looks for the closer, what it takes for an
    // escape — is held to what the page renders.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const samples = [
        '$[x]$',
        '$\\mathbb E [X]$',
        '$ [ ] $',
        '$x + [ ]$',
        '$a\\$[x]b$',
        '$$a + [ ]$$',
        'R$ 10 [x]',
        '$HOME or $PATH [x]',
        '$x $ [x]',
        '$5 [ ] $10',
        'US$ 5,00 [ ]',
        'cm$^{-3}$ [ ]',
        '\\$[x]\\$',
        'H$_2$O [x]',
        // One sample per clause of the rule.
        'R$a+b [x]$',
        '$5 [x]$',
        '$x [x] $',
        '公式[x]$',
        '$[x]$5',
        '\\$x [x] y$',
        // The pairs of the settings.
        '\\( [x] \\)',
        '\\[\\mathbb E [X]\\]',
        '$$\n[x]\n$$',
        '\\[\n\\mathbb E [x]\n\\]',
        'text \\(a + [ ]\\) then done',
      ];
      for (const sample of samples) {
        const html = notebook.renderMarkdown(sample);
        const formulas = [
          ...html.matchAll(/annotation encoding="application\/x-tex">([^<]*)/g),
        ].map((match) => match[1]);
        const at = sample.search(/\[[ xX]\]/);
        const inMath = formulas.some((formula) =>
          formula.includes(sample.slice(at, at + 3)),
        );
        const checked = renderTaskCheckboxes(sample, MPE_MATH).includes(
          '<input',
        );
        assert.strictEqual(
          checked,
          !inMath,
          `${JSON.stringify(sample)}: crossnote ${inMath ? 'renders' : 'leaves'} the marker ${inMath ? 'inside math' : 'in prose'}`,
        );
      }
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('agrees with crossnote on where a marker lies: a formula or a code span over a line break, a pair left open', async function () {
    // With the lines of the parser the scan reads a pair or a backtick run
    // left open on a line the way crossnote does: closed on a later line of
    // the block, or not closed at all — and a `$$` that starts a line where
    // a block begins is the parser's, which makes a block of it or none.
    // For every sample: the checkboxes the scan makes are the markers that
    // crossnote leaves neither inside a formula nor inside code, and the
    // page shows no tag in a formula or in code. The samples were chosen to
    // break the agreement; each shape that broke it is among them.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    const samples = [
      'The sum $a +\n[ ] b$ is odd.',
      'The sum \\(a +\n[ ] b\\) is odd.',
      '> the sum $a +\n> [ ] b$ end',
      '- the sum $a +\n  [ ] b$ end',
      '> - a $x\n>   [ ] y$ z [ ]',
      'x $a\n[ ] b\n[ ] c$ y [ ] z',
      'x $a\n[ ] b$ y \\(c\n[ ] d\\) z [ ] w',
      'x $a $b\n[ ] c$ y [ ]',
      '[ ] x $a\n[ ] b$ c',
      'x $a\n[ ] b$ and [ ] c',
      'x $a\n[ ] b$$c\n[ ] d$ e [ ]',
      'some text\n$$ x = 1\nmore $$\n[ ] after',
      'a $$ b\nc $ $$ [ ] d',
      'talk $$ x\ny $$ then [ ] buy',
      'talk $$ x [ ] y\nz $$ then [ ] buy',
      'talk $$x [ ] y\nz $$ then [ ] buy',
      'some text\n$$ x = [ ] 1\nmore $$\n[ ] after',
      'some text\n$$x = [ ] 1\nmore $$\n[ ] after',
      // A pair left open at the end of a block is not closed by a later block.
      'x $a\n### [ ] b$ c',
      'x $a\n- [ ] b$ c',
      'x $a\n[ ] b$\n- item',
      'x $a\n[ ] b$\n- [ ] item',
      'x $a\n[ ] b\n### [ ] c$ d',
      '$$\nx = 1\n\n[ ] y\n\n$$\n\n[ ] after',
      '| a | $x |\n| --- | --- |\n| [ ] b$ | c |',
      'x $a +\r\n[ ] b$ y [ ]',
      'costs $a and\n[ ] tax $10 total',
      // Not math, on either side of the scan.
      'The sum $a +\n\n[ ] b$ is odd.',
      'It costs $5 and\n[ ] tax $10 in all.',
      'x $a\n\\$ b [ ] c',
      'x \\(a\n[ ] b$ c',
      'x $a +\n[ ] b',
      'café$x\n[ ] y$ z [ ]',
      'x $a\n[ ] b\n### [ ] heading',
      '$x\r\n[ ] y$\r\n5 z',
      // Left to the parser: no closer anywhere in the note.
      'text\n\n$$ x = [ ] 1\n\n[ ] far below\n\nmore [x]',
      'some text\n$$ x = 1\nmore\n\n[ ] after',
      'x $a\n[ ] b\n```\n[ ] code\n```\n\n[ ] after',
      'x $a\n[ ] b\n<pre>\n[ ] html\n</pre>\n\n[ ] after',
      // Code spans.
      'x $a\n`b$` [ ] c',
      'x `$a`\n[ ] b$ c',
      'a `code\n[ ] span` b [ ]',
      'x `a\n[ ] b\n[ ] c` d [ ]',
      'x ``a ` b\n[ ] c`` d [ ]',
      'x `a\n[ ] b`` c [ ]',
      'it`s `stray [ ] here',
      'a ` b [ ] c\n\n[ ] next paragraph',
      'x `a`\n$y\n[ ] z$ w [ ]',
      'x $a`\n[ ] b$ y [ ]',
      // A space is no label of a link reference definition: prose.
      '[ ]: x [ ] a',
      // Read as the parser reads: a quote, a fence, a comment, a line break.
      '> the sum $a +\n> [ ] b$ end [ ]',
      '> a $x\n> b\n> [ ] c$ d [ ]',
      '\t```\n[ ] prose?\n```\n\nafter [ ]',
      ' \t```\n[ ] prose?\n```\n\nafter [ ]',
      '~~~\n[ ] x\n~~~\n\nafter [ ]',
      '$$\n```\nx\n$$\n\nreal [ ] here',
      'text <!-- start\n\nreal [ ] here',
      'text <!--> mid [x]\n\nlater [ ]',
      'text <!---> mid [x]\n\nlater [ ]',
      'text <!-- a --!> more [x]',
      'a <!-- x\ny --> b [ ]',
      // A run nothing closes, then one that closes on the line.
      'x `a ``b [ ] c`` d [ ]',
      '<CODE>x [ ] y</CODE> [ ]',
      'see <Pre>a [ ] b</pRe> c [ ]',
      'x\r```\r[ ] in code',
      'a\r[ ] b',
      'a [ ] b\r\nc [x] d\r\n\ne [X] f\n\ng [ ] h',
    ];
    // What crossnote's page of the note as written shows as a formula or as code.
    const shown = (html) => {
      const tex = [
        ...html.matchAll(/annotation encoding="application\/x-tex">([^<]*)/g),
      ]
        .map((match) => match[1])
        .join('\n');
      let pre = '';
      const rest = html.replace(/<pre[^>]*>[\s\S]*?<\/pre>/gi, (match) => {
        pre += match;
        return '';
      });
      const code = [...rest.matchAll(/<code>[\s\S]*?<\/code>/gi)]
        .map((match) => match[0])
        .join('\n');
      return tex + pre + code;
    };
    const count = (text, part) => text.split(part).length - 1;
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      for (const sample of samples) {
        const inside = shown(notebook.renderMarkdown(sample));
        const prose = ['[ ]', '[x]', '[X]'].reduce(
          (sum, marker) => sum + count(sample, marker) - count(inside, marker),
          0,
        );
        const scanned = renderTaskCheckboxes(
          sample,
          MPE_MATH,
          blockLinesOf(notebook.md, sample),
        );
        const page = notebook.renderMarkdown(scanned);
        const made = count(scanned, '<input');
        assert.strictEqual(
          made,
          prose,
          `${JSON.stringify(sample)}: crossnote leaves ${prose} marker(s) in prose, the scan made ${made}: ${JSON.stringify(scanned)}`,
        );
        const rawTagInMath = [
          ...page.matchAll(
            /<span class="katex">[\s\S]*?<\/span>\s*<\/span>\s*<\/span>/g,
          ),
        ].some((match) => /<input|&lt;input/.test(match[0]));
        assert.strictEqual(
          rawTagInMath,
          false,
          `${JSON.stringify(sample)}: a checkbox tag inside a formula`,
        );
        assert.strictEqual(
          checkboxesInCode(page),
          0,
          `${JSON.stringify(sample)}: a checkbox tag inside code`,
        );
      }
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('without the lines of the parser, a $$ that never closes runs on, as before', function () {
    const markdown = 'text\n\n$$ x = 1\n\n[ ] far below';
    assert.strictEqual(
      countOf(renderTaskCheckboxes(markdown, MPE_MATH), '<input'),
      0,
    );
  });

  test('leaves a fence or a comment inside a raw HTML block to the parser, and checks what follows', async function () {
    // The scan's own reading of fences and of comments used to run on from a
    // line the parser shows as written: a ``` or an unfinished <!-- there
    // kept every marker after it from being a checkbox.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const linesOf = (markdown) =>
        [
          ...renderTaskCheckboxes(
            markdown,
            MPE_MATH,
            blockLinesOf(notebook.md, markdown),
          ).matchAll(/data-source-line="(\d+)"/g),
        ].map((match) => Number(match[1]));
      assert.deepStrictEqual(
        linesOf('<div>\n```\n[ ] x\n</div>\n\nafter [ ]'),
        [6],
      );
      assert.deepStrictEqual(
        linesOf('<pre>\n```\n[ ] x\n</pre>\n\nafter [ ]'),
        [6],
      );
      assert.deepStrictEqual(
        linesOf('<!--\n\nreal [ ] here\n-->\n\nafter [ ]'),
        [6],
      );
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('a comment goes as far as the line of its paragraph that closes it, and no further', async function () {
    // markdown-it shows `<!--` as text where no line of its block closes it.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const at = (markdown) =>
        [
          ...renderTaskCheckboxes(
            markdown,
            MPE_MATH,
            blockLinesOf(notebook.md, markdown),
          ).matchAll(/data-source-line="(\d+)"/g),
        ].map((match) => Number(match[1]));
      assert.deepStrictEqual(at('a <!-- x\n[ ] y --> b'), []);
      assert.deepStrictEqual(at('a <!-- x\n[ ] y\n\nz [ ] w'), [2, 4]);
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('reads a quote without its markers, as the parser does', function () {
    // The scan used to read the lines of a quote with their `>` markers,
    // which are TeX characters: `$5 to go … c$` — prose to crossnote — was
    // taken for a formula, and the marker between the two had no checkbox.
    const scanned = renderTaskCheckboxes('> $5 to go\n> [ ] c$', MPE_MATH, {
      verbatim: new Set(),
      beginnings: new Set([1]),
    });
    assert.deepStrictEqual(
      [
        ...scanned.matchAll(
          /data-source-line="(\d+)" data-checkbox-offset="(\d+)"/g,
        ),
      ].map((match) => `${match[1]}:${match[2]}`),
      ['2:2'],
    );
  });

  test('a [ ] followed by a colon is prose; [x]: and [X]: may be a link reference definition', function () {
    const at = (markdown) =>
      [
        ...renderTaskCheckboxes(markdown, MPE_MATH).matchAll(
          /data-source-line="(\d+)" data-checkbox-offset="(\d+)"/g,
        ),
      ].map((match) => `${match[1]}:${match[2]}`);
    assert.deepStrictEqual(at('[ ]: note'), ['1:0']);
    assert.deepStrictEqual(at('[x]: https://example.com'), []);
    assert.deepStrictEqual(at('[X]:address'), []);
  });

  test('<code/> and <pre/> open their element, as a browser reads them', function () {
    assert.strictEqual(
      countOf(renderTaskCheckboxes('<code/>a [x] b', MPE_MATH), '<input'),
      0,
    );
    assert.strictEqual(
      countOf(renderTaskCheckboxes('<pre/>a [x] b', MPE_MATH), '<input'),
      0,
    );
    assert.strictEqual(
      countOf(renderTaskCheckboxes('<br/>a [x] b', MPE_MATH), '<input'),
      1,
    );
  });

  test('a lone \r is a line break, so a click finds the line of its marker', async function () {
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const at = (markdown) =>
        [
          ...renderTaskCheckboxes(
            markdown,
            MPE_MATH,
            blockLinesOf(notebook.md, markdown),
          ).matchAll(/data-source-line="(\d+)" data-checkbox-offset="(\d+)"/g),
        ].map((match) => `${match[1]}:${match[2]}`);
      // The second and the sixth line; nothing inside the fence in between.
      assert.deepStrictEqual(at('a\r[ ] b\r```\r[ ] code\r```\r[ ] d'), [
        '2:0',
        '6:0',
      ]);
      assert.deepStrictEqual(at('a [ ] b\r\nc [x] d\r\n\ne [X] f\n\ng [ ] h'), [
        '1:2',
        '2:2',
        '4:2',
        '6:2',
      ]);
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('a long line of backtick runs nothing closes costs its size, not its square', async function () {
    // 1,413 runs of growing length, none closed by a run of its length.
    // Each used to walk the rest of the line: 1.5 s. The walk that finds
    // nothing keeps the runs it met, and the next run reads them.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      let line = '';
      for (let len = 1; len <= 1413; len += 1) {
        line += '`'.repeat(len) + 'a';
      }
      const markdown = line + '\n[ ] after';
      const started = Date.now();
      const scanned = renderTaskCheckboxes(
        markdown,
        MPE_MATH,
        blockLinesOf(notebook.md, markdown),
      );
      const took = Date.now() - started;
      assert.strictEqual(countOf(scanned, '<input'), 1);
      assert.ok(took < 1000, `${took} ms`);
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('looks for the closer of an inline pair no further than 8 KB', async function () {
    // The other bound: lines of any length. A formula that runs over more
    // than 8 KB before its closer is left to its own devices.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const inside = (filler) => {
        const markdown = [
          'start $a',
          '[ ] b',
          ...Array.from({ length: 3 }, () => filler),
          '[ ] c$ end',
        ].join('\n');
        return countOf(
          renderTaskCheckboxes(
            markdown,
            MPE_MATH,
            blockLinesOf(notebook.md, markdown),
          ),
          '<input',
        );
      };
      assert.strictEqual(inside('x'.repeat(2000)), 0);
      assert.strictEqual(inside('x'.repeat(3000)), 2);
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('looks for the closer of an inline pair no further than a hundred lines', async function () {
    // The bound keeps a long paragraph without a closer on its lines from
    // costing its square; a formula that runs over more than a hundred lines
    // is left to its own devices.
    const { Notebook } = require('crossnote');
    const notebookPath = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mpe-task-checkbox-'),
    );
    try {
      const notebook = await Notebook.init({
        notebookPath,
        config: {
          mathBlockDelimiters: MPE_MATH.block,
          mathInlineDelimiters: MPE_MATH.inline,
        },
      });
      const inside = (lines) => {
        const markdown = [
          'start $a',
          ...Array.from({ length: lines }, () => 'x'),
          '[ ] b$ end',
        ].join('\n');
        return countOf(
          renderTaskCheckboxes(
            markdown,
            MPE_MATH,
            blockLinesOf(notebook.md, markdown),
          ),
          '<input',
        );
      };
      assert.strictEqual(inside(50), 0);
      assert.strictEqual(inside(150), 1);
    } finally {
      fs.rmSync(notebookPath, { recursive: true, force: true });
    }
  });

  test('checks [ ] and clears [x] and [X]', function () {
    assert.strictEqual(toggleTaskCheckboxLine('a [ ] b', 2), 'a [x] b');
    assert.strictEqual(toggleTaskCheckboxLine('a [x] b', 2), 'a [ ] b');
    assert.strictEqual(toggleTaskCheckboxLine('a [X] b', 2), 'a [ ] b');
  });

  test('does not edit a stale offset', function () {
    assert.strictEqual(toggleTaskCheckboxLine('a [ ] b', 0), undefined);
    assert.strictEqual(toggleTaskCheckboxLine('a [ ] b', 99), undefined);
  });

  test('without an offset, toggles the first marker on the line', function () {
    assert.strictEqual(
      toggleTaskCheckboxLine('keep [ ] and [x]'),
      'keep [x] and [x]',
    );
    assert.strictEqual(
      toggleTaskCheckboxLine('only [X] here'),
      'only [ ] here',
    );
  });
});
