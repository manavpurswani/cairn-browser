// The extension's background: an answer to the page script, and a right-click menu item.
// Logs what it can see, so a failing CI run shows why (scripts/extensions-probe.mjs prints it).
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  chrome.storage.local.set({ last: message.from }).then(() => reply({ answer: "worker answered" }));
  return true;
});
console.log(`cairn-probe worker: contextMenus ${typeof chrome.contextMenus}, storage ${typeof chrome.storage}, chrome has ${Object.keys(chrome).sort().join(" ")}`);
setTimeout(() => console.log(`cairn-probe worker, 2 s later: contextMenus ${typeof chrome.contextMenus}`), 2000);
try {
  chrome.contextMenus.create({ id: "cairn-probe", title: "Cairn test item", contexts: ["page"] }, () => void chrome.runtime.lastError);
} catch (e) {
  console.error(`cairn-probe worker: contextMenus.create failed: ${e}`);
}
