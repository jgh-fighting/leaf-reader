const DEFAULT_SETTINGS = {
  mode: "strip",
  side: "right",
  theme: "auto",
  fontSize: 15,
  width: 720,
  height: 138,
  opacity: 76,
  position: null,
  miniPosition: null,
  minimized: false,
  enabled: true
};

function normalizeSettings(saved = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...saved };
  if (!Number.isFinite(Number(saved.height))) {
    settings.height = settings.mode === "window" ? 480 : 138;
  }
  settings.width = Number(settings.width) || DEFAULT_SETTINGS.width;
  settings.height = Number(settings.height) || DEFAULT_SETTINGS.height;
  return settings;
}

async function persistSettings(settings) {
  await Promise.allSettled([
    chrome.storage.local.set({ settings }),
    chrome.storage.sync.set({ settings })
  ]);
}

async function restoreSettings() {
  const [localStored, syncedStored] = await Promise.all([
    chrome.storage.local.get("settings"),
    chrome.storage.sync.get("settings").catch(() => ({}))
  ]);
  const saved = localStored.settings || syncedStored.settings;
  const settings = saved ? normalizeSettings(saved) : { ...DEFAULT_SETTINGS };
  await persistSettings(settings);
  return settings;
}

let progressWriteQueue = Promise.resolve();

function buildProgressRecord(payload, current = {}) {
  const bookId = typeof payload?.bookId === "string" ? payload.bookId.trim() : "";
  if (!bookId || bookId.length > 256) {
    throw new Error("无效的书籍 ID");
  }
  const chapter = Math.max(0, Math.trunc(Number(payload.chapter) || 0));
  const scrollRatio = Math.max(0, Math.min(1, Number(payload.scrollRatio) || 0));
  const rawLineIndex = payload.lineIndex;
  const hasLineIndex = rawLineIndex !== undefined
    && rawLineIndex !== null
    && rawLineIndex !== ""
    && Number.isFinite(Number(rawLineIndex));
  const lineIndex = hasLineIndex
    ? Math.max(0, Math.min(10000000, Math.trunc(Number(rawLineIndex))))
    : null;
  const currentRevision = Math.max(0, Number(current?.revision) || 0);
  return {
    key: `progress:${bookId}`,
    progress: {
      chapter,
      lineIndex,
      scrollRatio,
      revision: currentRevision + 1,
      updatedAt: Date.now(),
      writerId: typeof payload.writerId === "string" ? payload.writerId.slice(0, 128) : ""
    }
  };
}

async function commitProgress(payload) {
  const initial = buildProgressRecord(payload);
  const stored = await chrome.storage.local.get(initial.key);
  const next = buildProgressRecord(payload, stored[initial.key]);
  await chrome.storage.local.set({ [next.key]: next.progress });
  return next.progress;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "SAVE_PROGRESS") {
    return false;
  }
  const operation = progressWriteQueue
    .catch(() => {})
    .then(() => commitProgress(message));
  progressWriteQueue = operation.catch(() => {});
  operation
    .then((progress) => sendResponse({ ok: true, progress }))
    .catch((error) => sendResponse({ ok: false, error: error?.message || "保存进度失败" }));
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.remove(["wereadLive", "activeSource"]);
  await restoreSettings();
});

restoreSettings().catch(() => {});

async function sendToActiveTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) {
    return false;
  }

  try {
    await chrome.tabs.sendMessage(tab.id, message);
    return true;
  } catch (_) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"]
      });
      await new Promise((resolve) => setTimeout(resolve, 80));
      await chrome.tabs.sendMessage(tab.id, message);
      return true;
    } catch (_) {
      return false;
    }
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle-reader") {
    await sendToActiveTab({ type: "TOGGLE_READER" });
  }
});
