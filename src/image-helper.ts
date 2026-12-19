import { utility } from 'crossnote';
import * as path from 'path';
import * as vscode from 'vscode';
import { getMPEConfig } from './config';
import { getWorkspaceFolderUri, isMarkdownFile, isSameUri } from './utils';

/**
 * Strip the file extension for image alt text while keeping dotfiles and
 * extensionless names intact (`lastIndexOf('.') === -1` must not slice `-1`).
 */
export function stripImageExtension(fileName: string): string {
  const lastDotOffset = fileName.lastIndexOf('.');
  return lastDotOffset > 0 ? fileName.slice(0, lastDotOffset) : fileName;
}

/** An image the preview hands over: its name and its bytes. */
export interface ImageFile {
  name: string;
  data: ArrayBuffer;
}

/** Whether a file is there; `FileNotFound` of the file system of VS Code says it is not. */
async function fileExists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch (error) {
    if ((error as vscode.FileSystemError).code === 'FileNotFound') {
      return false;
    }
    throw error;
  }
}

// One paste at a time. The preview hands the files of one drop over as so
// many messages, whose commands run at the same time, and VS Code refuses an
// edit that was made against a version of the document that another edit has
// left behind: the second link would be lost. A paste that fails does not
// hold back the one after it.
let pasting: Promise<unknown> = Promise.resolve();

export function pasteImageFile(
  sourceUri: string,
  image: ImageFile,
): Promise<void> {
  const paste = pasting.then(() => writeImage(sourceUri, image));
  pasting = paste.catch(() => undefined);
  return paste;
}

/**
 * Write an image the preview hands over into the folder `imageFolderPath`
 * names, then insert its markdown link into the note.
 *
 * The file goes through the file system of VS Code, by URIs, so that it is
 * written where the note is: on the desktop, in VS Code for the Web, and in a
 * window on another machine. The preview sends the bytes — a webview is given
 * no path for a file of its page.
 */
async function writeImage(sourceUri: string, image: ImageFile): Promise<void> {
  const uri = vscode.Uri.parse(sourceUri);

  const imageFolderPath =
    vscode.workspace
      .getConfiguration('markdown-preview-enhanced')
      .get<string>('imageFolderPath') ?? '';
  // The file's own name: a separator in what came names no file of the
  // folder of the images (a backslash is one where Windows names a file).
  let imageFileName = path.posix.basename(image.name.replace(/\\/g, '/'));
  const folder = getWorkspaceFolderUri(uri);
  if (!folder) {
    await vscode.window.showErrorMessage(
      vscode.l10n.t('Cannot find workspace'),
    );
    return;
  }

  // The folder of the images: `/assets` is in the folder of the workspace,
  // an absolute path of the platform (`D:\assets` on Windows) is where it
  // says, and a relative one is next to the note.
  const noteDirectory = uri.with({ path: path.posix.dirname(uri.path) });
  const assetDirectory =
    imageFolderPath[0] === '/'
      ? vscode.Uri.joinPath(folder, imageFolderPath.slice(1))
      : path.isAbsolute(imageFolderPath)
        ? vscode.Uri.file(imageFolderPath)
        : vscode.Uri.joinPath(noteDirectory, imageFolderPath);

  const editors = vscode.window.visibleTextEditors.filter(
    (editor) =>
      isMarkdownFile(editor.document) && isSameUri(editor.document.uri, uri),
  );
  for (const editor of editors) {
    try {
      await vscode.workspace.fs.createDirectory(assetDirectory);
      const description = stripImageExtension(imageFileName);
      let copyTarget = vscode.Uri.joinPath(assetDirectory, imageFileName);
      if (await fileExists(copyTarget)) {
        // A file of that name is there: the image gets a name of its own.
        const lastDotOffset = imageFileName.lastIndexOf('.');
        const uid = '_' + Math.random().toString(36).substr(2, 9);
        imageFileName =
          lastDotOffset > 0
            ? imageFileName.slice(0, lastDotOffset) +
              uid +
              imageFileName.slice(lastDotOffset)
            : imageFileName + uid;
        copyTarget = vscode.Uri.joinPath(assetDirectory, imageFileName);
      }
      await vscode.workspace.fs.writeFile(
        copyTarget,
        new Uint8Array(image.data),
      );

      vscode.window.showInformationMessage(
        vscode.l10n.t('Image {name} has been copied to folder {folder}', {
          name: imageFileName,
          folder: assetDirectory.fsPath,
        }),
      );

      let url = `${imageFolderPath}/${imageFileName}`;
      if (url.indexOf(' ') >= 0) {
        url = url.replace(/ /g, '%20');
      }

      await editor.edit((textEditorEdit) => {
        textEditorEdit.insert(
          editor.selection.active,
          `![${description}](${url})`,
        );
      });
    } catch (error) {
      // A write that fails is told of, and no link to an image that was
      // never written is inserted.
      await vscode.window.showErrorMessage(String(error));
      return;
    }
  }
}

function replaceHint(
  editor: vscode.TextEditor,
  line: number,
  hint: string,
  withStr: string,
): boolean {
  const textLine = editor.document.lineAt(line);
  if (textLine.text.indexOf(hint) >= 0) {
    editor.edit((textEdit) => {
      textEdit.replace(
        new vscode.Range(
          new vscode.Position(line, 0),
          new vscode.Position(line, textLine.text.length),
        ),
        textLine.text.replace(hint, withStr),
      );
    });
    return true;
  }
  return false;
}

function setUploadedImageURL(
  imageFileName: string,
  url: string,
  editor: vscode.TextEditor,
  hint: string,
  curPos: vscode.Position,
) {
  const description = stripImageExtension(imageFileName);

  const withStr = `![${description}](${url})`;

  if (!replaceHint(editor, curPos.line, hint, withStr)) {
    let i = curPos.line - 20;
    while (i <= curPos.line + 20) {
      if (replaceHint(editor, i, hint, withStr)) {
        break;
      }
      i++;
    }
  }
}

/**
 * Upload image at imageFilePath to config.imageUploader.
 * Then insert markdown image url to markdown file.
 * @param uri
 * @param imageFilePath
 */
export function uploadImageFile(
  sourceUri: any,
  imageFilePath: string,
  imageUploader: string,
) {
  // console.log('uploadImageFile', sourceUri, imageFilePath, imageUploader)
  if (typeof sourceUri === 'string') {
    sourceUri = vscode.Uri.parse(sourceUri);
  }
  const imageFileName = path.basename(imageFilePath);

  vscode.window.visibleTextEditors
    .filter(
      (editor) =>
        isMarkdownFile(editor.document) &&
        isSameUri(editor.document.uri, sourceUri),
    )
    .forEach((editor) => {
      const uid = Math.random().toString(36).substr(2, 9);
      const hint = `![Uploading ${imageFileName}… (${uid})]()`;
      const curPos = editor.selection.active;

      editor.edit((textEditorEdit) => {
        textEditorEdit.insert(curPos, hint);
      });

      // eslint-disable-next-line @typescript-eslint/naming-convention
      const AccessKey = getMPEConfig<string>('qiniuAccessKey') || '';
      // eslint-disable-next-line @typescript-eslint/naming-convention
      const SecretKey = getMPEConfig<string>('qiniuSecretKey') || '';
      // eslint-disable-next-line @typescript-eslint/naming-convention
      const Bucket = getMPEConfig<string>('qiniuBucket') || '';
      // eslint-disable-next-line @typescript-eslint/naming-convention
      const Domain = getMPEConfig<string>('qiniuDomain') || '';

      utility
        .uploadImage(imageFilePath, {
          method: imageUploader,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          qiniu: { AccessKey, SecretKey, Bucket, Domain },
        })
        .then((url) => {
          setUploadedImageURL(imageFileName, url, editor, hint, curPos);
        })
        .catch((error) => {
          vscode.window.showErrorMessage(error.toString());
        });
    });
}
