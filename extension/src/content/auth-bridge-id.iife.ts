const EXTENSION_ID_ATTRIBUTE = 'data-soft-bee-extension-id';

// The page world can call sendMessage, but its chrome.runtime.id is empty.
// The id is written on the shared document so the page-world bridge can address this extension.
publishExtensionId();

function publishExtensionId(): void {
  const parent = document.documentElement;

  if (!parent || !chrome.runtime.id) {
    return;
  }

  parent.setAttribute(EXTENSION_ID_ATTRIBUTE, chrome.runtime.id);
}
