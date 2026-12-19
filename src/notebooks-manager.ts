import {
  Notebook,
  NotebookConfig,
  PreviewMode,
  PreviewTheme,
  loadConfigsInDirectory,
} from 'crossnote';
import * as vscode from 'vscode';
import {
  MarkdownPreviewEnhancedConfig,
  PreviewColorScheme,
  getMPEConfig,
} from './config';
import { disposeCrossnoteServer } from './crossnote-server';
import { isBackingFileUri } from './diff-preview';
import {
  OWNED_EDITOR_ASSOCIATIONS_KEY,
  computeEditorAssociations,
} from './editor-associations';
import FileWatcher from './file-watcher';
import { additionalLinkSchemes } from './link-schemes';
import { getAllPreviewProviders } from './preview-provider';
import {
  getUserScopeGlobalConfigPath,
  getWorkspaceFolderUri,
  globalConfigPath,
  isVSCodeWebExtension,
  notebookIndexingRefusalReason,
} from './utils';
import { wrapVSCodeFSAsApi } from './vscode-fs';

class NotebooksManager {
  private notebooks: Notebook[] = [];
  public systemColorScheme: 'light' | 'dark' = 'light';
  private fileWatcher: FileWatcher;
  private currentMPEConfig: MarkdownPreviewEnhancedConfig =
    MarkdownPreviewEnhancedConfig.getCurrentConfig();

  private failedNotebookPaths: Set<string> = new Set();

  /**
   * Notebook roots that were already reported to the user as refused
   * for note indexing (see `warnIfNotebookRootRefused`), so the
   * warning shows once per root per session instead of once per
   * `getNotebook` call.
   */
  private refusedRootWarnedPaths: Set<string> = new Set();

  /**
   * The notebooks being opened, by path. One that is asked for while it is
   * being opened is waited for, not opened a second time: whoever notices that
   * trust was taken back and the preview of the workspace ask for the same
   * notebook at the same moment.
   */
  private notebooksBeingOpened: Map<string, Promise<Notebook>> = new Map();

  /**
   * The trust VS Code reported when the notebooks were last brought in line
   * with it (see `syncTrust`).
   */
  private trustAsLastSeen: boolean = vscode.workspace.isTrusted;

  /**
   * The lists of link schemes crossnote refused that were already reported
   * to the user (see `warnOfRefusedLinkSchemes`), so the warning shows once
   * per list per session instead of once per notebook.
   */
  private refusedLinkSchemesWarned: Set<string> = new Set();

  /**
   * How often the notebooks were forgotten (`forgetNotebooks`). An opening
   * that spans it is not kept, as one that spans a change of trust is not:
   * the notebook was made with the link schemes as they were.
   */
  private forgotten: number = 0;

  constructor(private context: vscode.ExtensionContext) {
    this.fileWatcher = new FileWatcher(this.context, this);
  }

  public async getNotebook(uri: vscode.Uri): Promise<Notebook> {
    const workspaceFolderUri = getWorkspaceFolderUri(uri);
    this.warnIfNotebookRootRefused(workspaceFolderUri);
    this.syncTrust();

    // Check if workspaceUri already exists in this.notebooks
    for (let i = 0; i < this.notebooks.length; i++) {
      if (
        this.notebooks[i].notebookPath.toString() ===
        workspaceFolderUri.toString()
      ) {
        this.applyHostFlags(this.notebooks[i]);
        return this.notebooks[i];
      }
    }
    // If not, create a new Notebook instance and push it to this.notebooks
    const notebookPathStr = workspaceFolderUri.toString();
    if (this.failedNotebookPaths.has(notebookPathStr)) {
      throw new Error(
        `Notebook initialization previously failed for: ${notebookPathStr}`,
      );
    }
    let opening = this.notebooksBeingOpened.get(notebookPathStr);
    if (!opening) {
      opening = this.openNotebook(workspaceFolderUri, uri).finally(() => {
        this.notebooksBeingOpened.delete(notebookPathStr);
      });
      this.notebooksBeingOpened.set(notebookPathStr, opening);
    }
    return opening;
  }

  /**
   * Open the notebook of a folder, once. Trust can change while that is being
   * done — VS Code grants it without restarting its extensions — and what
   * crossnote reads then it reads as the workspace is trusted at that moment;
   * what a host hands a notebook while it is trusted stays with it (crossnote).
   * So a notebook whose opening spans a change of trust is not kept: it is
   * opened again, as the workspace is trusted now — and so is one whose
   * opening spans the forgetting of the notebooks (`forgetNotebooks`), as
   * the schemes of its links are then not the ones of the setting.
   */
  private async openNotebook(
    workspaceFolderUri: vscode.Uri,
    uri: vscode.Uri,
  ): Promise<Notebook> {
    const notebookPath = workspaceFolderUri.toString();
    for (;;) {
      const trustedAsOpened = vscode.workspace.isTrusted;
      const forgottenAsOpened = this.forgotten;
      // What was as the opening began is what it is still.
      const asItWas = () =>
        trustedAsOpened === vscode.workspace.isTrusted &&
        forgottenAsOpened === this.forgotten;
      let notebook: Notebook;
      try {
        notebook = await this.initNotebook(
          notebookPath,
          workspaceFolderUri,
          additionalLinkSchemes(
            getMPEConfig<unknown>('additionalLinkSchemes'),
            vscode.env.uriScheme,
          ),
        );
      } catch (error) {
        this.failedNotebookPaths.add(notebookPath);
        throw error;
      }
      if (asItWas()) {
        this.notebooks.push(notebook);
        await this.applyConfig(notebook, uri);
        if (asItWas()) {
          return notebook;
        }
        this.notebooks = this.notebooks.filter((opened) => opened !== notebook);
      }
      // The notebooks and the previews are brought in line with the trust of
      // now, as at any use of a notebook; whoever else is waiting for this
      // opening waits for the next one.
      this.syncTrust();
    }
  }

  /**
   * Make the notebook of a folder, keeping links of the schemes other
   * applications are reached by (`zotero://…`). The list is fixed as the
   * notebook is made: a change of the setting opens the notebooks again
   * (`openNotebooksAgain`).
   *
   * crossnote refuses a name that is not a scheme or is reserved — the whole
   * list, with a `TypeError` — and then no scheme is approved rather than no
   * preview at all, and the user is told.
   */
  private async initNotebook(
    notebookPath: string,
    workspaceFolderUri: vscode.Uri,
    linkSchemes: string[],
  ): Promise<Notebook> {
    const initArgs = {
      notebookPath,
      fs: wrapVSCodeFSAsApi(
        workspaceFolderUri.scheme,
        workspaceFolderUri.authority,
      ),
      // Said before crossnote reads anything: while the user does not
      // vouch for the files of the workspace, none of its `.crossnote`
      // directory is loaded there, and a note imports nothing from
      // outside the workspace.
      trusted: vscode.workspace.isTrusted,
      config: {},
    };
    if (!linkSchemes.length) {
      return Notebook.init(initArgs);
    }
    try {
      return await Notebook.init({
        ...initArgs,
        securityPolicy: { additionalLinkSchemes: linkSchemes },
      });
    } catch (error) {
      if (!(error instanceof TypeError)) {
        throw error;
      }
      this.warnOfRefusedLinkSchemes(linkSchemes, error);
      return Notebook.init(initArgs);
    }
  }

  /**
   * Tell the user, once per list per session, that crossnote refused the
   * link schemes of the setting: the notebook is made with no scheme
   * approved, and a link that is not kept would otherwise be a mystery.
   */
  private warnOfRefusedLinkSchemes(
    linkSchemes: string[],
    error: unknown,
  ): void {
    const list = JSON.stringify(linkSchemes);
    console.warn(
      `[MPE] crossnote refused additionalLinkSchemes ${list}: ${String(error)}`,
    );
    if (this.refusedLinkSchemesWarned.has(list)) {
      return;
    }
    this.refusedLinkSchemesWarned.add(list);
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        'Markdown Preview Enhanced: the setting "markdown-preview-enhanced.additionalLinkSchemes" was refused ({list}), so no additional link scheme is approved. It takes scheme names without the colon, such as "zotero"; "javascript", "file" and the other reserved schemes cannot be approved.',
        { list },
      ),
    );
  }

  /**
   * A notebook root the index refuses to walk — a filesystem root
   * (`/`, a Windows drive root, or dot-path spellings like `/.` — the
   * untitled-document fallback) or the user's home directory (the
   * dirname fallback for a markdown file opened directly from `~`) —
   * would recursively stat/read files far beyond any workspace when the
   * wikilink/backlink/graph index is built (#2376).  crossnote refuses
   * to walk such a root; this surfaces that to the user once per root
   * so the empty backlinks/graph aren't a mystery.
   *
   * Filesystem roots are only warned about when the root is an actual
   * workspace folder, i.e. the user deliberately opened a drive root as
   * their workspace. When no folder is open, `getWorkspaceFolderUri`
   * falls back to the file's own directory — a drive-root parent is
   * just an artifact of where the standalone file lives, and nagging
   * about it on every markdown file activation spams notifications for
   * people who never asked for note indexing (#2413). Indexing is still
   * refused either way; only the notification is skipped.
   *
   * The home directory is different: it is never an artifact of a
   * common file location (a loose markdown file directly in `~` is
   * rare), and the walk it would trigger is exactly the #2376
   * filesystem scan, so the warning fires for it in both cases — once
   * per root per session.
   */
  private warnIfNotebookRootRefused(workspaceFolderUri: vscode.Uri) {
    const reason = notebookIndexingRefusalReason(workspaceFolderUri.fsPath);
    if (!reason) {
      return;
    }
    if (reason === 'filesystem-root') {
      const isRealWorkspaceFolder = (
        vscode.workspace.workspaceFolders ?? []
      ).some(
        (folder) => folder.uri.toString() === workspaceFolderUri.toString(),
      );
      if (!isRealWorkspaceFolder) {
        return;
      }
    }
    const key = workspaceFolderUri.toString();
    if (this.refusedRootWarnedPaths.has(key)) {
      return;
    }
    this.refusedRootWarnedPaths.add(key);
    // Offer the one-click way out; opening a local folder is desktop-only.
    const openFolderItem = isVSCodeWebExtension()
      ? undefined
      : vscode.l10n.t('Open Folder…');
    const message =
      reason === 'filesystem-root'
        ? vscode.l10n.t(
            'Markdown Preview Enhanced: the notebook root "{root}" is a filesystem root, so notes are not indexed (wikilinks, backlinks, tags and the graph view will find nothing). Open a specific folder as your workspace to enable note indexing.',
            { root: workspaceFolderUri.fsPath },
          )
        : vscode.l10n.t(
            'Markdown Preview Enhanced: the notebook root "{root}" is the home directory, so notes are not indexed (wikilinks, backlinks, tags and the graph view will find nothing). Open a specific folder as your workspace to enable note indexing.',
            { root: workspaceFolderUri.fsPath },
          );
    void vscode.window
      .showWarningMessage(message, ...(openFolderItem ? [openFolderItem] : []))
      .then((selected) => {
        if (selected === openFolderItem) {
          void vscode.commands.executeCommand(
            'workbench.action.files.openFolder',
          );
        }
      });
  }

  public async updateNotebookConfig(
    uri: vscode.Uri,
    createWorkspaceConfigDirectoryIfNotExists: boolean = false,
  ) {
    const notebook = await this.getNotebook(uri);
    notebook.updateConfig(
      await this.loadNotebookConfig(
        notebook,
        uri,
        createWorkspaceConfigDirectoryIfNotExists,
      ),
    );
  }

  /**
   * Every notebook is opened again with its next use, and the previews take
   * the one that is current: for a setting that is given to crossnote when a
   * notebook is opened — the schemes of `additionalLinkSchemes`.
   */
  public openNotebooksAgain(): void {
    this.forgetNotebooks();
    getAllPreviewProviders().forEach((provider) =>
      provider.takeTheCurrentNotebook(),
    );
  }

  /** No notebook is kept: each is opened again with its next use. */
  private forgetNotebooks(): void {
    this.forgotten += 1;
    this.notebooks = [];
    getAllPreviewProviders().forEach((provider) =>
      provider.forgetItsNotebook(),
    );
  }

  /** Whether VS Code reports another trust than the notebooks were last told of. */
  public trustChanged(): boolean {
    return vscode.workspace.isTrusted !== this.trustAsLastSeen;
  }

  /**
   * Nothing of the workspace may stay in a notebook that is open once VS
   * Code takes trust back from it: the notebooks are all opened again, as
   * notebooks of a workspace that is not trusted, and a preview — which
   * keeps the notebook it took when it was made — takes the one that is
   * current. Asked at every use of a notebook, whenever the active editor
   * changes, and before a preview renders. Returns whether trust had been
   * taken back. The crossnote server is stopped there too: it was started
   * for a workspace the user vouched for, and serves what is in it. It is
   * stopped by whatever sees the change first — a use of a notebook, a
   * render, a change of the active editor — as only that one can tell that
   * a change there was.
   *
   * Only the grant has an event, and neither change reloads the window
   * (checked in 1.149). VS Code stops and starts the extension hosts when
   * trust is taken back, which runs this extension again from the start:
   * this is for a host that keeps them running.
   *
   * The grant needs nothing here for a notebook that is open: its event loads
   * the configuration of every notebook again (`updateAllNotebooksConfig`).
   * At either change a notebook whose opening failed is tried again, and a
   * preview that has no notebook asks for one: what is read of a workspace
   * depends on whether it is trusted.
   */
  public syncTrust(): boolean {
    if (!this.trustChanged()) {
      return false;
    }
    this.trustAsLastSeen = vscode.workspace.isTrusted;
    const takenBack = !vscode.workspace.isTrusted;
    this.failedNotebookPaths.clear();
    if (takenBack) {
      this.forgetNotebooks();
      disposeCrossnoteServer();
    }
    getAllPreviewProviders().forEach((provider) =>
      provider.takeTheCurrentNotebook(),
    );
    return takenBack;
  }

  /** Tell the host-only flags of crossnote to a notebook and load its configuration. */
  private async applyConfig(notebook: Notebook, uri: vscode.Uri) {
    this.applyHostFlags(notebook);
    notebook.updateConfig(await this.loadNotebookConfig(notebook, uri));
  }

  /**
   * The configuration of a notebook as it is now. The notebook is given, not
   * asked for: while one is being opened, asking would wait for that opening
   * itself.
   */
  private async loadNotebookConfig(
    notebook: Notebook,
    uri: vscode.Uri,
    createWorkspaceConfigDirectoryIfNotExists: boolean = false,
  ): Promise<Partial<MarkdownPreviewEnhancedConfig>> {
    // Global config
    let globalConfig: Partial<NotebookConfig> = {};
    if (!isVSCodeWebExtension()) {
      try {
        // Global config always lives on the same machine where the extension
        // host runs, regardless of whether the workspace is on a remote host
        // (WSL/SSH). notebook.fs keeps a Windows drive path local, but it
        // gives other paths the workspace's scheme and authority (e.g. a
        // POSIX ~/.local/state/crossnote, or a remote/virtual workspace),
        // which would silently drop the user's customizations.
        const localFs = wrapVSCodeFSAsApi('file', '');
        globalConfig = await loadConfigsInDirectory(
          globalConfigPath,
          localFs,
          true,
        );
      } catch (error) {
        console.error(error);
      }
    }

    // Workspace config: the files of a workspace the user does not vouch for
    // are the repository's, not the user's configuration. They are read only
    // once the workspace is trusted. A command that needs their directory
    // still has it created, and nothing of it is read then: its `config.js`
    // would be run — in a sandbox, yet run.
    let workspaceConfig: Partial<NotebookConfig> = {};
    const workspaceConfigPath = vscode.Uri.joinPath(
      getWorkspaceFolderUri(uri),
      './.crossnote',
    );
    if (!vscode.workspace.isTrusted) {
      if (createWorkspaceConfigDirectoryIfNotExists) {
        try {
          await notebook.fs.mkdir(workspaceConfigPath.fsPath);
        } catch (error) {
          console.error(error);
        }
      }
    } else if (
      createWorkspaceConfigDirectoryIfNotExists ||
      (await notebook.fs.exists(workspaceConfigPath.fsPath))
    ) {
      try {
        workspaceConfig = await loadConfigsInDirectory(
          workspaceConfigPath.fsPath,
          notebook.fs,
          createWorkspaceConfigDirectoryIfNotExists,
        );
      } catch (error) {
        console.error(error);
      }
    }

    // VSCode config
    const vscodeMPEConfig = MarkdownPreviewEnhancedConfig.getCurrentConfig();
    this.currentMPEConfig = vscodeMPEConfig;

    // Preview theme
    const previewTheme = this.getPreviewTheme(
      vscodeMPEConfig.previewTheme,
      vscodeMPEConfig.previewColorScheme,
    );

    return {
      ...vscodeMPEConfig,
      ...globalConfig,
      ...workspaceConfig,
      globalCss:
        (globalConfig.globalCss ?? '') + (workspaceConfig.globalCss ?? ''),
      previewTheme,
    };
  }

  /**
   * Apply the host-only flags of crossnote to a notebook — the ones that are
   * NOT part of `NotebookConfig`, so that no configuration file can set them.
   *
   * `trusted` says whether the user vouches for the files of the workspace.
   * While they do not, crossnote loads none of the workspace's `.crossnote`
   * directory and a note imports nothing from outside the workspace. It is
   * said again here at every use because VS Code grants trust to a workspace
   * without restarting its extensions: the notebooks that were opened before
   * stay, and learn of it.
   *
   * `previewScriptsEnabled` decides whether user-provided preview scripts may
   * run in the preview webview. Repository-controlled files
   * (`.crossnote/config.js`, workspace `.vscode/settings.json`) can never set
   * it. It is only ever derived from the application-scope
   * `enablePreviewScripts` user setting — and requires the workspace to be
   * trusted.
   *
   * `trustedScriptRoots` names the directories whose `head.html` scripts
   * crossnote may load, besides the notebook's own. The global config
   * directory is the one that matters — its `head.html` exists to apply to
   * every preview, but the scripts beside it live outside every workspace, so
   * without this they can never load. It is taken from the user-scope
   * `configPath` only, so a repository cannot extend the trust to a directory
   * outside itself, and it is empty whenever preview scripts are off.
   */
  private applyHostFlags(notebook: Notebook) {
    notebook.trusted = vscode.workspace.isTrusted;
    notebook.previewScriptsEnabled =
      notebook.trusted &&
      (getMPEConfig<boolean>('enablePreviewScripts') ?? false);
    notebook.trustedScriptRoots = notebook.previewScriptsEnabled
      ? [getUserScopeGlobalConfigPath()]
      : [];
  }

  public setSystemColorScheme(colorScheme: 'light' | 'dark') {
    if (this.systemColorScheme !== colorScheme) {
      this.systemColorScheme = colorScheme;
      if (
        getMPEConfig<PreviewColorScheme>('previewColorScheme') ===
        PreviewColorScheme.systemColorScheme
      ) {
        this.updateAllNotebooksConfig();
      }
    }
  }

  public async updateWorkbenchEditorAssociationsBasedOnPreviewMode() {
    const workbenchConfig = vscode.workspace.getConfiguration('workbench');
    const previewMode = getMPEConfig<PreviewMode>('previewMode');
    const markdownFileExtensions = getMPEConfig<string[]>(
      'markdownFileExtensions',
    ) ?? ['.md'];
    const current =
      workbenchConfig.get<{ [key: string]: string }>('editorAssociations') ??
      {};
    const { associations, owned, changed } = computeEditorAssociations({
      current,
      previewsOnly: previewMode === PreviewMode.PreviewsOnly,
      markdownFileExtensions,
      owned: this.context.globalState.get<string[]>(
        OWNED_EDITOR_ASSOCIATIONS_KEY,
        [],
      ),
    });

    if (changed) {
      await workbenchConfig.update(
        'editorAssociations',
        associations,
        vscode.ConfigurationTarget.Global,
      );
    }
    await this.context.globalState.update(OWNED_EDITOR_ASSOCIATIONS_KEY, owned);
  }

  public async updateAllNotebooksConfig() {
    const previewProviders = getAllPreviewProviders();
    await this.updateWorkbenchEditorAssociationsBasedOnPreviewMode();
    const newMPEConfig = MarkdownPreviewEnhancedConfig.getCurrentConfig();

    // If previewMode changed, close all previews.
    if (this.currentMPEConfig.previewMode !== newMPEConfig.previewMode) {
      previewProviders.forEach((provider) => {
        provider.closeAllPreviews(this.currentMPEConfig.previewMode);
      });
    }

    // A notebook of a workspace whose trust was taken back is not updated
    // here: it is opened again.
    this.syncTrust();

    // Update all notebooks config
    await Promise.all(
      this.notebooks.map((notebook) =>
        this.applyConfig(notebook, notebook.notebookPath),
      ),
    );

    // Refresh all previews
    previewProviders.forEach((provider) => {
      provider.refreshAllPreviews();
    });

    this.currentMPEConfig = newMPEConfig;
  }

  private getPreviewThemeByLightOrDark(
    theme: PreviewTheme,
    color: 'light' | 'dark',
  ): PreviewTheme {
    switch (theme) {
      case 'atom-dark.css':
      case 'atom-light.css': {
        return color === 'light' ? 'atom-light.css' : 'atom-dark.css';
      }
      case 'github-dark.css':
      case 'github-light.css': {
        return color === 'light' ? 'github-light.css' : 'github-dark.css';
      }
      case 'one-light.css':
      case 'one-dark.css': {
        return color === 'light' ? 'one-light.css' : 'one-dark.css';
      }
      case 'solarized-light.css':
      case 'solarized-dark.css': {
        return color === 'light' ? 'solarized-light.css' : 'solarized-dark.css';
      }
      default: {
        return theme;
      }
    }
  }

  public getEditorColorScheme(): 'light' | 'dark' {
    if (
      [
        vscode.ColorThemeKind.Light,
        vscode.ColorThemeKind.HighContrastLight,
      ].find((themeKind) => {
        return vscode.window.activeColorTheme.kind === themeKind;
      })
    ) {
      return 'light';
    } else {
      return 'dark';
    }
  }

  private getPreviewTheme(
    theme: PreviewTheme,
    colorScheme: PreviewColorScheme,
  ): PreviewTheme {
    if (colorScheme === PreviewColorScheme.editorColorScheme) {
      return this.getPreviewThemeByLightOrDark(
        theme,
        this.getEditorColorScheme(),
      );
    } else if (colorScheme === PreviewColorScheme.systemColorScheme) {
      return this.getPreviewThemeByLightOrDark(theme, this.systemColorScheme);
    } else {
      return theme;
    }
  }

  public async refreshNoteRelations(_noteFilePath: string) {}

  /**
   * Build the note index for `notebook` (backlinks, tags, wikilink
   * completion, graph) unless its root is one the index must refuse —
   * a filesystem root or the home directory (#2376). Returns whether
   * indexing proceeded, so callers can skip dependent work (starting
   * the file watcher) without changing their return shape.
   *
   * crossnote refuses such roots engine-side (0.9.40+); skipping here
   * too means the refusal also holds on the currently-pinned crossnote.
   */
  private async loadNoteIndexIfAllowed(
    notebook: Notebook,
    uri: vscode.Uri,
    forceRefreshingNotes: boolean = false,
  ): Promise<boolean> {
    if (!isBackingFileUri(uri) && !vscode.workspace.workspaceFolders?.length) {
      return false;
    }
    // Same resolution that created the notebook inside getNotebook.
    if (notebookIndexingRefusalReason(getWorkspaceFolderUri(uri).fsPath)) {
      return false;
    }
    if (forceRefreshingNotes) {
      // User clicked "refresh backlinks": walk the workspace and
      // re-tokenize only files whose on-disk mtime has advanced past
      // the recorded value (or that we've never seen).  Same end
      // state as `refreshNotes` on a cold cache, dramatically cheaper
      // on a warm one because the file watcher has been keeping the
      // indices in sync.
      await notebook.refreshNotesIncremental({
        dir: '.',
        includeSubdirectories: true,
      });
    } else {
      await notebook.refreshNotesIfNotLoaded({
        dir: '.',
        includeSubdirectories: true,
      });
    }
    this.fileWatcher.startFileWatcher();
    return true;
  }

  public async getNoteBacklinks(
    noteUri: vscode.Uri,
    forceRefreshingNotes: boolean = false,
  ) {
    const notebook = await this.getNotebook(noteUri);
    await this.loadNoteIndexIfAllowed(notebook, noteUri, forceRefreshingNotes);
    const backlinks = await notebook.getNoteBacklinks(noteUri.fsPath);
    return backlinks.map((backlink) => {
      return {
        note: backlink.note,
        references: backlink.references,
        referenceHtmls: backlink.referenceHtmls,
      };
    });
  }

  /**
   * Resolve the notebook for a context URI (active editor / preview),
   * make sure its notes are loaded, and return notes that mention the
   * given `#tag`.  Backed by crossnote's TagReferenceMap so the
   * lookup is O(notes-using-tag), not a full workspace scan.
   */
  public async getNotesReferringToTag(contextUri: vscode.Uri, tag: string) {
    const notebook = await this.getNotebook(contextUri);
    await this.loadNoteIndexIfAllowed(notebook, contextUri);
    return notebook.getNotesReferringToTag(tag);
  }

  /**
   * Every `#tag` mentioned anywhere in the notebook (case-folded).
   * Used by the editor-side autocomplete so users can pick an
   * existing tag instead of re-typing it.
   */
  public async getAllTags(contextUri: vscode.Uri): Promise<string[]> {
    const notebook = await this.getNotebook(contextUri);
    await this.loadNoteIndexIfAllowed(notebook, contextUri);
    return notebook.getAllTags();
  }

  /**
   * Every Markdown file in the notebook, returned as `{ uri, relativePath }`.
   * Sourced from the notebook's already-loaded `notes` map (which the
   * file watcher keeps current), so we avoid the per-keystroke
   * `vscode.workspace.findFiles('**\/*.md', …)` workspace scan that
   * note-name autocomplete used to do.
   *
   * Cold call: pays for `refreshNotesIfNotLoaded` (workspace scan +
   * full markdown-it parse for each note) on first hit, but only
   * once.  Warm calls are O(notes) iteration over an in-memory map.
   */
  public async getMarkdownFiles(
    contextUri: vscode.Uri,
  ): Promise<Array<{ uri: vscode.Uri; relativePath: string }>> {
    const notebook = await this.getNotebook(contextUri);
    await this.loadNoteIndexIfAllowed(notebook, contextUri);
    const root = vscode.Uri.parse(notebook.notebookPath.toString());
    return Object.keys(notebook.notes).map((relativePath) => ({
      uri: vscode.Uri.joinPath(root, relativePath),
      relativePath,
    }));
  }
}

export default NotebooksManager;
