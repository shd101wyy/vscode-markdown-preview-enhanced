/* global require, module, process */
'use strict';

/**
 * What the web extension has to do in VS Code for the Web, checked the way a
 * user would see it: the command palette, the keyboard, real clicks and wheel
 * events. `run.cjs` starts the workbench and the browser; this is what is
 * checked in its page.
 *
 * A run on the desktop does not cover this. On the web crossnote and its Node
 * dependencies are bundled for the browser, the extension runs in a web
 * worker, and a file of the note reaches the preview through the file system
 * of the workspace.
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The modifier of the keyboard shortcuts of VS Code: Cmd on macOS, Ctrl
 * elsewhere.
 */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

async function until(probe, predicate, timeout = 10000, step = 200) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeout) {
    try {
      last = await probe();
      if (predicate(last)) return last;
    } catch (error) {
      last = String(error).slice(0, 120);
    }
    await sleep(step);
  }
  throw new Error(
    `not reached within ${timeout} ms (last: ${JSON.stringify(last)})`,
  );
}

/** What the editor of the note shows and where its cursor is. */
const EDITOR_STATE = () => {
  const editors = Array.from(document.querySelectorAll('.monaco-editor'))
    .map((e) => ({ e, n: e.querySelectorAll('.view-lines .view-line').length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  if (!editors.length) return null;
  const ed = editors[0].e;
  // What is in view: the editor's scrollable part. The `.view-lines` under
  // it is the whole of the scrolled text, as tall as the note.
  const viewport = (
    ed.querySelector('.monaco-scrollable-element.editor-scrollable') || ed
  ).getBoundingClientRect();
  const nums = Array.from(
    ed.querySelectorAll('.margin-view-overlays .line-numbers'),
  );
  const inView = nums
    .map((n) => {
      const r = n.getBoundingClientRect();
      return {
        line: parseInt(n.textContent, 10),
        middle: r.top + r.height / 2,
      };
    })
    .filter((t) => t.middle > viewport.top && t.middle < viewport.bottom);
  // The status bar says where the cursor is: "Ln 100, Col 1".
  const status = Array.from(document.querySelectorAll('.statusbar-item'))
    .map((e) => e.textContent.replace(/\s+/g, ' '))
    .find((t) => /Ln \d+, Col \d+/.test(t));
  const statusMatch = status ? /Ln (\d+), Col (\d+)/.exec(status) : null;
  return {
    statusCursor: statusMatch
      ? {
          line: parseInt(statusMatch[1], 10),
          column: parseInt(statusMatch[2], 10),
        }
      : null,
    cursorLine: statusMatch ? parseInt(statusMatch[1], 10) : null,
    firstVisibleLine: inView.length ? inView[0].line : null,
    lastVisibleLine: inView.length ? inView[inView.length - 1].line : null,
  };
};

/** The rect of the webview that is shown. */
const WEBVIEW_RECT = () => {
  const el =
    Array.from(document.querySelectorAll('iframe.webview')).find(
      (f) => f.offsetWidth > 400,
    ) || document.querySelector('iframe.webview');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
};

/** The editor groups with their tabs and their active tab. */
const EDITOR_GROUPS = () =>
  Array.from(document.querySelectorAll('.editor-group-container')).map((g) => ({
    active: ((g.querySelector('.tab.active') || {}).textContent || '').trim(),
    tabs: Array.from(g.querySelectorAll('.tab')).map((t) =>
      (t.textContent || '').trim(),
    ),
  }));

module.exports = async function runChecks(workbench, { check, note, shot }) {
  const innerHeight = await workbench.evaluate(() => window.innerHeight);

  /**
   * The page of the preview, reached through the frame of VS Code's webview.
   * On the web that frame holds the extension's page in an inner iframe
   * (`#active-frame`, of the same origin), and Playwright does not always
   * list the inner one among the frames: a function is run against the inner
   * page with its `document` and `window` given to it.
   */
  const pageOf = (outer) => ({
    evaluate: (fn, arg) =>
      outer.evaluate(
        ({ source, arg }) => {
          const inner = document.getElementById('active-frame');
          const win = inner && inner.contentWindow;
          if (!win || !win.document) return undefined;
          return new Function(
            'document',
            'window',
            'self',
            'arg',
            `return (${source})(arg);`,
          )(win.document, win, win, arg);
        },
        { source: fn.toString(), arg },
      ),
    waitForFunction: async (fn, arg, { timeout = 30000 } = {}) => {
      const started = Date.now();
      for (;;) {
        if (await pageOf(outer).evaluate(fn, arg)) return;
        if (Date.now() - started > timeout) {
          throw new Error(`not reached within ${timeout} ms in the preview`);
        }
        await sleep(150);
      }
    },
    waitForSelector: async (selector, { timeout = 30000 } = {}) => {
      const started = Date.now();
      for (;;) {
        if (
          await pageOf(outer).evaluate(
            (selector) => !!document.querySelector(selector),
            selector,
          )
        ) {
          return;
        }
        if (Date.now() - started > timeout) {
          throw new Error(`no ${selector} within ${timeout} ms in the preview`);
        }
        await sleep(150);
      }
    },
  });

  /** The page of the preview webview, found by what it shows. */
  const previewFrame = async () => {
    for (const frame of workbench.frames()) {
      try {
        // The webview that is shown: its frame has a size, and its page has the preview.
        const shown = await frame.evaluate(() => {
          const inner = document.getElementById('active-frame');
          return (
            window.innerWidth > 100 &&
            !!(
              inner &&
              inner.contentDocument &&
              inner.contentDocument.querySelector('[data-for="preview"]')
            )
          );
        });
        if (shown) return pageOf(frame);
      } catch {}
    }
    return null;
  };

  /** The preview page, once the expression over its document holds. */
  const waitPreview = async (fn, arg, timeout = 30000) => {
    const frame = await until(previewFrame, (f) => !!f, timeout, 250);
    await frame.waitForFunction(fn, arg, { timeout });
    return frame;
  };

  /**
   * The palette is opened with F1. The first `Cmd/Ctrl+Shift+P` is lost
   * after the focus went to an editor without a click into it.
   */
  const openQuickInput = async (key) => {
    const pressed = key === `${MOD}+Shift+P` ? 'F1' : key;
    for (let attempt = 0; attempt < 4; attempt++) {
      await workbench.keyboard.press(pressed);
      try {
        await workbench.waitForSelector('.quick-input-widget', {
          state: 'visible',
          timeout: 2500,
        });
        return;
      } catch (error) {
        // Focus may be where the key is not seen: the empty status bar is a
        // neutral place, and nothing there moves the cursor.
        await workbench.keyboard.press('Escape').catch(() => {});
        await workbench.mouse.click(900, innerHeight - 16);
        await sleep(400);
      }
    }
    throw new Error(`the quick input did not open for ${key}`);
  };

  /** The command palette: the quick input with `>` in its input. */
  const waitPalette = () =>
    until(
      () =>
        workbench.evaluate(() => {
          const input = document.querySelector(
            '.quick-input-widget input.input',
          );
          return input && input.offsetParent !== null ? input.value : null;
        }),
      (value) => typeof value === 'string' && value.startsWith('>'),
      6000,
      100,
    );

  /** Runs the command of a title. */
  const command = async (title) => {
    await openQuickInput(`${MOD}+Shift+P`);
    await waitPalette();
    // The `>` of the command palette is part of the value of its input: it is
    // typed again, or a select-all would turn the palette into a file search.
    await workbench.keyboard.press(`${MOD}+A`);
    await workbench.keyboard.type('>' + title, { delay: 2 });
    await sleep(600);
    // The list is ranked fuzzily, so the command of that exact title is
    // looked up among the rows and clicked.
    const point = await until(
      () =>
        workbench.evaluate((title) => {
          const row = Array.from(
            document.querySelectorAll('.quick-input-list .monaco-list-row'),
          ).find(
            (r) => (r.querySelector('.label-name') || {}).textContent === title,
          );
          if (!row) return null;
          const b = row.getBoundingClientRect();
          return { x: b.left + 40, y: b.top + b.height / 2 };
        }, title),
      (p) => !!p,
      8000,
      100,
    );
    await workbench.mouse.click(point.x, point.y);
    await sleep(400);
  };

  /** Screen point of the row of a file in the Explorer, when it is listed. */
  const explorerRow = (name) =>
    workbench.evaluate((name) => {
      const row = Array.from(
        document.querySelectorAll('.explorer-folders-view .monaco-list-row'),
      ).find(
        (r) =>
          (r.querySelector('.label-name') || {}).textContent === name &&
          r.offsetParent !== null,
      );
      if (!row) return null;
      const b = row.getBoundingClientRect();
      return { x: b.left + Math.min(90, b.width / 2), y: b.top + b.height / 2 };
    }, name);

  /**
   * The file the Explorer has selected: it selects the file of the active
   * editor when that is a file of the folder.
   */
  const explorerSelection = () =>
    workbench.evaluate(() => {
      const row = document.querySelector(
        '.explorer-folders-view .monaco-list-row.selected',
      );
      return (
        (row && (row.querySelector('.label-name') || {}).textContent) || null
      );
    });

  /**
   * Activates the group of the note that is open: the first group with a text
   * editor and no preview tab. A file opened from the Explorer goes to the
   * active group, and after a click in the preview that is the preview's
   * group.
   */
  const focusNoteGroup = async () => {
    const point = await workbench.evaluate(() => {
      const groups = Array.from(
        document.querySelectorAll('.editor-group-container'),
      );
      const group = groups.find(
        (g) =>
          g.querySelector('.monaco-editor') &&
          !Array.from(g.querySelectorAll('.tab')).some((t) =>
            /^Preview/.test((t.textContent || '').trim()),
          ),
      );
      const tab =
        group &&
        (group.querySelector('.tab.active') || group.querySelector('.tab'));
      if (!tab) return null;
      const b = tab.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    });
    if (!point) return;
    await workbench.mouse.click(point.x, point.y);
    await sleep(600);
  };

  /** A real click on the tab of a file: the focus goes to its editor, the cursor stays. */
  const focusEditorTab = async (name) => {
    const point = await workbench.evaluate((name) => {
      const label = Array.from(
        document.querySelectorAll('.editor-group-container .tab .label-name'),
      ).find((l) => l.textContent === name);
      const tab = label && label.closest('.tab');
      if (!tab) return null;
      const b = tab.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }, name);
    if (!point) throw new Error(`no tab ${name}`);
    await workbench.mouse.click(point.x, point.y);
    await sleep(500);
  };

  /**
   * Opens a file from the Explorer: Quick Open does not find the files of the
   * folder there, as the test server has no file search provider.
   */
  const openFile = async (name) => {
    await focusNoteGroup();
    let point = await until(
      () => explorerRow(name),
      (p) => !!p,
      2000,
      200,
    ).catch(() => null);
    if (!point) {
      // The folder is collapsed: its twistie opens it.
      const twistie = await workbench.evaluate(() => {
        const row = document.querySelector(
          '.explorer-folders-view .monaco-list-row',
        );
        if (!row) return null;
        const b = row.getBoundingClientRect();
        return { x: b.left + 22, y: b.top + b.height / 2 };
      });
      if (!twistie) throw new Error('the Explorer shows no folder');
      await workbench.mouse.click(twistie.x, twistie.y);
      point = await until(
        () => explorerRow(name),
        (p) => !!p,
        6000,
        200,
      );
    }
    await workbench.mouse.click(point.x, point.y);
    await until(
      () => workbench.evaluate(EDITOR_GROUPS),
      (groups) => groups.some((g) => g.active === name),
      10000,
    );
    // The click leaves the focus in the Explorer: the editor is focused over
    // its tab.
    await focusEditorTab(name);
    await sleep(500);
  };

  /** Screen point of an element of the preview, from its rect in the webview. */
  const screenPoint = async (frame, selector, fx = 0.5, fy = 0.5) => {
    const inner = await frame.evaluate(
      ([selector, fx, fy]) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        // A link that wraps over two lines: the middle of its first line is on it,
        // the middle of its bounding box is not.
        const r = el.getClientRects()[0] || el.getBoundingClientRect();
        return { x: r.left + r.width * fx, y: r.top + r.height * fy };
      },
      [selector, fx, fy],
    );
    if (!inner) throw new Error(`no element ${selector} in the preview`);
    const outer = await workbench.evaluate(WEBVIEW_RECT);
    if (!outer || outer.width < 400 || outer.height < 300) {
      throw new Error(
        `the preview is not on screen (webview rect ${JSON.stringify(outer)})`,
      );
    }
    return { x: outer.x + inner.x, y: outer.y + inner.y };
  };

  /** A point of the preview's window, by fractions of what is visible of it. */
  const viewportPoint = async (frame, fx, fy) => {
    const outer = await workbench.evaluate(WEBVIEW_RECT);
    if (!outer || outer.width < 400 || outer.height < 300) {
      throw new Error(
        `the preview is not on screen (webview rect ${JSON.stringify(outer)})`,
      );
    }
    const size = await frame.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
    return { x: outer.x + size.width * fx, y: outer.y + size.height * fy };
  };

  /** Where the block that has the source line `line` (counted from 0) begins. */
  const blockTop = (frame, line) =>
    frame.evaluate((line) => {
      const el = document.querySelector(
        `[data-for="preview"] [data-source-line="${line + 1}"]`,
      );
      return el ? Math.round(el.getBoundingClientRect().top) : null;
    }, line);

  const wheelOverPreview = async (frame, dy, modifiers = []) => {
    const p = await viewportPoint(frame, 0.5, 0.4);
    await workbench.mouse.move(p.x, p.y);
    for (const m of modifiers) await workbench.keyboard.down(m);
    await workbench.mouse.wheel(0, dy);
    for (const m of modifiers) await workbench.keyboard.up(m);
    await sleep(700);
  };

  const NOTE_SHOWN = () =>
    document.querySelectorAll('[data-for="preview"] h2').length === 12;

  // ---- the workbench is ready ----------------------------------------------
  // VS Code for the Web opened on a folder has no workspace trust (there is
  // no command to manage it): the extension is on from the start. The
  // settings of the run are the workspace settings of the fixture folder.
  await until(
    () =>
      workbench.evaluate(
        () =>
          !!document.querySelector(
            '.monaco-workbench .part.editor .editor-group-container',
          ) &&
          !!document.querySelector('.explorer-folders-view .monaco-list-row'),
      ),
    (ready) => ready,
    90000,
    500,
  );
  await sleep(5000);

  // ---- 1. the preview of the note ------------------------------------------
  // The extension is activated by the first command that runs.
  await openFile('fixture.md');
  let editor = await until(
    () => workbench.evaluate(EDITOR_STATE),
    (ed) => !!ed,
    20000,
  );
  note('the editor', editor);
  await command('Markdown Preview Enhanced: Open Preview to the Side');
  // An extension that cannot be activated on the web leaves no preview: the
  // command fails with a dialog.
  let frame = null;
  try {
    frame = await waitPreview(NOTE_SHOWN, undefined, 45000);
  } catch (error) {
    const said = await workbench.evaluate(() =>
      Array.from(
        document.querySelectorAll('.monaco-dialog-box, .notification-toast'),
      ).map((e) => (e.textContent || '').replace(/\s+/g, ' ').slice(0, 300)),
    );
    throw new Error(
      `the preview did not show the note (${String(error).slice(0, 160)}); the workbench says ${JSON.stringify(said)}`,
    );
  }
  await sleep(2500);
  const content = await frame.evaluate(() => ({
    h2: document.querySelectorAll('[data-for="preview"] h2').length,
    mermaid: document.querySelectorAll('[data-for="preview"] div.mermaid svg')
      .length,
    math: document.querySelectorAll(
      '[data-for="preview"] .katex, [data-for="preview"] mjx-container',
    ).length,
    table: document.querySelectorAll('[data-for="preview"] table').length,
    blocks: document.querySelectorAll('[data-for="preview"] [data-source-line]')
      .length,
    innerHeight: window.innerHeight,
  }));
  note('the content of the preview', content);
  check(
    'the preview shows the note',
    content.h2 === 12 && content.table === 1 && content.blocks > 60,
    {
      h2: content.h2,
      table: content.table,
      blocks: content.blocks,
    },
  );
  check('the Mermaid diagram is drawn', content.mermaid === 1, content.mermaid);
  check('the math is rendered', content.math >= 2, content.math);
  await shot('preview');

  // ---- 2. the cursor goes to a line, the preview follows -------------------
  await focusEditorTab('fixture.md');
  await openQuickInput('Control+g');
  // As the palette's `>`, the `:` of Go to Line is part of the value of its
  // input.
  await workbench.keyboard.press(`${MOD}+A`);
  await workbench.keyboard.type(':100', { delay: 20 });
  await workbench.keyboard.press('Enter');
  await sleep(500);
  const cursor = await workbench.evaluate(EDITOR_STATE);
  check(
    'the cursor is on line 100',
    cursor.cursorLine === 100,
    cursor.cursorLine,
  );
  const topOf100 = await until(
    () => blockTop(frame, 100),
    (top) => top !== null && top >= -2 && top < content.innerHeight,
    8000,
  ).catch((error) => String(error));
  note('top of line 100 after go to line', topOf100);
  check(
    'the preview scrolled to line 100',
    typeof topOf100 === 'number',
    topOf100,
  );

  // ---- 3. the preview is scrolled, the editor follows ----------------------
  const firstVisibleBefore = (await workbench.evaluate(EDITOR_STATE))
    .firstVisibleLine;
  await wheelOverPreview(frame, 900);
  await sleep(1200);
  // The status bar names the cursor's line while the editor has the focus:
  // its tab is clicked for that, which leaves the cursor where it is.
  await focusEditorTab('fixture.md');
  const afterWheel = {
    top: await blockTop(frame, 100),
    editor: await workbench.evaluate(EDITOR_STATE),
  };
  note('after a wheel scroll of the preview', {
    ...afterWheel,
    firstVisibleBefore,
  });
  check(
    'the preview was scrolled away from line 100',
    afterWheel.top !== null && afterWheel.top < -50,
    afterWheel.top,
  );
  check(
    'the editor followed the preview, the cursor stayed on line 100',
    afterWheel.editor.cursorLine === 100 &&
      afterWheel.editor.firstVisibleLine > firstVisibleBefore + 5,
    {
      cursorLine: afterWheel.editor.cursorLine,
      firstVisibleBefore,
      firstVisibleAfter: afterWheel.editor.firstVisibleLine,
    },
  );
  await focusEditorTab('fixture.md');
  await command('Markdown Preview Enhanced: Sync Preview');
  const afterSync = await until(
    () => blockTop(frame, 100),
    (top) => top !== null && top >= -2 && top < content.innerHeight,
    6000,
  ).catch((error) => String(error));
  check(
    'Sync Preview brings line 100 back into view',
    typeof afterSync === 'number',
    afterSync,
  );

  // ---- 4. zoom with the wheel ----------------------------------------------
  const zoom = () => frame.evaluate(() => document.body.style.zoom);
  const zoom0 = await zoom();
  await wheelOverPreview(frame, 100, [MOD]);
  const zoomedOut = await zoom();
  check(
    `${MOD === 'Meta' ? 'Cmd' : 'Ctrl'} + wheel zooms the preview`,
    zoom0 === '1' && zoomedOut === '0.9',
    { zoom0, zoomedOut },
  );
  await frame
    .evaluate(() => window.postMessage({ command: 'resetZoom' }, '*'))
    .catch(() => {});

  // ---- 5. the local files of a note ----------------------------------------
  // The page takes the note as its base, a local image is loaded, and a click
  // on a relative link opens the other note.
  await openFile('links.md');
  await command('Markdown Preview Enhanced: Open Preview to the Side');
  frame = await waitPreview(
    () => !!document.querySelector('[data-for="preview"] img'),
    undefined,
    45000,
  );
  await sleep(2500);
  const resolved = await frame.evaluate(() => {
    const img = document.querySelector('[data-for="preview"] img');
    const link = Array.from(
      document.querySelectorAll('[data-for="preview"] a'),
    ).find((a) => /fixture\.md$/.test(a.getAttribute('href') || ''));
    return {
      base: document.baseURI,
      link: link.getAttribute('href'),
      image: {
        attribute: img.getAttribute('src'),
        loaded: img.complete && img.naturalWidth > 0,
        width: img.naturalWidth,
      },
    };
  });
  note('the local files of the note', resolved);
  check(
    'the page of the preview takes the note as its base',
    /^vscode-test-web:\/\/mount\/links\.md$/.test(resolved.base),
    resolved.base,
  );
  check(
    'a relative image of the note is shown',
    resolved.image.loaded &&
      resolved.image.width === 4 &&
      /\.vscode-resource\.vscode-cdn\.net\/img\/pixel\.png$/.test(
        resolved.image.attribute || '',
      ),
    resolved.image,
  );
  await shot('links');
  // The link wraps over two lines: the click goes to the middle of its first
  // line.
  const linkAt = await screenPoint(
    frame,
    '[data-for="preview"] a[href$="/fixture.md"]',
  );
  await workbench.mouse.click(linkAt.x, linkAt.y);
  const opened = await until(
    () => workbench.evaluate(EDITOR_GROUPS),
    (groups) => groups.some((g) => g.active === 'fixture.md'),
    10000,
  ).catch((error) => String(error));
  // The other note has to be opened as a file of the folder. The file system
  // of the test server also answers an address without the folder of the
  // file system (`vscode-test-web:///…` for `vscode-test-web://mount/…`), so
  // the tab alone does not show whether the address was read whole; VS Code
  // takes such an address for no file of the folder and does not reveal it in
  // the Explorer.
  const revealed = await until(
    explorerSelection,
    (name) => name === 'fixture.md',
    5000,
  ).catch(() => null);
  check(
    'a click on a relative link opens the other note as a file of the folder',
    typeof opened === 'object' && revealed === 'fixture.md',
    {
      opened:
        typeof opened === 'object'
          ? opened.map((g) => g.tabs.join(' | '))
          : opened,
      revealed,
    },
  );
  await shot('link-opened');

  // ---- 6. a presentation ---------------------------------------------------
  // The panel is the same; its page is written again.
  await openFile('deck.md');
  await command('Markdown Preview Enhanced: Open Preview to the Side');
  frame = await until(
    async () => {
      const f = await previewFrame();
      if (!f) return null;
      try {
        return (await f.evaluate(
          () =>
            !!(
              window.Reveal &&
              window.Reveal.isReady &&
              window.Reveal.isReady()
            ),
        ))
          ? f
          : null;
      } catch {
        return null;
      }
    },
    (f) => !!f,
    45000,
    250,
  );
  await sleep(1500);
  // On the web the stylesheet of the theme comes from another origin, where
  // its rules cannot be read: the theme is read off what it paints — the
  // text color dracula.css gives the slides, on the dark background of its
  // viewport.
  const deck = await frame.evaluate(() => {
    const slides = document.querySelector('.reveal');
    const viewport = document.querySelector('.reveal-viewport');
    return {
      slides: document.querySelectorAll('.reveal .slides > section').length,
      theme: Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .map((l) => l.href.replace(/^https?:\/\/[^/]+/, ''))
        .filter((href) => /theme\//.test(href)),
      color: slides ? getComputedStyle(slides).color : null,
      background: viewport ? getComputedStyle(viewport).backgroundColor : null,
    };
  });
  note('the presentation', deck);
  check(
    'the presentation is shown with the theme of the setting',
    deck.slides === 2 &&
      deck.theme.some((href) => href.endsWith('/dracula.css')) &&
      deck.color === 'rgb(248, 248, 242)' &&
      deck.background === 'rgb(25, 25, 25)',
    deck,
  );
  await shot('presentation');

  // ---- 7. a diff preview ---------------------------------------------------
  // `enableDiffPreview` is on in the settings of the folder: a preview opened
  // while a diff editor is active is the inline diff of its two sides. The two
  // files are compared the way the Explorer does it — "Select for Compare",
  // then "Compare with Selected": the picker of "File: Compare Active File
  // With..." finds no file of the folder here (the test server has no file
  // search).
  /** A command of the context menu of a file in the Explorer. */
  const explorerContextMenu = async (name, title) => {
    const point = await explorerRow(name);
    if (!point) throw new Error(`the Explorer does not list ${name}`);
    await workbench.mouse.click(point.x, point.y, { button: 'right' });
    // The menu is the workbench's own: its rows are found by the titles they
    // carry. A right click that opens no menu is made again.
    const textsOf = () =>
      workbench.evaluate(() => {
        const view = document.querySelector('.context-view');
        return view
          ? Array.from(view.querySelectorAll('*'))
              .filter((e) => e.children.length === 0)
              .map((e) => (e.textContent || '').trim())
              .filter(Boolean)
          : [];
      });
    let texts = [];
    for (let attempt = 0; attempt < 3 && !texts.length; attempt++) {
      texts = await until(textsOf, (list) => list.length > 0, 2500, 100).catch(
        () => [],
      );
      if (!texts.length) {
        await workbench.mouse.click(point.x, point.y, {
          button: 'right',
        });
      }
    }
    if (!texts.includes(title)) {
      throw new Error(
        `no "${title}" in the context menu of ${name}: ${JSON.stringify(texts)}`,
      );
    }
    const item = await workbench.evaluate((title) => {
      const label = Array.from(
        document.querySelectorAll('.context-view *'),
      ).find(
        (e) =>
          e.children.length === 0 && (e.textContent || '').trim() === title,
      );
      const b = label.getBoundingClientRect();
      return {
        x: b.left + Math.min(40, b.width / 2),
        y: b.top + b.height / 2,
      };
    }, title);
    // The row is hovered first: the click then lands on the row, and Enter
    // takes the row that has the focus, as a key would.
    await workbench.mouse.move(item.x, item.y);
    await sleep(300);
    await workbench.mouse.click(item.x, item.y);
    await sleep(300);
    if (
      await workbench.evaluate(() => !!document.querySelector('.context-view'))
    ) {
      await workbench.keyboard.press('Enter');
      await sleep(600);
    }
  };
  await openFile('diff-new.md');
  await explorerContextMenu('diff-old.md', 'Select for Compare');
  await explorerContextMenu('diff-new.md', 'Compare with Selected');
  await until(
    () => workbench.evaluate(EDITOR_GROUPS),
    (groups) =>
      groups.some(
        (g) =>
          g.active.includes('diff-old.md') && g.active.includes('diff-new.md'),
      ),
    20000,
  );
  await command('Markdown Preview Enhanced: Open Preview to the Side');
  const DIFF_SHOWN = () => {
    const root = document.querySelector('[data-for="preview"]');
    return (
      !!root &&
      root.querySelectorAll('.mpe-diff-added').length >= 1 &&
      root.querySelectorAll('.mpe-diff-removed').length >= 1
    );
  };
  frame = await waitPreview(DIFF_SHOWN, undefined, 45000);
  await sleep(1000);
  const diff = await frame.evaluate(() => {
    const root = document.querySelector('[data-for="preview"]');
    const text = (selector) =>
      Array.from(root.querySelectorAll(selector)).map((e) => e.innerText);
    return {
      added: root.querySelectorAll('.mpe-diff-added').length,
      removed: root.querySelectorAll('.mpe-diff-removed').length,
      ins: text('.mpe-diff-ins'),
      del: text('.mpe-diff-del'),
      title: null,
    };
  });
  diff.title = (await workbench.evaluate(EDITOR_GROUPS)).find((g) =>
    g.tabs.some((t) => /^Preview/.test(t)),
  ).active;
  note('the diff', diff);
  check(
    'the preview of a diff editor is the inline diff of its two sides, titled [Diff]',
    /^Preview \[Diff\] diff-new\.md$/.test(diff.title) &&
      diff.added === 1 &&
      diff.removed === 1 &&
      diff.ins.join(' ').includes('two') &&
      diff.del.join(' ').includes('one'),
    diff,
  );
  await shot('diff');
};
