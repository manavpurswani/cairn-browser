// Runs in every 127.0.0.1 page: marks the page, then asks the worker for an answer.
document.documentElement.dataset.cairnContent = "ran";
chrome.runtime.sendMessage({ from: location.href }, (r) => {
  document.documentElement.dataset.cairnWorker = r?.answer ?? `no answer: ${chrome.runtime.lastError?.message ?? "none"}`;
  document.documentElement.dataset.cairnAlarms = r?.alarms ?? "";
});
