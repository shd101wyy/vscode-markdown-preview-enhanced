import * as vscode from 'vscode';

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
