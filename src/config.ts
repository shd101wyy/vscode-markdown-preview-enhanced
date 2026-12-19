import {
  CodeBlockTheme,
  ExportColorScheme,
  FrontMatterRenderingOption,
  ImageUploader,
  KatexOptions,
  MarkdownParser,
  MathRenderingOption,
  MermaidConfig,
  MermaidTheme,
  NotebookConfig,
  ParserConfig,
  PreviewMode,
  PreviewTheme,
  RevealJsTheme,
  WikiLinkResolution,
  WikiLinkTargetFileNameChangeCase,
  getDefaultNotebookConfig,
} from 'crossnote';
import * as vscode from 'vscode';
import { isVSCodeWebExtension } from './utils';

export enum PreviewColorScheme {
  selectedPreviewTheme = 'selectedPreviewTheme',
  systemColorScheme = 'systemColorScheme',
  editorColorScheme = 'editorColorScheme',
}

type VSCodeMPEConfigKey =
  | 'additionalLinkSchemes'
  | 'automaticallyShowPreviewInSidePanel'
  | 'automaticallyShowPreviewOfMarkdownBeingEdited'
  | 'configPath'
  | 'enableDiffPreview'
  | 'enableImageLightbox'
  | 'enableMermaidZoom'
  | 'enablePreviewContextMenu'
  | 'enablePreviewScripts'
  | 'exportColorScheme'
  | 'imageUploader'
  | 'hideDefaultVSCodeMarkdownPreviewButtons'
  | 'liveUpdate'
  | 'liveUpdateDebounceMs'
  | 'previewColorScheme'
  | 'previewMode'
  | 'showPreviewTabTitlePrefix'
  | 'qiniuAccessKey'
  | 'qiniuBucket'
  | 'qiniuDomain'
  | 'qiniuSecretKey'
  | 'scrollSync'
  | 'clickPreviewToRevealSource'
  | 'highlightEditorSelectionInPreview'
  | 'disableAutoPreviewForUriSchemes'
  | 'disableAutoPreviewForFilePatterns'
  | 'd2Path'
  | 'd2Layout'
  | 'd2Theme'
  | 'd2Sketch'
  | 'aiTranslationProvider'
  | 'aiTranslationModel'
  | 'aiTranslationAutoUpdate';

type ConfigKey = keyof NotebookConfig | VSCodeMPEConfigKey;

export class MarkdownPreviewEnhancedConfig implements NotebookConfig {
  public static getCurrentConfig() {
    return new MarkdownPreviewEnhancedConfig();
  }

  /**
   * A checkbox anywhere in a line is the parser's to make (crossnote#717).
   * It is on for the preview of the extension, as the scan before it always
   * was. A configuration file of the user's — the global one, or the
   * `.crossnote` of a workspace they trust — is merged over this
   * (`loadNotebookConfig`), and may turn it off.
   */
  public readonly enableTaskCheckboxSyntax: boolean = true;

  public readonly markdownFileExtensions: string[];
  public readonly configPath: string;
  public readonly markdownParser: MarkdownParser;
  public readonly breakOnSingleNewLine: boolean;
  public readonly enableTypographer: boolean;
  public readonly enableWikiLinkSyntax: boolean;
  public readonly enableLinkify: boolean;
  public readonly useGitHubStylePipedLink: boolean;
  public readonly enableEmojiSyntax: boolean;
  public readonly enableExtendedTableSyntax: boolean;
  public readonly enableCriticMarkupSyntax: boolean;
  public readonly enableTagSyntax: boolean;
  public readonly maxNoteFileSize: number;
  public readonly frontMatterRenderingOption: FrontMatterRenderingOption;
  public readonly mathRenderingOption: MathRenderingOption;
  public readonly mathInlineDelimiters: string[][];
  public readonly mathBlockDelimiters: string[][];
  public readonly mathRenderingOnlineService: string;
  public readonly mathjaxScriptSrc: string;
  public readonly codeBlockTheme: CodeBlockTheme;
  public readonly mermaidTheme: MermaidTheme;
  public readonly previewTheme: PreviewTheme;
  public readonly exportColorScheme: ExportColorScheme;
  public readonly revealjsTheme: RevealJsTheme;
  public readonly protocolsWhiteList: string;
  public readonly imageFolderPath: string;
  public readonly printBackground: boolean;
  public readonly chromePath: string;
  public readonly imageMagickPath: string;
  public readonly pandocPath: string;
  public readonly markdownYoBinaryPath: string;
  public readonly pandocMarkdownFlavor: string;
  public readonly pandocArguments: string[];
  public readonly latexEngine: string;
  public readonly enableScriptExecution: boolean;
  /**
   * Whether user-provided preview scripts may run in the preview webview.
   * Application-scope setting: repository-provided `.vscode/settings.json`
   * cannot enable it. Unlike the other fields above, this one is never
   * merged into crossnote's `NotebookConfig` (which repository-controlled
   * `.crossnote/config.js` files contribute to) — it is applied to the
   * `Notebook` object itself by `NotebooksManager.applyHostFlags()`.
   */
  public readonly enablePreviewScripts: boolean;
  public readonly enableHTML5Embed: boolean;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public readonly HTML5EmbedUseImageSyntax: boolean;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public readonly HTML5EmbedUseLinkSyntax: boolean;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public readonly HTML5EmbedIsAllowedHttp: boolean;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public readonly HTML5EmbedAudioAttributes: string;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public readonly HTML5EmbedVideoAttributes: string;
  public readonly puppeteerWaitForTimeout: number;
  public readonly puppeteerArgs: string[];
  public readonly plantumlServer: string;
  public readonly plantumlJarPath: string;
  public readonly jsdelivrCdnHost: string;
  public readonly krokiServer: string;
  public readonly webSequenceDiagramsServer: string;
  public readonly webSequenceDiagramsApiKey: string;
  public readonly alwaysShowBacklinksInPreview: boolean;
  public readonly enablePreviewZenMode: boolean;
  public readonly useVSCodeThemeForContextMenu: boolean;
  /**
   * Whether to show the custom context menu in the preview. Part of
   * crossnote's `NotebookConfig` (read by the webview); against
   * crossnote versions that predate the field the value is ignored.
   */
  public readonly enablePreviewContextMenu: boolean;
  /**
   * Whether the context menu of the preview fades in and out. Part of
   * crossnote's `NotebookConfig` (read by the webview).
   */
  public readonly enablePreviewContextMenuAnimation: boolean;
  /**
   * Whether clicking a Mermaid diagram opens it in a zoomable overlay, in the
   * preview and in HTML exports. crossnote loads the script for both.
   */
  public readonly enableMermaidZoom: boolean;
  public readonly wikiLinkTargetFileExtension: string;
  public readonly wikiLinkTargetFileNameChangeCase: WikiLinkTargetFileNameChangeCase;
  public readonly wikiLinkResolution: WikiLinkResolution;
  // D2 diagram settings
  public readonly d2Path: string;
  public readonly d2Layout: string;
  public readonly d2Theme: number;
  public readonly d2Sketch: boolean;
  /**
   * Whether `Ctrl`/`Cmd` + mouse wheel zooms the preview in and out. Part of
   * crossnote's `NotebookConfig` (read by the webview).
   */
  public readonly mouseWheelZoom: boolean;
  // Don't set values for these properties in constructor:
  public readonly includeInHeader!: string;
  public readonly globalCss!: string;
  public readonly mermaidConfig!: MermaidConfig;
  public readonly mathjaxConfig: any;
  public readonly katexConfig!: KatexOptions;
  public readonly parserConfig!: ParserConfig;
  public readonly isVSCode: boolean = true;

  // preview config
  public readonly automaticallyShowPreviewInSidePanel: boolean;
  public readonly automaticallyShowPreviewOfMarkdownBeingEdited: boolean;
  public readonly hideDefaultVSCodeMarkdownPreviewButtons: boolean;
  public readonly imageUploader: ImageUploader;
  public readonly liveUpdate: boolean;
  public readonly liveUpdateDebounceMs: number;
  public readonly previewColorScheme: PreviewColorScheme;
  public readonly previewMode: PreviewMode;
  public readonly scrollSync: boolean;

  private constructor() {
    const defaultConfig = getDefaultNotebookConfig();

    this.markdownFileExtensions =
      getMPEConfig<string[]>('markdownFileExtensions') ??
      defaultConfig.markdownFileExtensions;
    this.configPath = getMPEConfig<string>('configPath') ?? '';
    this.markdownParser = isVSCodeWebExtension()
      ? 'markdown-it' // pandoc is not supported in web extension
      : (getMPEConfig<MarkdownParser>('markdownParser') ??
        defaultConfig.markdownParser);
    this.breakOnSingleNewLine =
      getMPEConfig<boolean>('breakOnSingleNewLine') ??
      defaultConfig.breakOnSingleNewLine;
    this.enableTypographer =
      getMPEConfig<boolean>('enableTypographer') ??
      defaultConfig.enableTypographer;
    this.enableWikiLinkSyntax =
      getMPEConfig<boolean>('enableWikiLinkSyntax') ??
      defaultConfig.enableWikiLinkSyntax;
    this.enableLinkify =
      getMPEConfig<boolean>('enableLinkify') ?? defaultConfig.enableLinkify;
    this.useGitHubStylePipedLink =
      getMPEConfig<boolean>('useGitHubStylePipedLink') ??
      defaultConfig.useGitHubStylePipedLink;
    this.enableEmojiSyntax =
      getMPEConfig<boolean>('enableEmojiSyntax') ??
      defaultConfig.enableEmojiSyntax;
    this.enableExtendedTableSyntax =
      getMPEConfig<boolean>('enableExtendedTableSyntax') ??
      defaultConfig.enableExtendedTableSyntax;
    this.enableCriticMarkupSyntax =
      getMPEConfig<boolean>('enableCriticMarkupSyntax') ??
      defaultConfig.enableCriticMarkupSyntax;
    this.enableTagSyntax =
      getMPEConfig<boolean>('enableTagSyntax') ?? defaultConfig.enableTagSyntax;
    this.maxNoteFileSize =
      getMPEConfig<number>('maxNoteFileSize') ?? defaultConfig.maxNoteFileSize;
    this.frontMatterRenderingOption =
      getMPEConfig<FrontMatterRenderingOption>('frontMatterRenderingOption') ??
      defaultConfig.frontMatterRenderingOption;
    this.mermaidTheme =
      getMPEConfig<MermaidTheme>('mermaidTheme') ?? defaultConfig.mermaidTheme;
    this.mathRenderingOption =
      (getMPEConfig<string>('mathRenderingOption') as MathRenderingOption) ??
      defaultConfig.mathRenderingOption;
    this.mathInlineDelimiters =
      getMPEConfig<string[][]>('mathInlineDelimiters') ??
      defaultConfig.mathInlineDelimiters;
    this.mathBlockDelimiters =
      getMPEConfig<string[][]>('mathBlockDelimiters') ??
      defaultConfig.mathBlockDelimiters;
    this.mathRenderingOnlineService =
      getMPEConfig<string>('mathRenderingOnlineService') ??
      defaultConfig.mathRenderingOnlineService;
    this.mathjaxScriptSrc =
      getMPEConfig<string>('mathjaxScriptSrc') ??
      defaultConfig.mathjaxScriptSrc;
    this.codeBlockTheme =
      getMPEConfig<CodeBlockTheme>('codeBlockTheme') ??
      defaultConfig.codeBlockTheme;
    this.previewTheme =
      getMPEConfig<PreviewTheme>('previewTheme') ?? defaultConfig.previewTheme;
    this.exportColorScheme =
      getMPEConfig<ExportColorScheme>('exportColorScheme') ??
      defaultConfig.exportColorScheme;
    this.revealjsTheme =
      getMPEConfig<RevealJsTheme>('revealjsTheme') ??
      defaultConfig.revealjsTheme;
    this.protocolsWhiteList =
      getMPEConfig<string>('protocolsWhiteList') ??
      defaultConfig.protocolsWhiteList;
    this.imageFolderPath =
      getMPEConfig<string>('imageFolderPath') ?? defaultConfig.imageFolderPath;
    this.imageUploader =
      getMPEConfig<ImageUploader>('imageUploader') ?? 'imgur';
    this.printBackground =
      getMPEConfig<boolean>('printBackground') ?? defaultConfig.printBackground;
    this.chromePath =
      getMPEConfig<string>('chromePath') ?? defaultConfig.chromePath;
    this.imageMagickPath =
      getMPEConfig<string>('imageMagickPath') ?? defaultConfig.imageMagickPath;
    this.pandocPath =
      getMPEConfig<string>('pandocPath') ?? defaultConfig.pandocPath;
    this.markdownYoBinaryPath =
      getMPEConfig<string>('markdownYoBinaryPath') ??
      defaultConfig.markdownYoBinaryPath;
    this.pandocMarkdownFlavor =
      getMPEConfig<string>('pandocMarkdownFlavor') ??
      defaultConfig.pandocMarkdownFlavor;
    this.pandocArguments =
      getMPEConfig<string[]>('pandocArguments') ??
      defaultConfig.pandocArguments;
    this.latexEngine =
      getMPEConfig<string>('latexEngine') ?? defaultConfig.latexEngine;
    // The commands of the code chunks are written in the notes of the
    // workspace, so they stay off while the user does not vouch for its
    // files — whoever turned the setting on.
    this.enableScriptExecution =
      vscode.workspace.isTrusted &&
      (getMPEConfig<boolean>('enableScriptExecution') ??
        defaultConfig.enableScriptExecution);
    this.enablePreviewScripts =
      getMPEConfig<boolean>('enablePreviewScripts') ?? false;

    this.scrollSync = getMPEConfig<boolean>('scrollSync') ?? true;
    this.liveUpdate = getMPEConfig<boolean>('liveUpdate') ?? true;
    this.liveUpdateDebounceMs =
      getMPEConfig<number>('liveUpdateDebounceMs') ?? 300;
    this.previewMode =
      getMPEConfig<PreviewMode>('previewMode') ?? PreviewMode.SinglePreview;
    this.automaticallyShowPreviewInSidePanel =
      getMPEConfig<boolean>('automaticallyShowPreviewInSidePanel') ?? false;
    this.automaticallyShowPreviewOfMarkdownBeingEdited =
      getMPEConfig<boolean>('automaticallyShowPreviewOfMarkdownBeingEdited') ??
      false;
    this.previewColorScheme =
      getMPEConfig<PreviewColorScheme>('previewColorScheme') ??
      PreviewColorScheme.selectedPreviewTheme;
    this.enableHTML5Embed =
      getMPEConfig<boolean>('enableHTML5Embed') ??
      defaultConfig.enableHTML5Embed;
    this.HTML5EmbedUseImageSyntax =
      getMPEConfig<boolean>('HTML5EmbedUseImageSyntax') ??
      defaultConfig.HTML5EmbedUseImageSyntax;
    this.HTML5EmbedUseLinkSyntax =
      getMPEConfig<boolean>('HTML5EmbedUseLinkSyntax') ??
      defaultConfig.HTML5EmbedUseLinkSyntax;
    this.HTML5EmbedIsAllowedHttp =
      getMPEConfig<boolean>('HTML5EmbedIsAllowedHttp') ??
      defaultConfig.HTML5EmbedIsAllowedHttp;
    this.HTML5EmbedAudioAttributes =
      getMPEConfig<string>('HTML5EmbedAudioAttributes') ??
      defaultConfig.HTML5EmbedAudioAttributes;
    this.HTML5EmbedVideoAttributes =
      getMPEConfig<string>('HTML5EmbedVideoAttributes') ??
      defaultConfig.HTML5EmbedVideoAttributes;
    this.puppeteerWaitForTimeout =
      getMPEConfig<number>('puppeteerWaitForTimeout') ??
      defaultConfig.puppeteerWaitForTimeout;
    this.puppeteerArgs =
      getMPEConfig<string[]>('puppeteerArgs') ?? defaultConfig.puppeteerArgs;
    this.plantumlJarPath =
      getMPEConfig<string>('plantumlJarPath') ?? defaultConfig.plantumlJarPath;
    this.plantumlServer =
      getMPEConfig<string>('plantumlServer') ?? defaultConfig.plantumlServer;
    if (!this.plantumlServer && isVSCodeWebExtension()) {
      this.plantumlServer = 'https://kroki.io/plantuml/svg/';
    }
    this.hideDefaultVSCodeMarkdownPreviewButtons =
      getMPEConfig<boolean>('hideDefaultVSCodeMarkdownPreviewButtons') ?? true;
    this.jsdelivrCdnHost =
      getMPEConfig<string>('jsdelivrCdnHost') ?? defaultConfig.jsdelivrCdnHost;
    this.krokiServer =
      getMPEConfig<string>('krokiServer') ?? defaultConfig.krokiServer;
    this.webSequenceDiagramsServer =
      getMPEConfig<string>('webSequenceDiagramsServer') ||
      'https://www.websequencediagrams.com';
    this.webSequenceDiagramsApiKey =
      getMPEConfig<string>('webSequenceDiagramsApiKey') || '';
    this.alwaysShowBacklinksInPreview =
      getMPEConfig<boolean>('alwaysShowBacklinksInPreview') ??
      defaultConfig.alwaysShowBacklinksInPreview;
    this.enablePreviewZenMode =
      getMPEConfig<boolean>('enablePreviewZenMode') ??
      defaultConfig.enablePreviewZenMode;
    this.useVSCodeThemeForContextMenu =
      getMPEConfig<boolean>('useVSCodeThemeForContextMenu') ??
      defaultConfig.useVSCodeThemeForContextMenu;
    this.enablePreviewContextMenu =
      getMPEConfig<boolean>('enablePreviewContextMenu') ?? true;
    this.enablePreviewContextMenuAnimation =
      getMPEConfig<boolean>('enablePreviewContextMenuAnimation') ?? true;
    this.enableMermaidZoom = getMPEConfig<boolean>('enableMermaidZoom') ?? true;
    this.wikiLinkTargetFileExtension =
      getMPEConfig<string>('wikiLinkTargetFileExtension') ??
      defaultConfig.wikiLinkTargetFileExtension;
    this.wikiLinkTargetFileNameChangeCase =
      getMPEConfig<WikiLinkTargetFileNameChangeCase>(
        'wikiLinkTargetFileNameChangeCase',
      ) ?? defaultConfig.wikiLinkTargetFileNameChangeCase;
    this.wikiLinkResolution =
      getMPEConfig<WikiLinkResolution>('wikiLinkResolution') ??
      defaultConfig.wikiLinkResolution;
    this.d2Path = getMPEConfig<string>('d2Path') ?? 'd2';
    this.d2Layout = getMPEConfig<string>('d2Layout') ?? 'dagre';
    this.d2Theme = getMPEConfig<number>('d2Theme') ?? 0;
    this.d2Sketch = getMPEConfig<boolean>('d2Sketch') ?? false;
    this.mouseWheelZoom = getMPEConfig<boolean>('mouseWheelZoom') ?? true;
  }

  public isEqualTo(otherConfig: MarkdownPreviewEnhancedConfig) {
    const json1 = JSON.stringify(this);
    const json2 = JSON.stringify(otherConfig);
    return json1 === json2;
  }

  [key: string]: any;
}

export function getMPEConfig<T>(section: ConfigKey) {
  const config = vscode.workspace.getConfiguration('markdown-preview-enhanced');
  return config.get<T>(section);
}

/**
 * The per-scope values of a setting (default, user, workspace, folder),
 * rather than the single merged value `getMPEConfig` returns.
 *
 * Needed where the workspace must not influence the outcome: a repository
 * ships its own `.vscode/settings.json`, so those values are as untrusted as
 * the rest of its content.
 */
export function inspectMPEConfig<T>(section: ConfigKey) {
  const config = vscode.workspace.getConfiguration('markdown-preview-enhanced');
  return config.inspect<T>(section);
}

export function updateMPEConfig<T>(
  section: ConfigKey,
  value: T,
  configurationTarget?: boolean | vscode.ConfigurationTarget | null | undefined,
  overrideInLanguage?: boolean | undefined,
) {
  const config = vscode.workspace.getConfiguration('markdown-preview-enhanced');
  return config.update(section, value, configurationTarget, overrideInLanguage);
}
