/* global suite, test, suiteSetup, suiteTeardown, setup */

/**
 * A workspace that is not trusted (Restricted Mode). The extension declares
 * `supported: "limited"`, so it runs there; what it does there is decided
 * here:
 *
 * - crossnote is told whether the user vouches for the files of the
 *   workspace (`trusted`), so that it loads none of the workspace's
 *   `.crossnote` directory and a note of it imports nothing from outside the
 *   workspace;
 * - the extension loads none of that directory either; a command that needs
 *   it has the directory made, and nothing of it read;
 * - script execution stays off, whoever turned the setting on;
 * - when trust is granted, the notebooks that are open learn of it, and the
 *   directory is applied;
 * - when trust is taken back, the notebooks are opened again, a preview
 *   takes the notebook that is current, and the crossnote server is stopped;
 * - a notebook whose opening failed is tried again when trust changes, and one
 *   whose opening spans a change of trust is begun again.
 *
 * What VS Code itself does with the settings a repository ships in its
 * `.vscode/settings.json` is `test/restricted-configurations.test.js`.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setConfigurationScopes,
  setConfigDirectories,
  setMarkdownEngine,
  setNotebookInit,
  setWorkspaceFolderResolver,
  setWorkspaceFolders,
  setWorkspaceTrusted,
  setNotebookFsExists,
} = require('./vscode-stub');

const GLOBAL_CONFIG_DIRECTORY = '/home/me/mpe-config';
// As the stub's `Uri.joinPath` spells it; the real one drops the `.`.
const WORKSPACE_CONFIG_DIRECTORY = '/ws/./.crossnote';

let bundle;
let tmpFile;
let grantHandler;

function makeExtensionContext() {
  return {
    subscriptions: [],
    extensionUri: makeUri('/ext'),
    extensionPath: '/ext',
    extensionMode: 1,
    // `get` gives the default it is given, as the real one does.
    globalState: { get: (_key, fallback) => fallback, update: async () => {} },
    workspaceState: { get: () => undefined, update: async () => {} },
  };
}

function makeUri(fsPath) {
  return {
    scheme: 'file',
    authority: '',
    path: fsPath,
    query: '',
    fragment: '',
    fsPath,
    with() {
      return this;
    },
    toString() {
      return `file://${fsPath}`;
    },
  };
}

/** The user's own settings; the stub has no defaults, so one is spelled out. */
function userSettings(settings) {
  setConfigurationScopes({
    global: { enableExtendedTableSyntax: false, ...settings },
  });
}

/** A notebook of the workspace, from a manager of its own. */
async function openNotebook() {
  const manager = new bundle.NotebooksManager(makeExtensionContext());
  return manager.getNotebook(bundle.Uri.file('/ws/a.md'));
}

/** What each notebook was told of the workspace's trust as it was made. */
function howNotebooksWereMade() {
  return recorder.notebookInits.map((args) => args.trusted);
}

/** The directories `loadConfigsInDirectory` was asked to read, in order. */
function loadedDirectories() {
  return recorder.loadConfigsCalls.map((call) => call.directoryPath);
}

/** Let what a handler started run to its end: the stubs resolve by microtasks. */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

suite('a workspace that is not trusted', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    // The global config directory is read from the settings once, when the
    // modules load: said here, before the bundle is.
    setConfigurationScopes({ global: { configPath: GLOBAL_CONFIG_DIRECTORY } });
    const result = await esbuild.build({
      stdin: {
        contents: [
          "export { initExtensionCommon } from './src/extension-common';",
          "export {\n            startCrossnoteServer,\n            isCrossnoteServerRunning,\n          } from './src/crossnote-server';",
          "export { PreviewProvider } from './src/preview-provider';",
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
    tmpFile = path.join(__dirname, '.workspace-trust.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);

    const registered = recorder.trustGrantHandlers.length;
    await bundle.initExtensionCommon(makeExtensionContext());
    // The handler of this activation: other suites register theirs in the
    // same recorder.
    grantHandler = recorder.trustGrantHandlers[registered];
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  setup(function () {
    // Not `recorder.reset()`: the handlers the extension registered when it
    // activated are to stay.
    recorder.notebookInits = [];
    recorder.loadConfigsCalls = [];
    recorder.createdDirectories = [];
    setWorkspaceFolders([{ uri: makeUri('/ws'), name: 'ws', index: 0 }]);
    setWorkspaceFolderResolver(() => ({
      uri: makeUri('/ws'),
      name: 'ws',
      index: 0,
    }));
    setWorkspaceTrusted(true);
    userSettings({});
    // The workspace has a `.crossnote` directory, and it says something.
    setNotebookFsExists(() => true);
    setConfigDirectories({
      [WORKSPACE_CONFIG_DIRECTORY]: { enableExtendedTableSyntax: true },
    });
  });

  test('tells crossnote the user does not vouch for the files of the workspace', async function () {
    setWorkspaceTrusted(false);

    const notebook = await openNotebook();

    assert.strictEqual(recorder.notebookInits[0].trusted, false);
    assert.strictEqual(notebook.trusted, false);
  });

  test('tells crossnote the user vouches for a trusted workspace', async function () {
    const notebook = await openNotebook();

    assert.strictEqual(recorder.notebookInits[0].trusted, true);
    assert.strictEqual(notebook.trusted, true);
  });

  test('loads none of the .crossnote directory of the workspace', async function () {
    setWorkspaceTrusted(false);

    const notebook = await openNotebook();

    // The user's own configuration, and nothing else.
    assert.deepStrictEqual(loadedDirectories(), [GLOBAL_CONFIG_DIRECTORY]);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, false);
  });

  test('loads the directory of a trusted workspace', async function () {
    const notebook = await openNotebook();

    assert.deepStrictEqual(loadedDirectories(), [
      GLOBAL_CONFIG_DIRECTORY,
      WORKSPACE_CONFIG_DIRECTORY,
    ]);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, true);
  });

  test('makes a checkbox anywhere in a line, as the scan before it did; the configuration of the user may say otherwise', async function () {
    // The parser makes the checkboxes (crossnote#717): nothing of the
    // extension's comes before it.
    const notebook = await openNotebook();
    assert.strictEqual(notebook.config.enableTaskCheckboxSyntax, true);

    // A `.crossnote` directory the user vouches for is theirs.
    setConfigDirectories({
      [WORKSPACE_CONFIG_DIRECTORY]: { enableTaskCheckboxSyntax: false },
    });
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    await manager.updateNotebookConfig(bundle.Uri.file('/ws/a.md'));
    const reopened = await manager.getNotebook(bundle.Uri.file('/ws/a.md'));
    assert.strictEqual(reopened.config.enableTaskCheckboxSyntax, false);
  });

  test('creates the directory when a command asks for it, and reads nothing of it', async function () {
    setWorkspaceTrusted(false);
    setNotebookFsExists(() => false);
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    await manager.getNotebook(bundle.Uri.file('/ws/a.md'));
    assert.deepStrictEqual(loadedDirectories(), [GLOBAL_CONFIG_DIRECTORY]);
    assert.deepStrictEqual(recorder.createdDirectories, []);

    await manager.updateNotebookConfig(bundle.Uri.file('/ws/a.md'), true);
    // The user's own configuration is read again, as after any change. The
    // directory of the workspace is made for the command, and not read: its
    // `config.js` would be run.
    assert.deepStrictEqual(loadedDirectories(), [
      GLOBAL_CONFIG_DIRECTORY,
      GLOBAL_CONFIG_DIRECTORY,
    ]);
    assert.deepStrictEqual(recorder.createdDirectories, [
      WORKSPACE_CONFIG_DIRECTORY,
    ]);
    const reopened = await manager.getNotebook(bundle.Uri.file('/ws/a.md'));
    assert.strictEqual(reopened.config.enableExtendedTableSyntax, false);
  });

  test('keeps script execution off, whoever turned the setting on', async function () {
    setWorkspaceTrusted(false);
    userSettings({ enableScriptExecution: true });

    const notebook = await openNotebook();

    assert.strictEqual(notebook.config.enableScriptExecution, false);
  });

  test('lets script execution run as the user asked in a trusted workspace', async function () {
    userSettings({ enableScriptExecution: true });

    const notebook = await openNotebook();

    assert.strictEqual(notebook.config.enableScriptExecution, true);
  });

  test('when trust is taken back, the notebook is opened again', async function () {
    // VS Code reloads nothing then: nothing of the workspace may stay in
    // the notebook that is open.
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    const trustedNotebook = await manager.getNotebook(
      bundle.Uri.file('/ws/a.md'),
    );
    assert.strictEqual(trustedNotebook.config.enableExtendedTableSyntax, true);

    setWorkspaceTrusted(false);
    assert.strictEqual(manager.trustChanged(), true);
    const notebook = await manager.getNotebook(bundle.Uri.file('/ws/a.md'));

    assert.strictEqual(recorder.notebookInits.length, 2);
    assert.strictEqual(recorder.notebookInits[1].trusted, false);
    assert.notStrictEqual(notebook, trustedNotebook);
    assert.strictEqual(notebook.trusted, false);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, false);
    assert.strictEqual(manager.trustChanged(), false);
  });

  test('when trust is taken back, the change of editor that follows is enough', async function () {
    // There is no event for it: the editor the user comes back to is where
    // the extension sees it, without a notebook being used.
    const manager = bundle.PreviewProvider.notebooksManager;
    setWorkspaceTrusted(true);
    const trustedNotebook = await manager.getNotebook(
      bundle.Uri.file('/ws/a.md'),
    );
    setWorkspaceTrusted(false);
    assert.strictEqual(manager.trustChanged(), true);

    // Every listener of the event runs, as in VS Code; other suites may
    // have registered theirs in the same recorder.
    recorder.activeEditorHandlers.forEach((handler) => handler());
    await settle();

    assert.strictEqual(manager.trustChanged(), false);
    const notebook = await manager.getNotebook(bundle.Uri.file('/ws/a.md'));
    assert.notStrictEqual(notebook, trustedNotebook);
    assert.strictEqual(
      recorder.notebookInits[recorder.notebookInits.length - 1].trusted,
      false,
    );
  });

  test('when trust is taken back, a server that runs is stopped by the change of editor that follows', async function () {
    // It was started for a workspace the user vouched for, and reads what is
    // in it: it must not keep serving one they no longer vouch for. The
    // workspace was trusted again before, as the event of the grant says.
    grantHandler();
    await settle();
    const extensionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-server-'));
    fs.mkdirSync(path.join(extensionDir, 'out', 'native'), { recursive: true });
    fs.writeFileSync(
      path.join(extensionDir, 'out', 'native', 'crossnote-serve.js'),
      '',
    );
    try {
      await bundle.startCrossnoteServer({
        subscriptions: [],
        extensionPath: extensionDir,
      });
      assert.strictEqual(bundle.isCrossnoteServerRunning(), true);
      const child = recorder.spawns[recorder.spawns.length - 1];

      setWorkspaceTrusted(false);
      recorder.activeEditorHandlers.forEach((handler) => handler());
      // The notebooks are told of the change first, and the server with them:
      // a step later.
      await settle();

      assert.strictEqual(child.killed, true);
      assert.strictEqual(bundle.isCrossnoteServerRunning(), false);
    } finally {
      fs.rmSync(extensionDir, { recursive: true, force: true });
    }
  });

  test('when trust is taken back, a server that runs is stopped by whatever sees the change first', async function () {
    // A preview renders, or a notebook is used, before the active editor
    // changes. That use brings the notebooks in line with the trust of now
    // (`syncTrust`), and the server goes with them: the change of editor that
    // follows finds no change left to notice, and must not be the only place
    // the server is stopped.
    grantHandler();
    await settle();
    const extensionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-server-'));
    fs.mkdirSync(path.join(extensionDir, 'out', 'native'), { recursive: true });
    fs.writeFileSync(
      path.join(extensionDir, 'out', 'native', 'crossnote-serve.js'),
      '',
    );
    try {
      await bundle.startCrossnoteServer({
        subscriptions: [],
        extensionPath: extensionDir,
      });
      assert.strictEqual(bundle.isCrossnoteServerRunning(), true);
      const child = recorder.spawns[recorder.spawns.length - 1];

      setWorkspaceTrusted(false);
      bundle.PreviewProvider.notebooksManager.syncTrust();
      assert.strictEqual(
        child.killed,
        true,
        'stopped as soon as the change is seen',
      );
      assert.strictEqual(bundle.isCrossnoteServerRunning(), false);

      recorder.activeEditorHandlers.forEach((handler) => handler());
      assert.strictEqual(bundle.isCrossnoteServerRunning(), false);
    } finally {
      fs.rmSync(extensionDir, { recursive: true, force: true });
    }
  });

  test('tells the notebooks that are open when trust is granted', async function () {
    setWorkspaceTrusted(false);
    userSettings({ enableScriptExecution: true });
    const manager = bundle.PreviewProvider.notebooksManager;
    const notebook = await manager.getNotebook(bundle.Uri.file('/ws/a.md'));
    assert.strictEqual(notebook.trusted, false);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, false);
    assert.strictEqual(notebook.config.enableScriptExecution, false);

    setWorkspaceTrusted(true);
    assert.strictEqual(typeof grantHandler, 'function');
    grantHandler();
    await settle();

    assert.strictEqual(notebook.trusted, true);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, true);
    assert.strictEqual(notebook.config.enableScriptExecution, true);
  });

  // Trust can change while a notebook is being opened: VS Code grants it
  // without restarting its extensions, and a host that keeps running sees it
  // taken back too. What crossnote reads then it reads as the workspace is
  // trusted at that moment, and what a host hands a notebook while it is
  // trusted stays with it — so a notebook whose opening spans a change of
  // trust is not kept.

  test('a notebook that was being made while trust was taken back is made again', async function () {
    this.timeout(5000);
    setNotebookInit(async (args, init) => {
      setNotebookInit(undefined);
      setWorkspaceTrusted(false);
      return init(args);
    });
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    const uri = bundle.Uri.file('/ws/a.md');

    const notebook = await manager.getNotebook(uri);

    assert.deepStrictEqual(howNotebooksWereMade(), [true, false]);
    assert.strictEqual(notebook.trusted, false);
    assert.strictEqual(notebook, await manager.getNotebook(uri));
  });

  test('a notebook whose configuration was being read while trust was taken back is opened again, and the directory of the workspace is not read', async function () {
    this.timeout(5000);
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    setConfigDirectories({
      get [GLOBAL_CONFIG_DIRECTORY]() {
        setWorkspaceTrusted(false);
        return {};
      },
      [WORKSPACE_CONFIG_DIRECTORY]: { enableExtendedTableSyntax: true },
    });
    const uri = bundle.Uri.file('/ws/a.md');

    const notebook = await manager.getNotebook(uri);

    assert.deepStrictEqual(howNotebooksWereMade(), [true, false]);
    assert.deepStrictEqual(loadedDirectories(), [
      GLOBAL_CONFIG_DIRECTORY,
      GLOBAL_CONFIG_DIRECTORY,
    ]);
    assert.strictEqual(notebook.trusted, false);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, false);
  });

  test('a notebook that was given the configuration of a trusted workspace just before trust was taken back is not kept', async function () {
    this.timeout(5000);
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    setConfigDirectories({
      [WORKSPACE_CONFIG_DIRECTORY]: {
        get enableExtendedTableSyntax() {
          setWorkspaceTrusted(false);
          return true;
        },
      },
    });
    const uri = bundle.Uri.file('/ws/a.md');

    const notebook = await manager.getNotebook(uri);

    assert.deepStrictEqual(howNotebooksWereMade(), [true, false]);
    assert.strictEqual(notebook.trusted, false);
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, false);
  });

  test('a notebook that was being opened while trust was granted is opened again, and is the one the manager has', async function () {
    this.timeout(5000);
    setWorkspaceTrusted(false);
    setConfigDirectories({
      get [GLOBAL_CONFIG_DIRECTORY]() {
        setWorkspaceTrusted(true);
        return {};
      },
      [WORKSPACE_CONFIG_DIRECTORY]: { enableExtendedTableSyntax: true },
    });
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    const uri = bundle.Uri.file('/ws/a.md');

    const notebook = await manager.getNotebook(uri);

    assert.deepStrictEqual(howNotebooksWereMade(), [false, true]);
    assert.strictEqual(notebook.trusted, true);
    assert.strictEqual(notebook, await manager.getNotebook(uri));
    assert.strictEqual(notebook.config.enableExtendedTableSyntax, true);
  });

  test('a notebook whose opening failed is tried again when trust changes', async function () {
    // Not at every use: an opening that fails would be asked for at every
    // keystroke. A change of trust is a new attempt.
    setNotebookInit(async () => {
      throw new Error('disk asleep');
    });
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    const uri = bundle.Uri.file('/ws/a.md');
    await assert.rejects(manager.getNotebook(uri), /disk asleep/);
    setNotebookInit(undefined);
    await assert.rejects(manager.getNotebook(uri), /previously failed/);

    setWorkspaceTrusted(false);
    const notebook = await manager.getNotebook(uri);

    assert.strictEqual(recorder.notebookInits.length, 2);
    assert.strictEqual(notebook.trusted, false);
  });

  // Last in the suite: a preview provider stays once it is made, and is told
  // of every later change of trust.

  test('a preview takes the notebook that is current once trust is taken back', async function () {
    // A preview keeps the notebook it took when it was made, which was opened
    // as the workspace was trusted.
    const manager = bundle.PreviewProvider.notebooksManager;
    const uri = bundle.Uri.file('/ws/a.md');
    const provider = await bundle.PreviewProvider.getPreviewContentProvider(
      uri,
      makeExtensionContext(),
    );
    const trustedNotebook = provider.notebook;
    assert.strictEqual(trustedNotebook.trusted, true);
    const initsBefore = recorder.notebookInits.length;

    setWorkspaceTrusted(false);
    await manager.getNotebook(uri);
    await settle();

    assert.notStrictEqual(provider.notebook, trustedNotebook);
    assert.strictEqual(provider.notebook.trusted, false);
    assert.strictEqual(provider.notebook, await manager.getNotebook(uri));
    // Opened once, for whoever asked: the preview did not open a second one.
    assert.strictEqual(recorder.notebookInits.length, initsBefore + 1);
  });

  test('a preview that comes before anything else notices takes it too', async function () {
    // No editor change and no use of a notebook yet: the preview itself is
    // what finds that trust was taken back.
    const manager = bundle.PreviewProvider.notebooksManager;
    const uri = bundle.Uri.file('/ws/a.md');
    const provider = await bundle.PreviewProvider.getPreviewContentProvider(
      uri,
      makeExtensionContext(),
    );
    await manager.getNotebook(uri);
    const cached = [];
    setMarkdownEngine(() => ({
      cacheCodeChunkResult: (id, result) => cached.push([id, result]),
    }));
    provider.cacheCodeChunkResult(uri, 'chunk', 'while trusted');
    assert.strictEqual(cached.length, 1);

    setWorkspaceTrusted(false);
    provider.cacheCodeChunkResult(uri, 'chunk', 'right after');
    assert.strictEqual(
      cached.length,
      1,
      'the notebook that was kept is not used',
    );
    assert.strictEqual(
      provider.notebook,
      null,
      'and there is none for a moment',
    );

    await settle();
    provider.cacheCodeChunkResult(uri, 'chunk', 'once it is there again');
    assert.deepStrictEqual(cached[1], ['chunk', 'once it is there again']);
    assert.strictEqual(provider.notebook.trusted, false);
  });

  test('a preview whose notebook could not be opened again has one once trust changes', async function () {
    const manager = bundle.PreviewProvider.notebooksManager;
    const uri = bundle.Uri.file('/ws/a.md');
    const provider = await bundle.PreviewProvider.getPreviewContentProvider(
      uri,
      makeExtensionContext(),
    );
    await manager.getNotebook(uri);
    assert.ok(provider.notebook);

    // The failure is printed too; the output of the suite is not its place.
    const print = console.error;
    console.error = () => {};
    try {
      setWorkspaceTrusted(false);
      setNotebookInit(async () => {
        throw new Error('disk asleep');
      });
      await assert.rejects(manager.getNotebook(uri), /disk asleep/);
      await settle();
      assert.strictEqual(provider.notebook, null);
      assert.ok(
        recorder.errors.some((message) => /disk asleep/.test(message)),
        'the user is told',
      );

      setWorkspaceTrusted(true);
      setNotebookInit(undefined);
      await manager.getNotebook(uri);
      await settle();
    } finally {
      console.error = print;
    }

    assert.strictEqual(provider.notebook.trusted, true);
    assert.strictEqual(provider.notebook, await manager.getNotebook(uri));
  });
});
