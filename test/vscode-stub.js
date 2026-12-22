/**
 * Minimal in-memory stand-ins for the `vscode` and `crossnote` modules, used to
 * bundle and exercise extension code that would otherwise only run inside an
 * Extension Host.
 *
 * The stubs record what the extension did (registered commands, clipboard
 * writes, warnings) so tests can assert on it.
 */

const recorder = {
  commands: new Map(),
  executedCommands: [],
  buildWikis: [],
  webviewViewProviders: new Map(),
  clipboard: { text: null },
  warnings: [],
  errors: [],
  infos: [],
  notebookInits: [],
  openedExternal: [],
  openedFiles: [],
  activeEditorHandlers: [],
  tabChangeHandlers: [],
  closeDocumentHandlers: [],
  textDocumentChangeHandlers: [],
  textDocumentSaveHandlers: [],
  configurationChangeHandlers: [],
  trustGrantHandlers: [],
  createdPanels: [],
  shownDocuments: [],
  /** What `Notebook.init` was given, once per notebook. */
  notebookInits: [],
  /** Every `loadConfigsInDirectory(directoryPath, fs, create)`. */
  loadConfigsCalls: [],
  /** Every directory `vscode.workspace.fs.createDirectory` was asked for. */
  createdDirectories: [],
  /** Every child `child_process.spawn` was asked for (see the stub below). */
  spawns: [],
  reset() {
    this.commands = new Map();
    this.executedCommands = [];
    this.buildWikis = [];
    this.webviewViewProviders = new Map();
    this.clipboard = { text: null };
    this.warnings = [];
    this.errors = [];
    this.infos = [];
    this.notebookInits = [];
    this.openedExternal = [];
    this.openedFiles = [];
    this.activeEditorHandlers = [];
    this.tabChangeHandlers = [];
    this.closeDocumentHandlers = [];
    this.textDocumentChangeHandlers = [];
    this.textDocumentSaveHandlers = [];
    this.configurationChangeHandlers = [];
    this.trustGrantHandlers = [];
    this.createdPanels = [];
    this.shownDocuments = [];
    this.notebookInits = [];
    this.loadConfigsCalls = [];
    this.createdDirectories = [];
    this.spawns = [];
    globalThis.__vscodeStubVersion = '1.107.0';
  },
};

const VSCODE_STUB_SOURCE = `
  const recorder = globalThis.__vscodeStubRecorder;
  const noop = () => {};
  const disposable = { dispose: noop };
  const event = () => disposable;

  class Uri {
    constructor(scheme, authority, path, query, fragment) {
      this.scheme = scheme;
      this.authority = authority;
      this.path = path;
      this.query = query || '';
      this.fragment = fragment || '';
    }
    static file(path) {
      // Mirror vscode-uri: a Windows drive path becomes "/c:/…" (forward
      // slashes, leading slash, drive lowercased) and a UNC path such as
      // \\\\server\\share\\a.md becomes the authority "server" and the path
      // "/share/a.md", so toString/parse/fsPath roundtrip and crossnote's
      // own vscode-uri reads the same path. The real library splits a UNC
      // path written with backslashes on Windows only; the stub does so on
      // every platform, so that a test can name a Windows path.
      let p = String(path);
      if (/^[A-Za-z]:[\\\\/]/.test(p)) {
        p = '/' + p[0].toLowerCase() + p.slice(1).replace(/\\\\/g, '/');
      } else {
        const unc = /^[\\\\/]{2}([^\\\\/]+)([\\\\/][^]*)$/.exec(p);
        if (unc) {
          return new Uri('file', unc[1], unc[2].replace(/\\\\/g, '/'));
        }
      }
      return new Uri('file', '', p);
    }
    static parse(value) {
      const m = /^([a-z][a-z0-9+.-]*):\\/\\/([^/?#]*)([^?#]*)(?:\\?([^#]*))?(?:#(.*))?$/i.exec(value);
      return m ? new Uri(m[1], m[2], m[3], m[4], m[5]) : new Uri('file', '', value);
    }
    static joinPath(base, ...parts) {
      return new Uri(base.scheme, base.authority, [base.path, ...parts].join('/'));
    }
    static from({ scheme, authority, path, query, fragment }) {
      return new Uri(scheme, authority, path, query, fragment);
    }
    get fsPath() {
      // Mirror vscode-uri: a UNC path is "//server/share/a.md" with the
      // server name as given — toString() below lower-cases it; the drive
      // of a "/c:/…" file path is lowercased and, on Windows, separators
      // become native — crossnote's vscode-uri produces the same fsPath,
      // so product code comparing paths from the two libraries agrees.
      if (this.scheme === 'file' && this.authority && this.path.length > 1) {
        return '//' + this.authority + this.path;
      }
      const drive = /^\\/([A-Za-z]:)(\\/.*)$/.exec(this.path);
      if (this.scheme === 'file' && drive) {
        const native = drive[1].toLowerCase() + drive[2];
        return process.platform === 'win32' ? native.replace(/\\//g, '\\\\') : native;
      }
      return this.path;
    }
    with(change) {
      return new Uri(
        change.scheme === undefined ? this.scheme : change.scheme,
        change.authority === undefined ? this.authority : change.authority,
        change.path === undefined ? this.path : change.path,
        change.query === undefined ? this.query : change.query,
        change.fragment === undefined ? this.fragment : change.fragment,
      );
    }
    toString() {
      // Mirror vscode-uri: the authority is lower-cased — "file://NAS01/…"
      // prints as "file://nas01/…" — while fsPath keeps its case.
      return (
        this.scheme + '://' + this.authority.toLowerCase() + this.path +
        (this.query ? '?' + this.query : '') +
        (this.fragment ? '#' + this.fragment : '')
      );
    }
  }

  function createMockWebviewPanel(viewType, title, showOptions) {
    const disposeHandlers = [];
    const messageHandlers = [];
    const postedMessages = [];
    const panel = {
      viewType,
      title,
      viewColumn: typeof showOptions === 'number' ? showOptions : (showOptions?.viewColumn ?? 1),
      active: !(showOptions && showOptions.preserveFocus),
      iconPath: null,
      options: {},
      postedMessages,
      receiveMessage(message) {
        messageHandlers.forEach((handler) => handler(message));
      },
      webview: {
        html: '',
        options: {},
        cspSource: 'vscode-webview://mock',
        asWebviewUri: (uri) => uri,
        onDidReceiveMessage: (handler) => {
          messageHandlers.push(handler);
          return disposable;
        },
        postMessage: async (message) => {
          postedMessages.push(message);
          return true;
        },
      },
      reveal: noop,
      onDidDispose(handler) {
        disposeHandlers.push(handler);
        return disposable;
      },
      dispose() {
        disposeHandlers.forEach((handler) => handler());
        disposeHandlers.length = 0;
      },
    };
    recorder.createdPanels.push(panel);
    return panel;
  }

  module.exports = {
    Uri,
    get version() {
      return globalThis.__vscodeStubVersion ?? '1.107.0';
    },
    ViewColumn: { Active: -1, One: 1, Two: 2, Beside: -2 },
    // Mirror vscode.l10n.t without a bundle: the source string is the
    // English text, with {name} placeholders substituted from the args
    // record (tests assert on the interpolated result).
    l10n: {
      t(message, args) {
        if (!args || typeof args !== 'object') {
          return message;
        }
        return message.replace(/\\{(\\w+)\\}/g, (_, key) => String(args[key]));
      },
    },
    window: {
      createWebviewPanel: createMockWebviewPanel,
      showErrorMessage: (message) => {
        recorder.errors.push(message);
      },
      showWarningMessage: (message) => {
        recorder.warnings.push(message);
        return Promise.resolve(undefined);
      },
      showInformationMessage: (message) => {
        recorder.infos.push(message);
        return Promise.resolve(undefined);
      },
      showQuickPick: async () => undefined,
      showInputBox: async () => undefined,
      showTextDocument: async (doc, options) => {
        recorder.shownDocuments.push({ doc, options });
        const editor = {
          document: doc,
          selection: undefined,
          selections: [{ active: { line: 0 } }],
          visibleRanges: [],
          revealRange: noop,
        };
        if (globalThis.__vscodeStubShowTextDocument) {
          return globalThis.__vscodeStubShowTextDocument(doc, editor);
        }
        return editor;
      },
      createOutputChannel: () => ({ appendLine: noop, show: noop, dispose: noop }),
      createStatusBarItem: () => ({ show: noop, hide: noop, dispose: noop, text: '' }),
      registerWebviewPanelSerializer: () => disposable,
      registerWebviewViewProvider: (viewId, provider, options) => {
        recorder.webviewViewProviders.set(viewId, { provider, options });
        return disposable;
      },
      registerCustomEditorProvider: () => disposable,
      withProgress: async (_options, task) => task({ report: noop }, { isCancellationRequested: false }),
      onDidChangeActiveTextEditor: (handler) => {
        recorder.activeEditorHandlers.push(handler);
        return disposable;
      },
      onDidChangeTextEditorSelection: event,
      onDidChangeTextEditorVisibleRanges: event,
      onDidChangeTextEditorViewColumn: event,
      onDidChangeVisibleTextEditors: event,
      onDidChangeActiveColorTheme: event,
      onDidChangeWindowState: event,
      get visibleTextEditors() {
        return globalThis.__vscodeStubVisibleTextEditors ?? [];
      },
      get activeTextEditor() {
        return globalThis.__vscodeStubActiveTextEditor;
      },
      set activeTextEditor(editor) {
        globalThis.__vscodeStubActiveTextEditor = editor;
      },
      activeColorTheme: { kind: 1 },
      tabGroups: {
        get all() {
          return globalThis.__vscodeStubTabGroups ?? [];
        },
        get activeTabGroup() {
          const groups = globalThis.__vscodeStubTabGroups ?? [];
          return groups.find((group) => group.isActive) ?? groups[0];
        },
        onDidChangeTabs: (handler) => {
          recorder.tabChangeHandlers.push(handler);
          return disposable;
        },
        close: async () => true,
      },
    },
    workspace: {
      get workspaceFolders() {
        return globalThis.__vscodeStubWorkspaceFolders ?? [];
      },
      get isTrusted() {
        return globalThis.__vscodeStubIsTrusted !== false;
      },
      get textDocuments() {
        return globalThis.__vscodeStubTextDocuments ?? [];
      },
      getConfiguration: () => ({
        get: (section) => (globalThis.__vscodeStubConfiguration ?? {})[section],
        inspect: (section) => ({
          key: section,
          globalValue: (globalThis.__vscodeStubConfigurationScopes?.global ?? {})[section],
          workspaceValue: (globalThis.__vscodeStubConfigurationScopes?.workspace ?? {})[section],
        }),
        update: async () => {},
      }),
      getWorkspaceFolder: (uri) => globalThis.__vscodeStubWorkspaceFolder(uri),
      asRelativePath: (uri) => globalThis.__vscodeStubRelativePath(uri),
      openTextDocument: async (uri) => {
        if (globalThis.__vscodeStubOpenTextDocument) {
          return globalThis.__vscodeStubOpenTextDocument(uri);
        }
        return { getText: () => '', uri: uri || Uri.file('/ws/a.md') };
      },
      applyEdit: async () => true,
      registerTextDocumentContentProvider: () => disposable,
      createFileSystemWatcher: () => ({ onDidCreate: event, onDidChange: event, onDidDelete: event, dispose: noop }),
      findFiles: async () => [],
      // The file system of the workspace. A test gives one of its own with
      // setWorkspaceFs (see diskFileSystem below); the defaults answer, and
      // write nothing.
      fs: {
        readFile: async (uri) => {
          const own = globalThis.__vscodeStubWorkspaceFs;
          if (own) return own.readFile(uri);
          return globalThis.__vscodeStubFsReadFile
            ? globalThis.__vscodeStubFsReadFile(uri)
            : new Uint8Array();
        },
        writeFile: async (uri, data) => {
          const own = globalThis.__vscodeStubWorkspaceFs;
          if (own) return own.writeFile(uri, data);
        },
        stat: async (uri) => {
          const own = globalThis.__vscodeStubWorkspaceFs;
          if (own) return own.stat(uri);
          return globalThis.__vscodeStubFsStat
            ? globalThis.__vscodeStubFsStat(uri)
            : {};
        },
        createDirectory: async (uri) => {
          recorder.createdDirectories.push(uri.path);
          const own = globalThis.__vscodeStubWorkspaceFs;
          if (own) return own.createDirectory(uri);
        },
      },
      onDidChangeConfiguration: (handler) => {
        recorder.configurationChangeHandlers.push(handler);
        return disposable;
      },
      onDidGrantWorkspaceTrust: (handler) => {
        recorder.trustGrantHandlers.push(handler);
        return disposable;
      },
      onDidSaveTextDocument: (handler) => {
        recorder.textDocumentSaveHandlers.push(handler);
        return disposable;
      },
      onDidChangeTextDocument: (handler) => {
        recorder.textDocumentChangeHandlers.push(handler);
        return disposable;
      },
      onDidCloseTextDocument: (handler) => {
        recorder.closeDocumentHandlers.push(handler);
        return disposable;
      },
      onDidOpenTextDocument: event,
      onDidChangeWorkspaceFolders: event,
      onDidCreateFiles: event,
      onDidDeleteFiles: event,
      onDidRenameFiles: event,
    },
    commands: {
      executeCommand: async (id, ...args) => {
        recorder.executedCommands.push({ id, args });
        if (globalThis.__vscodeStubExecuteCommand) {
          return globalThis.__vscodeStubExecuteCommand(id, ...args);
        }
      },
      registerCommand: (id, handler) => {
        recorder.commands.set(id, handler);
        return disposable;
      },
      registerTextEditorCommand: (id, handler) => {
        recorder.commands.set(id, handler);
        return disposable;
      },
    },
    env: {
      clipboard: {
        writeText: async (text) => {
          recorder.clipboard.text = text;
        },
        readText: async () => '',
      },
      // The URIs the extension hands to the system, and what the answer was:
      // an application took the URI, unless a test says otherwise.
      openExternal: async (uri) => {
        recorder.openedExternal.push(uri);
        return globalThis.__vscodeStubOpenExternal
          ? globalThis.__vscodeStubOpenExternal(uri)
          : true;
      },
      uriScheme: 'vscode',
      appName: 'VS Code',
    },
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    Selection: class {
      constructor(anchorOrLine, activeOrChar, activeLine, activeCharacter) {
        if (typeof anchorOrLine === 'number') {
          this.anchor = { line: anchorOrLine, character: activeOrChar };
          this.active = { line: activeLine, character: activeCharacter };
        } else {
          this.anchor = anchorOrLine;
          this.active = activeOrChar;
        }
      }
    },
    DocumentLink: class { constructor(range, target) { this.range = range; this.target = target; } },
    Hover: class { constructor(contents, range) { this.contents = contents; this.range = range; } },
    // What a completion is made of; nothing here reads the items but the
    // tests.
    CompletionItem: class {
      constructor(label, kind) {
        this.label = label;
        this.kind = kind;
      }
    },
    CompletionItemKind: { File: 20, Reference: 18, Keyword: 13 },
    MarkdownString: class {
      constructor(value = '') { this.value = value; }
      appendMarkdown(text) { this.value += text; return this; }
    },
    TextEditorRevealType: { Default: 0, InCenter: 1, InCenterIfOutsideViewport: 2, AtTop: 3 },
    EventEmitter: class { constructor() { this.event = event; } fire() {} dispose() {} },
    Disposable: class { static from() { return disposable; } dispose() {} },
    WorkspaceEdit: class { insert() {} replace() {} delete() {} },
    ExtensionMode: { Production: 1, Development: 2, Test: 3 },
    ColorThemeKind: { Light: 1, Dark: 2 },
    ProgressLocation: { Notification: 15 },
    StatusBarAlignment: { Left: 1, Right: 2 },
    TabInputCustom: class { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } },
    TabInputText: class { constructor(uri) { this.uri = uri; } },
    TabInputTextDiff: class { constructor(original, modified) { this.original = original; this.modified = modified; } },
  };
`;

const CROSSNOTE_STUB_SOURCE = `
  module.exports = {
    parseWikilinks: (source) => globalThis.__crossnoteParseWikilinks(source),
    Notebook: {
      // The arguments of every init are recorded, and a test can answer an
      // init itself through \`__crossnoteStubNotebookInit\`, which is given
      // the default one as its second argument.
      init: async (args) => {
        globalThis.__vscodeStubRecorder.notebookInits.push(args);
        const init = ({ notebookPath, fs }) => {
          const notebook = {
            notebookPath,
            notes: {},
            config: {},
            md: { parse: () => [] },
            // What a notebook answers while it is asked about a file of its
            // directory: the stub has no disk.
            fs: {
              ...fs,
              exists: async (filePath) =>
                globalThis.__vscodeStubNotebookFsExists
                  ? globalThis.__vscodeStubNotebookFsExists(filePath)
                  : false,
            },
            updateConfig: (config) => {
              notebook.config = { ...notebook.config, ...config };
            },
            refreshNotesIfNotLoaded: async () => {
              globalThis.__vscodeStubNotebookRefreshes.push('ifNotLoaded');
              return {};
            },
            refreshNotesIncremental: async () => {
              globalThis.__vscodeStubNotebookRefreshes.push('incremental');
              return {};
            },
            getNoteBacklinks: async () => [],
            getNotesReferringToTag: async () => ({}),
            getAllTags: async () => [],
            getNoteMarkdownEngine: () => globalThis.__crossnoteStubEngine(),
            clearAllNoteMarkdownEngineCaches: () => {},
          };
          return notebook;
        };
        return globalThis.__crossnoteStubNotebookInit
          ? globalThis.__crossnoteStubNotebookInit(args, init)
          : init(args);
      },
    },
    PreviewMode: {
      SinglePreview: 'Single Preview',
      MultiplePreviews: 'Multiple Previews',
      PreviewsOnly: 'Previews Only',
    },
    utility: {
      getCrossnoteBuildDirectory: () => '/tmp/crossnote',
      setCrossnoteBuildDirectory: () => {},
      useExternalAddFileProtocolFunction: () => {},
      addFileProtocol: (value) => value,
      uploadImage: async () => globalThis.__vscodeStubUploadedImageUrl ?? '',
      escapeString: (value) => value,
      unescapeString: (value) => value,
      openFile: (...args) => {
        globalThis.__vscodeStubRecorder.openedFiles.push(args);
      },
    },
    ImageUploader: {},
    getDefaultNotebookConfig: () => ({}),
    // The lines a fragment of a link names, as crossnote reads it (L12, 12,
    // L12-L15); the function itself is crossnote's to test.
    parseLineFragment: (fragment) => {
      const found = /^L?([0-9]+)(?:-L?([0-9]+))?$/.exec(fragment);
      if (!found) {
        return null;
      }
      const line = (digits) => Math.max(0, Number(digits) - 1);
      const first = line(found[1]);
      const last = found[2] ? line(found[2]) : first;
      return { startLine: first, endLine: Math.max(last, first) };
    },
    // The headings and the block ids of a note, as crossnote reads them: a
    // line that starts with a hash and a space, and one that ends in a
    // caret and a name. The functions themselves are crossnote's to test.
    extractHeadings: (content) =>
      content
        .split('\\n')
        .filter((line) => line.startsWith('# '))
        .map((line) => ({ level: 1, text: line.slice(2), slug: line.slice(2).toLowerCase() })),
    extractBlockIds: (content) =>
      content
        .split('\\n')
        .filter((line) => line.includes(' ^'))
        .map((line) => ({ id: line.slice(line.indexOf('^') + 1), body: line })),
    // What the wiki export is asked for; the build itself is crossnote's.
    buildWiki: async (options) => {
      globalThis.__vscodeStubRecorder.buildWikis.push(options);
      return { html: '<html></html>', files: [], failures: [] };
    },
    // A checkbox of a line, as crossnote toggles it: the marker at the
    // offset given, or else the first one of the line. The function itself
    // is crossnote's to test.
    toggleTaskCheckboxLine: (line, offset) => {
      const token = (at) => (at >= 0 ? line.slice(at, at + 3) : '');
      const isMarker = (value) =>
        value[0] === '[' && value[2] === ']' && ' xX'.includes(value[1]);
      let at = offset;
      if (at === undefined) {
        // The first unchecked marker, or else the first checked one.
        const unchecked = line.indexOf('[ ]');
        at =
          unchecked >= 0
            ? unchecked
            : [line.indexOf('[x]'), line.indexOf('[X]')]
                .filter((index) => index >= 0)
                .sort((a, b) => a - b)[0];
      }
      if (!isMarker(token(at))) {
        return undefined;
      }
      const next = token(at) === '[ ]' ? '[x]' : '[ ]';
      return line.slice(0, at) + next + line.slice(at + 3);
    },
    loadConfigsInDirectory: async (directoryPath, _fs, create) => {
      globalThis.__vscodeStubRecorder.loadConfigsCalls.push({ directoryPath, create });
      // What the directory holds, as a test says it does.
      return globalThis.__vscodeStubConfigs?.[directoryPath] ?? {};
    },
    matter: (text) => {
      if (globalThis.__crossnoteStubMatter) {
        return globalThis.__crossnoteStubMatter(text);
      }
      return { content: text };
    },
    findFragmentTargetLine: (text, fragment) => {
      if (globalThis.__crossnoteStubFindFragmentTargetLine) {
        return globalThis.__crossnoteStubFindFragmentTargetLine(text, fragment);
      }
      return -1;
    },
  };
`;

/**
 * `child_process` as a bundle sees it: nothing is spawned. A child answers
 * nothing until it is killed, and is killed with its exit.
 */
const CHILD_PROCESS_STUB_SOURCE = `
const noop = () => {};
const recorder = globalThis.__vscodeStubRecorder;
module.exports = {
  spawn: (...args) => {
    const handlers = {};
    const child = {
      args,
      exitCode: null,
      killed: false,
      stdout: { on: noop },
      stderr: { on: noop },
      on(event, handler) {
        handlers[event] = handler;
      },
      kill() {
        this.killed = true;
        handlers.exit?.(0);
      },
    };
    recorder.spawns.push(child);
    return child;
  },
};
`;

const STUB_SOURCES = {
  vscode: VSCODE_STUB_SOURCE,
  crossnote: CROSSNOTE_STUB_SOURCE,
  child_process: CHILD_PROCESS_STUB_SOURCE,
};

/** esbuild plugin that resolves `vscode`, `crossnote` and `child_process` to the stubs above. */
function stubPlugin() {
  return {
    name: 'vscode-crossnote-stub',
    setup(build) {
      build.onResolve(
        { filter: /^(vscode|crossnote|child_process)$/ },
        (args) => ({
          path: args.path,
          namespace: 'extension-stub',
        }),
      );
      build.onLoad({ filter: /.*/, namespace: 'extension-stub' }, (args) => ({
        contents: STUB_SOURCES[args.path],
        loader: 'js',
      }));
    },
  };
}

globalThis.__crossnoteParseWikilinks = (source) =>
  require('crossnote').parseWikilinks(source);
globalThis.__vscodeStubRecorder = recorder;
globalThis.__vscodeStubWorkspaceFolder = () => undefined;
globalThis.__vscodeStubWorkspaceFolders = [];
globalThis.__vscodeStubRelativePath = (uri) => String(uri);
globalThis.__vscodeStubNotebookRefreshes = [];
globalThis.__vscodeStubConfiguration = {};
globalThis.__vscodeStubConfigurationScopes = { global: {}, workspace: {} };
globalThis.__vscodeStubIsTrusted = true;
globalThis.__vscodeStubActiveTextEditor = undefined;
globalThis.__vscodeStubVisibleTextEditors = [];
globalThis.__vscodeStubTextDocuments = [];
globalThis.__vscodeStubTabGroups = [];
globalThis.__vscodeStubOpenTextDocument = undefined;
globalThis.__vscodeStubExecuteCommand = undefined;
globalThis.__vscodeStubFsReadFile = undefined;
globalThis.__vscodeStubFsStat = undefined;
globalThis.__vscodeStubNotebookFsExists = undefined;
globalThis.__vscodeStubConfigs = {};
globalThis.__vscodeStubVersion = '1.107.0';
function defaultMarkdownEngine() {
  return {
    generateHTMLTemplateForPreview: async () => '<html></html>',
  };
}
globalThis.__crossnoteStubEngine = defaultMarkdownEngine;
globalThis.__crossnoteStubNotebookInit = undefined;
globalThis.__vscodeStubOpenExternal = undefined;
globalThis.__vscodeStubUploadedImageUrl = undefined;

module.exports = {
  recorder,
  stubPlugin,
  setWorkspaceFolderResolver(fn) {
    globalThis.__vscodeStubWorkspaceFolder = fn;
  },
  setWorkspaceFolders(folders) {
    globalThis.__vscodeStubWorkspaceFolders = folders;
  },
  /** The file system of the workspace for a test: the disk, behind what VS Code answers. */
  setWorkspaceFs(implementation) {
    globalThis.__vscodeStubWorkspaceFs = implementation;
  },
  /**
   * The file system of the workspace on the disk, with `FileNotFound` as
   * VS Code reports a file that is not there.
   */
  diskFileSystem() {
    const fs = require('fs');
    const pathOf = (uri) => (typeof uri === 'string' ? uri : uri.fsPath);
    return {
      readFile: (uri) => fs.promises.readFile(pathOf(uri)),
      writeFile: (uri, data) => fs.promises.writeFile(pathOf(uri), data),
      stat: async (uri) => {
        try {
          return await fs.promises.stat(pathOf(uri));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          throw Object.assign(new Error('FileNotFound'), {
            code: 'FileNotFound',
          });
        }
      },
      createDirectory: (uri) =>
        fs.promises.mkdir(pathOf(uri), { recursive: true }),
    };
  },
  setRelativePathResolver(fn) {
    globalThis.__vscodeStubRelativePath = fn;
  },
  setMarkdownEngine(fn = defaultMarkdownEngine) {
    globalThis.__crossnoteStubEngine = fn;
  },
  /**
   * Answer `Notebook.init` in a test: `fn(args, init)` gets the arguments
   * of the init and the default answer.
   */
  setNotebookInit(fn) {
    globalThis.__crossnoteStubNotebookInit = fn;
  },
  /**
   * Answer `vscode.env.openExternal` in a test: `fn(uri)` gives what an
   * application took the URI (true unless a test says otherwise).
   */
  setOpenExternal(fn) {
    globalThis.__vscodeStubOpenExternal = fn;
  },
  setConfiguration(config) {
    globalThis.__vscodeStubConfiguration = config;
  },
  /**
   * Settings as VS Code would report them per scope. The merged view `get()`
   * returns follows, workspace over user, so a test cannot set the two out of
   * step with each other.
   */
  setConfigurationScopes({ global = {}, workspace = {} } = {}) {
    globalThis.__vscodeStubConfigurationScopes = { global, workspace };
    globalThis.__vscodeStubConfiguration = { ...global, ...workspace };
  },
  setWorkspaceTrusted(trusted) {
    globalThis.__vscodeStubIsTrusted = trusted;
  },
  /** What a notebook's `fs.exists` answers; `false` for everything when unset. */
  setNotebookFsExists(fn) {
    globalThis.__vscodeStubNotebookFsExists = fn;
  },
  /**
   * What each configuration directory holds, by its path — the files of a
   * `.crossnote` directory, as `loadConfigsInDirectory` reads them.
   */
  setConfigDirectories(configs) {
    globalThis.__vscodeStubConfigs = configs;
  },
  setActiveTextEditor(editor) {
    globalThis.__vscodeStubActiveTextEditor = editor;
  },
  setVisibleTextEditors(editors) {
    globalThis.__vscodeStubVisibleTextEditors = editors;
  },
  setTextDocuments(documents) {
    globalThis.__vscodeStubTextDocuments = documents;
  },
  setTabGroups(groups) {
    globalThis.__vscodeStubTabGroups = groups;
  },
  setOpenTextDocumentResolver(fn) {
    globalThis.__vscodeStubOpenTextDocument = fn;
  },
  setFileReader(fn) {
    globalThis.__vscodeStubFsReadFile = fn;
  },
  /** What `utility.uploadImage` resolves to. */
  setUploadedImageUrl(url) {
    globalThis.__vscodeStubUploadedImageUrl = url;
  },
  setExecuteCommandHandler(fn) {
    globalThis.__vscodeStubExecuteCommand = fn;
  },
};
