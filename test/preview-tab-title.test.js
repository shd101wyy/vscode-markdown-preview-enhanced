/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setWorkspaceFolderResolver,
  setMarkdownEngine,
  setConfiguration,
  setActiveTextEditor,
  setOpenTextDocumentResolver,
} = require('./vscode-stub');

/**
 * Preview tab titles follow `markdown-preview-enhanced.showPreviewTabTitlePrefix`
 * (vscode-mpe#2503): `Preview <file>` / `Preview [Locked] <file>` by default,
 * and `<file>` / `[Locked] <file>` when turned off — across regular preview
 * panels, custom editors, lock toggles, refreshes, and live config changes.
 */
let bundle;
let tmpFile;
let openCustomPanels;

suite('preview tab title prefix setting (#2503)', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          "export { initExtensionCommon } from './src/extension-common';",
          "export { PreviewProvider, formatPreviewTabTitle } from './src/preview-provider';",
          'export { vscode };',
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
    tmpFile = path.join(__dirname, '.preview-tab-title.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);

    recorder.reset();
    setWorkspaceFolderResolver(() => ({ uri: bundle.vscode.Uri.file('/ws') }));
    await bundle.initExtensionCommon(makeExtensionContext());
  });

  suiteTeardown(function () {
    recorder.reset();
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  setup(function () {
    openCustomPanels = [];
    recorder.createdPanels.length = 0;
    setActiveTextEditor(undefined);
    setConfiguration({ previewMode: 'Single Preview' });
    setOpenTextDocumentResolver(async (uri) => ({
      uri,
      fileName: uri.fsPath,
      languageId: 'markdown',
      isDirty: false,
      getText: () => '# heading\n',
    }));
    setMarkdownEngine(() => ({
      generateHTMLTemplateForPreview: async ({ inputString }) =>
        `<html>${inputString}</html>`,
    }));
  });

  teardown(function () {
    for (const panel of recorder.createdPanels) {
      panel.dispose();
    }
    for (const panel of openCustomPanels) {
      panel.dispose();
    }
    setActiveTextEditor(undefined);
    setOpenTextDocumentResolver(undefined);
    setConfiguration({});
  });

  test('formatPreviewTabTitle formats unlocked and locked titles with or without prefix', function () {
    assert.strictEqual(
      bundle.formatPreviewTabTitle('notes.md'),
      'Preview notes.md',
    );
    assert.strictEqual(
      bundle.formatPreviewTabTitle('notes.md', {
        showPrefix: true,
        locked: true,
      }),
      'Preview [Locked] notes.md',
    );
    assert.strictEqual(
      bundle.formatPreviewTabTitle('notes.md', { showPrefix: false }),
      'notes.md',
    );
    assert.strictEqual(
      bundle.formatPreviewTabTitle('notes.md', {
        showPrefix: false,
        locked: true,
      }),
      '[Locked] notes.md',
    );
  });

  test('regular preview and lock toggle include the prefix by default', async function () {
    const uri = bundle.vscode.Uri.file('/ws/notes.md');
    openEditor(uri);
    await runCommand('markdown-preview-enhanced.openPreviewToTheSide', uri);
    assert.strictEqual(lastPanelTitle(), 'Preview notes.md');

    await runCommand('markdown-preview-enhanced.togglePreviewLock', uri);
    assert.strictEqual(lastPanelTitle(), 'Preview [Locked] notes.md');

    await runCommand('markdown-preview-enhanced.togglePreviewLock', uri);
    assert.strictEqual(lastPanelTitle(), 'Preview notes.md');
  });

  test('setting showPreviewTabTitlePrefix to false drops the prefix on open, lock, and unlock', async function () {
    setConfiguration({
      previewMode: 'Single Preview',
      markdownFileExtensions: ['.md'],
      showPreviewTabTitlePrefix: false,
    });
    const uri = bundle.vscode.Uri.file('/ws/notes.md');
    openEditor(uri);

    await runCommand('markdown-preview-enhanced.openPreviewToTheSide', uri);
    assert.strictEqual(lastPanelTitle(), 'notes.md');

    await runCommand('markdown-preview-enhanced.togglePreviewLock', uri);
    assert.strictEqual(lastPanelTitle(), '[Locked] notes.md');

    await runCommand('markdown-preview-enhanced.togglePreviewLock', uri);
    assert.strictEqual(lastPanelTitle(), 'notes.md');
  });

  test('openLockedPreviewToTheSide and refresh preserve [Locked] without the prefix', async function () {
    setConfiguration({
      previewMode: 'Single Preview',
      markdownFileExtensions: ['.md'],
      showPreviewTabTitlePrefix: false,
    });
    const uri = bundle.vscode.Uri.file('/ws/locked.md');
    await runCommand(
      'markdown-preview-enhanced.openLockedPreviewToTheSide',
      uri,
    );
    assert.strictEqual(lastPanelTitle(), '[Locked] locked.md');

    const provider = await bundle.PreviewProvider.getPreviewContentProvider(
      uri,
      makeExtensionContext(),
    );
    await provider.refreshPreviewPanel(uri);
    assert.strictEqual(lastPanelTitle(), '[Locked] locked.md');
  });

  test('custom editor panels respect showPreviewTabTitlePrefix', async function () {
    const uri = bundle.vscode.Uri.file('/ws/custom.md');
    const provider = await bundle.PreviewProvider.getPreviewContentProvider(
      uri,
      makeExtensionContext(),
    );

    const panelWithPrefix = makeCustomPanel();
    await provider.initPreview({
      sourceUri: uri,
      document: makeDocument(uri),
      webviewPanel: panelWithPrefix,
      viewOptions: { viewColumn: 1, preserveFocus: true },
      isCustomEditor: true,
    });
    assert.strictEqual(panelWithPrefix.title, 'Preview custom.md');

    setConfiguration({
      previewMode: 'Single Preview',
      markdownFileExtensions: ['.md'],
      showPreviewTabTitlePrefix: false,
    });
    const panelWithoutPrefix = makeCustomPanel();
    await provider.initPreview({
      sourceUri: uri,
      document: makeDocument(uri),
      webviewPanel: panelWithoutPrefix,
      viewOptions: { viewColumn: 1, preserveFocus: true },
      isCustomEditor: true,
    });
    assert.strictEqual(panelWithoutPrefix.title, 'custom.md');
  });

  test('toggling showPreviewTabTitlePrefix updates open preview titles live', async function () {
    const uri = bundle.vscode.Uri.file('/ws/live.md');
    await runCommand(
      'markdown-preview-enhanced.openLockedPreviewToTheSide',
      uri,
    );
    assert.strictEqual(lastPanelTitle(), 'Preview [Locked] live.md');

    const provider = await bundle.PreviewProvider.getPreviewContentProvider(
      uri,
      makeExtensionContext(),
    );
    const customPanel = makeCustomPanel();
    await provider.initPreview({
      sourceUri: uri,
      document: makeDocument(uri),
      webviewPanel: customPanel,
      viewOptions: { viewColumn: 1, preserveFocus: true },
      isCustomEditor: true,
    });
    assert.strictEqual(customPanel.title, 'Preview live.md');

    setConfiguration({
      previewMode: 'Single Preview',
      markdownFileExtensions: ['.md'],
      showPreviewTabTitlePrefix: false,
    });
    for (const handler of recorder.configurationChangeHandlers) {
      handler({
        affectsConfiguration: (section) =>
          section === 'markdown-preview-enhanced',
      });
    }
    // Let the async config update + refreshAllPreviews finish.
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.strictEqual(lastPanelTitle(), '[Locked] live.md');
    assert.strictEqual(customPanel.title, 'live.md');
  });
});

function makeExtensionContext() {
  return {
    extensionPath: path.join(__dirname, '..'),
    extensionUri: bundle.vscode.Uri.file(path.join(__dirname, '..')),
    subscriptions: [],
    globalState: {
      get: (_key, defaultValue) => defaultValue,
      update: async () => {},
    },
  };
}

function makeDocument(uri) {
  return {
    uri,
    fileName: uri.fsPath,
    languageId: 'markdown',
    isDirty: false,
    getText: () => '# heading\n',
  };
}

function openEditor(uri) {
  const editor = {
    document: makeDocument(uri),
    selection: { active: { line: 0, character: 0 } },
    selections: [{ active: { line: 0, character: 0 } }],
    visibleRanges: [],
  };
  setActiveTextEditor(editor);
  return editor;
}

function makeCustomPanel() {
  const disposeHandlers = [];
  const panel = {
    title: '',
    active: false,
    viewColumn: 1,
    webview: {
      html: '',
      options: {},
      cspSource: 'vscode-webview:',
      asWebviewUri: (u) => u,
      onDidReceiveMessage: () => ({ dispose: () => {} }),
      postMessage: async () => true,
    },
    reveal: () => {},
    onDidDispose: (cb) => {
      disposeHandlers.push(cb);
      return { dispose: () => {} };
    },
    dispose: () => {
      disposeHandlers.splice(0).forEach((cb) => cb());
    },
  };
  openCustomPanels.push(panel);
  return panel;
}

function lastPanelTitle() {
  return recorder.createdPanels.at(-1).title;
}

async function runCommand(commandId, ...args) {
  const handler = recorder.commands.get(commandId);
  assert.ok(handler, `command ${commandId} is not registered`);
  await handler(...args);
}
