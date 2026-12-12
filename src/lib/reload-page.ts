/**
 * Reloads the whole document. An installed PWA has no browser toolbar, so a load
 * error must offer this itself. A full reload also recovers when a new release was
 * deployed while the tab sat in the background and the old client no longer matches.
 */
export function reloadPage() {
  window.location.reload()
}
