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
 * - the extension loads none of that directory either, except to create its
 *   files when a command is asked for them;
 * - script execution stays off, whoever turned the setting on;
 * - when trust is granted, the notebooks that are open learn of it, and the
 *   directory is applied.
 *
 * What VS Code itself does with the settings a repository ships in its
 * `.vscode/settings.json` is `test/restricted-configurations.test.js`.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setConfigurationScopes,
  setConfigDirectories,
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

  test('creates the files of the directory when a command asks for them, and applies nothing of them', async function () {
    setWorkspaceTrusted(false);
    setNotebookFsExists(() => false);
    const manager = new bundle.NotebooksManager(makeExtensionContext());
    await manager.getNotebook(bundle.Uri.file('/ws/a.md'));
    assert.deepStrictEqual(loadedDirectories(), [GLOBAL_CONFIG_DIRECTORY]);

    await manager.updateNotebookConfig(bundle.Uri.file('/ws/a.md'), true);
    assert.deepStrictEqual(loadedDirectories(), [
      GLOBAL_CONFIG_DIRECTORY,
      GLOBAL_CONFIG_DIRECTORY,
      WORKSPACE_CONFIG_DIRECTORY,
    ]);
    assert.strictEqual(
      recorder.loadConfigsCalls[2].create,
      true,
      'the directory is created for the command',
    );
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
});
