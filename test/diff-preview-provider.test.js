/* global suite, test, suiteSetup, suiteTeardown, setup, teardown */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const {
  recorder,
  stubPlugin,
  setActiveTextEditor,
  setConfiguration,
  setExecuteCommandHandler,
  setFileReader,
  setMarkdownEngine,
  setOpenTextDocumentResolver,
  setTabGroups,
  setTextDocuments,
  setVisibleTextEditors,
  setWorkspaceFolderResolver,
  setWorkspaceFolders,
  setWorkspaceTrusted,
} = require('./vscode-stub');

let bundle;
let tmpFile;
let sidePanelRegistration;
let openPanels;
let openViews;
let parseDiffCalls;
let parseMdCalls;
let generateCalls;
let fsReadCalls;

async function settle(ticks = 25) {
  for (let i = 0; i < ticks; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function makeExtensionContext() {
  return {
    subscriptions: [],
    extensionPath: path.join(__dirname, '..'),
    extensionUri: bundle.vscode.Uri.file(path.join(__dirname, '..')),
    globalState: {
      get: (_key, defaultValue) => defaultValue,
      update: async () => {},
    },
    workspaceState: {
      get: (_key, defaultValue) => defaultValue,
      update: async () => {},
    },
  };
}

function makeDocument(
  uri,
  text = '',
  { languageId = 'markdown', isDirty = true } = {},
) {
  return {
    uri,
    fileName: uri.fsPath,
    languageId,
    isDirty,
    get lineCount() {
      return text.split('\n').length;
    },
    getText: () => text,
    setText(next) {
      text = next;
    },
  };
}

function makeEditor(document, line = 0) {
  return {
    document,
    selection: { active: { line, character: 0 } },
    selections: [{ active: { line, character: 0 } }],
    visibleRanges: [],
  };
}

function makeDiffTabGroup(original, modified, isActive = true, label) {
  const input = new bundle.vscode.TabInputTextDiff(original, modified);
  const tab = label !== undefined ? { input, label } : { input };
  return {
    isActive,
    activeTab: tab,
    tabs: [tab],
  };
}

function makeTextTabGroup(uri, isActive = true) {
  const input = new bundle.vscode.TabInputText(uri);
  return {
    isActive,
    activeTab: { input },
    tabs: [{ input }],
  };
}

function makeCustomPanel() {
  const disposeHandlers = [];
  const messageHandlers = [];
  const postedMessages = [];
  const panel = {
    title: '',
    active: false,
    viewColumn: 1,
    iconPath: null,
    options: {},
    postedMessages,
    receiveMessage: (message) => {
      messageHandlers.forEach((cb) => cb(message));
    },
    webview: {
      html: '',
      options: {},
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (u) => u,
      onDidReceiveMessage: (cb) => {
        messageHandlers.push(cb);
        return { dispose: () => {} };
      },
      postMessage: async (message) => {
        postedMessages.push(message);
        return true;
      },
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
  openPanels.push(panel);
  return panel;
}

function makeWebviewView() {
  const disposeHandlers = [];
  const messageHandlers = [];
  const postedMessages = [];
  const view = {
    visible: true,
    description: '',
    postedMessages,
    receiveMessage: (message) => {
      messageHandlers.forEach((cb) => cb(message));
    },
    webview: {
      html: '',
      options: {},
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (u) => u,
      onDidReceiveMessage: (cb) => {
        messageHandlers.push(cb);
        return { dispose: () => {} };
      },
      postMessage: async (message) => {
        postedMessages.push(message);
        return true;
      },
    },
    show: () => {
      view.visible = true;
    },
    onDidDispose: (cb) => {
      disposeHandlers.push(cb);
      return { dispose: () => {} };
    },
    dispose: () => {
      view.visible = false;
      disposeHandlers.splice(0).forEach((cb) => cb());
    },
  };
  openViews.push(view);
  return view;
}

async function runCommand(commandId, ...args) {
  const handler = recorder.commands.get(commandId);
  assert.ok(handler, `command ${commandId} is not registered`);
  await handler(...args);
}

suite('diff preview provider & opt-in entry points', function () {
  this.timeout(30000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      stdin: {
        contents: [
          "import * as vscode from 'vscode';",
          "export { initExtensionCommon } from './src/extension-common';",
          "export { PreviewProvider, formatPreviewTabTitle } from './src/preview-provider';",
          "export { SIDE_PANEL_VIEW_ID } from './src/side-panel-preview-provider';",
          "export * from './src/diff-preview';",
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
    tmpFile = path.join(__dirname, '.diff-preview-provider.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    bundle = require(tmpFile);

    recorder.reset();
    const ws1 = bundle.vscode.Uri.file('/ws');
    const ws2 = bundle.vscode.Uri.file('/ws2');
    setWorkspaceFolders([
      { uri: ws1, name: 'ws', index: 0 },
      { uri: ws2, name: 'ws2', index: 1 },
    ]);
    setWorkspaceFolderResolver((uri) => {
      if (typeof uri === 'string') {
        if (uri.startsWith('file:///ws2')) {
          return { uri: ws2, name: 'ws2', index: 1 };
        }
        if (uri.startsWith('file:///ws')) {
          return { uri: ws1, name: 'ws', index: 0 };
        }
        return undefined;
      }
      if (uri.scheme !== 'file') {
        return undefined;
      }
      if (uri.fsPath.startsWith('/ws2/')) {
        return { uri: ws2, name: 'ws2', index: 1 };
      }
      if (uri.fsPath.startsWith('/ws/')) {
        return { uri: ws1, name: 'ws', index: 0 };
      }
      return undefined;
    });

    await bundle.initExtensionCommon(makeExtensionContext());
    sidePanelRegistration = recorder.webviewViewProviders.get(
      bundle.SIDE_PANEL_VIEW_ID,
    );
    assert.ok(sidePanelRegistration, 'SidePanelPreviewProvider must register');
  });

  suiteTeardown(function () {
    recorder.reset();
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  setup(function () {
    openPanels = [];
    openViews = [];
    parseDiffCalls = [];
    parseMdCalls = [];
    generateCalls = [];
    fsReadCalls = [];
    recorder.createdPanels.length = 0;
    recorder.infos.length = 0;
    recorder.warnings.length = 0;
    recorder.errors.length = 0;
    recorder.executedCommands.length = 0;

    const ws1 = bundle.vscode.Uri.file('/ws');
    const ws2 = bundle.vscode.Uri.file('/ws2');
    setWorkspaceFolders([
      { uri: ws1, name: 'ws', index: 0 },
      { uri: ws2, name: 'ws2', index: 1 },
    ]);
    setWorkspaceFolderResolver((uri) => {
      if (typeof uri === 'string') {
        if (uri.startsWith('file:///ws2')) {
          return { uri: ws2, name: 'ws2', index: 1 };
        }
        if (uri.startsWith('file:///ws')) {
          return { uri: ws1, name: 'ws', index: 0 };
        }
        return undefined;
      }
      if (uri.scheme !== 'file') {
        return undefined;
      }
      if (uri.fsPath.startsWith('/ws2/')) {
        return { uri: ws2, name: 'ws2', index: 1 };
      }
      if (uri.fsPath.startsWith('/ws/')) {
        return { uri: ws1, name: 'ws', index: 0 };
      }
      return undefined;
    });
    setWorkspaceTrusted(true);
    setActiveTextEditor(undefined);
    setVisibleTextEditors([]);
    setTextDocuments([]);
    setTabGroups([]);
    setExecuteCommandHandler(undefined);
    setFileReader((uri) => {
      fsReadCalls.push(uri.toString());
      return Buffer.from(`disk:${uri.fsPath}`);
    });
    setConfiguration({
      previewMode: 'Single Preview',
      markdownFileExtensions: ['.md'],
      showPreviewTabTitlePrefix: true,
      liveUpdate: true,
      liveUpdateDebounceMs: 0,
      enableDiffPreview: false,
    });
    setMarkdownEngine(() => ({
      isPreviewInPresentationMode: false,
      clearCaches: () => {},
      parseMD: async (inputString, options) => {
        parseMdCalls.push({ inputString, options });
        return {
          html: `<div class="normal">${inputString}</div>`,
          markdown: inputString,
          tocHTML: '',
          yamlConfig: {},
          JSAndCssFiles: [],
        };
      },
      parseDiffMD: async (originalMarkdown, modifiedMarkdown, options) => {
        parseDiffCalls.push({ originalMarkdown, modifiedMarkdown, options });
        const hasSlide =
          originalMarkdown.includes('<!-- slide -->') ||
          modifiedMarkdown.includes('<!-- slide -->');
        const modifiedHasSlide = modifiedMarkdown.includes('<!-- slide -->');
        return {
          html: hasSlide
            ? `<div class="slide">${modifiedMarkdown}</div>`
            : `<div class="diff"><del>${originalMarkdown}</del><ins>${modifiedMarkdown}</ins></div>`,
          markdown: modifiedMarkdown,
          tocHTML: '',
          yamlConfig: modifiedHasSlide ? { isPresentationMode: true } : {},
          JSAndCssFiles: [],
          ...(hasSlide ? { diffFallbackReason: 'presentation' } : {}),
        };
      },
      generateHTMLTemplateForPreview: async (args) => {
        generateCalls.push(args);
        if (args.parsedOutput) {
          return `<html>${args.parsedOutput.html}</html>`;
        }
        return `<html><div class="normal">${args.inputString}</div></html>`;
      },
    }));
  });

  teardown(async function () {
    for (const panel of recorder.createdPanels) {
      panel.dispose();
    }
    for (const panel of openPanels) {
      panel.dispose();
    }
    for (const view of openViews) {
      view.dispose();
    }
    await sidePanelRegistration.provider.clearPreview();
    await sidePanelRegistration.provider.setLocked(false);
    setActiveTextEditor(undefined);
    setVisibleTextEditors([]);
    setTextDocuments([]);
    setTabGroups([]);
    setOpenTextDocumentResolver(undefined);
    setFileReader(undefined);
    setExecuteCommandHandler(undefined);
    setConfiguration({});
  });

  function installDocuments(docs) {
    const map = new Map(docs.map((doc) => [doc.uri.toString(), doc]));
    setTextDocuments(docs);
    setOpenTextDocumentResolver(async (uri) => {
      const found = map.get(uri.toString());
      if (found) {
        return found;
      }
      throw new Error(`Unexpected openTextDocument(${uri.toString()})`);
    });
  }

  suite('1. enableDiffPreview opt-in gating & tab titles', function () {
    test('formatPreviewTabTitle preserves normal titles and formats [Diff] variants', function () {
      assert.strictEqual(
        bundle.formatPreviewTabTitle('notes.md'),
        'Preview notes.md',
      );
      assert.strictEqual(
        bundle.formatPreviewTabTitle('notes.md', { diff: true }),
        'Preview [Diff] notes.md',
      );
      assert.strictEqual(
        bundle.formatPreviewTabTitle('notes.md', {
          showPrefix: false,
          diff: true,
        }),
        '[Diff] notes.md',
      );
      assert.strictEqual(
        bundle.formatPreviewTabTitle('notes.md', {
          showPrefix: true,
          locked: true,
          diff: true,
        }),
        'Preview [Locked] [Diff] notes.md',
      );
      assert.strictEqual(
        bundle.formatPreviewTabTitle('notes.md', {
          showPrefix: false,
          locked: true,
          diff: true,
        }),
        '[Locked] [Diff] notes.md',
      );
    });

    test('default enableDiffPreview=false opens normal single-file preview on a diff tab', async function () {
      const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
      const originalDoc = makeDocument(originalUri, 'old line');
      const modifiedDoc = makeDocument(modifiedUri, 'new line');
      installDocuments([originalDoc, modifiedDoc]);
      setActiveTextEditor(makeEditor(modifiedDoc));
      setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

      assert.strictEqual(parseDiffCalls.length, 0);
      assert.strictEqual(generateCalls.length, 1);
      assert.strictEqual(generateCalls[0].parsedOutput, undefined);
      assert.strictEqual('isDiff' in generateCalls[0].config, false);
      assert.strictEqual(recorder.createdPanels.at(-1).title, 'Preview a.md');
      assert.strictEqual(
        recorder.createdPanels.at(-1).webview.html,
        '<html><div class="normal">new line</div></html>',
      );
    });

    test('enableDiffPreview=true renders inline diff across openPreviewToTheSide, openPreview, openLockedPreviewToTheSide, and lock toggle', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
      const originalDoc = makeDocument(originalUri, '- [ ] task\nold');
      const modifiedDoc = makeDocument(modifiedUri, '- [x] task\nnew');
      installDocuments([originalDoc, modifiedDoc]);
      setActiveTextEditor(makeEditor(modifiedDoc, 1));
      setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

      assert.strictEqual(parseDiffCalls.length, 1);
      assert.strictEqual(parseDiffCalls[0].options.triggeredBySave, false);
      // Both sides go through the same task-checkbox transform so unchanged
      // checkboxes do not create spurious diffs.
      assert.ok(
        parseDiffCalls[0].originalMarkdown.includes('task-list-item-checkbox'),
      );
      assert.ok(
        parseDiffCalls[0].modifiedMarkdown.includes('task-list-item-checkbox'),
      );
      assert.strictEqual(generateCalls.length, 1);
      assert.ok(generateCalls[0].parsedOutput);
      assert.strictEqual(generateCalls[0].config.isDiff, true);
      assert.strictEqual(generateCalls[0].config.cursorLine, 1);
      assert.ok(
        generateCalls[0].contentSecurityPolicy.includes('base-uri'),
        'CSP must be preserved on diff previews',
      );
      const panel = recorder.createdPanels.at(-1);
      assert.strictEqual(panel.title, 'Preview [Diff] a.md');

      await runCommand('markdown-preview-enhanced.togglePreviewLock');
      assert.strictEqual(panel.title, 'Preview [Locked] [Diff] a.md');

      await runCommand('markdown-preview-enhanced.togglePreviewLock');
      assert.strictEqual(panel.title, 'Preview [Diff] a.md');

      // Explicit Explorer/command URI for a different file stays a normal preview.
      const otherUri = bundle.vscode.Uri.file('/ws/other.md');
      const otherDoc = makeDocument(otherUri, '# other');
      installDocuments([originalDoc, modifiedDoc, otherDoc]);
      await runCommand('markdown-preview-enhanced.openPreview', otherUri);
      assert.strictEqual(parseDiffCalls.length, 1);
      assert.strictEqual(panel.title, 'Preview other.md');
      assert.strictEqual('isDiff' in generateCalls.at(-1).config, false);

      // Re-opening locked diff preview sets both [Locked] and [Diff].
      await runCommand('markdown-preview-enhanced.openLockedPreviewToTheSide');
      assert.strictEqual(panel.title, 'Preview [Locked] [Diff] a.md');
    });

    test('toggling enableDiffPreview from true to false refreshes open diff previews back to normal', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
      const originalDoc = makeDocument(originalUri, 'old');
      const modifiedDoc = makeDocument(modifiedUri, 'new');
      installDocuments([originalDoc, modifiedDoc]);
      setActiveTextEditor(makeEditor(modifiedDoc));
      setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

      // Open both editor-tab diff preview and Side Panel diff preview.
      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      const view = makeWebviewView();
      await sidePanelRegistration.provider.resolveWebviewView(view);
      await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');

      const panel = recorder.createdPanels.at(-1);
      assert.strictEqual(panel.title, 'Preview [Diff] a.md');
      assert.strictEqual(view.description, '[Diff] a.md');
      assert.ok(panel.webview.html.includes('class="diff"'));
      assert.ok(view.webview.html.includes('class="diff"'));

      // Disable the setting and fire onDidChangeConfiguration.
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: false,
      });
      const diffCallsBefore = parseDiffCalls.length;
      for (const handler of recorder.configurationChangeHandlers) {
        handler({
          affectsConfiguration: (section) =>
            section === 'markdown-preview-enhanced',
        });
      }
      await settle();

      assert.strictEqual(parseDiffCalls.length, diffCallsBefore);
      assert.strictEqual(panel.title, 'Preview a.md');
      assert.strictEqual(view.description, 'a.md');
      assert.strictEqual(
        panel.webview.html,
        '<html><div class="normal">new</div></html>',
      );
      assert.strictEqual(
        view.webview.html,
        '<html><div class="normal">new</div></html>',
      );

      // Also verify a pending Side Panel diff open loses its diffSource if
      // enableDiffPreview is turned off before resolveWebviewView runs.
      view.dispose();
      await sidePanelRegistration.provider.clearPreview();
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        enableDiffPreview: true,
      });
      await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        enableDiffPreview: false,
      });
      for (const handler of recorder.configurationChangeHandlers) {
        handler({
          affectsConfiguration: (section) =>
            section === 'markdown-preview-enhanced',
        });
      }
      await settle();
      const pendingView = makeWebviewView();
      await sidePanelRegistration.provider.resolveWebviewView(pendingView);
      assert.strictEqual(parseDiffCalls.length, diffCallsBefore);
      assert.strictEqual(pendingView.description, 'a.md');
    });

    test('Single Preview auto-follow switches cleanly between normal and diff tabs of the same file', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
      const originalDoc = makeDocument(originalUri, 'old');
      const modifiedDoc = makeDocument(modifiedUri, 'new');
      installDocuments([originalDoc, modifiedDoc]);

      // Start on normal tab of a.md.
      setActiveTextEditor(makeEditor(modifiedDoc));
      setTabGroups([makeTextTabGroup(modifiedUri)]);
      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      const panel = recorder.createdPanels.at(-1);
      assert.strictEqual(panel.title, 'Preview a.md');
      assert.strictEqual(parseDiffCalls.length, 0);

      // Focus diff tab for the SAME file a.md -> auto-follow switches to diff.
      setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
      for (const handler of recorder.activeEditorHandlers) {
        await handler(makeEditor(modifiedDoc));
      }
      assert.strictEqual(panel.title, 'Preview [Diff] a.md');
      assert.strictEqual(parseDiffCalls.length, 1);

      // Focus normal tab for a.md again -> auto-follow switches back to normal.
      setTabGroups([makeTextTabGroup(modifiedUri)]);
      for (const handler of recorder.activeEditorHandlers) {
        await handler(makeEditor(modifiedDoc));
      }
      assert.strictEqual(panel.title, 'Preview a.md');
      assert.strictEqual(parseDiffCalls.length, 1);
    });

    test('openPreview from split-diff original pane keeps diff mode when a transient activeTextEditor(modified) fires after the preview tab activates', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
      const originalDoc = makeDocument(originalUri, 'old');
      const modifiedDoc = makeDocument(modifiedUri, 'new');
      installDocuments([originalDoc, modifiedDoc]);

      // Focused on the left (original) pane of a split diff tab.
      setActiveTextEditor(makeEditor(originalDoc));
      setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

      // While parseDiffMD is in flight after createWebviewPanel activated the
      // MPE preview tab in Group 1, simulate VS Code firing a transient
      // onDidChangeActiveTextEditor(modifiedEditor) as the split diff blurs.
      let transientDispatched = false;
      setMarkdownEngine(() => ({
        isPreviewInPresentationMode: false,
        clearCaches: () => {},
        parseDiffMD: async (originalMarkdown, modifiedMarkdown, options) => {
          parseDiffCalls.push({ originalMarkdown, modifiedMarkdown, options });
          if (!transientDispatched) {
            transientDispatched = true;
            setTabGroups([
              {
                isActive: true,
                activeTab: {
                  input: {
                    viewType: 'mainThreadWebview-markdown-preview-enhanced',
                  },
                },
                tabs: [
                  {
                    input: {
                      viewType: 'mainThreadWebview-markdown-preview-enhanced',
                    },
                  },
                ],
              },
            ]);
            for (const handler of recorder.activeEditorHandlers) {
              await handler(makeEditor(modifiedDoc));
            }
          }
          return {
            html: `<div class="diff"><del>${originalMarkdown}</del><ins>${modifiedMarkdown}</ins></div>`,
            markdown: modifiedMarkdown,
            tocHTML: '',
            yamlConfig: {},
            JSAndCssFiles: [],
          };
        },
        generateHTMLTemplateForPreview: async (args) => {
          generateCalls.push(args);
          if (args.parsedOutput) {
            return `<html>${args.parsedOutput.html}</html>`;
          }
          return `<html><div class="normal">${args.inputString}</div></html>`;
        },
      }));

      await runCommand('markdown-preview-enhanced.openPreview');
      const panel = recorder.createdPanels.at(-1);
      assert.strictEqual(panel.title, 'Preview [Diff] a.md');
      assert.strictEqual(
        panel.webview.html,
        '<html><div class="diff"><del>old</del><ins>new</ins></div></html>',
      );
    });
  });

  suite('2. Empty sides, Side Panel diff lifecycle & pop-out', function () {
    test('handles empty original (new file) and empty modified (deleted file) cleanly', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const emptyOriginalUri = bundle.vscode.Uri.parse(
        'git:///ws/new.md?empty=1',
      );
      const newModifiedUri = bundle.vscode.Uri.file('/ws/new.md');
      const emptyOriginalDoc = makeDocument(emptyOriginalUri, '');
      const newModifiedDoc = makeDocument(newModifiedUri, '# Brand new');
      installDocuments([emptyOriginalDoc, newModifiedDoc]);
      setActiveTextEditor(makeEditor(newModifiedDoc));
      setTabGroups([makeDiffTabGroup(emptyOriginalUri, newModifiedUri)]);

      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      assert.strictEqual(parseDiffCalls.length, 1);
      assert.strictEqual(parseDiffCalls[0].originalMarkdown, '');
      assert.strictEqual(parseDiffCalls[0].modifiedMarkdown, '# Brand new');

      const deletedOrigUri = bundle.vscode.Uri.file('/ws/deleted.md');
      const emptyModUri = bundle.vscode.Uri.parse(
        'git:///ws/deleted.md?empty=1',
      );
      const deletedOrigDoc = makeDocument(deletedOrigUri, '# Removed');
      const emptyModDoc = makeDocument(emptyModUri, '');
      installDocuments([deletedOrigDoc, emptyModDoc]);
      setActiveTextEditor(makeEditor(deletedOrigDoc));
      setTabGroups([makeDiffTabGroup(deletedOrigUri, emptyModUri)]);

      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      assert.strictEqual(parseDiffCalls.length, 2);
      assert.strictEqual(parseDiffCalls[1].originalMarkdown, '# Removed');
      assert.strictEqual(parseDiffCalls[1].modifiedMarkdown, '');
    });

    test('Side Panel supports pending diff open, normal<->diff fast-path bypass, refresh, re-resolve, and pop-out', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const origV1 = bundle.vscode.Uri.parse('git:///ws/a.md?ref=v1');
      const origV2 = bundle.vscode.Uri.parse('git:///ws/a.md?ref=v2');
      const modUri = bundle.vscode.Uri.file('/ws/a.md');
      const docV1 = makeDocument(origV1, 'v1');
      const docV2 = makeDocument(origV2, 'v2');
      const modDoc = makeDocument(modUri, 'working');
      installDocuments([docV1, docV2, modDoc]);

      setActiveTextEditor(makeEditor(modDoc));
      setTabGroups([makeDiffTabGroup(origV1, modUri)]);

      // Pending open before Side Panel WebviewView is resolved.
      await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
      assert.strictEqual(parseDiffCalls.length, 0);

      const view = makeWebviewView();
      await sidePanelRegistration.provider.resolveWebviewView(view);
      assert.strictEqual(parseDiffCalls.length, 1);
      assert.strictEqual(parseDiffCalls[0].originalMarkdown, 'v1');
      assert.strictEqual(view.description, '[Diff] a.md');

      // Switching to a different original revision for the same anchorUri must
      // NOT take the same-URI fast path.
      setTabGroups([makeDiffTabGroup(origV2, modUri)]);
      await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
      assert.strictEqual(parseDiffCalls.length, 2);
      assert.strictEqual(parseDiffCalls[1].originalMarkdown, 'v2');

      // Lock updates description cleanly.
      await sidePanelRegistration.provider.setLocked(true);
      assert.strictEqual(view.description, '[Locked] [Diff] a.md');
      await sidePanelRegistration.provider.setLocked(false);

      // Refresh preserves diffSource.
      await runCommand('markdown-preview-enhanced.refreshSidePanelPreview');
      await settle();
      assert.strictEqual(parseDiffCalls.length, 3);
      assert.strictEqual(parseDiffCalls[2].originalMarkdown, 'v2');

      // Disposing and re-resolving the WebviewView preserves diffSource.
      view.dispose();
      const view2 = makeWebviewView();
      await sidePanelRegistration.provider.resolveWebviewView(view2);
      assert.strictEqual(parseDiffCalls.length, 4);
      assert.strictEqual(view2.description, '[Diff] a.md');

      // Pop-out to editor tab preserves diffSource.
      await runCommand(
        'markdown-preview-enhanced.popOutSidePanelPreviewToEditor',
      );
      assert.strictEqual(parseDiffCalls.length, 5);
      assert.strictEqual(
        recorder.createdPanels.at(-1).title,
        'Preview [Diff] a.md',
      );

      // Switching Side Panel from diff -> normal for the same anchorUri bypasses fast path.
      setTabGroups([makeTextTabGroup(modUri)]);
      await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
      assert.strictEqual(parseDiffCalls.length, 5);
      assert.strictEqual(view2.description, 'a.md');
      assert.strictEqual(
        view2.webview.html,
        '<html><div class="normal">working</div></html>',
      );
    });
  });

  suite(
    '3. Coexistence of normal and diff previews for the same file',
    function () {
      test('Custom Editor normal preview and diff panel coexist and receive isolated updateHtml payloads', async function () {
        setConfiguration({
          previewMode: 'Multiple Previews',
          markdownFileExtensions: ['.md'],
          showPreviewTabTitlePrefix: true,
          liveUpdate: true,
          liveUpdateDebounceMs: 0,
          enableDiffPreview: true,
        });

        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const originalDoc = makeDocument(originalUri, 'before');
        const modifiedDoc = makeDocument(modifiedUri, 'after');
        installDocuments([originalDoc, modifiedDoc]);

        const provider = await bundle.PreviewProvider.getPreviewContentProvider(
          modifiedUri,
          makeExtensionContext(),
        );

        // Open a pinned Custom Editor (normal preview) for a.md.
        const customPanel = makeCustomPanel();
        await provider.initPreview({
          sourceUri: modifiedUri,
          document: modifiedDoc,
          webviewPanel: customPanel,
          viewOptions: { viewColumn: 1, preserveFocus: true },
          isCustomEditor: true,
        });
        assert.strictEqual(customPanel.title, 'Preview a.md');
        assert.strictEqual(
          customPanel.webview.html,
          '<html><div class="normal">after</div></html>',
        );

        // Open a diff preview for the same a.md -> must NOT overwrite customPanel.
        setActiveTextEditor(makeEditor(modifiedDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const diffPanel = recorder.createdPanels.at(-1);
        assert.notStrictEqual(diffPanel, customPanel);
        assert.strictEqual(diffPanel.title, 'Preview [Diff] a.md');
        assert.strictEqual(
          customPanel.webview.html,
          '<html><div class="normal">after</div></html>',
        );
        assert.strictEqual(
          diffPanel.webview.html,
          '<html><div class="diff"><del>before</del><ins>after</ins></div></html>',
        );

        // Live edit on modifiedDoc -> customPanel gets parseMD HTML, diffPanel gets parseDiffMD HTML.
        modifiedDoc.setText('after-edited');
        provider.updateMarkdown(modifiedUri);
        await settle();

        const customUpdate = customPanel.postedMessages.find(
          (m) => m.command === 'updateHtml',
        );
        const diffUpdate = diffPanel.postedMessages.find(
          (m) => m.command === 'updateHtml',
        );
        assert.ok(
          customUpdate,
          'normal custom panel should receive updateHtml',
        );
        assert.ok(diffUpdate, 'diff panel should receive updateHtml');
        assert.strictEqual(
          customUpdate.html,
          '<div class="normal">after-edited</div>',
        );
        assert.strictEqual(
          diffUpdate.html,
          '<div class="diff"><del>before</del><ins>after-edited</ins></div>',
        );

        // Disposing diffPanel keeps customPanel updating normally.
        diffPanel.dispose();
        customPanel.postedMessages.length = 0;
        const diffCallsBefore = parseDiffCalls.length;
        modifiedDoc.setText('after-dispose');
        provider.updateMarkdown(modifiedUri);
        await settle();
        assert.strictEqual(parseDiffCalls.length, diffCallsBefore);
        assert.strictEqual(
          customPanel.postedMessages.find((m) => m.command === 'updateHtml')
            .html,
          '<div class="normal">after-dispose</div>',
        );
      });
    },
  );

  suite('4. Presentation-mode fallback & once-per-session notice', function () {
    test('sets isDiff=false, notifies once per pair, and reloads when isDiff flips on live edit', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const origUri = bundle.vscode.Uri.parse('git:///ws/deck.md?ref=HEAD');
      const modUri = bundle.vscode.Uri.file('/ws/deck.md');
      // Original is a presentation, modified removed the slide marker so
      // engine.isPreviewInPresentationMode stays false while diffFallbackReason
      // is 'presentation'.
      const origDoc = makeDocument(origUri, '<!-- slide -->\n# Slide 1');
      const modDoc = makeDocument(modUri, '# Plain doc');
      installDocuments([origDoc, modDoc]);
      setActiveTextEditor(makeEditor(modDoc));
      setTabGroups([makeDiffTabGroup(origUri, modUri)]);

      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      assert.strictEqual(generateCalls.at(-1).config.isDiff, false);
      assert.strictEqual(recorder.infos.length, 1);
      assert.ok(recorder.infos[0].includes('Presentation decks'));

      // Live edit while still in presentation fallback: posts updateHtml
      // without reloading or spamming the info notice.
      const generateCountBeforeEdit = generateCalls.length;
      modDoc.setText('# Plain doc v2');
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: modDoc });
      }
      await settle();
      assert.strictEqual(generateCalls.length, generateCountBeforeEdit);
      assert.strictEqual(recorder.infos.length, 1);

      // Remove slide marker from original -> isDiff flips false -> true ->
      // reloads webview with isDiff: true.
      origDoc.setText('# No longer a deck');
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: origDoc });
      }
      await settle();
      assert.strictEqual(generateCalls.length, generateCountBeforeEdit + 1);
      assert.strictEqual(generateCalls.at(-1).config.isDiff, true);

      // Re-introduce slide marker in original -> isDiff flips true -> false ->
      // reloads webview with isDiff: false, still without duplicate notice for same pair.
      origDoc.setText('<!-- slide -->\n# Slide again');
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: origDoc });
      }
      await settle();
      assert.strictEqual(generateCalls.length, generateCountBeforeEdit + 2);
      assert.strictEqual(generateCalls.at(-1).config.isDiff, false);
      assert.strictEqual(recorder.infos.length, 1);

      // Retarget Single Preview to a DIFFERENT presentation diff pair -> notifies once for the new pair.
      const orig2 = bundle.vscode.Uri.parse('git:///ws/deck2.md?ref=HEAD');
      const mod2 = bundle.vscode.Uri.file('/ws/deck2.md');
      const orig2Doc = makeDocument(orig2, '<!-- slide -->\n# Deck 2');
      const mod2Doc = makeDocument(mod2, '# Deck 2 plain');
      installDocuments([origDoc, modDoc, orig2Doc, mod2Doc]);
      setActiveTextEditor(makeEditor(mod2Doc));
      setTabGroups([makeDiffTabGroup(orig2, mod2)]);
      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      assert.strictEqual(recorder.infos.length, 2);
    });
  });

  suite('5. Dual-URI live updates & save side-effect isolation', function () {
    test('edits to either modifiedUri or cross-workspace originalUri update diff with raw modified markdown; unrelated URIs/queries ignored', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      // originalUri lives in /ws2 while modifiedUri (anchorUri) lives in /ws.
      const originalUri = bundle.vscode.Uri.file('/ws2/old.md');
      const modifiedUri = bundle.vscode.Uri.file('/ws/new.md');
      const originalDoc = makeDocument(originalUri, 'old-v1');
      const modifiedDoc = makeDocument(modifiedUri, '- [ ] line1\nline2');
      const unrelatedUri = bundle.vscode.Uri.file('/ws/unrelated.md');
      const unrelatedDoc = makeDocument(unrelatedUri, 'unrelated');
      const otherRevisionUri = bundle.vscode.Uri.parse(
        'file:///ws2/old.md?rev=other',
      );
      const otherRevisionDoc = makeDocument(otherRevisionUri, 'other-rev');
      installDocuments([
        originalDoc,
        modifiedDoc,
        unrelatedDoc,
        otherRevisionDoc,
      ]);

      setActiveTextEditor(makeEditor(modifiedDoc));
      setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
      await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
      const panel = recorder.createdPanels.at(-1);
      assert.strictEqual(parseDiffCalls.length, 1);

      // Edit modifiedUri -> posts updateHtml with raw (untransformed) markdown & lineCount.
      modifiedDoc.setText('- [x] line1\nline2\nline3');
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: modifiedDoc });
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 2);
      const modUpdate = panel.postedMessages
        .filter((m) => m.command === 'updateHtml')
        .at(-1);
      assert.strictEqual(modUpdate.markdown, '- [x] line1\nline2\nline3');
      assert.strictEqual(modUpdate.totalLineCount, 3);

      // Edit cross-workspace originalUri -> also updates the diff preview anchored in /ws!
      originalDoc.setText('old-v2');
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: originalDoc });
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 3);
      assert.strictEqual(parseDiffCalls[2].originalMarkdown, 'old-v2');
      const origUpdate = panel.postedMessages
        .filter((m) => m.command === 'updateHtml')
        .at(-1);
      assert.strictEqual(origUpdate.markdown, '- [x] line1\nline2\nline3');

      // Unrelated URI and different ?query revision must NOT re-render the diff.
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: unrelatedDoc });
        await handler({ document: otherRevisionDoc });
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 3);

      // Saving originalUri passes triggeredBySave=false; saving modifiedUri passes triggeredBySave=true.
      for (const handler of recorder.textDocumentSaveHandlers) {
        await handler(originalDoc);
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 4);
      assert.strictEqual(parseDiffCalls[3].options.triggeredBySave, false);

      for (const handler of recorder.textDocumentSaveHandlers) {
        await handler(modifiedDoc);
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 5);
      assert.strictEqual(parseDiffCalls[4].options.triggeredBySave, true);

      // With liveUpdate=false, typing does not update while saving still does.
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        liveUpdate: false,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });
      modifiedDoc.setText('typed-while-live-update-off');
      for (const handler of recorder.textDocumentChangeHandlers) {
        await handler({ document: modifiedDoc });
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 5);

      for (const handler of recorder.textDocumentSaveHandlers) {
        await handler(modifiedDoc);
      }
      await settle();
      assert.strictEqual(parseDiffCalls.length, 6);
    });
  });

  suite(
    '6. Restricted Mode, disk-read guard & trust/mode transitions',
    function () {
      test('skips workspace.fs.readFile for virtual URIs and out-of-workspace files in Restricted Mode while reading in-workspace files', async function () {
        setWorkspaceTrusted(false);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        setConfiguration({
          previewMode: 'Single Preview',
          markdownFileExtensions: ['.md'],
          liveUpdate: true,
          liveUpdateDebounceMs: 0,
          enableDiffPreview: true,
        });

        const gitUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const outsideUri = bundle.vscode.Uri.file('/outside/secret.md');
        const insideUri = bundle.vscode.Uri.file('/ws/a.md');
        const gitDoc = makeDocument(gitUri, 'git-content', { isDirty: false });
        const outsideDoc = makeDocument(outsideUri, 'outside-doc', {
          isDirty: false,
        });
        const insideDoc = makeDocument(insideUri, 'inside-doc', {
          isDirty: false,
        });
        installDocuments([gitDoc, outsideDoc, insideDoc]);

        // Case A: git: original + in-workspace modified (not dirty)
        setActiveTextEditor(makeEditor(insideDoc));
        setTabGroups([makeDiffTabGroup(gitUri, insideUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        assert.deepStrictEqual(fsReadCalls, [insideUri.toString()]);
        assert.strictEqual(parseDiffCalls[0].originalMarkdown, 'git-content');
        assert.strictEqual(parseDiffCalls[0].modifiedMarkdown, 'disk:/ws/a.md');

        // Case B: out-of-workspace file in untrusted workspace must NOT call workspace.fs.readFile
        fsReadCalls.length = 0;
        setActiveTextEditor(makeEditor(outsideDoc));
        setTabGroups([makeDiffTabGroup(outsideUri, insideUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        assert.deepStrictEqual(fsReadCalls, [insideUri.toString()]);
        assert.strictEqual(parseDiffCalls[1].originalMarkdown, 'outside-doc');

        // Case C (positive controls in a trusted workspace): virtual git: URI
        // still skips workspace.fs.readFile, while out-of-workspace file: URI
        // IS refreshed from disk when trusted.
        setWorkspaceTrusted(true);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        fsReadCalls.length = 0;
        setActiveTextEditor(makeEditor(insideDoc));
        setTabGroups([makeDiffTabGroup(gitUri, insideUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        assert.deepStrictEqual(fsReadCalls, [insideUri.toString()]);

        fsReadCalls.length = 0;
        setTabGroups([makeDiffTabGroup(outsideUri, insideUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        assert.deepStrictEqual(
          [...fsReadCalls].sort(),
          [outsideUri.toString(), insideUri.toString()].sort(),
        );
      });

      test('preserves diffSource across trust revocation and previewMode closeAllPreviews', async function () {
        setConfiguration({
          previewMode: 'Single Preview',
          markdownFileExtensions: ['.md'],
          liveUpdate: true,
          liveUpdateDebounceMs: 0,
          enableDiffPreview: true,
        });

        const origUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modUri = bundle.vscode.Uri.file('/ws/a.md');
        const origDoc = makeDocument(origUri, 'before');
        const modDoc = makeDocument(modUri, 'after');
        installDocuments([origDoc, modDoc]);

        setActiveTextEditor(makeEditor(modDoc));
        setTabGroups([makeDiffTabGroup(origUri, modUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
        assert.strictEqual(parseDiffCalls.length, 2);

        // Revoke trust -> NotebooksManager.syncTrust() -> forgetItsNotebook -> takeTheCurrentNotebook -> refreshAllPreviews
        setWorkspaceTrusted(false);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();

        // Both the panel and the Side Panel re-rendered as diff previews!
        assert.strictEqual(parseDiffCalls.length, 4);
        assert.strictEqual(
          recorder.createdPanels.at(-1).title,
          'Preview [Diff] a.md',
        );
        assert.strictEqual(view.description, '[Diff] a.md');

        // Switching previewMode calls closeAllPreviews: Side Panel keeps diffSource.
        const provider = await bundle.PreviewProvider.getPreviewContentProvider(
          modUri,
          makeExtensionContext(),
        );
        provider.closeAllPreviews('Single Preview');
        const callsBefore = parseDiffCalls.length;
        provider.refreshPreview(modUri);
        await settle();
        assert.strictEqual(parseDiffCalls.length, callsBefore + 1);
      });
    },
  );

  suite('7. Diff tab close handling in Side Panel', function () {
    test('closing a TabInputTextDiff clears or switches Side Panel even when modifiedUri remains open in a normal tab', async function () {
      setConfiguration({
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      });

      const origUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
      const modUri = bundle.vscode.Uri.file('/ws/a.md');
      const otherUri = bundle.vscode.Uri.file('/ws/b.md');
      const origDoc = makeDocument(origUri, 'before');
      const modDoc = makeDocument(modUri, 'after');
      const otherDoc = makeDocument(otherUri, '# B');
      installDocuments([origDoc, modDoc, otherDoc]);

      setActiveTextEditor(makeEditor(modDoc));
      setTabGroups([
        makeDiffTabGroup(origUri, modUri, true),
        makeTextTabGroup(modUri, false),
      ]);

      const view = makeWebviewView();
      await sidePanelRegistration.provider.resolveWebviewView(view);
      await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
      assert.strictEqual(view.description, '[Diff] a.md');

      // Closing an unrelated tab leaves the Side Panel diff intact.
      for (const handler of recorder.tabChangeHandlers) {
        await handler({
          opened: [],
          changed: [],
          closed: [{ input: new bundle.vscode.TabInputText(otherUri) }],
        });
      }
      assert.strictEqual(view.description, '[Diff] a.md');

      // Now close the TabInputTextDiff while a normal TabInputText(modUri)
      // remains open -> Side Panel switches from diff to normal active editor!
      setTabGroups([makeTextTabGroup(modUri, true)]);
      setActiveTextEditor(makeEditor(modDoc));
      for (const handler of recorder.tabChangeHandlers) {
        await handler({
          opened: [],
          changed: [],
          closed: [
            { input: new bundle.vscode.TabInputTextDiff(origUri, modUri) },
          ],
        });
      }
      assert.strictEqual(view.description, 'a.md');
      assert.strictEqual(
        view.webview.html,
        '<html><div class="normal">after</div></html>',
      );
    });
  });

  suite(
    '8. Opening source in editor from diff vs normal previews',
    function () {
      test('openCurrentSourceInEditor and openCurrentSourceInEditorAndClosePreview open vscode.diff for diff previews and normal document for normal previews', async function () {
        setConfiguration({
          previewMode: 'Single Preview',
          markdownFileExtensions: ['.md'],
          showPreviewTabTitlePrefix: true,
          liveUpdate: true,
          liveUpdateDebounceMs: 0,
          enableDiffPreview: true,
        });

        const origUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modUri = bundle.vscode.Uri.file('/ws/a.md');
        const origDoc = makeDocument(origUri, 'before');
        const modDoc = makeDocument(modUri, 'after');
        installDocuments([origDoc, modDoc]);

        setActiveTextEditor(makeEditor(modDoc));
        setTabGroups([
          makeDiffTabGroup(origUri, modUri, true, 'a.md (Working Tree)'),
        ]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const diffPanel = recorder.createdPanels.at(-1);
        diffPanel.active = true;
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;

        // 1. Open Current Source in Editor -> opens vscode.diff
        await runCommand('markdown-preview-enhanced.openCurrentSourceInEditor');
        const diffCalls = recorder.executedCommands.filter(
          (c) => c.id === 'vscode.diff',
        );
        assert.strictEqual(diffCalls.length, 1);
        assert.strictEqual(diffCalls[0].args[0].toString(), origUri.toString());
        assert.strictEqual(diffCalls[0].args[1].toString(), modUri.toString());
        assert.strictEqual(diffCalls[0].args[2], 'a.md (Working Tree)');
        assert.deepStrictEqual(diffCalls[0].args[3], {
          preview: false,
          viewColumn: bundle.vscode.ViewColumn.Active,
        });
        assert.strictEqual(recorder.shownDocuments.length, 0);

        // 2. Open Current Source in Editor and Close Preview -> opens vscode.diff in the preview tab's viewColumn
        const previewTab = {
          input: { viewType: 'mainThreadWebview-markdown-preview-enhanced' },
          group: { viewColumn: bundle.vscode.ViewColumn.Two },
        };
        setTabGroups([
          { isActive: true, activeTab: previewTab, tabs: [previewTab] },
        ]);
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;

        await runCommand(
          'markdown-preview-enhanced.openCurrentSourceInEditorAndClosePreview',
        );
        const closeDiffCalls = recorder.executedCommands.filter(
          (c) => c.id === 'vscode.diff',
        );
        assert.strictEqual(closeDiffCalls.length, 1);
        assert.strictEqual(
          closeDiffCalls[0].args[0].toString(),
          origUri.toString(),
        );
        assert.strictEqual(
          closeDiffCalls[0].args[1].toString(),
          modUri.toString(),
        );
        assert.strictEqual(closeDiffCalls[0].args[2], 'a.md (Working Tree)');
        assert.deepStrictEqual(closeDiffCalls[0].args[3], {
          preview: false,
          viewColumn: bundle.vscode.ViewColumn.Two,
        });
        assert.strictEqual(recorder.shownDocuments.length, 0);

        // 3. Switch the preview back to a normal preview -> opens normal text document
        setTabGroups([makeTextTabGroup(modUri, true)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        diffPanel.active = true;
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;

        await runCommand('markdown-preview-enhanced.openCurrentSourceInEditor');
        assert.strictEqual(
          recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
            .length,
          0,
        );
        assert.strictEqual(recorder.shownDocuments.length, 1);
        assert.strictEqual(
          recorder.shownDocuments[0].doc.uri.toString(),
          modUri.toString(),
        );
      });

      test('openSidePanelSourceInEditor opens vscode.diff when Side Panel shows a diff and normal document otherwise', async function () {
        setConfiguration({
          previewMode: 'Single Preview',
          markdownFileExtensions: ['.md'],
          showPreviewTabTitlePrefix: true,
          liveUpdate: true,
          liveUpdateDebounceMs: 0,
          enableDiffPreview: true,
        });

        const origUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modUri = bundle.vscode.Uri.file('/ws/a.md');
        const origDoc = makeDocument(origUri, 'before');
        const modDoc = makeDocument(modUri, 'after');
        installDocuments([origDoc, modDoc]);

        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);

        setActiveTextEditor(makeEditor(modDoc));
        setTabGroups([
          makeDiffTabGroup(origUri, modUri, true, 'a.md (Working Tree)'),
        ]);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');

        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;
        await runCommand(
          'markdown-preview-enhanced.openSidePanelSourceInEditor',
        );
        const diffCalls = recorder.executedCommands.filter(
          (c) => c.id === 'vscode.diff',
        );
        assert.strictEqual(diffCalls.length, 1);
        assert.strictEqual(diffCalls[0].args[0].toString(), origUri.toString());
        assert.strictEqual(diffCalls[0].args[1].toString(), modUri.toString());
        assert.strictEqual(diffCalls[0].args[2], 'a.md (Working Tree)');
        assert.strictEqual(recorder.shownDocuments.length, 0);

        // Switch Side Panel to normal preview -> opens normal text document
        setTabGroups([makeTextTabGroup(modUri, true)]);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;
        await runCommand(
          'markdown-preview-enhanced.openSidePanelSourceInEditor',
        );
        assert.strictEqual(
          recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
            .length,
          0,
        );
        assert.strictEqual(recorder.shownDocuments.length, 1);
        assert.strictEqual(
          recorder.shownDocuments[0].doc.uri.toString(),
          modUri.toString(),
        );
      });

      test('webview openExternalEditor opens vscode.diff only for the diff surface and ignores webview-supplied extra args', async function () {
        setConfiguration({
          previewMode: 'Multiple Previews',
          markdownFileExtensions: ['.md'],
          showPreviewTabTitlePrefix: true,
          liveUpdate: true,
          liveUpdateDebounceMs: 0,
          enableDiffPreview: true,
        });

        // Forward registered _crossnote.* commands so webview messages execute end-to-end.
        setExecuteCommandHandler(async (id, ...args) => {
          const handler = recorder.commands.get(id);
          if (handler) {
            return handler(...args);
          }
        });

        const origUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modUri = bundle.vscode.Uri.file('/ws/a.md');
        const origDoc = makeDocument(origUri, 'before');
        const modDoc = makeDocument(modUri, 'after');
        installDocuments([origDoc, modDoc]);

        const provider = await bundle.PreviewProvider.getPreviewContentProvider(
          modUri,
          makeExtensionContext(),
        );

        // Coexisting normal Custom Editor + diff panel for the same a.md
        const customPanel = makeCustomPanel();
        await provider.initPreview({
          sourceUri: modUri,
          document: modDoc,
          webviewPanel: customPanel,
          viewOptions: { viewColumn: 1, preserveFocus: true },
          isCustomEditor: true,
        });

        setActiveTextEditor(makeEditor(modDoc));
        setTabGroups([
          makeDiffTabGroup(origUri, modUri, true, 'a.md (Working Tree)'),
        ]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        const diffPanel = recorder.createdPanels.at(-1);

        // Side Panel showing the same diff
        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');

        // 1. Diff panel sends openExternalEditor -> opens vscode.diff
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;
        diffPanel.receiveMessage({
          command: 'openExternalEditor',
          args: [modUri.toString()],
        });
        await settle();
        assert.strictEqual(
          recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
            .length,
          1,
        );
        assert.strictEqual(recorder.shownDocuments.length, 0);

        // 2. Normal Custom Editor sends openExternalEditor (even with a spoofed
        //    2nd arg) -> MUST open normal text document, NOT vscode.diff
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;
        customPanel.receiveMessage({
          command: 'openExternalEditor',
          args: [
            modUri.toString(),
            { originalUri: origUri, modifiedUri: modUri, anchorUri: modUri },
          ],
        });
        await settle();
        assert.strictEqual(
          recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
            .length,
          0,
        );
        assert.strictEqual(recorder.shownDocuments.length, 1);
        assert.strictEqual(
          recorder.shownDocuments[0].doc.uri.toString(),
          modUri.toString(),
        );

        // 3. Side Panel showing diff sends openExternalEditor -> opens vscode.diff
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;
        view.receiveMessage({
          command: 'openExternalEditor',
          args: [modUri.toString()],
        });
        await settle();
        assert.strictEqual(
          recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
            .length,
          1,
        );
        assert.strictEqual(recorder.shownDocuments.length, 0);
      });
    },
  );

  suite(
    '7. What is read, what a save runs, the setting, the Side Panel',
    function () {
      const DIFF_ON = {
        previewMode: 'Single Preview',
        markdownFileExtensions: ['.md'],
        showPreviewTabTitlePrefix: true,
        liveUpdate: true,
        liveUpdateDebounceMs: 0,
        enableDiffPreview: true,
      };

      function fireConfigurationChange() {
        for (const handler of recorder.configurationChangeHandlers) {
          handler({
            affectsConfiguration: (section) =>
              section === 'markdown-preview-enhanced',
          });
        }
      }

      async function fireSave(document) {
        for (const handler of recorder.textDocumentSaveHandlers) {
          await handler(document);
        }
        await settle();
      }

      /** A diff of the saved `a.md` against its HEAD, as the tests open it. */
      async function openGitDiffOf(markdown) {
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const originalDoc = makeDocument(originalUri, 'old ' + markdown);
        const modifiedDoc = makeDocument(modifiedUri, markdown);
        installDocuments([originalDoc, modifiedDoc]);
        setActiveTextEditor(makeEditor(modifiedDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        return {
          originalDoc,
          modifiedDoc,
          originalUri,
          modifiedUri,
          panel: recorder.createdPanels.at(-1),
        };
      }

      test('a side of a diff that is not open and outside every workspace folder is not opened while the workspace is not trusted: the preview shows the note', async function () {
        setWorkspaceTrusted(false);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        setConfiguration(DIFF_ON);

        const outsideUri = bundle.vscode.Uri.file('/outside/secret.md');
        const insideUri = bundle.vscode.Uri.file('/ws/a.md');
        const insideDoc = makeDocument(insideUri, 'inside', { isDirty: false });
        const opened = [];
        setOpenTextDocumentResolver(async (uri) => {
          opened.push(uri.toString());
          const found = [insideDoc].find(
            (doc) => doc.uri.toString() === uri.toString(),
          );
          if (found) {
            return found;
          }
          throw new Error(`not open: ${uri.toString()}`);
        });
        setTextDocuments([insideDoc]);
        setActiveTextEditor(makeEditor(insideDoc));
        setTabGroups([makeDiffTabGroup(outsideUri, insideUri)]);

        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const panel = recorder.createdPanels.at(-1);
        assert.strictEqual(parseDiffCalls.length, 0);
        assert.ok(
          !opened.includes(outsideUri.toString()),
          'the file outside the workspace was not opened',
        );
        assert.strictEqual(
          panel.webview.html,
          '<html><div class="normal">inside</div></html>',
        );

        // Trusted again: the file is opened and the diff is shown.
        setWorkspaceTrusted(true);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        setOpenTextDocumentResolver(async (uri) => {
          opened.push(uri.toString());
          return uri.toString() === outsideUri.toString()
            ? makeDocument(outsideUri, 'outside')
            : insideDoc;
        });
        await fireSave(insideDoc);
        assert.ok(opened.includes(outsideUri.toString()));
        // The surface became a diff again: its page was made again.
        assert.ok(panel.webview.html.includes('class="diff"'));
      });

      test('a save renders one diff for the tab and the Side Panel alike, and runs what the note does on a save once', async function () {
        setConfiguration(DIFF_ON);
        const { modifiedDoc, panel } = await openGitDiffOf('new');
        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
        assert.ok(view.webview.html.includes('class="diff"'));

        const before = parseDiffCalls.length;
        await fireSave(modifiedDoc);
        const calls = parseDiffCalls.slice(before);
        assert.strictEqual(calls.length, 1);
        assert.strictEqual(calls[0].options.triggeredBySave, true);
        // Both surfaces are told what the one render found.
        modifiedDoc.setText('saved');
        await fireSave(modifiedDoc);
        assert.ok(
          panel.postedMessages
            .filter((m) => m.command === 'updateHtml')
            .at(-1)
            .html.includes('saved'),
        );
        assert.ok(
          view.postedMessages
            .filter((m) => m.command === 'updateHtml')
            .at(-1)
            .html.includes('saved'),
        );
      });

      test('a save runs what the note does on a save once, with a normal preview and a diff preview of the note', async function () {
        setConfiguration({ ...DIFF_ON, previewMode: 'Multiple Previews' });
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const originalDoc = makeDocument(originalUri, 'old');
        const modifiedDoc = makeDocument(modifiedUri, 'new');
        installDocuments([originalDoc, modifiedDoc]);
        const provider = await bundle.PreviewProvider.getPreviewContentProvider(
          modifiedUri,
          makeExtensionContext(),
        );
        // A normal preview of the note, pinned as a custom editor's.
        const customPanel = makeCustomPanel();
        await provider.initPreview({
          sourceUri: modifiedUri,
          document: modifiedDoc,
          webviewPanel: customPanel,
          viewOptions: { viewColumn: 1, preserveFocus: true },
          isCustomEditor: true,
        });
        // And a diff preview of it.
        setActiveTextEditor(makeEditor(modifiedDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const mdBefore = parseMdCalls.length;
        const diffBefore = parseDiffCalls.length;
        await fireSave(modifiedDoc);
        const runs = [
          ...parseMdCalls.slice(mdBefore),
          ...parseDiffCalls.slice(diffBefore),
        ].map((call) => call.options.triggeredBySave);
        assert.ok(runs.length >= 2, 'both surfaces are rendered');
        assert.strictEqual(runs.filter(Boolean).length, 1);
      });

      test('a save runs what the note does on a save once across two diffs of the note', async function () {
        setConfiguration({ ...DIFF_ON, previewMode: 'Multiple Previews' });
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const headUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const otherUri = bundle.vscode.Uri.file('/ws/b.md');
        const headDoc = makeDocument(headUri, 'head');
        const otherDoc = makeDocument(otherUri, 'other');
        const modifiedDoc = makeDocument(modifiedUri, 'new');
        installDocuments([headDoc, otherDoc, modifiedDoc]);
        setActiveTextEditor(makeEditor(modifiedDoc));
        // The note against its HEAD, and against another file.
        setTabGroups([makeDiffTabGroup(headUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        setTabGroups([makeDiffTabGroup(otherUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        assert.strictEqual(parseDiffCalls.length, 2);

        const before = parseDiffCalls.length;
        await fireSave(modifiedDoc);
        const calls = parseDiffCalls.slice(before);
        assert.strictEqual(calls.length, 2);
        assert.strictEqual(
          calls.filter((call) => call.options.triggeredBySave).length,
          1,
        );
      });

      test('saving the original side of a diff does not run what the note does on a save', async function () {
        setConfiguration(DIFF_ON);
        // The file is the original side, the revision the modified one: the
        // preview is anchored at the file.
        const originalUri = bundle.vscode.Uri.file('/ws/old.md');
        const modifiedUri = bundle.vscode.Uri.parse(
          'git:///ws/old.md?ref=HEAD',
        );
        const originalDoc = makeDocument(originalUri, 'edited');
        const modifiedDoc = makeDocument(modifiedUri, 'head');
        installDocuments([originalDoc, modifiedDoc]);
        setActiveTextEditor(makeEditor(originalDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const before = parseDiffCalls.length;
        await fireSave(originalDoc);
        assert.strictEqual(parseDiffCalls.length, before + 1);
        assert.strictEqual(
          parseDiffCalls[parseDiffCalls.length - 1].options.triggeredBySave,
          false,
        );
        assert.strictEqual(
          parseMdCalls.filter((call) => call.options.triggeredBySave).length,
          0,
        );
      });

      test('turning the setting off shows the note, and turning it back on shows the diff again', async function () {
        setConfiguration(DIFF_ON);
        const { modifiedDoc, panel } = await openGitDiffOf('new');
        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');

        setConfiguration({ ...DIFF_ON, enableDiffPreview: false });
        fireConfigurationChange();
        await settle();
        assert.strictEqual(panel.title, 'Preview a.md');
        assert.strictEqual(view.description, 'a.md');
        assert.ok(panel.webview.html.includes('class="normal"'));
        assert.ok(view.webview.html.includes('class="normal"'));
        // A save while the setting is off keeps the note shown.
        const diffCallsWhileOff = parseDiffCalls.length;
        await fireSave(modifiedDoc);
        assert.strictEqual(parseDiffCalls.length, diffCallsWhileOff);
        assert.ok(panel.webview.html.includes('class="normal"'));

        setConfiguration(DIFF_ON);
        fireConfigurationChange();
        await settle();
        assert.strictEqual(panel.title, 'Preview [Diff] a.md');
        assert.strictEqual(view.description, '[Diff] a.md');
        assert.ok(panel.webview.html.includes('class="diff"'));
        assert.ok(view.webview.html.includes('class="diff"'));
      });

      test('the Side Panel opened on its own shows the diff of the active diff tab', async function () {
        setConfiguration(DIFF_ON);
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const originalDoc = makeDocument(originalUri, 'old');
        const modifiedDoc = makeDocument(modifiedUri, 'new');
        installDocuments([originalDoc, modifiedDoc]);
        setActiveTextEditor(makeEditor(modifiedDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        assert.strictEqual(view.description, '[Diff] a.md');
        assert.ok(view.webview.html.includes('class="diff"'));

        // With the setting off it shows the note.
        setConfiguration({ ...DIFF_ON, enableDiffPreview: false });
        fireConfigurationChange();
        await settle();
        assert.strictEqual(view.description, 'a.md');
        assert.ok(view.webview.html.includes('class="normal"'));
      });

      test('a presentation that has no inline diff is told once, for a tab and the Side Panel alike', async function () {
        setConfiguration(DIFF_ON);
        const originalUri = bundle.vscode.Uri.parse(
          'git:///ws/deck.md?ref=HEAD',
        );
        const modifiedUri = bundle.vscode.Uri.file('/ws/deck.md');
        const originalDoc = makeDocument(originalUri, '<!-- slide -->\n# Deck');
        const modifiedDoc = makeDocument(modifiedUri, '# Deck');
        installDocuments([originalDoc, modifiedDoc]);
        setActiveTextEditor(makeEditor(modifiedDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);
        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');
        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
        assert.strictEqual(recorder.infos.length, 1);
      });

      test('the original of a translation restores a diff preview as a diff', async function () {
        setConfiguration(DIFF_ON);
        const { modifiedUri, panel } = await openGitDiffOf('new');
        // The command returns before the preview is made again.
        await runCommand('_crossnote.restoreOriginal', modifiedUri.toString());
        await settle();
        assert.strictEqual(panel.title, 'Preview [Diff] a.md');
        assert.ok(panel.webview.html.includes('class="diff"'));
      });

      test('a message that asks to open a file other than the source of its surface is dropped, and a diff that cannot be reopened rejects nowhere', async function () {
        setConfiguration(DIFF_ON);
        const { modifiedUri, panel } = await openGitDiffOf('new');
        // Forward registered commands, as the extension host does; the diff
        // editor cannot be opened for the revision.
        setExecuteCommandHandler(async (id, ...args) => {
          if (id === 'vscode.diff') {
            throw new Error('no such revision');
          }
          const handler = recorder.commands.get(id);
          if (handler) {
            return handler(...args);
          }
        });
        const unhandled = [];
        const onUnhandled = (reason) => unhandled.push(reason);
        process.on('unhandledRejection', onUnhandled);
        try {
          recorder.executedCommands.length = 0;
          recorder.shownDocuments.length = 0;
          panel.receiveMessage({
            command: 'openExternalEditor',
            args: ['file:///etc/passwd'],
          });
          await settle();
          assert.strictEqual(
            recorder.executedCommands.filter(
              (c) => c.id === '_crossnote.openExternalEditor',
            ).length,
            0,
          );
          assert.strictEqual(recorder.shownDocuments.length, 0);

          // The source of the surface is opened, as the diff it shows.
          panel.receiveMessage({
            command: 'openExternalEditor',
            args: [modifiedUri.toString()],
          });
          await settle();
          await new Promise((resolve) => setTimeout(resolve, 20));
          assert.strictEqual(
            recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
              .length,
            1,
          );
          assert.strictEqual(unhandled.length, 0);
        } finally {
          process.off('unhandledRejection', onUnhandled);
        }
      });

      test('a diff that fails to render leaves the surface showing the note', async function () {
        setConfiguration(DIFF_ON);
        setMarkdownEngine(() => ({
          isPreviewInPresentationMode: false,
          clearCaches: () => {},
          parseMD: async (inputString) => ({
            html: `<div class="normal">${inputString}</div>`,
            markdown: inputString,
            tocHTML: '',
            yamlConfig: {},
            JSAndCssFiles: [],
          }),
          parseDiffMD: async () => {
            throw new Error('the diff failed');
          },
          generateHTMLTemplateForPreview: async (args) =>
            args.parsedOutput
              ? `<html>${args.parsedOutput.html}</html>`
              : `<html><div class="normal">${args.inputString}</div></html>`,
        }));
        const { panel } = await openGitDiffOf('new');
        assert.strictEqual(
          panel.webview.html,
          '<html><div class="normal">new</div></html>',
        );
        assert.ok(
          recorder.errors.some((message) =>
            message.includes('the diff failed'),
          ),
        );
      });
      test('the title of the single preview says no [Diff] while the setting is off, through a lock toggle', async function () {
        setConfiguration(DIFF_ON);
        const { modifiedDoc, panel } = await openGitDiffOf('new');
        setConfiguration({ ...DIFF_ON, enableDiffPreview: false });
        fireConfigurationChange();
        await settle();
        assert.strictEqual(panel.title, 'Preview a.md');

        setActiveTextEditor(makeEditor(modifiedDoc));
        await runCommand('markdown-preview-enhanced.togglePreviewLock');
        assert.strictEqual(panel.title, 'Preview [Locked] a.md');

        // With the setting on again the diff is shown, and the title says both.
        setConfiguration(DIFF_ON);
        fireConfigurationChange();
        await settle();
        assert.strictEqual(panel.title, 'Preview [Locked] [Diff] a.md');
        assert.ok(panel.webview.html.includes('class="diff"'));
        await runCommand('markdown-preview-enhanced.togglePreviewLock');
        assert.strictEqual(panel.title, 'Preview [Diff] a.md');
      });

      test('the Side Panel opened on its own shows the note of the active editor, not its diff, where the anchor of the diff may not be opened', async function () {
        setWorkspaceTrusted(false);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        setConfiguration(DIFF_ON);

        // The active editor is the original of a diff whose modified side is a
        // file outside every folder of the workspace.
        const insideUri = bundle.vscode.Uri.file('/ws/a.md');
        const outsideUri = bundle.vscode.Uri.file('/outside/a.md');
        const insideDoc = makeDocument(insideUri, 'inside');
        const opened = [];
        setOpenTextDocumentResolver(async (uri) => {
          opened.push(uri.toString());
          throw new Error(`not opened: ${uri.toString()}`);
        });
        setTextDocuments([insideDoc]);
        setActiveTextEditor(makeEditor(insideDoc));
        setTabGroups([makeDiffTabGroup(insideUri, outsideUri)]);

        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);

        assert.ok(
          !opened.includes(outsideUri.toString()),
          'the file outside the workspace was not opened',
        );
        assert.strictEqual(parseDiffCalls.length, 0);
        assert.strictEqual(view.description, 'a.md');
        assert.ok(view.webview.html.includes('class="normal">inside<'));
      });

      test('the Side Panel opened on its own shows the note of the active editor where the anchor of its diff is not there', async function () {
        setConfiguration(DIFF_ON);
        // The active editor is the original of a diff, a revision; the file
        // of the modified side cannot be opened (it is deleted).
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const originalDoc = makeDocument(originalUri, 'old');
        setOpenTextDocumentResolver(async () => {
          throw new Error('file not found');
        });
        setTextDocuments([originalDoc]);
        setActiveTextEditor(makeEditor(originalDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);

        assert.strictEqual(parseDiffCalls.length, 0);
        assert.strictEqual(view.description, 'a.md');
        assert.ok(view.webview.html.includes('class="normal">old<'));
      });

      test('the source of a diff preview is opened as the note while the setting is off', async function () {
        setConfiguration(DIFF_ON);
        const { modifiedUri, panel } = await openGitDiffOf('new');
        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);
        await runCommand('markdown-preview-enhanced.openPreviewInSidePanel');
        setConfiguration({ ...DIFF_ON, enableDiffPreview: false });
        fireConfigurationChange();
        await settle();
        // Forward registered commands, as the extension host does.
        setExecuteCommandHandler(async (id, ...args) => {
          const handler = recorder.commands.get(id);
          if (handler) {
            return handler(...args);
          }
        });

        // From the page of the preview tab, and from the Side Panel.
        recorder.executedCommands.length = 0;
        recorder.shownDocuments.length = 0;
        panel.receiveMessage({
          command: 'openExternalEditor',
          args: [modifiedUri.toString()],
        });
        await settle();
        await new Promise((resolve) => setTimeout(resolve, 20));
        await runCommand(
          'markdown-preview-enhanced.openSidePanelSourceInEditor',
        );

        assert.strictEqual(
          recorder.executedCommands.filter((c) => c.id === 'vscode.diff')
            .length,
          0,
        );
        assert.strictEqual(recorder.shownDocuments.length, 2);
        assert.ok(
          recorder.shownDocuments.every(
            ({ doc }) => doc.uri.toString() === modifiedUri.toString(),
          ),
        );
      });

      test('a message whose argument is not a URI is dropped, and throws nowhere', async function () {
        setConfiguration(DIFF_ON);
        const { panel } = await openGitDiffOf('new');
        // `Uri.parse` of VS Code throws on what is not a URI.
        const parse = bundle.vscode.Uri.parse;
        bundle.vscode.Uri.parse = () => {
          throw new Error('Bad URI');
        };
        try {
          recorder.executedCommands.length = 0;
          panel.receiveMessage({
            command: 'openExternalEditor',
            args: ['::not a URI'],
          });
          panel.receiveMessage({
            command: 'updateMarkdown',
            args: ['::not a URI', '# changed'],
          });
          await settle();
          assert.strictEqual(recorder.executedCommands.length, 0);
        } finally {
          bundle.vscode.Uri.parse = parse;
        }
      });
      test("a preview command does not open the anchor of the active diff while it may not be read: the editor's document is shown", async function () {
        setWorkspaceTrusted(false);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        setConfiguration(DIFF_ON);

        // The active editor is the original of the diff, a revision; the
        // modified side is a file outside every folder of the workspace.
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const outsideUri = bundle.vscode.Uri.file('/outside/a.md');
        const originalDoc = makeDocument(originalUri, 'old');
        const opened = [];
        setOpenTextDocumentResolver(async (uri) => {
          opened.push(uri.toString());
          throw new Error(`not opened: ${uri.toString()}`);
        });
        setTextDocuments([originalDoc]);
        setActiveTextEditor(makeEditor(originalDoc));
        setTabGroups([makeDiffTabGroup(originalUri, outsideUri)]);

        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const panel = recorder.createdPanels.at(-1);
        assert.ok(
          !opened.includes(outsideUri.toString()),
          'the file outside the workspace was not opened',
        );
        assert.strictEqual(parseDiffCalls.length, 0);
        assert.strictEqual(panel.title, 'Preview a.md');
        assert.ok(panel.webview.html.includes('class="normal">old<'));
        assert.strictEqual(recorder.errors.length, 0);
      });

      test("a preview command shows the editor's document where the anchor of the active diff is not there", async function () {
        setConfiguration(DIFF_ON);
        // The modified side of the diff was deleted.
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const modifiedUri = bundle.vscode.Uri.file('/ws/a.md');
        const originalDoc = makeDocument(originalUri, 'old');
        setOpenTextDocumentResolver(async () => {
          throw new Error('file not found');
        });
        setTextDocuments([originalDoc]);
        setActiveTextEditor(makeEditor(originalDoc));
        setTabGroups([makeDiffTabGroup(originalUri, modifiedUri)]);

        await runCommand('markdown-preview-enhanced.openPreviewToTheSide');

        const panel = recorder.createdPanels.at(-1);
        assert.strictEqual(parseDiffCalls.length, 0);
        assert.strictEqual(panel.title, 'Preview a.md');
        assert.ok(panel.webview.html.includes('class="normal">old<'));
        assert.strictEqual(recorder.errors.length, 0);
      });

      test('the preview that follows the active editor does not open the anchor of its diff while it may not be read', async function () {
        setWorkspaceTrusted(false);
        bundle.PreviewProvider.notebooksManager.syncTrust();
        await settle();
        setConfiguration({
          ...DIFF_ON,
          automaticallyShowPreviewInSidePanel: true,
        });
        const view = makeWebviewView();
        await sidePanelRegistration.provider.resolveWebviewView(view);

        // The editor that becomes active is the original of a diff whose
        // modified side is a file outside every folder of the workspace.
        const originalUri = bundle.vscode.Uri.parse('git:///ws/a.md?ref=HEAD');
        const outsideUri = bundle.vscode.Uri.file('/outside/a.md');
        const originalDoc = makeDocument(originalUri, 'old');
        const opened = [];
        setOpenTextDocumentResolver(async (uri) => {
          opened.push(uri.toString());
          throw new Error(`not opened: ${uri.toString()}`);
        });
        setTextDocuments([originalDoc]);
        setTabGroups([makeDiffTabGroup(originalUri, outsideUri)]);
        const editor = makeEditor(originalDoc);
        setActiveTextEditor(editor);
        const settled = await Promise.allSettled(
          recorder.activeEditorHandlers.map((handler) => handler(editor)),
        );
        await settle();

        assert.ok(
          settled.every((result) => result.status === 'fulfilled'),
          'the follow of the editor rejects nowhere',
        );
        assert.ok(
          !opened.includes(outsideUri.toString()),
          'the file outside the workspace was not opened',
        );
        assert.strictEqual(parseDiffCalls.length, 0);
        assert.strictEqual(view.description, 'a.md');
        assert.ok(view.webview.html.includes('class="normal">old<'));
      });
    },
  );
});
