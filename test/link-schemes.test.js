/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

/**
 * Unit tests for src/link-schemes.ts.
 *
 * Pure helper, no vscode runtime needed — runs under plain mocha.  Same
 * esbuild-on-the-fly approach as click-link-address.test.js.  The `crossnote`
 * suite reads crossnote itself: what the notebooks manager catches when a
 * scheme is refused is a TypeError, and this pins that it is one.  The last
 * suite runs the notebooks manager on the stubs of test/vscode-stub.js: what
 * it hands crossnote, and what it does when the list is refused. The last one
 * runs the command a click on a link posts.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  setConfiguration,
  setNotebookInit,
  setOpenExternal,
  setWorkspaceFolderResolver,
  setWorkspaceFolders,
  stubPlugin,
} = require('./vscode-stub');

let additionalLinkSchemes;
let linkScheme;
let tmpFile;
let managerBundle;
let managerFile;

suite('link schemes', function () {
  this.timeout(15000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, '..', 'src', 'link-schemes.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      write: false,
      logLevel: 'silent',
    });
    tmpFile = path.join(__dirname, '.link-schemes.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    ({ additionalLinkSchemes, linkScheme } = require(tmpFile));

    const manager = await esbuild.build({
      stdin: {
        contents: [
          "export { default as NotebooksManager } from './src/notebooks-manager';",
          "export { initExtensionCommon } from './src/extension-common';",
          "export { PreviewProvider } from './src/preview-provider';",
          "export { Uri } from 'vscode';",
        ].join('\n'),
        resolveDir: path.join(__dirname, '..'),
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      write: false,
      logLevel: 'silent',
      plugins: [stubPlugin()],
    });
    managerFile = path.join(__dirname, '.link-schemes-manager.bundle.cjs');
    fs.writeFileSync(managerFile, manager.outputFiles[0].text);
    managerBundle = require(managerFile);
  });

  suiteTeardown(function () {
    for (const file of [tmpFile, managerFile]) {
      if (file && fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
  });

  suite('additionalLinkSchemes', () => {
    test('takes nothing from a value that is not a list', () => {
      assert.deepStrictEqual(additionalLinkSchemes(undefined, 'vscode'), []);
      assert.deepStrictEqual(additionalLinkSchemes('zotero', 'vscode'), []);
    });

    test('leaves out what is not a string, and the scheme of the product, whatever its case', () => {
      assert.deepStrictEqual(
        additionalLinkSchemes(
          ['Zotero', 'obsidian', 'VSCode', 'vscode-insiders', 3, null],
          'vscode',
        ),
        ['Zotero', 'obsidian', 'vscode-insiders'],
      );
      assert.deepStrictEqual(additionalLinkSchemes(['vscode'], 'VSCodium'), [
        'vscode',
      ]);
      assert.deepStrictEqual(
        additionalLinkSchemes(['VSCodium'], 'vscodium'),
        [],
      );
    });

    test('keeps the other names as written: crossnote judges them', () => {
      assert.deepStrictEqual(
        additionalLinkSchemes(['zotero://', 'file', 'javascript'], 'vscode'),
        ['zotero://', 'file', 'javascript'],
      );
    });
  });

  suite('linkScheme', () => {
    test('is the scheme of an address, in lower case', () => {
      assert.strictEqual(linkScheme('zotero://select/items/ABC'), 'zotero');
      assert.strictEqual(linkScheme('HTTPS://example.com/a'), 'https');
      assert.strictEqual(linkScheme('mailto:a@b.example'), 'mailto');
    });

    test('is none for a relative address, a fragment, or a scheme written after a space or a line break', () => {
      assert.strictEqual(linkScheme('notes/a.md'), undefined);
      assert.strictEqual(linkScheme('#heading'), undefined);
      assert.strictEqual(linkScheme('notes/a b.md'), undefined);
      assert.strictEqual(linkScheme(' zotero://select'), undefined);
      assert.strictEqual(linkScheme('zotero\r\n://select'), undefined);
    });
  });

  suite('crossnote', () => {
    test('refuses a reserved scheme with a TypeError, which the notebooks manager catches', async () => {
      const { Notebook } = require('crossnote');
      const notebookPath = fs.mkdtempSync(
        path.join(os.tmpdir(), 'mpe-link-schemes-'),
      );
      try {
        await assert.rejects(
          Notebook.init({
            notebookPath,
            config: {},
            securityPolicy: { additionalLinkSchemes: ['zotero', 'file'] },
          }),
          TypeError,
        );
      } finally {
        fs.rmSync(notebookPath, { recursive: true, force: true });
      }
    });
  });

  // Shared by the suites below. The stubs are globals that every test file
  // of the run shares: what a test sets is cleared after it — a hook left
  // set is what the file that runs next is answered with.
  const folderOf = (dir) => ({
    uri: managerBundle.Uri.file(dir),
    index: 0,
    name: path.basename(dir),
  });
  let consoleWarn;
  let logged;
  const resetStubs = () => {
    recorder.warnings = [];
    recorder.notebookInits = [];
    recorder.openedExternal = [];
    recorder.openedFiles = [];
    setConfiguration({});
    setNotebookInit(undefined);
    setOpenExternal(undefined);
    setWorkspaceFolders([]);
    setWorkspaceFolderResolver(() => undefined);
  };

  setup(() => {
    resetStubs();
    logged = [];
    consoleWarn = console.warn;
    console.warn = (...args) => logged.push(args.join(' '));
  });

  teardown(() => {
    console.warn = consoleWarn;
    resetStubs();
  });

  /** A manager whose notebooks are rooted at the folders `dirs`. */
  const managerOf = (...dirs) => {
    const folders = dirs.map(folderOf);
    setWorkspaceFolders(folders);
    setWorkspaceFolderResolver((uri) =>
      folders.find((folder) => uri.fsPath.startsWith(folder.uri.fsPath)),
    );
    return new managerBundle.NotebooksManager({
      subscriptions: [],
      extensionPath: '/ext',
      globalStorageUri: { fsPath: '/ext/storage' },
    });
  };

  /** A notebook as crossnote makes it: with the policy it was given. */
  const notebookWithPolicy = async (args, init) => ({
    ...(await init(args)),
    ...(args.securityPolicy ? { securityPolicy: args.securityPolicy } : {}),
  });

  suite('notebooks manager', () => {
    const REFUSED =
      'Markdown Preview Enhanced: the setting "markdown-preview-enhanced.additionalLinkSchemes" was refused ({list}), so no additional link scheme is approved. It takes scheme names without the colon, such as "zotero"; "javascript", "file" and the other reserved schemes cannot be approved.';

    test('hands crossnote the setting as a policy, and no policy when there is none', async () => {
      const manager = managerOf('/ws');
      setConfiguration({ additionalLinkSchemes: ['Zotero', 'vscode', 3] });
      await manager.getNotebook(managerBundle.Uri.file('/ws/a.md'));
      assert.deepStrictEqual(recorder.notebookInits.length, 1);
      assert.strictEqual(recorder.notebookInits[0].notebookPath, 'file:///ws');
      assert.deepStrictEqual(recorder.notebookInits[0].securityPolicy, {
        additionalLinkSchemes: ['Zotero'],
      });
      assert.deepStrictEqual(recorder.warnings, []);

      setConfiguration({ additionalLinkSchemes: ['vscode'] });
      const bare = managerOf('/ws2');
      await bare.getNotebook(managerBundle.Uri.file('/ws2/a.md'));
      assert.strictEqual(recorder.notebookInits[1].securityPolicy, undefined);
      assert.deepStrictEqual(recorder.warnings, []);
    });

    test('when crossnote refuses the list, tells the user once per list and approves no scheme', async () => {
      setConfiguration({ additionalLinkSchemes: ['zotero', 'file'] });
      setNotebookInit(async (args, init) => {
        // What crossnote does with a reserved name, as pinned above.
        if (args.securityPolicy) {
          throw new TypeError('Invalid or reserved additional link scheme');
        }
        return init(args);
      });
      const manager = managerOf('/ws', '/two');
      const notebook = await manager.getNotebook(
        managerBundle.Uri.file('/ws/a.md'),
      );
      await manager.getNotebook(managerBundle.Uri.file('/two/b.md'));

      assert.strictEqual(notebook.notebookPath, 'file:///ws');
      assert.deepStrictEqual(
        recorder.notebookInits.map((init) => init.securityPolicy),
        [
          { additionalLinkSchemes: ['zotero', 'file'] },
          undefined,
          { additionalLinkSchemes: ['zotero', 'file'] },
          undefined,
        ],
      );
      assert.deepStrictEqual(recorder.warnings, [
        REFUSED.replace('{list}', '["zotero","file"]'),
      ]);
      assert.deepStrictEqual(logged, [
        '[MPE] crossnote refused additionalLinkSchemes ["zotero","file"]: TypeError: Invalid or reserved additional link scheme',
        '[MPE] crossnote refused additionalLinkSchemes ["zotero","file"]: TypeError: Invalid or reserved additional link scheme',
      ]);

      // Another refused list is told too: the warning is once per list.
      setConfiguration({ additionalLinkSchemes: ['obsidian', 'data'] });
      await manager.getNotebook(managerBundle.Uri.file('/three/c.md'));
      assert.strictEqual(recorder.warnings.length, 2);
      assert.match(recorder.warnings[1], /\(\["obsidian","data"\]\)/);
    });

    test('an error of the init that is not the refusal fails the notebook, as before', async () => {
      setConfiguration({ additionalLinkSchemes: ['zotero'] });
      setNotebookInit(async () => {
        throw new Error('disk');
      });
      const manager = managerOf('/ws');
      await assert.rejects(
        manager.getNotebook(managerBundle.Uri.file('/ws/a.md')),
        /disk/,
      );
      await assert.rejects(
        manager.getNotebook(managerBundle.Uri.file('/ws/a.md')),
        /previously failed/,
      );
      assert.strictEqual(recorder.notebookInits.length, 1);
      assert.deepStrictEqual(recorder.warnings, []);
      assert.deepStrictEqual(logged, []);
    });
  });

  suite('a change of the setting while the extension runs', () => {
    const activation = async () => {
      setConfiguration({ additionalLinkSchemes: ['zotero'] });
      setNotebookInit(notebookWithPolicy);
      // The notebooks of the stub carry their path as a string: whatever is
      // asked about the folder answers the one folder.
      setWorkspaceFolders([folderOf('/ws')]);
      setWorkspaceFolderResolver(() => folderOf('/ws'));
      const registered = recorder.configurationChangeHandlers.length;
      await managerBundle.initExtensionCommon({
        subscriptions: [],
        extensionUri: managerBundle.Uri.file('/ext'),
        extensionPath: '/ext',
        extensionMode: 1,
        globalState: {
          get: (_key, defaultValue) => defaultValue,
          update: async () => {},
        },
        workspaceState: {
          get: (_key, defaultValue) => defaultValue,
          update: async () => {},
        },
      });
      // The handlers of this activation: other suites register theirs in the
      // same recorder.
      return recorder.configurationChangeHandlers.slice(registered);
    };
    const settle = async () => {
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    };
    const policies = () =>
      recorder.notebookInits.map(
        (init) => init.securityPolicy?.additionalLinkSchemes,
      );

    teardown(() => {
      recorder.createdPanels.forEach((panel) => panel.dispose());
    });

    test('is applied without a reload: the notebooks are opened again with the new list', async () => {
      const handlers = await activation();
      const manager = managerBundle.PreviewProvider.notebooksManager;
      const uri = managerBundle.Uri.file('/ws/a.md');
      const first = await manager.getNotebook(uri);
      assert.deepStrictEqual(policies(), [['zotero']]);

      // The user adds a scheme while the window is open.
      setConfiguration({ additionalLinkSchemes: ['zotero', 'obsidian'] });
      handlers.forEach((handler) =>
        handler({
          affectsConfiguration: (key) =>
            key === 'markdown-preview-enhanced' ||
            key === 'markdown-preview-enhanced.additionalLinkSchemes',
        }),
      );
      await settle();

      const second = await manager.getNotebook(uri);
      assert.notStrictEqual(second, first);
      assert.deepStrictEqual(policies(), [['zotero'], ['zotero', 'obsidian']]);
    });

    test('a change while a notebook is being opened is not lost', async () => {
      const handlers = await activation();
      const manager = managerBundle.PreviewProvider.notebooksManager;
      const uri = managerBundle.Uri.file('/ws/a.md');
      // The opening takes a while, as it does on a remote workspace.
      let release;
      let openings = 0;
      setNotebookInit(async (args, init) => {
        if (openings++ === 0) {
          await new Promise((resolve) => {
            release = resolve;
          });
        }
        return notebookWithPolicy(args, init);
      });
      const opening = manager.getNotebook(uri);
      await settle();
      assert.strictEqual(recorder.notebookInits.length, 1);

      // The user adds a scheme while the notebook is being opened.
      setConfiguration({ additionalLinkSchemes: ['zotero', 'obsidian'] });
      handlers.forEach((handler) =>
        handler({
          affectsConfiguration: (key) =>
            key === 'markdown-preview-enhanced' ||
            key === 'markdown-preview-enhanced.additionalLinkSchemes',
        }),
      );
      release();
      await settle();
      const notebook = await opening;

      assert.deepStrictEqual(notebook.securityPolicy, {
        additionalLinkSchemes: ['zotero', 'obsidian'],
      });
      assert.deepStrictEqual(policies(), [['zotero'], ['zotero', 'obsidian']]);
      assert.strictEqual(await manager.getNotebook(uri), notebook);
    });

    test('a change of another setting keeps the notebooks', async () => {
      const handlers = await activation();
      const manager = managerBundle.PreviewProvider.notebooksManager;
      const uri = managerBundle.Uri.file('/ws/a.md');
      await manager.getNotebook(uri);
      const opened = recorder.notebookInits.length;

      setConfiguration({ previewTheme: 'github-light.css' });
      handlers.forEach((handler) =>
        handler({
          affectsConfiguration: (key) =>
            key === 'markdown-preview-enhanced' ||
            key === 'markdown-preview-enhanced.previewTheme',
        }),
      );
      await settle();
      await manager.getNotebook(uri);

      assert.strictEqual(recorder.notebookInits.length, opened);
    });
  });

  suite('a click on a link', () => {
    /** Run the command a click posts, with what the webview posts. */
    const click = (href, { scheme = 'file', uri = 'file:///ws/a.md' } = {}) =>
      recorder.commands.get('_crossnote.clickTagA')({
        uri,
        href: encodeURIComponent(href),
        scheme,
      });
    const opened = () => recorder.openedExternal.map((uri) => uri.toString());

    setup(async () => {
      setConfiguration({ additionalLinkSchemes: ['zotero'] });
      setNotebookInit(notebookWithPolicy);
      managerOf('/ws');
      // The command is registered by the activation of the extension.
      await managerBundle.initExtensionCommon({
        subscriptions: [],
        extensionUri: managerBundle.Uri.file('/ext'),
        extensionPath: '/ext',
        extensionMode: 1,
        globalState: {
          get: (_key, defaultValue) => defaultValue,
          update: async () => {},
        },
        workspaceState: {
          get: (_key, defaultValue) => defaultValue,
          update: async () => {},
        },
      });
    });

    teardown(() => {
      recorder.createdPanels.forEach((panel) => panel.dispose());
    });

    test('a link whose scheme is approved is handed to the application registered for it', async () => {
      await click('zotero://select/items/ABC');

      assert.deepStrictEqual(opened(), ['zotero://select/items/ABC']);
      assert.deepStrictEqual(recorder.openedFiles, []);
      assert.deepStrictEqual(recorder.warnings, []);
    });

    test('the scheme is read whatever its case, and the URI goes as it is written', async () => {
      await click('ZOTERO://select/items/ABC');

      // Approved as `zotero`, handed over as it is written.
      assert.strictEqual(recorder.openedExternal.length, 1);
      assert.strictEqual(recorder.openedExternal[0].scheme, 'ZOTERO');
      assert.strictEqual(recorder.openedExternal[0].authority, 'select');
      assert.strictEqual(recorder.openedExternal[0].path, '/items/ABC');
    });

    test('a link whose scheme is not approved goes the way it went before', async () => {
      await click('obsidian://open?vault=notes');

      assert.deepStrictEqual(opened(), []);
      assert.deepStrictEqual(recorder.openedFiles, [
        ['obsidian://open?vault=notes'],
      ]);
    });

    test('without the setting no scheme is approved, whatever the message says of its link', async () => {
      setConfiguration({});
      await click('zotero://select/items/ABC');

      assert.deepStrictEqual(opened(), []);
      assert.deepStrictEqual(recorder.openedFiles, [
        ['zotero://select/items/ABC'],
      ]);
    });

    test('an address whose scheme is not at its start is no approved link', async () => {
      // Encoded twice, so that one decoding leaves it encoded; with something
      // before the scheme; a relative path that contains one.
      await click(encodeURIComponent('zotero://select/items/ABC'));
      await click(' zotero://select/items/ABC');
      await click('notes/zotero://select');

      assert.deepStrictEqual(opened(), []);
      assert.strictEqual(recorder.openedFiles.length, 3);
    });

    test('when no application takes the URI, the user is told', async () => {
      setOpenExternal(async () => false);
      await click('zotero://select/items/ABC');

      assert.deepStrictEqual(opened(), ['zotero://select/items/ABC']);
      assert.deepStrictEqual(recorder.warnings, [
        'Markdown Preview Enhanced: no application opened the link zotero://select/items/ABC. Is an application registered for the scheme "zotero"?',
      ]);
    });
  });
});
