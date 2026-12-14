// The toolbar popup: which tab is active, and what the worker stored.
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => (document.body.dataset.tab = tabs[0]?.url ?? "none"));
chrome.storage.local.get("last", (v) => (document.body.dataset.last = v.last ?? "none"));
