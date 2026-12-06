/**
 * Links to other applications — `zotero://…`, `obsidian://…` — stay in the
 * preview only when their scheme is approved for the notebook, and a click on
 * one hands the URI to the system.
 *
 * The schemes come from the `markdown-preview-enhanced.additionalLinkSchemes`
 * setting, which has `application` scope: VS Code reads it from the user's
 * settings alone, because a link hands a URI to another application and a
 * workspace must not be able to grant a scheme.
 */

/**
 * The scheme names of the setting that crossnote may be given. The scheme of
 * the product the extension runs in is left out: it reaches the workbench
 * itself. crossnote refuses what else is not a scheme name or is reserved
 * (`javascript`, `file`, `vscode`, …).
 */
export function additionalLinkSchemes(
  setting: unknown,
  productScheme: string,
): string[] {
  if (!Array.isArray(setting)) {
    return [];
  }
  const own = productScheme.toLowerCase();
  return setting.filter(
    (scheme): scheme is string =>
      typeof scheme === 'string' && scheme.toLowerCase() !== own,
  );
}

/** The scheme of the address of a link, in lower case; none without one. */
export function linkScheme(href: string): string | undefined {
  return /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1]?.toLowerCase();
}
