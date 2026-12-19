import * as path from 'path';
import * as vscode from 'vscode';
import { getMPEConfig } from './config';
import { isMarkdownFile } from './utils';

/** Whether a diff is shown while `enableDiffPreview` is on, never the pair kept while it is off. */
export function shownDiffPair(
  diffSource: DiffPair | undefined,
): DiffPair | undefined {
  return diffSource && diffPreviewIsOn() ? diffSource : undefined;
}

export type DiffSide = 'original' | 'modified';

export interface DiffPair {
  readonly originalUri: vscode.Uri;
  readonly modifiedUri: vscode.Uri;
  /**
   * The workspace- or filesystem-backed side of the diff (preferring
   * `modifiedUri`, falling back to `originalUri`), used to resolve the
   * notebook, relative resources, CSP base URI, and preview tab title.
   */
  readonly anchorUri: vscode.Uri;
  /** Original VS Code diff tab label, preserved when reopening the diff editor. */
  readonly title?: string;
}

/** Whether the diff preview is on: a surface keeps its pair while it is off, and shows the note. */
export function diffPreviewIsOn(): boolean {
  return Boolean(getMPEConfig<boolean>('enableDiffPreview'));
}

/** Two pairs with the same key are the same diff (`isSameDiffPair`). */
export function diffPairKey(diffSource: DiffPair): string {
  return `${diffSource.originalUri.toString()}\0${diffSource.modifiedUri.toString()}`;
}

/**
 * Open a preview's source in VS Code — reopening the diff editor (`vscode.diff`)
 * when the preview is showing a diff pair, or the normal text document otherwise.
 */
export async function openPreviewSourceInEditor(
  sourceUri: vscode.Uri,
  viewColumn: vscode.ViewColumn = vscode.ViewColumn.Active,
  diffSource?: DiffPair,
): Promise<void> {
  if (diffSource) {
    await vscode.commands.executeCommand(
      'vscode.diff',
      diffSource.originalUri,
      diffSource.modifiedUri,
      diffSource.title,
      {
        preview: false,
        viewColumn,
      },
    );
    return;
  }
  const document = await vscode.workspace.openTextDocument(sourceUri);
  await vscode.window.showTextDocument(document, {
    preview: false,
    viewColumn,
  });
}

/**
 * Compare two document URIs while preserving `query` (which encodes Git
 * revisions or snapshot IDs) and ignoring `#fragment`.
 */
export function isSameDiffDocumentUri(a: vscode.Uri, b: vscode.Uri): boolean {
  return (
    a.with({ fragment: '' }).toString() === b.with({ fragment: '' }).toString()
  );
}

/**
 * Compare two optional diff pairs (preserving `query`, ignoring `#fragment`).
 */
export function isSameDiffPair(
  a: DiffPair | undefined,
  b: DiffPair | undefined,
): boolean {
  if (!a || !b) {
    return a === b;
  }
  return (
    isSameDiffDocumentUri(a.originalUri, b.originalUri) &&
    isSameDiffDocumentUri(a.modifiedUri, b.modifiedUri)
  );
}

/**
 * Return which side of `pair` matches `uri`, or `undefined` when neither does.
 */
export function getDiffPairSide(
  pair: DiffPair,
  uri: vscode.Uri,
): DiffSide | undefined {
  if (isSameDiffDocumentUri(pair.modifiedUri, uri)) {
    return 'modified';
  }
  if (isSameDiffDocumentUri(pair.originalUri, uri)) {
    return 'original';
  }
  return undefined;
}

/**
 * Whether `uri` belongs to a real workspace or filesystem provider rather than
 * a virtual diff/content-provider scheme (`git:`, `jetski-diff:`, `untitled:`,
 * etc.).
 */
export function isBackingFileUri(uri: vscode.Uri): boolean {
  if (vscode.workspace.getWorkspaceFolder(uri)) {
    return true;
  }
  return (
    uri.scheme === 'file' ||
    uri.scheme === 'vscode-remote' ||
    uri.scheme === 'vscode-vfs'
  );
}

/**
 * Whether a file that is a side of a diff may be opened to be read. A file
 * on the disk outside every folder of the workspace is not opened while the
 * workspace is not trusted — a notebook that is not trusted reads no file
 * from outside it — and what a content provider gives is read, as the diff
 * editor reads it.
 */
export function mayOpenDiffSide(uri: vscode.Uri): boolean {
  return (
    !isBackingFileUri(uri) ||
    vscode.workspace.isTrusted ||
    vscode.workspace.getWorkspaceFolder(uri) !== undefined
  );
}

/**
 * The document of the anchor of a diff — the source of a preview of it — or
 * undefined where there is none to show. A document that is open (`open`, the
 * document of the editor the preview is opened from, or any other) is taken as
 * it is; one that is not is opened only where the file may be read
 * (`mayOpenDiffSide`), and a file that is not there is no error: the caller
 * shows the editor's own document as a note.
 */
export async function anchorDocumentOf(
  diffSource: DiffPair,
  open?: vscode.TextDocument,
): Promise<vscode.TextDocument | undefined> {
  if (open && isSameDiffDocumentUri(open.uri, diffSource.anchorUri)) {
    return open;
  }
  const alreadyOpen = (vscode.workspace.textDocuments ?? []).find((document) =>
    isSameDiffDocumentUri(document.uri, diffSource.anchorUri),
  );
  if (alreadyOpen) {
    return alreadyOpen;
  }
  if (!mayOpenDiffSide(diffSource.anchorUri)) {
    return undefined;
  }
  try {
    return await vscode.workspace.openTextDocument(diffSource.anchorUri);
  } catch {
    return undefined;
  }
}

/**
 * Choose the anchor URI for a diff pair, preferring the workspace- or
 * filesystem-backed side (`modifiedUri` before `originalUri`) and falling back
 * to whichever virtual side carries a non-empty path.
 */
export function resolveDiffAnchorUri(
  originalUri: vscode.Uri,
  modifiedUri: vscode.Uri,
): vscode.Uri {
  if (isBackingFileUri(modifiedUri)) {
    return modifiedUri;
  }
  if (isBackingFileUri(originalUri)) {
    return originalUri;
  }
  if (modifiedUri.path.length > 0 && modifiedUri.path !== '/') {
    return modifiedUri;
  }
  return originalUri;
}

function isMarkdownDiffUri(
  uri: vscode.Uri,
  openDocuments: readonly vscode.TextDocument[],
): boolean {
  const openDocument = openDocuments.find((doc) =>
    isSameDiffDocumentUri(doc.uri, uri),
  );
  if (openDocument) {
    return isMarkdownFile(openDocument);
  }
  const markdownFileExtensions = getMPEConfig<string[]>(
    'markdownFileExtensions',
  ) ?? ['.md'];
  const ext = path.extname(uri.path).toLowerCase();
  return markdownFileExtensions.includes(ext);
}

/**
 * Resolve the active VS Code diff tab (`TabInputTextDiff`) into a Markdown
 * `{ originalUri, modifiedUri, anchorUri }` pair, or `undefined` when the
 * active tab is not a Markdown diff (or does not match `targetUri`).
 */
export function resolveActiveDiffPair(
  targetUri?: vscode.Uri,
): DiffPair | undefined {
  const activeTab = vscode.window.tabGroups?.activeTabGroup?.activeTab;
  if (!activeTab || !(activeTab.input instanceof vscode.TabInputTextDiff)) {
    return undefined;
  }

  const { original: originalUri, modified: modifiedUri } = activeTab.input;
  if (
    originalUri.scheme === 'markdown-preview-enhanced' ||
    modifiedUri.scheme === 'markdown-preview-enhanced'
  ) {
    return undefined;
  }

  const pair: DiffPair = {
    originalUri,
    modifiedUri,
    anchorUri: resolveDiffAnchorUri(originalUri, modifiedUri),
    ...(activeTab.label ? { title: activeTab.label } : {}),
  };
  if (targetUri && !getDiffPairSide(pair, targetUri)) {
    return undefined;
  }

  const activeEditor = vscode.window.activeTextEditor;
  const textDocuments = vscode.workspace.textDocuments ?? [];
  const openDocuments = activeEditor
    ? [activeEditor.document, ...textDocuments]
    : textDocuments;

  if (
    !isMarkdownDiffUri(originalUri, openDocuments) &&
    !isMarkdownDiffUri(modifiedUri, openDocuments)
  ) {
    return undefined;
  }

  return pair;
}
