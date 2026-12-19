import { Mutex } from 'async-mutex';
import {
  ImageUploader,
  MarkdownEngineDiffOutput,
  Notebook,
  PreviewMode,
  utility,
} from 'crossnote';
import { tmpdir } from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { Uri } from 'vscode';
import { streamTranslateBlock, streamTranslateDocument } from './ai-translator';
import {
  getBlockTranslation,
  setBlockTranslation,
} from './ai-translation-cache';
import { getMPEConfig } from './config';
import {
  PreviewSourceState,
  resolveActivePreviewState,
} from './current-preview-source';
import {
  DiffPair,
  diffPairKey,
  diffPreviewIsOn,
  DiffSide,
  getDiffPairSide,
  isBackingFileUri,
  isSameDiffDocumentUri,
  isSameDiffPair,
} from './diff-preview';
import { hashBlock, splitMarkdownBlocks } from './markdown-blocks';
import {
  blockLinesOf,
  mathDelimitersOf,
  renderTaskCheckboxes,
} from './task-checkbox';
import NotebooksManager from './notebooks-manager';
import {
  getCrossnoteVersion,
  getPreviewMode,
  getWorkspaceFolderUri,
  globalConfigPath,
  isMarkdownFile,
  isSameUri,
  isVSCodeWebExtension,
  isVSCodewebExtensionDevMode,
} from './utils';

if (isVSCodeWebExtension()) {
  console.debug('* Using crossnote version: ', getCrossnoteVersion());
  if (isVSCodewebExtensionDevMode()) {
    console.debug('* Now under the dev mode');
    console.debug('* Loading /crossnote directory at http://localhost:6789/');
    utility.setCrossnoteBuildDirectory('http://localhost:6789/');
  } else {
    const jsdelivrCdnHost =
      getMPEConfig<string>('jsdelivrCdnHost') ?? 'cdn.jsdelivr.net';
    utility.setCrossnoteBuildDirectory(
      `https://${jsdelivrCdnHost}/npm/crossnote@${getCrossnoteVersion()}/out/`,
    );
  }
} else {
  // NOTE: The __dirname is actually the out/native folder
  utility.setCrossnoteBuildDirectory(
    path.resolve(__dirname, '../../crossnote/'),
  );
}

utility.useExternalAddFileProtocolFunction((filePath, preview) => {
  if (preview) {
    // path.join('https://host/', './rel') → 'https:/host/rel' (single slash)
    // path.resolve('https://host/', './rel') → '/cwd/https:/host/rel' (abs path with embedded URL)
    // Both are detected by finding 'http(s):/' followed by a non-slash character anywhere in the path.
    const urlMatch = filePath.match(/(https?):\/([^/].*)/);
    if (urlMatch) {
      return `${urlMatch[1]}://${urlMatch[2]}`;
    }
    // crossnote passes a real file path and re-attaches any `?query` or
    // `#fragment` itself (crossnote#522), so `?` and `#` here are part of a
    // file or folder name and must stay encoded (vscode-mpe#2328).
    return preview.webview
      .asWebviewUri(vscode.Uri.file(filePath))
      .toString(true);
  } else {
    if (!filePath.startsWith('file://')) {
      filePath = 'file:///' + filePath;
    }
    filePath = filePath.replace(/^file:\/+/, 'file:///');
    return filePath;
  }
});

/**
 * key is workspaceUri.toString()
 * value is the `PreviewProvider`
 */
const WORKSPACE_PREVIEW_PROVIDER_MAP: Map<string, PreviewProvider> = new Map();

/**
 * Commands the webview is allowed to dispatch to the extension host.
 * Any command received from the webview that is not in this set is
 * silently dropped.  This prevents a compromised webview from invoking
 * arbitrary `_crossnote.*` commands with attacker-controlled arguments
 * (blind command dispatch, GHSA-83c6-hcjv-pvmg).
 */
const WEBVIEW_MESSAGE_COMMANDS: Set<string> = new Set([
  'cacheCodeChunkResult',
  'chromeExport',
  'clickTag',
  'clickTagA',
  'clickTaskListCheckbox',
  'eBookExport',
  'exportStandaloneWiki',
  'graphViewReady',
  'htmlExport',
  'insertImageUrl',
  'markdownExport',
  'openChangelog',
  'openCrossnote',
  'openDocumentation',
  'openExternalEditor',
  'openFile',
  'openGraphView',
  'openInBrowser',
  'openIssues',
  'openSponsors',
  'pandocExport',
  'pasteImageFile',
  'princeExport',
  'refreshPreview',
  'revealLine',
  'revealSourcePosition',
  'restoreOriginal',
  'runAllCodeChunks',
  'runCodeChunk',
  'saveSetting',
  'selectSourceRange',
  'setCodeBlockTheme',
  'setImageUploader',
  'setPreviewTheme',
  'setRevealjsTheme',
  'setZoomLevel',
  'showBacklinks',
  'toggleAlwaysShowBacklinksInPreview',
  'togglePreviewZenMode',
  'translateDocument',
  'updateMarkdown',
  'uploadImageFile',
  'webviewFinishLoading',
]);

/**
 * key is workspaceUri.toString()
 * value is the `Mutex`
 */
const WORKSPACE_MUTEX_MAP: Map<string, Mutex> = new Map();

export type PreviewSurface = vscode.WebviewPanel | vscode.WebviewView;

export function isWebviewPanel(
  surface: PreviewSurface,
): surface is vscode.WebviewPanel {
  return 'active' in surface || 'reveal' in surface;
}

/**
 * Crossnote's type declarations expect `vscode.WebviewPanel` even though
 * `addFileProtocol` only accesses `surface.webview.asWebviewUri(...)` at runtime.
 *
 * Crossnote resolves the local file of a note to a path and asks for the
 * webview URI of `vscode.Uri.file(path)`. On the web the workspace is on a
 * file system of its own (`vscode-vfs:`, `vscode-remote:`, …), which a `file:`
 * URI does not name: an image asked for this way did not load. There the path
 * is put on the file system of the note first.
 */
export function asCrossnoteWebviewPanel(
  surface: PreviewSurface,
  sourceUri: vscode.Uri,
): vscode.WebviewPanel {
  if (!isVSCodeWebExtension() || sourceUri.scheme === 'file') {
    return surface as unknown as vscode.WebviewPanel;
  }
  const { scheme, authority } = sourceUri;
  return {
    webview: {
      asWebviewUri: (uri: vscode.Uri) =>
        surface.webview.asWebviewUri(
          uri.scheme === 'file' ? uri.with({ scheme, authority }) : uri,
        ),
    },
  } as unknown as vscode.WebviewPanel;
}

export function dispatchPreviewWebviewMessage(
  message: unknown,
  getExpectedSourceUri: () => vscode.Uri | null | undefined,
  getDiffSource?: () => DiffPair | undefined,
): void {
  const msg = message as { command?: unknown; args?: unknown } | null;
  const command = msg?.command;
  const args = msg?.args;
  if (typeof command !== 'string' || !WEBVIEW_MESSAGE_COMMANDS.has(command)) {
    return;
  }
  if (!Array.isArray(args)) {
    return;
  }
  const expectedSourceUri = getExpectedSourceUri();
  // `updateMarkdown` writes the file, so the URI has to be the expected one
  // exactly, not merely name the same file (`isSameUri`).
  if (
    command === 'updateMarkdown' &&
    (typeof args[0] !== 'string' ||
      !expectedSourceUri ||
      Uri.parse(args[0]).toString() !== expectedSourceUri.toString())
  ) {
    return;
  }
  // Only the source of the surface is opened: the message is the webview's
  // and names no other file. The diff pair is the surface's own, never one
  // the message gives.
  if (command === 'openExternalEditor') {
    if (
      typeof args[0] !== 'string' ||
      !expectedSourceUri ||
      Uri.parse(args[0]).toString() !== expectedSourceUri.toString()
    ) {
      return;
    }
    vscode.commands
      .executeCommand(`_crossnote.${command}`, args[0], getDiffSource?.())
      .then(undefined, (error) => {
        console.error(error);
      });
    return;
  }
  vscode.commands.executeCommand(`_crossnote.${command}`, ...args);
}

/**
 * Content-Security-Policy for the preview webview.
 *
 * The webview used to ship without any CSP, so nothing constrained what
 * injected content could load or connect to. This policy keeps every
 * legitimate load path working while closing the obvious gaps:
 *
 * - `script-src` / `style-src`: only webview resources (`cspSource`,
 *   i.e. localResourceRoots + the extension bundle), https CDNs (MathJax,
 *   KaTeX fonts, mermaid zenuml module), inline code, and — in the dev mode
 *   of the web extension only — the local server crossnote's files are
 *   loaded from over plain HTTP. Inline is required because crossnote emits
 *   its configuration (`MERMAID_CONFIG`, MathJax setup, reveal init, …) as
 *   inline `<script>` blocks; the executable-script attack surface is instead
 *   gated by crossnote's script stripping + `previewScriptsEnabled`, not by
 *   CSP.
 * - `object-src`/`form-action` `'none'`: plugins and form submissions have
 *   no legitimate use in a preview.
 * - other directives are left permissive on purpose — images, media and
 *   frames come from arbitrary user markdown, and the sanitizer already
 *   forces `sandbox=""` on every iframe.
 */
export function buildPreviewCSP(
  surface: PreviewSurface,
  sourceScheme: string,
): string {
  const cspSource = surface.webview.cspSource;
  // The dev mode of the web extension (`node build.js --web-dev`) loads
  // crossnote's files from the local server that `run-in-browser` starts,
  // `http-server ./crossnote -p 6789`; the shipped one loads them from a CDN
  // over HTTPS.
  const devServer = isVSCodewebExtensionDevMode()
    ? ' http://localhost:6789'
    : '';
  return [
    `script-src ${cspSource} https:${devServer} 'unsafe-inline'`,
    `style-src ${cspSource} https: data:${devServer} 'unsafe-inline'`,
    `img-src * data: blob:`,
    `font-src ${cspSource} https: data:${devServer}`,
    `connect-src ${cspSource} https: data: blob:${devServer}`,
    `media-src * data: blob:`,
    `frame-src https: file: data: blob:`,
    `worker-src ${cspSource} blob:${devServer}`,
    `object-src 'none'`,
    `form-action 'none'`,
    // The React app appends the <base> tag at runtime from the source URI:
    // `file:` on the desktop; on the web, the scheme of the workspace's file
    // system (`vscode-vfs:`, `vscode-remote:`, …). Relative links and images
    // resolve against it.
    `base-uri ${cspSource} https: file:${devServer} ${sourceScheme}:`,
  ].join('; ');
}

export function formatPreviewTabTitle(
  baseName: string,
  {
    showPrefix = true,
    locked = false,
    diff = false,
  }: { showPrefix?: boolean; locked?: boolean; diff?: boolean } = {},
): string {
  const parts: string[] = [];
  if (showPrefix) {
    parts.push('Preview');
  }
  if (locked) {
    parts.push('[Locked]');
  }
  if (diff) {
    parts.push('[Diff]');
  }
  parts.push(baseName);
  return parts.join(' ');
}

export function getAllPreviewProviders(): PreviewProvider[] {
  return Array.from(WORKSPACE_PREVIEW_PROVIDER_MAP.values());
}

export interface PreviewSurfaceSourceState extends PreviewSourceState<vscode.Uri> {
  readonly diffSource?: DiffPair;
}

export function getActivePreviewSource():
  | { readonly sourceUri: vscode.Uri; readonly diffSource?: DiffPair }
  | undefined {
  return resolveActivePreviewState(
    getAllPreviewProviders().flatMap((provider) =>
      provider.getPreviewSourceStates(),
    ),
  );
}

export function getActivePreviewSourceUri(): vscode.Uri | undefined {
  return getActivePreviewSource()?.sourceUri;
}

// http://www.typescriptlang.org/play/
// https://github.com/Microsoft/vscode/blob/master/extensions/markdown/media/main.js
// https://github.com/Microsoft/vscode/tree/master/extensions/markdown/src
// https://github.com/tomoki1207/gfm-preview/blob/master/src/gfmProvider.ts
// https://github.com/cbreeden/vscode-markdownit
/**
 * One workspace folder has one PreviewProvider
 */
export class PreviewProvider {
  private updateTimeouts: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Sequence counter for initPreview requests.
   * Each call to initPreview increments this and tags the panel with the latest ID.
   * When the HTML generation finishes, we discard the result if a newer request has
   * already taken over (e.g. user switched files before rendering completed).
   */
  private initRequestSeq = 0;
  private latestInitRequestByPreview: WeakMap<PreviewSurface, number> =
    new WeakMap();

  /**
   * Sequence counter for updateMarkdown render requests (per sourceUri).
   * Prevents a slow parseMD from overwriting content that a newer request
   * already pushed to the webview.
   */
  private renderRequestSeq = 0;
  private latestRenderRequestBySourceUri: Map<string, number> = new Map();

  /**
   * Per-sourceUri AbortController for in-flight AI translations. Used to
   * cancel a translation when the source changes or the user requests a new one.
   */
  private readonly abortControllers: Map<string, AbortController> = new Map();

  /**
   * Per-sourceUri promise chain that serializes streaming preview refreshes
   * during incremental translation. Without this, concurrent block-completion
   * callbacks each grab a new renderRequestId, so a later-started refresh can
   * mark an earlier (content-richer) refresh stale and drop it, losing blocks
   * and producing out-of-order renders. The chain runs refreshes one at a
   * time, in completion order, each using the latest partial state.
   */
  private readonly refreshChains: Map<string, Promise<void>> = new Map();

  /**
   * Per-sourceUri debounce timers for auto-translate while in translation
   * mode. When `aiTranslationAutoUpdate` is on and the preview is showing a
   * translation, `update()` arms a 3s timer here instead of refreshing the
   * preview from the original text — after the user stops typing, it calls
   * `translateDocument`, which incrementally re-translates only changed
   * blocks (reusing the block cache) and aborts any in-flight translation.
   */
  private readonly autoTranslateTimers: Map<string, NodeJS.Timeout> = new Map();

  /**
   * When non-empty, the preview is showing a TRANSLATED version of the source.
   * updateMarkdown (live update) checks this: if the uri has an override, it
   * uses the translated markdown instead of the editor's original content, so
   * live updates don't clobber the translation with the original text.
   * Cleared by restoreOriginal().
   */
  private readonly translatedMarkdownOverrides: Map<string, string> = new Map();

  /**
   * The notebook of the workspace, which the engine of every note is taken
   * from. `null` from the moment trust is taken back from the workspace until
   * the notebook is opened again (`takeTheCurrentNotebook`) — for good, when
   * that opening fails.
   */
  private notebook: Notebook | null = null;
  private workspaceFolderUri!: vscode.Uri;

  /**
   * VSCode extension context
   */
  private context!: vscode.ExtensionContext;

  /**
   * The key is sourceUri.toString()
   * value is Preview (vscode.Webview) object
   */
  private previewMaps: Map<string, Set<PreviewSurface>> = new Map();
  private previewToDocumentMap: Map<PreviewSurface, vscode.TextDocument> =
    new Map();
  /** The source URI whose HTML is currently installed in each preview. */
  private previewToSourceUriMap: Map<PreviewSurface, vscode.Uri> = new Map();
  /** Active diff pair per surface; absent means the surface is a normal preview. */
  private previewToDiffSourceMap: Map<PreviewSurface, DiffPair> = new Map();
  /** Whether the currently installed HTML of a diff surface was rendered with `isDiff: true`. */
  private previewDiffIsActiveMap: WeakMap<PreviewSurface, boolean> =
    new WeakMap();
  /** Diff pairs already told that a presentation has no inline diff: once a pair. */
  private presentationFallbackNotifiedPairs: Set<string> = new Set();
  private initializedPreviews: Set<PreviewSurface> = new Set();

  /**
   * Panels owned by VS Code custom editors (`resolveCustomTextEditor`).
   * Each is pinned to the document it was resolved for, so unlike the shared
   * single-preview panel it must never be retargeted to another file:
   * opening a second document as a custom editor has to render into the new
   * panel, not into the previously-active one (vscode-mpe#2433).
   */
  private customEditorPanels: Set<vscode.WebviewPanel> = new Set();
  private sidePanelViews: Set<vscode.WebviewView> = new Set();

  private static singlePreviewPanel: vscode.WebviewPanel | null;
  private static singlePreviewPanelSourceUriTarget: Uri | null;
  public static notebooksManager: NotebooksManager | null = null;

  /**
   * When true, the single preview does not follow the active text editor.
   */
  private static singlePreviewLocked = false;

  /**
   * The key is the markdown file's URI (`toString()`, so that the URI the
   * webview sends back and the editor's own are one key)
   * value is JSAndCssFiles
   */
  private jsAndCssFilesMaps: { [key: string]: string[] } = {};

  public constructor() {
    // Please use `init` method to initialize this class.
  }

  private isPinnedSurface(surface: PreviewSurface): boolean {
    return (
      (isWebviewPanel(surface) && this.customEditorPanels.has(surface)) ||
      (!isWebviewPanel(surface) && this.sidePanelViews.has(surface))
    );
  }

  /**
   * Returns true if sourceUri is the current target for the single preview panel,
   * or if we are NOT in single-preview mode (multiple-previews always allowed).
   */
  private isSinglePreviewTarget(sourceUri: Uri): boolean {
    if (getPreviewMode() !== PreviewMode.SinglePreview) {
      return true;
    }
    // Custom editor panels and Side Panel views update independently of the
    // shared single-preview editor tab target.
    const registered = this.previewMaps.get(sourceUri.toString());
    if (registered) {
      for (const surface of registered) {
        if (this.isPinnedSurface(surface)) {
          return true;
        }
      }
    }
    const target = PreviewProvider.singlePreviewPanelSourceUriTarget;
    // When no single preview exists at all (e.g. only custom editors are
    // open), nothing excludes this source.
    return !target || isSameUri(target, sourceUri);
  }

  /**
   * Check whether updateMarkdown should proceed for the given sourceUri.
   * Returns false when in single-preview mode and sourceUri is no longer the target.
   */
  public shouldUpdateMarkdown(sourceUri: Uri): boolean {
    if (!this.isSinglePreviewTarget(sourceUri)) {
      return false;
    }
    const previews = this.getPreviews(sourceUri);
    return !!(previews && previews.length > 0);
  }

  private normalizeResourceList(resources: string[] | undefined): string[] {
    if (!resources?.length) {
      return [];
    }
    return Array.from(new Set(resources)).sort();
  }

  private async init(
    context: vscode.ExtensionContext,
    workspaceFolderUri: vscode.Uri,
  ) {
    this.context = context;
    this.workspaceFolderUri = workspaceFolderUri;
    this.notebook =
      await this.getNotebooksManager().getNotebook(workspaceFolderUri);
    return this;
  }

  /**
   * The notebooks manager calls this when it opens its notebooks again
   * because trust was taken back from the workspace: the notebook this
   * preview kept was opened as the workspace was trusted, so it is not used
   * anymore. Nothing is rendered until another one is there
   * (`takeTheCurrentNotebook`).
   */
  public forgetItsNotebook(): void {
    this.notebook = null;
  }

  /**
   * Ask for the notebook of the workspace, if this preview has none: the
   * notebooks manager calls it after trust was taken back, and at a change
   * of trust after an opening failed. Nothing is rendered until the notebook
   * is there, and then every preview is shown again.
   */
  public takeTheCurrentNotebook(): void {
    if (this.notebook) {
      return;
    }
    void this.getNotebooksManager()
      .getNotebook(this.workspaceFolderUri)
      .then(
        (notebook) => {
          this.notebook = notebook;
          this.refreshAllPreviews();
        },
        (error) => {
          console.error(error);
          vscode.window.showErrorMessage(String(error));
        },
      );
  }

  private getNotebooksManager() {
    if (!PreviewProvider.notebooksManager) {
      PreviewProvider.notebooksManager = new NotebooksManager(this.context);
    }
    return PreviewProvider.notebooksManager;
  }

  public static async getPreviewContentProvider(
    uri: vscode.Uri,
    context: vscode.ExtensionContext,
  ) {
    const workspaceUri = getWorkspaceFolderUri(uri);

    // Acquire mutex
    let mutex: Mutex;
    const mutexKey = workspaceUri.toString();
    if (WORKSPACE_MUTEX_MAP.has(mutexKey)) {
      const mutex_ = WORKSPACE_MUTEX_MAP.get(mutexKey);
      if (!mutex_) {
        throw new Error('Cannot find mutex');
      }
      mutex = mutex_;
    } else {
      mutex = new Mutex();
      WORKSPACE_MUTEX_MAP.set(mutexKey, mutex);
    }

    const release = await mutex.acquire();
    try {
      if (WORKSPACE_PREVIEW_PROVIDER_MAP.has(mutexKey)) {
        const provider = WORKSPACE_PREVIEW_PROVIDER_MAP.get(mutexKey);
        if (!provider) {
          throw new Error('Cannot find preview provider');
        }
        release();
        return provider;
      } else {
        const provider = new PreviewProvider();
        await provider.init(context, workspaceUri);
        WORKSPACE_PREVIEW_PROVIDER_MAP.set(mutexKey, provider);
        release();
        return provider;
      }
    } catch (error) {
      release();
      throw error;
    }
  }

  public refreshAllPreviews() {
    // clear caches
    this.notebook?.clearAllNoteMarkdownEngineCaches();

    // refresh iframes
    if (getPreviewMode() === PreviewMode.SinglePreview) {
      const sourceUriStrings: string[] = [];
      const target = PreviewProvider.singlePreviewPanelSourceUriTarget;
      if (target) {
        sourceUriStrings.push(target.toString());
      }
      // Custom editor panels and Side Panel views are independent of the
      // shared single-preview editor tab target — refresh each of them too.
      for (const surface of [
        ...this.customEditorPanels,
        ...this.sidePanelViews,
      ]) {
        const document = this.previewToDocumentMap.get(surface);
        if (document?.uri) {
          const sourceUriString = document.uri.toString();
          if (!sourceUriStrings.includes(sourceUriString)) {
            sourceUriStrings.push(sourceUriString);
          }
        }
      }
      sourceUriStrings.forEach((sourceUriString) => {
        this.refreshPreviewPanel(vscode.Uri.parse(sourceUriString));
      });
    } else {
      for (const [sourceUriString] of this.previewMaps) {
        this.refreshPreviewPanel(vscode.Uri.parse(sourceUriString));
      }
    }
  }

  private addPreviewToMap(sourceUri: Uri, previewSurface: PreviewSurface) {
    let previews = this.previewMaps.get(sourceUri.toString());
    if (!previews) {
      previews = new Set();
      this.previewMaps.set(sourceUri.toString(), previews);
    }
    previews.add(previewSurface);
  }

  private deletePreviewFromMap(sourceUri: Uri, previewSurface: PreviewSurface) {
    this.previewMaps.get(sourceUri.toString())?.delete(previewSurface);
  }

  /**
   * return markdown previews of sourceUri
   * @param sourceUri
   */
  public getPreviews(sourceUri: Uri): PreviewSurface[] | null | undefined {
    if (
      getPreviewMode() === PreviewMode.SinglePreview &&
      PreviewProvider.singlePreviewPanel
    ) {
      // Surfaces registered for this source: custom editor panels and Side Panel
      // views are pinned to their current document, while the shared single-preview
      // panel belongs only to `singlePreviewPanelSourceUriTarget`.
      const registered = this.previewMaps.get(sourceUri.toString());
      if (registered && registered.size > 0) {
        const sameSingleSource =
          this.previewHasTheSameSingleSourceUri(sourceUri);
        const activeSurfaces = Array.from(registered).filter(
          (surface) =>
            surface !== PreviewProvider.singlePreviewPanel || sameSingleSource,
        );
        if (activeSurfaces.length > 0) {
          return activeSurfaces;
        }
      }
      return [PreviewProvider.singlePreviewPanel];
    } else {
      const previews = this.previewMaps.get(sourceUri.toString());
      if (previews) {
        return Array.from(previews);
      } else {
        return null;
      }
    }
  }

  public getPanelPreviews(sourceUri: Uri): vscode.WebviewPanel[] | null {
    const previews = this.getPreviews(sourceUri);
    if (!previews) {
      return null;
    }
    const panels = previews.filter(isWebviewPanel);
    return panels.length > 0 ? panels : null;
  }

  /**
   * check if the markdown preview is on for the textEditor
   * @param textEditor
   */
  public isPreviewOn(sourceUri: Uri) {
    if (getPreviewMode() === PreviewMode.SinglePreview) {
      if (PreviewProvider.singlePreviewPanel) {
        return true;
      }
      // Custom editors and Side Panel views act as previews even without a shared panel.
      const registered = this.previewMaps.get(sourceUri.toString());
      return !!registered && registered.size > 0;
    } else {
      const previews = this.getPreviews(sourceUri);
      return previews && previews.length > 0;
    }
  }

  public isPanelPreviewOn(sourceUri: Uri): boolean {
    if (getPreviewMode() === PreviewMode.SinglePreview) {
      if (PreviewProvider.singlePreviewPanel) {
        return true;
      }
      const registered = this.previewMaps.get(sourceUri.toString());
      if (!registered) {
        return false;
      }
      for (const surface of registered) {
        if (isWebviewPanel(surface)) {
          return true;
        }
      }
      return false;
    } else {
      const panels = this.getPanelPreviews(sourceUri);
      return !!(panels && panels.length > 0);
    }
  }

  public getPreviewSourceStates(): PreviewSurfaceSourceState[] {
    return Array.from(this.initializedPreviews, (surface) => ({
      active: isWebviewPanel(surface) ? surface.active : surface.visible,
      sourceUri: this.previewToSourceUriMap.get(surface),
      diffSource: this.shownDiffSource(surface),
    }));
  }

  /**
   * Whether a surface's render completed and is currently showing
   * `sourceUri`. A render aborted by `closeAllPreviews` (e.g. a preview
   * mode switch during the surface's first render) leaves the surface
   * initialized-but-untracked; callers that cache "has rendered" must not
   * latch on that state or the surface never re-renders.
   */
  public isSurfaceShowing(
    surface: PreviewSurface,
    sourceUri: Uri,
    diffSource?: DiffPair,
  ): boolean {
    return (
      this.initializedPreviews.has(surface) &&
      this.previewToSourceUriMap.get(surface)?.toString() ===
        sourceUri.toString() &&
      isSameDiffPair(this.shownDiffSource(surface), diffSource)
    );
  }

  public previewHasTheSameSingleDiffSource(
    diffSource: DiffPair | undefined,
  ): boolean {
    const panel = PreviewProvider.singlePreviewPanel;
    if (!panel) {
      return false;
    }
    return isSameDiffPair(this.shownDiffSource(panel), diffSource);
  }

  /**
   * Return the anchor URIs (and matched sides) of active diff surfaces in this
   * provider whose `originalUri` or `modifiedUri` matches `changedUri`.
   */
  public getDiffAnchorUrisMatchingDocument(
    changedUri: Uri,
  ): Array<{ anchorUri: Uri; side: DiffSide }> {
    const matches: Array<{ anchorUri: Uri; side: DiffSide }> = [];
    const seen = new Set<string>();
    for (const [surface, diffSource] of this.previewToDiffSourceMap) {
      if (!this.initializedPreviews.has(surface)) {
        continue;
      }
      const side = getDiffPairSide(diffSource, changedUri);
      if (!side) {
        continue;
      }
      const anchorUri =
        this.previewToSourceUriMap.get(surface) ?? diffSource.anchorUri;
      const key = `${anchorUri.toString()}\0${side}`;
      if (!seen.has(key)) {
        seen.add(key);
        matches.push({ anchorUri, side });
      }
    }
    return matches;
  }

  private setSurfaceDiffSource(
    surface: PreviewSurface,
    diffSource: DiffPair | undefined,
  ): void {
    if (diffSource) {
      this.previewToDiffSourceMap.set(surface, diffSource);
    } else {
      this.previewToDiffSourceMap.delete(surface);
      this.previewDiffIsActiveMap.delete(surface);
    }
  }

  private notifyPresentationDiffFallbackOnce(diffSource: DiffPair): void {
    const pairKey = diffPairKey(diffSource);
    if (this.presentationFallbackNotifiedPairs.has(pairKey)) {
      return;
    }
    // What no surface shows any more is told again when it comes back.
    const shown = new Set(
      Array.from(this.previewToDiffSourceMap.values(), diffPairKey),
    );
    this.presentationFallbackNotifiedPairs = new Set(
      Array.from(this.presentationFallbackNotifiedPairs).filter((key) =>
        shown.has(key),
      ),
    );
    this.presentationFallbackNotifiedPairs.add(pairKey);
    void vscode.window.showInformationMessage(
      vscode.l10n.t(
        'Presentation decks cannot be displayed as an inline diff; showing the modified preview instead.',
      ),
    );
  }

  /**
   * Whether any initialized surface is currently showing `sourceUri`.
   * `postMessageToPreview` falls back to the single-preview panel for an
   * unknown source, so callers that must not act on a preview of a
   * different file (e.g. painting an editor's selection into it) check
   * this first.
   */
  public isAnySurfaceShowing(sourceUri: Uri): boolean {
    const target = sourceUri.toString();
    for (const surface of this.initializedPreviews) {
      if (this.previewToSourceUriMap.get(surface)?.toString() === target) {
        return true;
      }
    }
    return false;
  }

  public destroyPreview(sourceUri: Uri, panel?: PreviewSurface) {
    if (panel) {
      // A specific surface was disposed. Remove exactly its registrations so
      // other surfaces for the same or different sources survive; only when
      // the disposed surface WAS the shared single-preview panel is the
      // single-preview state torn down.
      if (panel === PreviewProvider.singlePreviewPanel) {
        PreviewProvider.singlePreviewPanel = null;
        PreviewProvider.singlePreviewPanelSourceUriTarget = null;
        this.latestRenderRequestBySourceUri.clear();
      }
      this.previewToDocumentMap.delete(panel);
      this.setSurfaceDiffSource(panel, undefined);
      for (const [key, panels] of this.previewMaps) {
        panels.delete(panel);
        if (panels.size === 0) {
          this.previewMaps.delete(key);
          // The closure's sourceUri is the FIRST source a reused
          // single-preview panel ever showed; drop the stamp for every
          // source whose set emptied here, or the entry outlives the
          // source's last preview.
          this.latestRenderRequestBySourceUri.delete(key);
        }
      }
      const remaining = this.previewMaps.get(sourceUri.toString());
      if (!remaining || remaining.size === 0) {
        this.latestRenderRequestBySourceUri.delete(sourceUri.toString());
      }
    } else {
      const previewMode = getPreviewMode();
      if (previewMode === PreviewMode.SinglePreview) {
        PreviewProvider.singlePreviewPanel = null;
        PreviewProvider.singlePreviewPanelSourceUriTarget = null;
        this.previewToDocumentMap = new Map();
        this.previewToSourceUriMap = new Map();
        this.previewToDiffSourceMap = new Map();
        this.previewMaps = new Map();
        this.latestRenderRequestBySourceUri.clear();
      } else {
        const previews = this.getPreviews(sourceUri);
        if (previews) {
          previews.forEach((preview) => {
            this.previewToDocumentMap.delete(preview);
            this.setSurfaceDiffSource(preview, undefined);
            this.deletePreviewFromMap(sourceUri, preview);
          });
        }
        this.latestRenderRequestBySourceUri.delete(sourceUri.toString());
      }
    }
    this.clearAutoTranslateTimer(sourceUri.toString());
    // Symmetric with closeAllPreviews: a pending debounced update must not
    // outlive the last surface of the source (its callback re-checks and
    // no-ops, but the timer shouldn't linger).
    const updateTimeout = this.updateTimeouts.get(sourceUri.toString());
    if (updateTimeout) {
      clearTimeout(updateTimeout);
      this.updateTimeouts.delete(sourceUri.toString());
    }
  }

  public detachSidePanelView(webviewView: vscode.WebviewView): void {
    const previousUri = this.previewToSourceUriMap.get(webviewView);
    this.sidePanelViews.delete(webviewView);
    this.initializedPreviews.delete(webviewView);
    this.previewToDocumentMap.delete(webviewView);
    this.previewToSourceUriMap.delete(webviewView);
    this.setSurfaceDiffSource(webviewView, undefined);
    for (const [key, surfaces] of this.previewMaps) {
      surfaces.delete(webviewView);
      if (surfaces.size === 0) {
        this.previewMaps.delete(key);
        this.latestRenderRequestBySourceUri.delete(key);
      }
    }
    if (previousUri) {
      this.clearAutoTranslateTimer(previousUri.toString());
    }
  }

  /**
   * TODO: Free memory
   */
  public destroyEngine(_sourceUri: vscode.Uri) {}

  /**
   * The engine of a note, or `null` while the notebook is being opened again
   * because trust was taken back from the workspace: nothing is rendered with
   * the notebook that was kept from before, whichever change asks for a
   * render first.
   */
  private getEngine(
    sourceUri: Uri,
  ): ReturnType<Notebook['getNoteMarkdownEngine']> | null {
    this.getNotebooksManager().syncTrust();
    return this.notebook?.getNoteMarkdownEngine(sourceUri.fsPath) ?? null;
  }

  private buildLocalResourceRoots(sourceUri: vscode.Uri): vscode.Uri[] {
    const buildDir = utility.getCrossnoteBuildDirectory();
    const localResourceRoots = [
      vscode.Uri.file(this.context.extensionPath),
      // Skip CDN/HTTP URLs — only add file-system paths to localResourceRoots
      ...(buildDir.startsWith('http') ? [] : [vscode.Uri.file(buildDir)]),
      vscode.Uri.file(globalConfigPath),
      vscode.Uri.file(tmpdir()),
    ];
    const workspaceUri = getWorkspaceFolderUri(sourceUri);
    if (workspaceUri) {
      localResourceRoots.push(workspaceUri);
    }
    // The previewed file may live outside its notebook root — an
    // out-of-workspace file whose fallback root is the workspace itself
    // (its own directory is home / a filesystem root, #2444), or any
    // document-dir fallback. Its own directory must stay loadable so
    // relative images beside it keep rendering.
    if (sourceUri.scheme === 'file') {
      localResourceRoots.push(vscode.Uri.file(path.dirname(sourceUri.fsPath)));
    }
    return localResourceRoots;
  }

  private canRefreshFromDisk(uri: vscode.Uri): boolean {
    if (!isBackingFileUri(uri)) {
      return false;
    }
    return (
      vscode.workspace.isTrusted ||
      vscode.workspace.getWorkspaceFolder(uri) !== undefined
    );
  }

  private async readDocumentText(
    uri: vscode.Uri,
    cachedDocument?: vscode.TextDocument,
  ): Promise<{ document: vscode.TextDocument; text: string }> {
    const document =
      cachedDocument && isSameDiffDocumentUri(cachedDocument.uri, uri)
        ? cachedDocument
        : await vscode.workspace.openTextDocument(uri);
    let text = document.getText() ?? '';
    if (!document.isDirty && this.canRefreshFromDisk(uri)) {
      try {
        const data = await vscode.workspace.fs.readFile(uri);
        text = Buffer.from(data).toString('utf-8');
      } catch {
        // Fall back to the cached document content on read failure.
      }
    }
    return { document, text };
  }

  /**
   * Whether a side of a diff that is not open may be opened to be read. A
   * file on the disk outside every folder of the workspace is not opened
   * while the workspace is not trusted — a notebook that is not trusted
   * reads no file from outside it — and what a content provider gives is
   * read, as the diff editor reads it.
   */
  private mayOpenDiffSide(uri: vscode.Uri): boolean {
    return !isBackingFileUri(uri) || this.canRefreshFromDisk(uri);
  }

  /**
   * A side of a diff: its document and text, or undefined where it may not be
   * read. A document that is open is taken as it is — the diff editor has
   * both sides open.
   */
  private async readDiffSide(
    uri: vscode.Uri,
    cachedDocument?: vscode.TextDocument,
  ): Promise<{ document: vscode.TextDocument; text: string } | undefined> {
    const document =
      cachedDocument && isSameDiffDocumentUri(cachedDocument.uri, uri)
        ? cachedDocument
        : (vscode.workspace.textDocuments ?? []).find((open) =>
            isSameDiffDocumentUri(open.uri, uri),
          );
    if (!document && !this.mayOpenDiffSide(uri)) {
      return undefined;
    }
    return this.readDocumentText(uri, document);
  }

  /** Both sides of a diff, or undefined where one of them may not be read. */
  private async readDiffSides(
    diffSource: DiffPair,
    document?: vscode.TextDocument,
  ): Promise<
    | {
        originalSide: { document: vscode.TextDocument; text: string };
        modifiedSide: { document: vscode.TextDocument; text: string };
      }
    | undefined
  > {
    const [originalSide, modifiedSide] = await Promise.all([
      this.readDiffSide(diffSource.originalUri, document),
      this.readDiffSide(diffSource.modifiedUri, document),
    ]);
    return originalSide && modifiedSide
      ? { originalSide, modifiedSide }
      : undefined;
  }

  /** The diff a surface shows: its pair while `enableDiffPreview` is on. The pair stays with the surface while the setting is off. */
  private shownDiffSource(surface: PreviewSurface): DiffPair | undefined {
    return diffPreviewIsOn()
      ? this.previewToDiffSourceMap.get(surface)
      : undefined;
  }

  private async renderSurfaceHtml({
    surface,
    sourceUri,
    document,
    cursorLine,
    inputStringOverride,
    diffSource,
  }: {
    surface: PreviewSurface;
    sourceUri: vscode.Uri;
    document: vscode.TextDocument;
    cursorLine?: number;
    inputStringOverride?: string;
    diffSource?: DiffPair;
  }): Promise<void> {
    let initialLine: number | undefined;
    if (isSameUri(document.uri, sourceUri)) {
      initialLine = cursorLine;
    }
    // The pair stays with the surface while the setting is off: the note is
    // shown then, as it is where a side of the diff may not be read or the
    // diff fails to render.
    const shownDiffSource =
      diffSource && diffPreviewIsOn() ? diffSource : undefined;

    const engine = this.getEngine(sourceUri);
    if (!engine) {
      // Shown again when the notebook is there (`takeTheCurrentNotebook`).
      return;
    }
    try {
      // Tag this request so we can detect if a newer render overtook us
      // before the (potentially slow) HTML generation finishes.
      const initRequestId = ++this.initRequestSeq;
      this.latestInitRequestByPreview.set(surface, initRequestId);

      let inputString = '';
      let parsedOutput: MarkdownEngineDiffOutput | undefined;
      if (shownDiffSource) {
        try {
          const sides = await this.readDiffSides(shownDiffSource, document);
          if (sides) {
            const { originalSide, modifiedSide } = sides;
            const originalInput = this.previewMarkdown(
              sourceUri,
              originalSide.text,
            );
            const modifiedInput = this.previewMarkdown(
              sourceUri,
              modifiedSide.text,
            );
            inputString = modifiedInput;
            parsedOutput = await engine.parseDiffMD(
              originalInput,
              modifiedInput,
              {
                isForPreview: true,
                useRelativeFilePath: false,
                hideFrontMatter: false,
                triggeredBySave: false,
                vscodePreviewPanel: asCrossnoteWebviewPanel(surface, sourceUri),
              },
            );
          }
        } catch (error) {
          vscode.window.showErrorMessage(String(error));
          console.error(error);
        }
      }
      if (!parsedOutput) {
        inputString = this.previewMarkdown(
          sourceUri,
          inputStringOverride ?? document.getText() ?? '',
        );
      }
      const isDiff = Boolean(parsedOutput && !parsedOutput.diffFallbackReason);

      // Checkboxes anywhere on a line (table cells included). The script
      // has to run before the preview bundle so both share acquireVsCodeApi.
      const taskCheckboxCssUri = surface.webview.asWebviewUri(
        vscode.Uri.joinPath(
          this.context.extensionUri,
          'media',
          'task-checkbox.css',
        ),
      );
      const taskCheckboxJsUri = surface.webview.asWebviewUri(
        vscode.Uri.joinPath(
          this.context.extensionUri,
          'media',
          'task-checkbox.js',
        ),
      );
      let head = `<link rel="stylesheet" href="${taskCheckboxCssUri}"><script src="${taskCheckboxJsUri}"></script>`;
      // Build lightbox head injection when enabled
      if (getMPEConfig<boolean>('enableImageLightbox') ?? true) {
        const lightboxCssUri = surface.webview.asWebviewUri(
          vscode.Uri.joinPath(
            this.context.extensionUri,
            'media',
            'lightbox.css',
          ),
        );
        const lightboxJsUri = surface.webview.asWebviewUri(
          vscode.Uri.joinPath(
            this.context.extensionUri,
            'media',
            'lightbox.js',
          ),
        );
        head += `<link rel="stylesheet" href="${lightboxCssUri}"><script defer src="${lightboxJsUri}"></script>`;
      }

      const html = await engine.generateHTMLTemplateForPreview({
        inputString,
        ...(parsedOutput ? { parsedOutput } : {}),
        config: {
          sourceUri: sourceUri.toString(),
          cursorLine: initialLine,
          isVSCode: true,
          scrollSync: getMPEConfig<boolean>('scrollSync'),
          clickToRevealSource: getMPEConfig<boolean>(
            'clickPreviewToRevealSource',
          ),
          imageUploader: getMPEConfig<ImageUploader>('imageUploader'),
          isShowingTranslation: this.translatedMarkdownOverrides.has(
            sourceUri.toString(),
          ),
          ...(shownDiffSource ? { isDiff } : {}),
          ...{ locale: vscode.env.language },
        },
        contentSecurityPolicy: buildPreviewCSP(surface, sourceUri.scheme),
        vscodePreviewPanel: asCrossnoteWebviewPanel(surface, sourceUri),
        isVSCodeWebExtension: isVSCodeWebExtension(),
        head,
      });

      // Discard stale result if a newer render took over, surface was disposed,
      // or (in single-preview mode) this URI is no longer the target.
      if (
        this.latestInitRequestByPreview.get(surface) !== initRequestId ||
        !this.initializedPreviews.has(surface) ||
        !this.isSinglePreviewTarget(sourceUri)
      ) {
        return;
      }
      surface.webview.html = html;
      // Publish the source only after this render won the request race and its
      // HTML was installed.
      this.previewToSourceUriMap.set(surface, sourceUri);
      if (shownDiffSource) {
        this.previewDiffIsActiveMap.set(surface, isDiff);
        if (parsedOutput) {
          this.jsAndCssFilesMaps[sourceUri.toString()] =
            this.normalizeResourceList(parsedOutput.JSAndCssFiles);
        }
        if (parsedOutput?.diffFallbackReason === 'presentation') {
          this.notifyPresentationDiffFallbackOnce(shownDiffSource);
        }
      }
    } catch (error) {
      vscode.window.showErrorMessage(String(error));
      console.error(error);
    }
  }

  public async initSidePanelPreview({
    webviewView,
    sourceUri,
    document,
    cursorLine,
    inputStringOverride,
    diffSource,
  }: {
    webviewView: vscode.WebviewView;
    sourceUri: vscode.Uri;
    document: vscode.TextDocument;
    cursorLine?: number;
    inputStringOverride?: string;
    diffSource?: DiffPair;
  }): Promise<void> {
    this.detachSidePanelView(webviewView);

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: this.buildLocalResourceRoots(sourceUri),
    };

    this.sidePanelViews.add(webviewView);
    this.initializedPreviews.add(webviewView);
    this.addPreviewToMap(sourceUri, webviewView);
    this.previewToDocumentMap.set(webviewView, document);
    this.setSurfaceDiffSource(webviewView, diffSource);

    await this.renderSurfaceHtml({
      surface: webviewView,
      sourceUri,
      document,
      cursorLine,
      inputStringOverride,
      diffSource,
    });
  }

  public async initPreview({
    sourceUri,
    document,
    webviewPanel,
    cursorLine,
    viewOptions,
    inputStringOverride,
    isCustomEditor,
    diffSource,
  }: {
    sourceUri: vscode.Uri;
    document: vscode.TextDocument;
    webviewPanel?: vscode.WebviewPanel;
    cursorLine?: number;
    viewOptions: { viewColumn: vscode.ViewColumn; preserveFocus?: boolean };
    inputStringOverride?: string;
    /** The panel was provided by a VS Code custom editor (pinned per doc). */
    isCustomEditor?: boolean;
    diffSource?: DiffPair;
  }): Promise<void> {
    const previewMode = getPreviewMode();
    let previewPanel: vscode.WebviewPanel;
    const previews = this.getPanelPreviews(sourceUri)?.filter((panel) =>
      isSameDiffPair(this.previewToDiffSourceMap.get(panel), diffSource),
    );
    if (
      previewMode === PreviewMode.SinglePreview &&
      PreviewProvider.singlePreviewPanel &&
      // A custom editor (or an explicit refresh target) brings its own panel,
      // pinned to its document — initialize it directly instead of
      // retargeting the shared single-preview panel, which would render the
      // new document into the old tab and leave the new one blank
      // (vscode-mpe#2433).
      !webviewPanel
    ) {
      const oldResourceRoot = PreviewProvider.singlePreviewPanelSourceUriTarget
        ? getWorkspaceFolderUri(
            PreviewProvider.singlePreviewPanelSourceUriTarget,
          )
        : undefined;
      const newResourceRoot = getWorkspaceFolderUri(sourceUri);
      if (!oldResourceRoot || !isSameUri(oldResourceRoot, newResourceRoot)) {
        const singlePreview = PreviewProvider.singlePreviewPanel;
        PreviewProvider.singlePreviewPanel = null;
        PreviewProvider.singlePreviewPanelSourceUriTarget = null;
        singlePreview.dispose();
        return await this.initPreview({
          sourceUri,
          document,
          viewOptions,
          cursorLine,
          inputStringOverride,
          diffSource,
        });
      } else {
        previewPanel = PreviewProvider.singlePreviewPanel;
        PreviewProvider.singlePreviewPanelSourceUriTarget = sourceUri;
        // The panel already exists, so reusing it below never brings it to the
        // foreground the way createWebviewPanel does for a brand-new panel.
        // Honor preserveFocus so `openPreview` (preserveFocus=false) focuses
        // the preview again, while side/locked previews keep the editor focus.
        if (!viewOptions.preserveFocus) {
          previewPanel.reveal();
        }
      }
    } else if (previews && previews.length > 0 && !webviewPanel) {
      await Promise.all(
        previews.map((preview) =>
          this.initPreview({
            sourceUri,
            document,
            webviewPanel: preview,
            viewOptions,
            cursorLine,
            inputStringOverride,
            diffSource,
          }),
        ),
      );
      // Same reuse caveat as above: after refreshing the existing previews,
      // surface the first one when the caller asked for focus.
      if (!viewOptions.preserveFocus) {
        previews[0].reveal();
      }
      return;
    } else {
      const localResourceRoots = this.buildLocalResourceRoots(sourceUri);

      if (webviewPanel) {
        previewPanel = webviewPanel;
        previewPanel.webview.options = {
          enableScripts: true,
          localResourceRoots,
        };
        if (isCustomEditor) {
          this.customEditorPanels.add(previewPanel);
        }
      } else {
        previewPanel = vscode.window.createWebviewPanel(
          'markdown-preview-enhanced',
          this.getPreviewTabTitle(
            sourceUri,
            false,
            Boolean(diffSource && diffPreviewIsOn()),
          ),
          viewOptions,
          {
            enableFindWidget: true,
            localResourceRoots,
            enableScripts: true, // TODO: This might be set by enableScriptExecution config. But for now we just enable it.
            retainContextWhenHidden: true,
          },
        );
      }

      // set icon
      // NOTE: This doesn't work for custom editor.
      previewPanel.iconPath = vscode.Uri.joinPath(
        this.context.extensionUri,
        'media',
        'preview.svg',
      );

      // NOTE: We only register for the webview event listeners once.
      if (!this.initializedPreviews.has(previewPanel)) {
        this.initializedPreviews.add(previewPanel);

        // register previewPanel message events.
        previewPanel.webview.onDidReceiveMessage(
          (message) => {
            dispatchPreviewWebviewMessage(
              message,
              () =>
                getPreviewMode() === PreviewMode.SinglePreview &&
                !this.customEditorPanels.has(previewPanel)
                  ? PreviewProvider.singlePreviewPanelSourceUriTarget
                  : sourceUri,
              () => this.previewToDiffSourceMap.get(previewPanel),
            );
          },
          null,
          this.context.subscriptions,
        );

        // unregister previewPanel.
        previewPanel.onDidDispose(
          () => {
            if (previewPanel === PreviewProvider.singlePreviewPanel) {
              PreviewProvider.singlePreviewLocked = false;
            }
            this.customEditorPanels.delete(previewPanel);
            this.previewToSourceUriMap.delete(previewPanel);
            this.setSurfaceDiffSource(previewPanel, undefined);
            this.destroyPreview(sourceUri, previewPanel);
            this.destroyEngine(sourceUri);
            this.initializedPreviews.delete(previewPanel);
          },
          null,
          this.context.subscriptions,
        );
      }

      if (
        previewMode === PreviewMode.SinglePreview &&
        // A custom editor panel must not become the shared single-preview
        // panel: the next custom editor open would then be redirected into
        // it (vscode-mpe#2433).
        !this.customEditorPanels.has(previewPanel)
      ) {
        PreviewProvider.singlePreviewPanel = previewPanel;
        PreviewProvider.singlePreviewPanelSourceUriTarget = sourceUri;
      }
    }

    // register previewPanel
    this.addPreviewToMap(sourceUri, previewPanel);
    this.previewToDocumentMap.set(previewPanel, document);
    this.setSurfaceDiffSource(previewPanel, diffSource);

    // set title
    previewPanel.title = this.getPreviewTabTitle(
      sourceUri,
      previewPanel === PreviewProvider.singlePreviewPanel &&
        PreviewProvider.singlePreviewLocked,
      Boolean(diffSource && diffPreviewIsOn()),
    );

    await this.renderSurfaceHtml({
      surface: previewPanel,
      sourceUri,
      document,
      cursorLine,
      inputStringOverride,
      diffSource,
    });
  }

  /**
   * Close all previews.
   */
  public closeAllPreviews(previewMode: PreviewMode) {
    const preservedSidePanelEntries: Array<{
      view: vscode.WebviewView;
      document: vscode.TextDocument;
      sourceUri: vscode.Uri;
      diffSource: DiffPair | undefined;
    }> = [];
    for (const view of this.sidePanelViews) {
      const document = this.previewToDocumentMap.get(view);
      const sourceUri = this.previewToSourceUriMap.get(view);
      if (document && sourceUri) {
        preservedSidePanelEntries.push({
          view,
          document,
          sourceUri,
          diffSource: this.previewToDiffSourceMap.get(view),
        });
      }
    }

    if (previewMode === PreviewMode.SinglePreview) {
      if (PreviewProvider.singlePreviewPanel) {
        PreviewProvider.singlePreviewPanel.dispose();
      }
      // Custom editor tabs are per-document previews — close them too.
      this.customEditorPanels.forEach((panel) => panel.dispose());
    } else {
      for (const [sourceUriString] of this.previewMaps) {
        const previews = this.previewMaps.get(sourceUriString);
        if (previews) {
          previews.forEach((preview) => {
            if (isWebviewPanel(preview)) {
              preview.dispose();
            }
          });
        }
      }
    }

    this.previewMaps = new Map();
    this.previewToDocumentMap = new Map();
    this.previewToSourceUriMap = new Map();
    this.previewToDiffSourceMap = new Map();
    this.customEditorPanels = new Set();
    // A side-panel view dropped here while its first render was still in
    // flight (its source mapping doesn't exist yet, so it can't be
    // preserved) must not stay marked initialized: its render aborts on
    // that flag and the view would sit frozen. Drop the flag so the next
    // open re-initializes the view.
    for (const view of this.sidePanelViews) {
      if (!preservedSidePanelEntries.some((entry) => entry.view === view)) {
        this.initializedPreviews.delete(view);
      }
    }
    this.sidePanelViews = new Set();
    // Clear all pending update timeouts
    this.updateTimeouts.forEach((timeout) => clearTimeout(timeout));
    this.updateTimeouts.clear();
    this.autoTranslateTimers.forEach((timer) => clearTimeout(timer));
    this.autoTranslateTimers.clear();
    this.latestRenderRequestBySourceUri.clear();
    // this.engineMaps = {};
    PreviewProvider.singlePreviewPanel = null;
    PreviewProvider.singlePreviewPanelSourceUriTarget = null;

    // Re-attach Side Panel views (which are owned by the workbench and not
    // disposed by previewMode changes) so subsequent refreshes keep working.
    for (const {
      view,
      document,
      sourceUri,
      diffSource,
    } of preservedSidePanelEntries) {
      this.sidePanelViews.add(view);
      this.initializedPreviews.add(view);
      this.addPreviewToMap(sourceUri, view);
      this.previewToDocumentMap.set(view, document);
      this.previewToSourceUriMap.set(view, sourceUri);
      if (diffSource) {
        this.previewToDiffSourceMap.set(view, diffSource);
      }
    }
  }

  private async postMessageToSurfaces(
    surfaces: PreviewSurface[],
    sourceUri: Uri,
    message: { command: string; [key: string]: any },
  ) {
    for (let i = 0; i < surfaces.length; i++) {
      const preview = surfaces[i];
      try {
        const result = await preview.webview.postMessage(message);
        if (!result) {
          console.error(
            `Failed to send message "${message.command}" to preview panel for ${sourceUri.fsPath}`,
          );
        }
      } catch (error) {
        console.error(error);
      }
    }
  }

  public async postMessageToPreview(
    sourceUri: Uri,
    message: { command: string; [key: string]: any }, // TODO: Define a type for message.
  ) {
    const previews = this.getPreviews(sourceUri);
    if (previews) {
      await this.postMessageToSurfaces(previews, sourceUri, message);
    }
  }

  public previewHasTheSameSingleSourceUri(sourceUri: Uri) {
    if (!PreviewProvider.singlePreviewPanelSourceUriTarget) {
      return false;
    } else {
      return isSameUri(
        PreviewProvider.singlePreviewPanelSourceUriTarget,
        sourceUri,
      );
    }
  }

  /**
   * Returns true if the single preview is currently locked.
   */
  public isSinglePreviewLocked(): boolean {
    return PreviewProvider.singlePreviewLocked;
  }

  /**
   * Returns true while the shared single-preview panel exists. Custom editor
   * panels don't count: they are pinned per document, so there is nothing to
   * switch when they are the only previews open.
   */
  public hasSinglePreviewPanel(): boolean {
    return !!PreviewProvider.singlePreviewPanel;
  }

  /**
   * Lock the single preview to its current file and update its title.
   */
  public lockSinglePreview() {
    PreviewProvider.singlePreviewLocked = true;
    this.updateSinglePreviewTitle();
  }

  /**
   * Toggle lock on the single preview and update its title.
   * Returns the new lock state.
   */
  public toggleSinglePreviewLock(): boolean {
    PreviewProvider.singlePreviewLocked = !PreviewProvider.singlePreviewLocked;
    this.updateSinglePreviewTitle();
    return PreviewProvider.singlePreviewLocked;
  }

  private getPreviewTabTitle(
    sourceUri: Uri,
    locked = false,
    diff = false,
  ): string {
    const showPrefix =
      getMPEConfig<boolean>('showPreviewTabTitlePrefix') ?? true;
    return formatPreviewTabTitle(path.basename(sourceUri.fsPath), {
      showPrefix,
      locked,
      diff,
    });
  }

  private updateSinglePreviewTitle() {
    const panel = PreviewProvider.singlePreviewPanel;
    const sourceUri = PreviewProvider.singlePreviewPanelSourceUriTarget;
    if (panel && sourceUri) {
      panel.title = this.getPreviewTabTitle(
        sourceUri,
        PreviewProvider.singlePreviewLocked,
        this.previewToDiffSourceMap.has(panel),
      );
    }
  }

  /**
   * Markdown actually sent to the preview renderer. Task markers become
   * checkbox inputs, outside the math the notebook renders and the code
   * its markdown-it shows as written. A translation is left alone: its offsets
   * would not match the source document a click edits.
   */
  private previewMarkdown(sourceUri: Uri, markdown: string): string {
    const translation = this.translatedMarkdownOverrides.get(
      sourceUri.toString(),
    );
    if (translation !== undefined && markdown === translation) {
      return markdown;
    }
    const { notebook } = this;
    return renderTaskCheckboxes(
      markdown,
      mathDelimitersOf(notebook?.config),
      notebook ? blockLinesOf(notebook.md, markdown) : undefined,
    );
  }

  public updateMarkdown(
    sourceUri: Uri,
    triggeredBySave?: boolean,
    /**
     * The document that was saved, when a save started this update. What a
     * note does on a save — its code chunks with `run_on_save`, its
     * `export_on_save` — runs in one render of that document: the source of a
     * normal preview, the modified side of a diff.
     */
    savedDocumentUri: vscode.Uri = sourceUri,
  ): void {
    // Don't update if single-preview is pointing at a different file
    if (!this.isSinglePreviewTarget(sourceUri)) {
      return;
    }

    const engine = this.getEngine(sourceUri);
    const previews = this.getPreviews(sourceUri);
    // No notebook, or no preview: shown again when the notebook is there
    // (`takeTheCurrentNotebook`).
    if (!engine || !previews || !previews.length) {
      return;
    }

    // presentation mode
    if (engine.isPreviewInPresentationMode) {
      return this.refreshPreview(sourceUri);
    }

    // not presentation mode — run async but guard against stale renders
    (async () => {
      // Stamp this render so we can discard overtaken results
      const renderRequestId = ++this.renderRequestSeq;
      this.latestRenderRequestBySourceUri.set(
        sourceUri.toString(),
        renderRequestId,
      );

      await this.postMessageToPreview(sourceUri, {
        command: 'startParsingMarkdown',
      });

      const currentPreviews = this.getPreviews(sourceUri);
      if (!currentPreviews || !currentPreviews.length) {
        return;
      }

      const normalSurfaces: PreviewSurface[] = [];
      const diffEntries: Array<{
        surface: PreviewSurface;
        diffSource: DiffPair;
      }> = [];
      // A surface keeps its pair while the setting is off, and shows the note.
      for (const surface of currentPreviews) {
        const diffSource = this.shownDiffSource(surface);
        if (diffSource) {
          diffEntries.push({ surface, diffSource });
        } else {
          normalSurfaces.push(surface);
        }
      }
      // What a note does on a save runs in one render of the document that
      // was saved, once however many surfaces show it.
      let runOnSave = Boolean(triggeredBySave);
      const savedIsSource = isSameDiffDocumentUri(savedDocumentUri, sourceUri);

      const themeClasses = ` ${
        this.getNotebooksManager().systemColorScheme === 'dark'
          ? 'system-dark'
          : 'system-ligtht'
      } ${
        this.getNotebooksManager().getEditorColorScheme() === 'dark'
          ? 'editor-dark'
          : 'editor-light'
      } ${isVSCodeWebExtension() ? 'vscode-web-extension' : ''}`;

      if (normalSurfaces.length > 0) {
        let document: vscode.TextDocument;
        let text: string;
        try {
          ({ document, text } = await this.readDocumentText(sourceUri));
        } catch (error) {
          console.error(error);
          return;
        }
        const normalBySave = runOnSave && savedIsSource;

        if (
          !this.isSinglePreviewTarget(sourceUri) ||
          this.latestRenderRequestBySourceUri.get(sourceUri.toString()) !==
            renderRequestId
        ) {
          return;
        }

        // If we're showing a translation, use the translated markdown instead
        // of the editor's original content so live updates don't clobber it.
        const translationOverride = this.translatedMarkdownOverrides.get(
          sourceUri.toString(),
        );
        if (translationOverride !== undefined) {
          text = translationOverride;
        }
        // The webview matches preview text against this markdown for
        // text-level scroll sync and click-to-reveal, so it must carry the
        // editor's true columns: the checkbox transform replaces `[ ]` with
        // a ~175-char <input> tag, which would shift every later column on
        // a task line. The rendered `html` below keeps the transform.
        const markdownForSourceMap = text;
        text = this.previewMarkdown(sourceUri, text);

        let lastError: unknown = undefined;
        let renderedNormal = false;
        for (let i = 0; i < normalSurfaces.length; i++) {
          try {
            const preview = normalSurfaces[i];
            const {
              html,
              tocHTML,
              JSAndCssFiles: jsAndCssFiles,
              yamlConfig,
            } = await engine.parseMD(text, {
              isForPreview: true,
              useRelativeFilePath: false,
              hideFrontMatter: false,
              triggeredBySave: normalBySave,
              vscodePreviewPanel: asCrossnoteWebviewPanel(preview, sourceUri),
            });

            // Discard if a newer render has taken over for this sourceUri or the
            // single-preview target changed while parseMD was running
            if (
              !this.isSinglePreviewTarget(sourceUri) ||
              this.latestRenderRequestBySourceUri.get(sourceUri.toString()) !==
                renderRequestId
            ) {
              return;
            }

            // check jsAndCssFiles
            const normalizedResources =
              this.normalizeResourceList(jsAndCssFiles);
            const previousResources = this.normalizeResourceList(
              this.jsAndCssFilesMaps[sourceUri.toString()],
            );
            if (
              JSON.stringify(normalizedResources) !==
                JSON.stringify(previousResources) ||
              yamlConfig['isPresentationMode']
            ) {
              this.jsAndCssFilesMaps[sourceUri.toString()] =
                normalizedResources;
              // restart iframe
              for (const surface of normalSurfaces) {
                await this.refreshPreviewSurface(surface, sourceUri);
              }
            } else {
              await this.postMessageToSurfaces(normalSurfaces, sourceUri, {
                command: 'updateHtml',
                markdown: markdownForSourceMap,
                html,
                tocHTML,
                totalLineCount: document.lineCount,
                sourceUri: sourceUri.toString(),
                sourceScheme: sourceUri.scheme,
                id: yamlConfig.id || '',
                class: (yamlConfig.class || '') + themeClasses,
              });
            }
            if (normalBySave) {
              runOnSave = false;
            }
            renderedNormal = true;
            break;
          } catch (error) {
            lastError = error;
            continue;
          }
        }

        if (!renderedNormal && lastError) {
          vscode.window.showErrorMessage(String(lastError));
          console.error(lastError);
        }
      }

      // One render for the surfaces of a pair.
      const renderedPairs = new Set<string>();
      for (const { surface, diffSource } of diffEntries) {
        const pairKey = diffPairKey(diffSource);
        if (renderedPairs.has(pairKey)) {
          continue;
        }
        renderedPairs.add(pairKey);
        try {
          const sides = await this.readDiffSides(diffSource);
          if (!sides) {
            // A side that may not be read: the surface shows the note.
            await this.refreshPreviewSurface(surface, sourceUri);
            continue;
          }
          const { originalSide, modifiedSide } = sides;
          const markdownForSourceMap = modifiedSide.text;
          const originalInput = this.previewMarkdown(
            sourceUri,
            originalSide.text,
          );
          const modifiedInput = this.previewMarkdown(
            sourceUri,
            modifiedSide.text,
          );
          // What a note does on a save is the modified side's to do.
          const diffBySave =
            runOnSave &&
            getDiffPairSide(diffSource, savedDocumentUri) === 'modified';
          const diffOutput = await engine.parseDiffMD(
            originalInput,
            modifiedInput,
            {
              isForPreview: true,
              useRelativeFilePath: false,
              hideFrontMatter: false,
              triggeredBySave: diffBySave,
              vscodePreviewPanel: asCrossnoteWebviewPanel(surface, sourceUri),
            },
          );
          if (diffBySave) {
            runOnSave = false;
          }

          if (
            !this.isSinglePreviewTarget(sourceUri) ||
            this.latestRenderRequestBySourceUri.get(sourceUri.toString()) !==
              renderRequestId
          ) {
            return;
          }
          // The surfaces that still show this pair.
          const onPair = diffEntries
            .filter(
              (entry) =>
                isSameDiffPair(entry.diffSource, diffSource) &&
                isSameDiffPair(
                  this.previewToDiffSourceMap.get(entry.surface),
                  diffSource,
                ),
            )
            .map((entry) => entry.surface);
          if (onPair.length === 0) {
            continue;
          }

          const normalizedResources = this.normalizeResourceList(
            diffOutput.JSAndCssFiles,
          );
          const previousResources = this.normalizeResourceList(
            this.jsAndCssFilesMaps[sourceUri.toString()],
          );
          const nextIsDiff = !diffOutput.diffFallbackReason;
          if (
            JSON.stringify(normalizedResources) !==
              JSON.stringify(previousResources) ||
            diffOutput.yamlConfig['isPresentationMode']
          ) {
            this.jsAndCssFilesMaps[sourceUri.toString()] = normalizedResources;
            for (const shown of onPair) {
              await this.refreshPreviewSurface(shown, sourceUri);
            }
          } else {
            // A surface that showed what the page no longer is has its page
            // made again; the others are told what changed.
            const toReload = onPair.filter(
              (shown) =>
                (this.previewDiffIsActiveMap.get(shown) ?? false) !==
                nextIsDiff,
            );
            const toUpdate = onPair.filter(
              (shown) => !toReload.includes(shown),
            );
            for (const shown of toReload) {
              await this.refreshPreviewSurface(shown, sourceUri);
            }
            if (toUpdate.length > 0) {
              await this.postMessageToSurfaces(toUpdate, sourceUri, {
                command: 'updateHtml',
                markdown: markdownForSourceMap,
                html: diffOutput.html,
                tocHTML: diffOutput.tocHTML,
                totalLineCount: modifiedSide.document.lineCount,
                sourceUri: sourceUri.toString(),
                sourceScheme: sourceUri.scheme,
                id: diffOutput.yamlConfig.id || '',
                class: (diffOutput.yamlConfig.class || '') + themeClasses,
              });
            }
          }
        } catch (error) {
          vscode.window.showErrorMessage(String(error));
          console.error(error);
        }
      }
    })();
  }

  private async refreshPreviewSurface(
    surface: PreviewSurface,
    sourceUri: Uri,
  ): Promise<void> {
    const document = this.previewToDocumentMap.get(surface);
    if (!document) {
      return;
    }

    // The pair stays with the surface while the setting is off.
    const diffSource = this.previewToDiffSourceMap.get(surface);
    const shownAsDiff = Boolean(diffSource && diffPreviewIsOn());

    // Force re-reading from disk so manual refresh works even when the file
    // was modified by an external editor (e.g. across the WSL boundary, or
    // by notepad.exe) and VSCode did not pick up the change. Skip when the
    // buffer has unsaved edits — those would otherwise be overwritten by
    // the older on-disk content. Diff surfaces read each side via
    // `readDocumentText`, which applies the same guard per side.
    let inputStringOverride: string | undefined;
    if (
      !shownAsDiff &&
      !document.isDirty &&
      this.canRefreshFromDisk(sourceUri)
    ) {
      try {
        const data = await vscode.workspace.fs.readFile(sourceUri);
        inputStringOverride = Buffer.from(data).toString('utf-8');
      } catch {
        // Fall back to the cached document content on read failure.
      }
    }

    if (isWebviewPanel(surface)) {
      await this.initPreview({
        sourceUri,
        document,
        inputStringOverride,
        diffSource,
        // Refresh the exact panel found above: in single-preview mode,
        // omitting the panel would redirect a custom editor's refresh into
        // the shared single-preview panel.
        webviewPanel: surface,
        viewOptions: {
          viewColumn: surface.viewColumn ?? vscode.ViewColumn.One,
          preserveFocus: true,
        },
      });
    } else {
      await this.initSidePanelPreview({
        webviewView: surface,
        sourceUri,
        document,
        inputStringOverride,
        diffSource,
      });
    }
  }

  private async refreshPreviewPanel(sourceUri: Uri | null) {
    if (!sourceUri) {
      return;
    }

    for (const [surface, document] of Array.from(this.previewToDocumentMap)) {
      if (
        !surface ||
        (!isMarkdownFile(document) &&
          !this.previewToDiffSourceMap.has(surface)) ||
        !document.uri ||
        !isSameUri(document.uri, sourceUri)
      ) {
        continue;
      }

      await this.refreshPreviewSurface(surface, sourceUri);
    }
  }

  public refreshPreview(sourceUri: Uri) {
    // If a translation is in-flight for this uri, abort it: the source changed,
    // so the in-flight translation is stale. The refresh below re-renders from
    // disk (the original source).
    this.abortControllers.get(sourceUri.toString())?.abort();
    this.abortControllers.delete(sourceUri.toString());
    // Clear any translation override — the source changed, so the cached
    // translation is no longer valid.
    this.translatedMarkdownOverrides.delete(sourceUri.toString());
    this.clearAutoTranslateTimer(sourceUri.toString());
    const engine = this.getEngine(sourceUri);
    if (engine) {
      engine.clearCaches();
      // restart iframe
      this.refreshPreviewPanel(sourceUri);
    }
  }

  /**
   * Translate the document to Chinese and re-render the preview from the
   * translated markdown (v2 design). The translated markdown is fed back
   * through `initPreview`, so crossnote's full pipeline runs on it: TOC,
   * line-numbers, exports, and menu actions all work on the translated
   * content. A disk cache avoids re-calling the API on unchanged documents.
   */
  public async translateDocument(sourceUri: vscode.Uri) {
    const document = vscode.workspace.textDocuments.find(
      (d) => d.uri.toString() === sourceUri.toString(),
    );
    if (!document) {
      return;
    }
    let markdown: string;
    try {
      markdown = document.getText() ?? (await this.readSourceFile(sourceUri));
    } catch {
      return;
    }
    if (!markdown.trim()) {
      return;
    }

    const providerId = getMPEConfig<string>('aiTranslationProvider') ?? '';
    const modelId = getMPEConfig<string>('aiTranslationModel') ?? '';
    if (!providerId || !modelId) {
      // Silent no-ops make the command look broken — say what's missing
      // (review on #2353).
      void vscode.window.showErrorMessage(
        vscode.l10n.t(
          'AI translation is not configured: set markdown-preview-enhanced.aiTranslationProvider and aiTranslationModel, and store an API key with the "MPE: Set AI Translation API Key" command.',
        ),
      );
      return;
    }

    // Incremental path: split into blocks, reuse cached translations for
    // unchanged blocks, and only translate changed blocks (one API call
    // per changed block, concurrently). Falls back to a whole-document
    // translation if anything goes wrong. An unchanged document already
    // assembles from the block cache with zero API calls.
    const translatedMarkdown = await this.translateIncrementally(
      sourceUri,
      document,
      markdown,
      providerId,
      modelId,
    );
    if (translatedMarkdown === undefined) {
      return; // aborted or failed entirely
    }

    this.translatedMarkdownOverrides.set(
      sourceUri.toString(),
      translatedMarkdown,
    );
    await this.rerenderWithMarkdown(sourceUri, document, translatedMarkdown);
  }

  /**
   * Incremental translation: split `markdown` into blocks, reuse cached
   * block translations for unchanged blocks, and translate only the changed
   * blocks concurrently (one API call each). Returns the assembled translated
   * markdown, or `undefined` if aborted or if every changed block failed and
   * the whole-document fallback also failed.
   *
   * On any structural error (split failure, all-blocks-failed), falls back to
   * a single whole-document translation so the user always gets a result.
   */
  private async translateIncrementally(
    sourceUri: vscode.Uri,
    document: vscode.TextDocument,
    markdown: string,
    providerId: string,
    modelId: string,
  ): Promise<string | undefined> {
    let blocks: string[];
    try {
      blocks = splitMarkdownBlocks(markdown);
    } catch {
      blocks = [];
    }
    // If splitting produced nothing sensible, fall back to whole-document.
    if (blocks.length === 0) {
      return this.translateWholeDocumentStreaming(
        sourceUri,
        undefined,
        markdown,
      );
    }

    // Resolve each block: cache hit → reuse, miss → translate.
    const hashes = blocks.map((b) => hashBlock(b));
    const translated: string[] = new Array(blocks.length);
    const toTranslate: { index: number; block: string }[] = [];
    for (let i = 0; i < blocks.length; i++) {
      // Pass the current provider/model: the key is the source block only, so
      // a hit from another model must not be reused (see
      // getBlockTranslation).
      const cachedBlock = getBlockTranslation(hashes[i], providerId, modelId);
      if (cachedBlock !== undefined) {
        translated[i] = cachedBlock;
      } else {
        toTranslate.push({ index: i, block: blocks[i] });
      }
    }

    // Everything cached → assemble immediately, no API calls.
    if (toTranslate.length === 0) {
      return translated.join('\n\n');
    }

    // No block had a cached translation → this is a first translation (or the
    // whole document changed). Use a single whole-document streaming request
    // with periodic preview refresh, which also gives the AI full document
    // context for term consistency. Per-block translation only pays off when
    // some blocks are already cached.
    if (toTranslate.length === blocks.length) {
      const whole = await this.translateWholeDocumentStreaming(
        sourceUri,
        document,
        markdown,
      );
      if (whole !== undefined) {
        // Persist per-block translations so a later small edit can reuse them
        // via the incremental path (instead of re-translating the whole
        // document again). Split the translated markdown into blocks; only
        // store when the block count matches the source so block i's hash
        // (from the SOURCE block) maps to block i of the TRANSLATION. If the
        // AI restructured the document (different block count), skip caching
        // rather than store a misaligned mapping.
        try {
          const translatedBlocks = splitMarkdownBlocks(whole);
          if (translatedBlocks.length === blocks.length) {
            for (let i = 0; i < blocks.length; i++) {
              setBlockTranslation(
                hashes[i],
                translatedBlocks[i],
                providerId,
                modelId,
              );
            }
          }
        } catch {
          // best-effort
        }
      }
      return whole;
    }

    // Streaming partial render: `partialBlocks` holds the current
    // best-effort assembled document — cached translations where available,
    // original block text where not yet translated. It is refreshed into
    // the preview after each run completes, so the user sees translated
    // blocks appear incrementally.
    const partialBlocks = blocks.map((b, i) => translated[i] ?? b);

    // Group consecutive to-translate blocks into RUNS so that consecutive
    // changed blocks are sent as a single AI request (giving the model
    // context and reducing request count). A run is a maximal sequence of
    // to-translate blocks with contiguous indices; it is further split if it
    // exceeds the size cap (so a single request is never too large).
    const MAX_RUN_BYTES = 8192;
    const MAX_RUN_BLOCKS = 20;
    const runs: { startIndex: number; indices: number[]; blocks: string[] }[] =
      [];
    {
      let i = 0;
      while (i < toTranslate.length) {
        const runIndices: number[] = [];
        const runBlocks: string[] = [];
        let runBytes = 0;
        const start = toTranslate[i].index;
        let prevIndex = start - 1;
        while (i < toTranslate.length) {
          const { index, block } = toTranslate[i];
          // Must be contiguous with the previous block in this run, AND
          // stay under both caps (a single oversized block still goes alone).
          const contiguous = index === prevIndex + 1;
          const wouldExceedBytes =
            runBlocks.length > 0 && runBytes + block.length > MAX_RUN_BYTES;
          const wouldExceedBlocks = runBlocks.length >= MAX_RUN_BLOCKS;
          if (
            runBlocks.length > 0 &&
            (!contiguous || wouldExceedBytes || wouldExceedBlocks)
          ) {
            break;
          }
          runIndices.push(index);
          runBlocks.push(block);
          runBytes += block.length;
          prevIndex = index;
          i++;
        }
        runs.push({
          startIndex: start,
          indices: runIndices,
          blocks: runBlocks,
        });
      }
    }

    // Abort any prior in-flight translation for this uri.
    this.abortControllers.get(sourceUri.toString())?.abort();
    const controller = new AbortController();
    this.abortControllers.set(sourceUri.toString(), controller);

    const runCount = runs.length;
    const totalCount = blocks.length;
    const failureCount = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Translating ${runCount} run${runCount === 1 ? '' : 's'}/${totalCount} blocks…`,
        cancellable: true,
      },
      async (progress, token) => {
        token.onCancellationRequested(() => controller.abort());
        let done = 0;
        let failures = 0;
        // Translate runs SEQUENTIALLY in document order (runs are built in
        // ascending index order), so the user sees the translation appear
        // from top to bottom. On each run's completion, split the translated
        // markdown back into its blocks, update partialBlocks / translated,
        // and refresh the preview.
        for (const run of runs) {
          if (controller.signal.aborted) {
            return failures;
          }
          const r = await streamTranslateBlock({
            block: run.blocks.join('\n\n'),
            signal: controller.signal,
          });
          if (controller.signal.aborted) {
            return failures;
          }
          done++;
          progress.report({
            message: `${done}/${runCount} runs`,
          });
          if (r.ok && r.markdown) {
            // Split the translated run back into blocks. If the AI preserved
            // the block structure (block count matches), align 1:1 with the
            // run's source blocks. If not, put the whole translation in the
            // first slot and clear the rest (markdown collapses the extra
            // blank lines, so this stays visually correct).
            let translatedRunBlocks: string[];
            try {
              translatedRunBlocks = splitMarkdownBlocks(r.markdown);
            } catch {
              translatedRunBlocks = [r.markdown];
            }
            if (translatedRunBlocks.length === run.indices.length) {
              for (let j = 0; j < run.indices.length; j++) {
                const idx = run.indices[j];
                partialBlocks[idx] = translatedRunBlocks[j];
                translated[idx] = translatedRunBlocks[j];
              }
            } else {
              // Mismatch: keep the run's translation as a single block at the
              // start index, blank the rest. Content is preserved; only the
              // per-block granularity is lost for this run.
              partialBlocks[run.startIndex] = r.markdown;
              translated[run.startIndex] = r.markdown;
              for (let j = 1; j < run.indices.length; j++) {
                partialBlocks[run.indices[j]] = '';
                translated[run.indices[j]] = '';
              }
            }
            // Refresh the preview with the updated partial document so the
            // newly translated run shows up immediately.
            await this.refreshPreviewWithMarkdown(
              sourceUri,
              document,
              partialBlocks.join('\n\n'),
            );
          } else {
            failures++;
          }
        }
        return failures;
      },
    );

    if (this.abortControllers.get(sourceUri.toString()) === controller) {
      this.abortControllers.delete(sourceUri.toString());
    }
    if (controller.signal.aborted) {
      return undefined;
    }

    // Persist successful block translations to the block cache. A block is
    // considered successful if translated[index] is a non-empty string.
    // Blank fallbacks (mismatch case) are not cached so the next attempt can
    // retry. The whole-run translation (first slot of a mismatched run) IS
    // cached under its source block hash — reusing it next time is correct
    // even though it covers multiple original blocks.
    for (const { index } of toTranslate) {
      if (translated[index] !== undefined && translated[index] !== '') {
        setBlockTranslation(
          hashes[index],
          translated[index],
          providerId,
          modelId,
        );
      }
    }

    // If every run failed, fall back to whole-document translation so the
    // user still gets a result (rather than a half-translated doc).
    if (failureCount === runCount) {
      return this.translateWholeDocumentStreaming(
        sourceUri,
        undefined,
        markdown,
      );
    }

    // Any untranslated (failed) slots fall back to the original block text so
    // the assembled document is still complete and well-formed.
    for (let i = 0; i < translated.length; i++) {
      if (translated[i] === undefined) {
        translated[i] = blocks[i];
      }
    }
    return translated.join('\n\n');
  }

  /**
   * Whole-document streaming translation. Used for first-time translation
   * (no block cached) so the user sees the translation appear progressively
   * as the stream arrives, AND the AI gets full document context for term
   * consistency — and as the fallback when block splitting or every
   * per-block translation fails. With a `document`, the stream's `onPartial`
   * (throttled to 500ms) renders the accumulated partial translation into
   * the preview via refreshPreviewWithMarkdown; without one, no partial
   * rendering happens (fallback call sites). Returns the complete translated
   * markdown, or `undefined` if aborted / failed.
   */
  private async translateWholeDocumentStreaming(
    sourceUri: vscode.Uri,
    document: vscode.TextDocument | undefined,
    markdown: string,
  ): Promise<string | undefined> {
    this.abortControllers.get(sourceUri.toString())?.abort();
    const controller = new AbortController();
    this.abortControllers.set(sourceUri.toString(), controller);

    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Translating…',
        cancellable: true,
      },
      async (_progress, token) => {
        token.onCancellationRequested(() => controller.abort());
        return streamTranslateDocument({
          markdown,
          signal: controller.signal,
          onPartial: document
            ? (partial) => {
                // Fire-and-forget: the per-uri refresh queue serializes and
                // the final initPreview is authoritative.
                void this.refreshPreviewWithMarkdown(
                  sourceUri,
                  document,
                  partial,
                ).catch(() => {
                  // best-effort
                });
              }
            : undefined,
        });
      },
    );

    if (this.abortControllers.get(sourceUri.toString()) === controller) {
      this.abortControllers.delete(sourceUri.toString());
    }
    if (controller.signal.aborted) {
      return undefined;
    }
    if (!result.ok || !result.markdown) {
      // A "Translating…" notification that just closes tells the user
      // nothing — surface the failure (review on #2353).
      const detail = result.error ?? 'unknown error';
      void vscode.window.showErrorMessage(
        vscode.l10n.t('Translation failed: {detail}', { detail }),
      );
      return undefined;
    }
    return result.markdown;
  }

  /**
   * Cancel any pending auto-translate for `sourceUriString`. Called when the
   * user leaves translation mode (restoreOriginal) or the source is externally
   * refreshed, so a stray timer can't re-arm a translation after the override
   * was cleared.
   */
  private clearAutoTranslateTimer(sourceUriString: string) {
    const timer = this.autoTranslateTimers.get(sourceUriString);
    if (timer) {
      clearTimeout(timer);
      this.autoTranslateTimers.delete(sourceUriString);
    }
  }

  /**
   * Restore the original-language preview by re-running initPreview with the
   * document's actual (possibly unsaved) markdown.
   */
  public async restoreOriginal(sourceUri: vscode.Uri) {
    const document = vscode.workspace.textDocuments.find(
      (d) => d.uri.toString() === sourceUri.toString(),
    );
    if (!document) {
      return;
    }
    // Clear the translation override so live updates use the original again.
    this.translatedMarkdownOverrides.delete(sourceUri.toString());
    this.abortControllers.get(sourceUri.toString())?.abort();
    this.abortControllers.delete(sourceUri.toString());
    this.clearAutoTranslateTimer(sourceUri.toString());
    await this.rerenderWithMarkdown(sourceUri, document, document.getText());
  }

  /**
   * Re-render the preview for `sourceUri` using `markdown` as the source
   * (instead of reading from disk). Mirrors what refreshPreviewPanel does,
   * but takes an explicit markdown override so we can feed translated markdown.
   */
  private async rerenderWithMarkdown(
    sourceUri: vscode.Uri,
    document: vscode.TextDocument,
    markdown: string,
  ): Promise<void> {
    const surfaces = this.getPreviews(sourceUri);
    if (!surfaces || surfaces.length === 0) {
      return;
    }
    for (const surface of surfaces) {
      // A surface keeps showing the diff it shows.
      const diffSource = this.previewToDiffSourceMap.get(surface);
      if (isWebviewPanel(surface)) {
        await this.initPreview({
          sourceUri,
          document,
          inputStringOverride: markdown,
          diffSource,
          // Re-render into the existing panel (a custom editor panel must not be
          // swapped for the shared single-preview panel here).
          webviewPanel: surface,
          viewOptions: {
            viewColumn: surface.viewColumn ?? vscode.ViewColumn.Active,
            preserveFocus: true,
          },
        });
      } else {
        await this.initSidePanelPreview({
          webviewView: surface,
          sourceUri,
          document,
          inputStringOverride: markdown,
          diffSource,
        });
      }
    }
  }

  /**
   * Lightweight in-place refresh of the preview content for `sourceUri`:
   * parse `markdown` and postMessage `updateHtml` to the existing webview,
   * WITHOUT reloading the webview HTML (so React state, scroll position,
   * and the context-menu state are preserved). Used by the streaming
   * incremental-translation path so each newly-translated block can be
   * shown as it arrives. Mirrors the updateMarkdown parseMD+updateHtml
   * path but takes an explicit markdown string instead of reading the
   * document / disk.
   *
   * Refreshes are SERIALIZED per sourceUri via `refreshChains` so that
   * concurrent block-completion callbacks don't race: each refresh runs
   * one at a time, in the order they were queued, each rendering the
   * latest partial state. (A renderRequestId-style stale guard would be
   * wrong here because a later-STARTED but content-richer refresh would
   * mark an earlier one stale and drop it.)
   *
   * Best-effort: any error is swallowed (the final initPreview produces
   * the authoritative render).
   */
  private async refreshPreviewWithMarkdown(
    sourceUri: vscode.Uri,
    document: vscode.TextDocument,
    markdown: string,
  ): Promise<void> {
    const key = sourceUri.toString();
    const run = async (): Promise<void> => {
      try {
        const engine = this.getEngine(sourceUri);
        if (!engine) {
          return;
        }
        const previews = this.getPreviews(sourceUri);
        if (!previews || previews.length === 0) {
          return;
        }
        const preview = previews[0];
        const { html, tocHTML, yamlConfig } = await engine.parseMD(markdown, {
          isForPreview: true,
          useRelativeFilePath: false,
          hideFrontMatter: false,
          vscodePreviewPanel: asCrossnoteWebviewPanel(preview, sourceUri),
        });
        // Aborted translation? Stop refreshing.
        if (
          !this.isSinglePreviewTarget(sourceUri) ||
          this.abortControllers.get(key)?.signal.aborted
        ) {
          return;
        }
        await this.postMessageToPreview(sourceUri, {
          command: 'updateHtml',
          markdown,
          html,
          tocHTML,
          totalLineCount: document.lineCount,
          sourceUri: sourceUri.toString(),
          sourceScheme: sourceUri.scheme,
          id: yamlConfig.id || '',
          class:
            (yamlConfig.class || '') +
            ` ${
              this.getNotebooksManager().systemColorScheme === 'dark'
                ? 'system-dark'
                : 'system-ligtht'
            } ${
              this.getNotebooksManager().getEditorColorScheme() === 'dark'
                ? 'editor-dark'
                : 'editor-light'
            } ${isVSCodeWebExtension() ? 'vscode-web-extension' : ''}`,
        });
      } catch {
        // Best-effort streaming refresh; the final initPreview is authoritative.
      }
    };
    // Serialize: chain onto the per-uri tail. This guarantees refreshes run
    // one at a time, in queue order, so the webview always receives a
    // monotonically richer document (no out-of-order, no dropped blocks).
    const prev = this.refreshChains.get(key) ?? Promise.resolve();
    const next = prev.then(run, run);
    this.refreshChains.set(key, next);
    // Clean up the map entry once the chain is idle so it doesn't leak.
    next.finally(() => {
      if (this.refreshChains.get(key) === next) {
        this.refreshChains.delete(key);
      }
    });
    return next;
  }

  private async readSourceFile(sourceUri: vscode.Uri): Promise<string> {
    const bytes = await vscode.workspace.fs.readFile(sourceUri);
    return Buffer.from(bytes).toString('utf8');
  }

  public openInBrowser(sourceUri: Uri) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      if (isVSCodeWebExtension()) {
        vscode.window.showErrorMessage(
          vscode.l10n.t('Not supported in MPE web extension.'),
        );
      } else {
        engine.openInBrowser({}).catch((error) => {
          vscode.window.showErrorMessage(String(error));
        });
      }
    }
  }

  public htmlExport(sourceUri: Uri, offline: boolean) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      engine
        .htmlExport({ offline })
        .then((dest) => {
          vscode.window.showInformationMessage(
            vscode.l10n.t('File {name} was created at path: {path}', {
              name: path.basename(dest),
              path: dest,
            }),
          );
        })
        .catch((error) => {
          vscode.window.showErrorMessage(String(error));
        });
    }
  }

  public chromeExport(sourceUri: Uri, type: string) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      if (isVSCodeWebExtension()) {
        vscode.window.showErrorMessage(
          vscode.l10n.t('Not supported in MPE web extension.'),
        );
      } else {
        engine
          .chromeExport({ fileType: type, openFileAfterGeneration: true })
          .then((dest) => {
            vscode.window.showInformationMessage(
              `File ${path.basename(dest)} was created at path: ${dest}`,
            );
          })
          .catch((error) => {
            vscode.window.showErrorMessage(String(error));
          });
      }
    }
  }

  public princeExport(sourceUri: Uri) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      if (isVSCodeWebExtension()) {
        vscode.window.showErrorMessage(
          vscode.l10n.t('Not supported in MPE web extension.'),
        );
      } else {
        engine
          .princeExport({ openFileAfterGeneration: true })
          .then((dest) => {
            if (dest.endsWith('?print-pdf')) {
              // presentation pdf
              vscode.window.showInformationMessage(
                vscode.l10n.t(
                  'Please copy and open the link: {link} in Chrome then Print as Pdf.',
                  { link: dest.replace(/_/g, '\\_') },
                ),
              );
            } else {
              vscode.window.showInformationMessage(
                vscode.l10n.t('File {name} was created at path: {path}', {
                  name: path.basename(dest),
                  path: dest,
                }),
              );
            }
          })
          .catch((error) => {
            vscode.window.showErrorMessage(String(error));
          });
      }
    }
  }

  public eBookExport(sourceUri: Uri, fileType: string) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      if (isVSCodeWebExtension()) {
        vscode.window.showErrorMessage(
          vscode.l10n.t('Not supported in MPE web extension.'),
        );
      } else {
        engine
          .eBookExport({ fileType, runAllCodeChunks: false })
          .then((dest) => {
            vscode.window.showInformationMessage(
              vscode.l10n.t('eBook {name} was created as path: {path}', {
                name: path.basename(dest),
                path: dest,
              }),
            );
          })
          .catch((error) => {
            vscode.window.showErrorMessage(String(error));
          });
      }
    }
  }

  public pandocExport(sourceUri: Uri) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      if (isVSCodeWebExtension()) {
        vscode.window.showErrorMessage(
          vscode.l10n.t('Not supported in MPE web extension.'),
        );
      } else {
        engine
          .pandocExport({ openFileAfterGeneration: true })
          .then((dest) => {
            vscode.window.showInformationMessage(
              vscode.l10n.t('Document {name} was created as path: {path}', {
                name: path.basename(dest),
                path: dest,
              }),
            );
          })
          .catch((error) => {
            vscode.window.showErrorMessage(String(error));
          });
      }
    }
  }

  public markdownExport(sourceUri: Uri) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      engine
        .markdownExport({})
        .then((dest) => {
          vscode.window.showInformationMessage(
            `Document ${path.basename(dest)} was created as path: ${dest}`,
          );
        })
        .catch((error) => {
          vscode.window.showErrorMessage(String(error));
        });
    }
  }

  /*
  public cacheSVG(sourceUri: Uri, code:string, svg:string) {
    const engine = this.getEngine(sourceUri)
    if (engine) {
      engine.cacheSVG(code, svg)
    }
  }
  */

  public cacheCodeChunkResult(sourceUri: Uri, id: string, result: string) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      engine.cacheCodeChunkResult(id, result);
    }
  }

  public runCodeChunk(sourceUri: Uri, codeChunkId: string) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      engine.runCodeChunk(codeChunkId).then(() => {
        this.updateMarkdown(sourceUri);
      });
    }
  }

  public runAllCodeChunks(sourceUri: Uri) {
    const engine = this.getEngine(sourceUri);
    if (engine) {
      engine.runCodeChunks().then(() => {
        this.updateMarkdown(sourceUri);
      });
    }
  }

  public update(sourceUri: Uri) {
    const previews = this.getPreviews(sourceUri);
    if (!getMPEConfig<boolean>('liveUpdate') || !previews || !previews.length) {
      return;
    }

    const sourceUriString = sourceUri.toString();

    // Auto-translate: when the preview is showing a translation and the
    // user enabled the toggle, debounce-retranslate changed blocks instead
    // of refreshing from the (now-edited) original text. Reuses the existing
    // incremental path + run-merging; translateDocument aborts any in-flight
    // translation, so rapid edits collapse into one fresh request.
    if (
      getMPEConfig<boolean>('aiTranslationAutoUpdate') &&
      this.translatedMarkdownOverrides.has(sourceUriString)
    ) {
      const existing = this.autoTranslateTimers.get(sourceUriString);
      if (existing) {
        clearTimeout(existing);
      }
      const timer = setTimeout(() => {
        this.autoTranslateTimers.delete(sourceUriString);
        void this.translateDocument(sourceUri);
      }, 3000);
      this.autoTranslateTimers.set(sourceUriString, timer);
      return;
    }
    const debounceMs = getMPEConfig<number>('liveUpdateDebounceMs') ?? 300;

    // Clear existing timeout for this sourceUri (proper debounce behavior)
    const existingTimeout = this.updateTimeouts.get(sourceUriString);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
      this.updateTimeouts.delete(sourceUriString);
    }

    // If debounce is 0, update immediately without timeout
    if (debounceMs === 0) {
      this.updateMarkdown(sourceUri);
      return;
    }

    // Set new timeout
    const timeout = setTimeout(() => {
      this.updateTimeouts.delete(sourceUriString);
      this.updateMarkdown(sourceUri);
    }, debounceMs);

    this.updateTimeouts.set(sourceUriString, timeout);
  }

  public async openImageHelper(sourceUri: Uri) {
    if (sourceUri.scheme === 'markdown-preview-enhanced') {
      return vscode.window.showWarningMessage(
        vscode.l10n.t('Please focus a markdown file.'),
      );
    } else if (!this.isPreviewOn(sourceUri)) {
      return vscode.window.showWarningMessage(
        vscode.l10n.t('Please open preview first.'),
      );
    } else {
      return await this.postMessageToPreview(sourceUri, {
        command: 'openImageHelper',
      });
    }
  }
}

export function getPreviewUri(uri: vscode.Uri) {
  if (uri.scheme === 'markdown-preview-enhanced') {
    return uri;
  }

  let previewUri: Uri;
  if (getPreviewMode() === PreviewMode.SinglePreview) {
    previewUri = uri.with({
      scheme: 'markdown-preview-enhanced',
      path: 'single-preview.rendered',
    });
  } else {
    previewUri = uri.with({
      scheme: 'markdown-preview-enhanced',
      path: uri.path + '.rendered',
      query: uri.toString(),
    });
  }
  return previewUri;
}
