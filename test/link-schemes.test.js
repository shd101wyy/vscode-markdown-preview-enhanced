/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

/**
 * Unit tests for src/link-schemes.ts.
 *
 * Pure helper, no vscode runtime needed — runs under plain mocha.  Same
 * esbuild-on-the-fly approach as line-fragment.test.js.  The `crossnote`
 * suite reads crossnote itself: what the notebooks manager catches when a
 * scheme is refused is a TypeError, and this pins that it is one.  The last
 * suite runs the notebooks manager on the stubs of test/vscode-stub.js: what
 * it hands crossnote, and what it does when the list is refused.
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

  suite('notebooks manager', () => {
    const REFUSED =
      'Markdown Preview Enhanced: the setting "markdown-preview-enhanced.additionalLinkSchemes" was refused ({list}), so no additional link scheme is approved. It takes scheme names without the colon, such as "zotero"; "javascript", "file" and the other reserved schemes cannot be approved.';
    const folderOf = (dir) => ({
      uri: managerBundle.Uri.file(dir),
      index: 0,
      name: path.basename(dir),
    });
    let consoleWarn;
    let logged;

    // The stubs are globals that every test file of the run shares: what
    // this suite sets is cleared after each test, the hook of the init
    // included, or the files that run next answer their notebooks with it.
    const resetStubs = () => {
      recorder.warnings = [];
      recorder.notebookInits = [];
      setConfiguration({});
      setNotebookInit(undefined);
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
});
