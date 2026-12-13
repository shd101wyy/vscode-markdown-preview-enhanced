import { FileSystemApi, FileSystemStats } from 'crossnote';
import * as vscode from 'vscode';

function getUri(
  filePath: string,
  scheme: string,
  authority: string,
): vscode.Uri {
  // vscode.Uri.file() correctly decomposes filesystem paths including
  // UNC paths (\\server\share\...) into proper URI authority + path.
  // We use its path decomposition and overlay our scheme and authority.
  const uri = vscode.Uri.file(filePath);
  // A Windows drive path (`C:\...`) is always on the local machine, so it
  // must not take the workspace's authority: in a workspace opened over UNC
  // (`\\wsl.localhost\...`) the extension's own styles, read for an HTML
  // export, would become `file://wsl.localhost/c:/...`, fail to load, and the
  // export would ship without its theme. Other paths keep taking the
  // workspace's authority as before; in particular a UNC path that names
  // another server is not sent to that server.
  if (scheme === 'file' && /^\/[a-zA-Z]:/.test(uri.path)) {
    return vscode.Uri.from({ scheme, authority: '', path: uri.path });
  }
  return vscode.Uri.from({ scheme, authority, path: uri.path });
}

export function wrapVSCodeFSAsApi(
  scheme: string,
  authority: string = '',
): FileSystemApi {
  return {
    exists: async (path: string): Promise<boolean> => {
      const uri = getUri(path, scheme, authority);
      // Check if the uri exists
      try {
        await vscode.workspace.fs.stat(uri);
        return true;
      } catch {
        return false;
      }
    },
    readFile: async (
      path: string,
      encoding?: BufferEncoding,
    ): Promise<string> => {
      const uri = getUri(path, scheme, authority);
      const data = await vscode.workspace.fs.readFile(uri);
      return Buffer.from(data).toString(encoding);
    },
    writeFile: async (
      path: string,
      data: string,
      encoding?: string,
    ): Promise<void> => {
      const uri = getUri(path, scheme, authority);
      await vscode.workspace.fs.writeFile(
        uri,
        Buffer.from(data, encoding as BufferEncoding),
      );
    },
    mkdir: async (path: string): Promise<void> => {
      await vscode.workspace.fs.createDirectory(
        getUri(path, scheme, authority),
      );
    },
    readdir: async (path: string): Promise<string[]> => {
      const uri = getUri(path, scheme, authority);
      const files = await vscode.workspace.fs.readDirectory(uri);
      return files.map((file) => file[0]);
    },
    stat: async (path: string): Promise<FileSystemStats> => {
      const uri = getUri(path, scheme, authority);
      const stat = await vscode.workspace.fs.stat(uri);
      // FileType bits are OR-ed together (a symlink to a directory is
      // `Directory | SymbolicLink`), so test bits — not equality.
      const hasType = (...types: vscode.FileType[]) =>
        types.some((type) => (stat.type & type) !== 0);
      return {
        isDirectory: () => hasType(vscode.FileType.Directory),
        isFile: () => hasType(vscode.FileType.File),
        isSymbolicLink: () => hasType(vscode.FileType.SymbolicLink),
        size: stat.size,
        mtimeMs: stat.mtime,
        ctimeMs: stat.ctime,
      };
    },
    unlink: async (path: string): Promise<void> => {
      await vscode.workspace.fs.delete(getUri(path, scheme, authority), {
        recursive: true,
      });
    },
  };
}
