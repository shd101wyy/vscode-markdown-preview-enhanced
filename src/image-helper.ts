import { utility } from 'crossnote';
import * as fs from 'fs';
import * as path from 'path';
import { pipeline } from 'stream';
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

/**
 * Copy ans paste image at imageFilePath to config.imageForlderPath.
 * Then insert markdown image url to markdown file.
 * @param uri
 * @param imageFilePath
 */
export function pasteImageFile(sourceUri: string, imageFilePath: string) {
  const uri = vscode.Uri.parse(sourceUri);

  const imageFolderPath =
    vscode.workspace
      .getConfiguration('markdown-preview-enhanced')
      .get<string>('imageFolderPath') ?? '';
  let imageFileName = path.basename(imageFilePath);
  const projectDirectoryPath = getWorkspaceFolderUri(uri).fsPath;
  if (!projectDirectoryPath) {
    return vscode.window.showErrorMessage(
      vscode.l10n.t('Cannot find workspace'),
    );
  }

  let assetDirectoryPath: string;
  let description: string;
  if (imageFolderPath[0] === '/') {
    assetDirectoryPath = path.resolve(
      projectDirectoryPath,
      '.' + imageFolderPath,
    );
  } else {
    assetDirectoryPath = path.resolve(
      path.dirname(uri.fsPath),
      imageFolderPath,
    );
  }

  const destPath = path.resolve(
    assetDirectoryPath,
    path.basename(imageFilePath),
  );

  vscode.window.visibleTextEditors
    .filter(
      (editor) =>
        isMarkdownFile(editor.document) && isSameUri(editor.document.uri, uri),
    )
    .forEach((editor) => {
      fs.mkdir(assetDirectoryPath, { recursive: true }, (mkdirError) => {
        if (mkdirError) {
          return vscode.window.showErrorMessage(mkdirError.toString());
        }
        fs.stat(destPath, (err, _stat) => {
          let copyTarget: string;
          if (err === null) {
            // file existed
            const lastDotOffset = imageFileName.lastIndexOf('.');
            const uid = '_' + Math.random().toString(36).substr(2, 9);

            description = stripImageExtension(imageFileName);
            imageFileName =
              lastDotOffset > 0
                ? imageFileName.slice(0, lastDotOffset) +
                  uid +
                  imageFileName.slice(lastDotOffset)
                : imageFileName + uid;

            copyTarget = path.resolve(assetDirectoryPath, imageFileName);
          } else if (err.code === 'ENOENT') {
            // file doesn't exist
            copyTarget = destPath;
            description = stripImageExtension(imageFileName);
          } else {
            return vscode.window.showErrorMessage(err.toString());
          }

          // A bare .pipe() leaves a read/write stream error unhandled, which
          // throws in the extension host and still inserts a link to an image
          // that was never copied. pipeline() reports it to the callback.
          pipeline(
            fs.createReadStream(imageFilePath),
            fs.createWriteStream(copyTarget),
            (copyError) => {
              if (copyError) {
                return vscode.window.showErrorMessage(copyError.toString());
              }

              vscode.window.showInformationMessage(
                vscode.l10n.t(
                  'Image {name} has been copied to folder {folder}',
                  {
                    name: imageFileName,
                    folder: assetDirectoryPath,
                  },
                ),
              );

              let url = `${imageFolderPath}/${imageFileName}`;
              if (url.indexOf(' ') >= 0) {
                url = url.replace(/ /g, '%20');
              }

              editor.edit((textEditorEdit) => {
                textEditorEdit.insert(
                  editor.selection.active,
                  `![${description}](${url})`,
                );
              });
            },
          );
        });
      });
    });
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
