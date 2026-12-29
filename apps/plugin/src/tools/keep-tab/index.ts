// SiYuan's tab replacement checks this marker. Native edits and the
// keep-open double click both clear it without pinning the tab.
const replaceable = "item--unupdate";

export function previewHeader(header: HTMLElement | undefined) {
  if (header?.isConnected && header.classList.contains(replaceable) && !header.classList.contains("item--pin")) {
    return header;
  }
}

export function keepTab(header: HTMLElement) {
  header.classList.remove(replaceable);
}
