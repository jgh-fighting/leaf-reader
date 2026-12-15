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
