// The extension's background: a right-click menu item, and an answer to the page script.
chrome.contextMenus.create({ id: "cairn-probe", title: "Cairn test item", contexts: ["page"] }, () => void chrome.runtime.lastError);
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  chrome.storage.local.set({ last: message.from }).then(() => reply({ answer: "worker answered" }));
  return true;
});
