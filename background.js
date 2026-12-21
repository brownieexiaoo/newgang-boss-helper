'use strict';

async function openDashboard(jobId) {
  const baseUrl = chrome.runtime.getURL('dashboard.html');
  const targetUrl = jobId ? `${baseUrl}#job=${encodeURIComponent(String(jobId))}` : baseUrl;
  let existing;
  try {
    [existing] = await chrome.tabs.query({ url: `${baseUrl}*` });
  } catch {
    existing = undefined;
  }
  if (existing) {
    await chrome.tabs.update(existing.id, { url: targetUrl, active: true });
    await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'openDashboard') return;
  openDashboard(message.jobId).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});
