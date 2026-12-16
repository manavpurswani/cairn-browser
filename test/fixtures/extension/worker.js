// The extension's background: an answer to the page script, a right-click menu item, and an alarm.
// Logs what it can see, so a failing CI run shows why (scripts/extensions-probe.mjs prints it).
// Alarms at the top, as LanguageTool and Grammarly set them: without chrome.alarms this line
// throws and the worker never answers.
chrome.alarms.onAlarm.addListener((alarm) => void chrome.storage.local.set({ alarm: alarm.name }));
chrome.alarms.create("cairn-probe", { delayInMinutes: 5 });
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  chrome.storage.local
    .set({ last: message.from })
    .then(() => chrome.alarms.getAll())
    .then((alarms) => reply({ answer: "worker answered", alarms: alarms.map((a) => a.name).join(",") }));
  return true;
});
console.log(`cairn-probe worker: contextMenus ${typeof chrome.contextMenus}, storage ${typeof chrome.storage}, chrome has ${Object.keys(chrome).sort().join(" ")}`);
setTimeout(() => console.log(`cairn-probe worker, 2 s later: contextMenus ${typeof chrome.contextMenus}`), 2000);
try {
  chrome.contextMenus.create({ id: "cairn-probe", title: "Cairn test item", contexts: ["page"] }, () => void chrome.runtime.lastError);
} catch (e) {
  console.error(`cairn-probe worker: contextMenus.create failed: ${e}`);
}
