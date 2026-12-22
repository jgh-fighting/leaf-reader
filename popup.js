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

const SEARCH_API = "https://lunarora.com/api/v2/search";

const state = {
  library: [],
  activeBookId: "",
  settings: { ...DEFAULT_SETTINGS },
  progress: new Map(),
  searchQuery: "",
  searchResults: [],
  pendingBook: null,
  searchLoading: false,
  toastTimer: null,
  importing: false
};

const elements = {
  searchForm: document.querySelector("#searchForm"),
  searchInput: document.querySelector("#searchInput"),
  searchBtn: document.querySelector("#searchBtn"),
  searchCount: document.querySelector("#searchCount"),
  searchStatus: document.querySelector("#searchStatus"),
  searchResults: document.querySelector("#searchResults"),
  sourcePanel: document.querySelector("#sourcePanel"),
  sourceTitle: document.querySelector("#sourceTitle"),
  sourceLinks: document.querySelector("#sourceLinks"),
  sourceFileBtn: document.querySelector("#sourceFileBtn"),
  openLunaroraBtn: document.querySelector("#openLunaroraBtn"),
  librarySection: document.querySelector("#librarySection"),
  libraryList: document.querySelector("#libraryList"),
  emptyState: document.querySelector("#emptyState"),
  bookCount: document.querySelector("#bookCount"),
  importBtn: document.querySelector("#importBtn"),
  fileInput: document.querySelector("#fileInput"),
  resetBtn: document.querySelector("#resetBtn"),
  modeControl: document.querySelector("#modeControl"),
  sideControl: document.querySelector("#sideControl"),
  sideRow: document.querySelector("#sideRow"),
  themeControl: document.querySelector("#themeControl"),
  readingEnabled: document.querySelector("#readingEnabled"),
  readerWidth: document.querySelector("#readerWidth"),
  widthValue: document.querySelector("#widthValue"),
  readerHeight: document.querySelector("#readerHeight"),
  heightValue: document.querySelector("#heightValue"),
  fontSize: document.querySelector("#fontSize"),
  fontSizeValue: document.querySelector("#fontSizeValue"),
  opacity: document.querySelector("#opacity"),
  opacityValue: document.querySelector("#opacityValue"),
  shortcutBtn: document.querySelector("#shortcutBtn"),
  toast: document.querySelector("#toast")
};

function createBookId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `book-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeTitle(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\s《》〈〉【】\[\]（）()：:，,。.\-—_]/g, "");
}

function findLocalBook(result) {
  const resultTitle = normalizeTitle(result.title);
  return state.library.find((book) => (
    (result.catalogId && book.lunaroraId === result.catalogId)
    || (result.isbn && book.isbn === result.isbn)
    || (resultTitle && normalizeTitle(book.title) === resultTitle)
  ));
}

function getProgressPercent(meta, progress) {
  if (!progress || !meta.chapterCount) {
    return 0;
  }
  const ratio = (progress.chapter + (progress.scrollRatio || 0)) / meta.chapterCount;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

function showToast(message) {
  window.clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  state.toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2500);
}

async function loadState() {
  const stored = await chrome.storage.local.get([
    "library",
    "activeBookId",
    "settings",
    "pendingBook",
    "lunaroraSearch"
  ]);
  const synced = await chrome.storage.sync.get("settings").catch(() => ({}));
  state.library = Array.isArray(stored.library) ? stored.library : [];
  state.activeBookId = stored.activeBookId || state.library[0]?.id || "";
  const savedSettings = stored.settings || synced.settings || {};
  state.settings = { ...DEFAULT_SETTINGS, ...savedSettings };
  if (!Number.isFinite(Number(savedSettings.height))) {
    state.settings.height = state.settings.mode === "window" ? 480 : 138;
  }
  if (!stored.settings && synced.settings) {
    await chrome.storage.local.set({ settings: state.settings });
  }
  state.pendingBook = stored.pendingBook || null;
  state.searchQuery = stored.lunaroraSearch?.query || "";
  state.searchResults = Array.isArray(stored.lunaroraSearch?.results)
    ? stored.lunaroraSearch.results
    : [];

  const progressKeys = state.library.map((book) => `progress:${book.id}`);
  const progressValues = progressKeys.length
    ? await chrome.storage.local.get(progressKeys)
    : {};
  state.progress = new Map();
  state.library.forEach((book) => {
    state.progress.set(book.id, progressValues[`progress:${book.id}`] || null);
  });
}

function renderLibrary() {
  elements.bookCount.textContent = `${state.library.length} 本`;
  elements.emptyState.hidden = state.library.length > 0;
  elements.libraryList.hidden = state.library.length === 0;
  elements.libraryList.replaceChildren();

  const fragment = document.createDocumentFragment();
  state.library.forEach((book) => {
    const progress = state.progress.get(book.id);
    const percent = getProgressPercent(book, progress);
    const row = document.createElement("div");
    row.className = "book-row";
    row.dataset.bookId = book.id;
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.setAttribute("aria-label", `打开 ${book.title}`);
    if (book.id === state.activeBookId) {
      row.classList.add("is-active");
    }

    const spine = document.createElement("span");
    spine.className = "book-spine";
    spine.setAttribute("aria-hidden", "true");
    spine.textContent = book.format || "TXT";

    const info = document.createElement("span");
    info.className = "book-info";
    const title = document.createElement("strong");
    title.className = "book-title";
    title.textContent = book.title;
    const meta = document.createElement("span");
    meta.className = "book-meta";
    const sourceLabel = book.lunaroraId ? "鹿鸣川 · " : "";
    const progressLabel = percent > 0 ? ` · ${percent}%` : "";
    meta.textContent = `${sourceLabel}${book.format} · ${book.chapterCount || 1} 章${progressLabel}`;
    info.append(title, meta);

    const deleteButton = document.createElement("button");
    deleteButton.className = "delete-book";
    deleteButton.type = "button";
    deleteButton.title = "移除";
    deleteButton.setAttribute("aria-label", `移除 ${book.title}`);
    deleteButton.innerHTML = '<svg viewBox="0 0 24 24" class="icon"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';

    row.append(spine, info, deleteButton);
    fragment.append(row);
  });
  elements.libraryList.append(fragment);
}

function renderControls() {
  const settings = state.settings;
  elements.modeControl.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.value === settings.mode);
  });
  elements.sideControl.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("is-selected", !settings.position && button.dataset.value === settings.side);
  });
  elements.themeControl.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.value === settings.theme);
  });
  elements.sideRow.style.opacity = "1";
  elements.fontSize.value = String(settings.fontSize);
  elements.fontSizeValue.value = String(settings.fontSize);
  elements.readerWidth.value = String(settings.width);
  elements.widthValue.value = `${settings.width}px`;
  const minHeight = settings.mode === "strip" ? 110 : 220;
  elements.readerHeight.min = String(minHeight);
  elements.readerHeight.value = String(Math.max(minHeight, settings.height));
  elements.heightValue.value = `${settings.height}px`;
  elements.opacity.value = String(settings.opacity);
  elements.opacityValue.value = `${settings.opacity}%`;
  elements.readingEnabled.checked = settings.enabled !== false;
}

function createCover(result) {
  if (result.coverUrl) {
    const image = document.createElement("img");
    image.className = "search-cover";
    image.src = result.coverUrl;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.replaceWith(createCoverPlaceholder()), { once: true });
    return image;
  }
  return createCoverPlaceholder();
}

function createCoverPlaceholder() {
  const placeholder = document.createElement("span");
  placeholder.className = "search-cover-placeholder";
  placeholder.textContent = "书";
  return placeholder;
}

function renderSearch() {
  elements.searchResults.replaceChildren();
  elements.searchStatus.hidden = true;
  elements.searchResults.hidden = true;

  if (state.searchLoading) {
    elements.searchCount.textContent = "搜索中";
    elements.searchStatus.textContent = "正在检索…";
    elements.searchStatus.hidden = false;
    renderSourcePanel();
    return;
  }

  if (!state.searchQuery) {
    elements.searchCount.textContent = "鹿鸣川";
    renderSourcePanel();
    return;
  }

  if (!state.searchResults.length) {
    elements.searchCount.textContent = "0 本";
    elements.searchStatus.textContent = "没有找到相关书籍";
    elements.searchStatus.hidden = false;
    renderSourcePanel();
    return;
  }

  elements.searchCount.textContent = `${state.searchResults.length} 本`;
  const fragment = document.createDocumentFragment();
  for (const result of state.searchResults) {
    const localBook = findLocalBook(result);
    const progress = localBook ? state.progress.get(localBook.id) : null;
    const percent = localBook ? getProgressPercent(localBook, progress) : 0;
    const isPending = state.pendingBook?.catalogId === result.catalogId;

    const row = document.createElement("article");
    row.className = "search-result";
    row.dataset.catalogId = result.catalogId;
    if (localBook) {
      row.classList.add("is-local");
    }

    const info = document.createElement("span");
    info.className = "search-book-info";
    const title = document.createElement("strong");
    title.className = "search-book-title";
    title.textContent = result.title;
    const author = document.createElement("span");
    author.className = "search-book-author";
    author.textContent = result.authorsText || "未知作者";
    const meta = document.createElement("span");
    meta.className = "search-book-meta";
    const metaParts = [];
    if (result.rating) {
      metaParts.push(`★ ${result.rating}`);
    }
    if (result.hasDownloadLinks) {
      metaParts.push(`${result.downloadLinks?.length || 0} 个下载源`);
    }
    if (localBook) {
      metaParts.push(percent > 0 ? `已读 ${percent}%` : "本地可读");
    }
    meta.textContent = metaParts.join(" · ");
    info.append(title, author, meta);

    const actions = document.createElement("span");
    actions.className = "search-actions";
    const action = document.createElement("button");
    action.className = "result-action";
    action.type = "button";
    action.dataset.action = "read";
    action.dataset.catalogId = result.catalogId;
    action.textContent = localBook ? (percent > 0 ? "继续阅读" : "开始阅读") : (isPending ? "导入阅读" : "开始阅读");
    if (localBook || isPending) {
      action.classList.add("is-ready");
    }
    const site = document.createElement("button");
    site.className = "result-site";
    site.type = "button";
    site.dataset.action = "site";
    site.dataset.catalogId = result.catalogId;
    site.textContent = "鹿鸣川";
    actions.append(action, site);

    row.append(createCover(result), info, actions);
    fragment.append(row);
  }
  elements.searchResults.append(fragment);
  elements.searchStatus.textContent = `“${state.searchQuery}”`;
  elements.searchStatus.hidden = false;
  elements.searchResults.hidden = false;
  renderSourcePanel();
}

function providerLabel(provider) {
  return ({ quark: "夸克", baidu: "百度", xunlei: "迅雷", ctfile: "城通" })[provider] || provider;
}

function providerUrl(link) {
  try {
    const url = new URL(link.url);
    if (link.extractionCode && !url.searchParams.has("pwd")) {
      url.searchParams.set("pwd", link.extractionCode);
    }
    return url.href;
  } catch (_) {
    return link.url;
  }
}

function preferredDownloadLink(links) {
  const providers = ["quark", "baidu", "xunlei", "ctfile"];
  for (const provider of providers) {
    const link = links.find((item) => item.provider === provider);
    if (link?.url) {
      return link;
    }
  }
  return links.find((item) => item.url) || null;
}

async function openDownloadPage(link) {
  if (!link?.url) {
    return false;
  }
  await chrome.tabs.create({ url: providerUrl(link) });
  return true;
}

function renderSourcePanel() {
  const pending = state.pendingBook;
  if (!pending) {
    elements.sourcePanel.hidden = true;
    return;
  }
  const result = state.searchResults.find((item) => item.catalogId === pending.catalogId);
  const links = result?.downloadLinks || pending.downloadLinks || [];
  elements.sourcePanel.hidden = false;
  elements.sourceTitle.textContent = pending.title;
  elements.sourceLinks.replaceChildren();
  links.forEach((link) => {
    const button = document.createElement("button");
    button.className = "source-link";
    button.type = "button";
    button.dataset.url = link.url;
    button.dataset.code = link.extractionCode || "";
    button.textContent = providerLabel(link.provider);
    elements.sourceLinks.append(button);
  });
}

function render() {
  elements.searchInput.value = state.searchQuery;
  renderLibrary();
  renderControls();
  renderSearch();
}

async function updateSetting(key, value, extra = {}) {
  state.settings = { ...state.settings, [key]: value, ...extra };
  if (key === "mode") {
    if (value === "window" && state.settings.height < 220) {
      state.settings.height = 480;
    } else if (value === "strip" && state.settings.height > 300) {
      state.settings.height = 138;
    }
  }
  renderControls();
  await persistSettings();
}

async function persistSettings() {
  await Promise.allSettled([
    chrome.storage.local.set({ settings: state.settings }),
    chrome.storage.sync.set({ settings: state.settings })
  ]);
}

async function sendReaderMessage(message, allowInject = true) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    throw new Error("没有可用的当前页面");
  }
  try {
    await chrome.tabs.sendMessage(tab.id, message);
    return;
  } catch (error) {
    if (!allowInject) {
      throw error;
    }
  }
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  await new Promise((resolve) => setTimeout(resolve, 80));
  await chrome.tabs.sendMessage(tab.id, message);
}

async function openBook(bookId) {
  const book = state.library.find((item) => item.id === bookId);
  if (!book) {
    return;
  }
  if (state.settings.enabled === false) {
    showToast("请先开启阅读功能");
    return;
  }
  state.activeBookId = bookId;
  state.settings = { ...state.settings, minimized: false };
  await persistSettings();
  await chrome.storage.local.set({ activeBookId: bookId, readerVisible: true });
  renderLibrary();
  try {
    await sendReaderMessage({ type: "OPEN_READER", bookId });
    window.setTimeout(() => window.close(), 100);
  } catch (_) {
    showToast("此页面受浏览器保护，请在普通网页中打开");
  }
}

async function openSearchResult(result) {
  const localBook = findLocalBook(result);
  if (localBook) {
    await openBook(localBook.id);
    return;
  }

  if (state.pendingBook?.catalogId === result.catalogId) {
    elements.fileInput.click();
    return;
  }

  state.pendingBook = {
    catalogId: result.catalogId,
    title: result.title,
    author: result.authorsText || "",
    isbn: result.isbn || "",
    bookUrl: result.bookUrl,
    coverUrl: result.coverUrl || "",
    downloadLinks: result.downloadLinks || [],
    selectedAt: Date.now()
  };
  await chrome.storage.local.set({ pendingBook: state.pendingBook });
  renderSearch();
  elements.sourcePanel.scrollIntoView({ block: "nearest" });
  const downloadLink = preferredDownloadLink(result.downloadLinks || []);
  if (downloadLink) {
    await openDownloadPage(downloadLink);
  } else {
    showToast("这个书籍没有可用下载入口，请选择本地 EPUB");
  }
}

async function search(query) {
  const keyword = query.trim();
  if (keyword.length < 2) {
    showToast("请输入至少两个字");
    return;
  }

  state.searchLoading = true;
  elements.searchBtn.disabled = true;
  renderSearch();
  try {
    const params = new URLSearchParams({ q: keyword, limit: "40" });
    const response = await fetch(`${SEARCH_API}?${params}`, {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    if (!response.ok) {
      throw new Error(`搜索服务返回 ${response.status}`);
    }
    const data = await response.json();
    state.searchQuery = keyword;
    state.searchResults = Array.isArray(data.results) ? data.results : [];
    await chrome.storage.local.set({
      lunaroraSearch: {
        query: keyword,
        results: state.searchResults,
        searchedAt: Date.now()
      }
    });
  } catch (error) {
    console.error(error);
    state.searchResults = [];
    state.searchQuery = keyword;
    showToast(error.message || "搜索失败");
  } finally {
    state.searchLoading = false;
    elements.searchBtn.disabled = false;
    renderSearch();
  }
}

async function deleteBook(bookId) {
  const index = state.library.findIndex((book) => book.id === bookId);
  if (index === -1) {
    return;
  }
  const nextLibrary = state.library.filter((book) => book.id !== bookId);
  const nextActiveId = state.activeBookId === bookId ? (nextLibrary[0]?.id || "") : state.activeBookId;
  state.library = nextLibrary;
  state.activeBookId = nextActiveId;
  state.progress.delete(bookId);
  await chrome.storage.local.remove([`book:${bookId}`, `progress:${bookId}`]);
  await chrome.storage.local.set({ library: nextLibrary, activeBookId: nextActiveId });
  if (!nextActiveId) {
    sendReaderMessage({ type: "CLOSE_READER" }, false).catch(() => {});
  }
  render();
  showToast("已从书架移除");
}

async function importFile(file) {
  if (!file || state.importing) {
    return;
  }
  state.importing = true;
  elements.importBtn.disabled = true;
  showToast("正在导入…");
  try {
    const parsed = await window.LeafBookParser.parseFile(file);
    const pending = state.pendingBook;
    const parsedTitle = normalizeTitle(parsed.title);
    const pendingTitle = normalizeTitle(pending?.title);
    const matchesPending = Boolean(pending && parsedTitle && pendingTitle && (
      parsedTitle === pendingTitle || parsedTitle.includes(pendingTitle) || pendingTitle.includes(parsedTitle)
    ));
    const source = matchesPending ? pending : null;
    const id = createBookId();
    const characterCount = parsed.chapters.reduce((total, chapter) => total + chapter.text.length, 0);
    const book = {
      id,
      title: parsed.title || source?.title || file.name.replace(/\.[^.]+$/, ""),
      author: parsed.author || source?.author || "",
      format: parsed.format,
      chapters: parsed.chapters,
      characterCount,
      importedAt: Date.now(),
      lunaroraId: source?.catalogId || "",
      isbn: source?.isbn || "",
      bookUrl: source?.bookUrl || "",
      coverUrl: source?.coverUrl || ""
    };
    const meta = {
      id,
      title: book.title,
      author: book.author,
      format: book.format,
      chapterCount: book.chapters.length,
      characterCount,
      importedAt: book.importedAt,
      lunaroraId: book.lunaroraId,
      isbn: book.isbn,
      bookUrl: book.bookUrl,
      coverUrl: book.coverUrl
    };
    const nextLibrary = [meta, ...state.library];
    state.library = nextLibrary;
    state.activeBookId = id;
    const initialProgress = { chapter: 0, lineIndex: 0, scrollRatio: 0, revision: 0, updatedAt: Date.now(), writerId: "" };
    state.progress.set(id, initialProgress);
    if (matchesPending) {
      state.pendingBook = null;
    }
    await chrome.storage.local.set({
      [`book:${id}`]: book,
      [`progress:${id}`]: initialProgress,
      library: nextLibrary,
      activeBookId: id,
      pendingBook: state.pendingBook
    });
    render();
    showToast(`已导入 ${parsed.chapters.length} 个章节`);
    if (matchesPending) {
      sendReaderMessage({ type: "OPEN_READER", bookId: id })
        .then(() => window.setTimeout(() => window.close(), 120))
        .catch(() => showToast("已导入，切换到普通网页后开始阅读"));
    }
  } catch (error) {
    console.error(error);
    showToast(error.message || "导入失败");
  } finally {
    state.importing = false;
    elements.importBtn.disabled = false;
    elements.fileInput.value = "";
  }
}

function bindSegment(control, key) {
  control.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (button && !button.disabled) {
      updateSetting(key, button.dataset.value, key === "side" ? { position: null, miniPosition: null } : {});
    }
  });
}

elements.searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  search(elements.searchInput.value);
});

elements.searchResults.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }
  const result = state.searchResults.find((item) => item.catalogId === button.dataset.catalogId);
  if (!result) {
    return;
  }
  if (button.dataset.action === "read") {
    openSearchResult(result);
  } else if (button.dataset.action === "site") {
    chrome.tabs.create({ url: result.bookUrl });
  }
});

elements.openLunaroraBtn.addEventListener("click", async () => {
  await chrome.tabs.create({ url: "https://lunarora.com/" });
  window.close();
});

elements.sourceFileBtn.addEventListener("click", () => elements.fileInput.click());

elements.sourceLinks.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-url]");
  if (button) {
    await openDownloadPage({ url: button.dataset.url, extractionCode: button.dataset.code });
  }
});

elements.importBtn.addEventListener("click", () => elements.fileInput.click());
elements.fileInput.addEventListener("change", () => importFile(elements.fileInput.files?.[0]));

elements.libraryList.addEventListener("click", (event) => {
  const row = event.target.closest(".book-row");
  if (!row) {
    return;
  }
  if (event.target.closest(".delete-book")) {
    deleteBook(row.dataset.bookId);
  } else {
    openBook(row.dataset.bookId);
  }
});

elements.libraryList.addEventListener("keydown", (event) => {
  const row = event.target.closest(".book-row");
  if (!row || event.target.closest(".delete-book")) {
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openBook(row.dataset.bookId);
  }
});

for (const type of ["dragenter", "dragover"]) {
  elements.librarySection.addEventListener(type, (event) => {
    event.preventDefault();
    elements.librarySection.classList.add("is-dragging");
  });
}

for (const type of ["dragleave", "drop"]) {
  elements.librarySection.addEventListener(type, (event) => {
    event.preventDefault();
    elements.librarySection.classList.remove("is-dragging");
  });
}

elements.librarySection.addEventListener("drop", (event) => {
  importFile(event.dataTransfer?.files?.[0]);
});

bindSegment(elements.modeControl, "mode");
bindSegment(elements.sideControl, "side");
bindSegment(elements.themeControl, "theme");

elements.readingEnabled.addEventListener("change", () => {
  updateSetting("enabled", elements.readingEnabled.checked);
  showToast(elements.readingEnabled.checked ? "阅读功能已开启" : "阅读功能已关闭");
});

elements.readerWidth.addEventListener("input", () => {
  elements.widthValue.value = `${elements.readerWidth.value}px`;
});
elements.readerWidth.addEventListener("change", () => {
  updateSetting("width", Number(elements.readerWidth.value));
});

elements.readerHeight.addEventListener("input", () => {
  elements.heightValue.value = `${elements.readerHeight.value}px`;
});
elements.readerHeight.addEventListener("change", () => {
  updateSetting("height", Number(elements.readerHeight.value));
});

elements.fontSize.addEventListener("input", () => {
  elements.fontSizeValue.value = elements.fontSize.value;
});
elements.fontSize.addEventListener("change", () => {
  updateSetting("fontSize", Number(elements.fontSize.value));
});

elements.opacity.addEventListener("input", () => {
  elements.opacityValue.value = `${elements.opacity.value}%`;
});
elements.opacity.addEventListener("change", () => {
  updateSetting("opacity", Number(elements.opacity.value));
});

elements.resetBtn.addEventListener("click", async () => {
  state.settings = { ...DEFAULT_SETTINGS };
  renderControls();
  await persistSettings();
  showToast("显示设置已恢复");
});

elements.shortcutBtn.addEventListener("click", async () => {
  try {
    await chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  } catch (_) {
    showToast("请在浏览器的扩展快捷键页面中修改");
  }
});

bindStorageListener();

function bindStorageListener() {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }
    if (changes.pendingBook) {
      state.pendingBook = changes.pendingBook.newValue || null;
      renderSearch();
    }
    if (changes.settings?.newValue) {
      state.settings = { ...DEFAULT_SETTINGS, ...changes.settings.newValue };
      renderControls();
    }
    if (changes.activeBookId) {
      state.activeBookId = changes.activeBookId.newValue || "";
    }
  });
}

loadState()
  .then(() => {
    if (state.searchQuery) {
      elements.searchInput.value = state.searchQuery;
    }
    render();
  })
  .catch((error) => {
    console.error(error);
    showToast("读取书架失败");
  });
