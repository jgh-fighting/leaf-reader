(() => {
  if (window.__leafReaderInjected) {
    return;
  }
  window.__leafReaderInjected = true;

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

  const ICONS = {
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    window: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
    strip: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 15h18"/>'
  };

  const state = {
    host: null,
    shadow: null,
    panel: null,
    reader: null,
    miniReader: null,
    isOpen: false,
    settings: { ...DEFAULT_SETTINGS },
    book: null,
    meta: null,
    chapterIndex: 0,
    lineIndex: null,
    scrollRatio: 0,
    saveTimer: null,
    resizeTimer: null,
    isSnappingScroll: false,
    snapTimer: null,
    wheelAccumulator: 0,
    lastWheelDirection: 0,
    lastChapterTurnAt: 0,
    drag: null,
    resizeDrag: null,
    miniDrag: null,
    noticeTimer: null,
    loadToken: 0,
    instanceId: `reader-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    progressRevision: 0,
    progressUpdatedAt: 0,
    progressDirty: false,
    progressWriteSeq: 0,
    progressWrites: new Set(),
    progressApplyToken: 0,
    syncingProgress: false,
    chapterTurnBusy: false
  };

  function icon(name, className = "icon") {
    return `<svg viewBox="0 0 24 24" class="${className}" aria-hidden="true">${ICONS[name]}</svg>`;
  }

  function createHost() {
    if (state.host?.isConnected) {
      return;
    }

    const host = document.createElement("div");
    host.id = "__leaf_reader_host__";
    host.style.cssText = [
      "all: initial !important",
      "position: fixed !important",
      "inset: 0 !important",
      "display: block !important",
      "width: 0 !important",
      "height: 0 !important",
      "overflow: visible !important",
      "z-index: 2147483647 !important",
      "pointer-events: none !important"
    ].join(";");
    document.documentElement.append(host);

    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
        }

        *, *::before, *::after {
          box-sizing: border-box;
        }

        button {
          margin: 0;
          border: 0;
          font: inherit;
        }

        .reader {
          --reader-width: 720px;
          --reader-height: 138px;
          --reader-opacity: 0.76;
          --reader-font-size: 15px;
          --text: #20231f;
          --muted: rgba(32, 35, 31, 0.66);
          --faint: rgba(32, 35, 31, 0.42);
          --halo: rgba(255, 255, 255, 0.82);
          --accent: #3d63ff;
          --accent-soft: rgba(61, 99, 255, 0.16);
          position: fixed;
          top: auto;
          bottom: 16px;
          display: flex;
          flex-direction: column;
          width: min(var(--reader-width), calc(100vw - 32px));
          height: min(var(--reader-height), calc(100vh - 32px));
          max-height: calc(100vh - 52px);
          overflow: hidden;
          border: 0;
          border-radius: 0;
          color: var(--text);
          background: transparent;
          box-shadow: none;
          font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          font-size: 12px;
          line-height: 1.4;
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transform: translateY(8px) scale(0.988);
          transform-origin: bottom right;
          transition: opacity 160ms ease, transform 180ms ease, visibility 160ms ease;
        }

        .reader[data-side="left"] {
          left: 18px;
          right: auto;
          transform-origin: bottom left;
        }

        .reader[data-side="right"] {
          right: 18px;
          left: auto;
        }

        .reader[data-theme="ink"] {
          --text: #f3f2ec;
          --muted: rgba(243, 242, 236, 0.62);
          --faint: rgba(243, 242, 236, 0.4);
          --halo: rgba(0, 0, 0, 0.78);
          --accent: #8fa8ff;
          --accent-soft: rgba(143, 168, 255, 0.18);
        }

        .panel.is-visible .reader {
          opacity: 1;
          visibility: visible;
          pointer-events: none;
          transform: translateY(0) scale(1);
        }

        .reader:focus,
        .reader:focus-visible {
          outline: none;
        }

        .reader-header {
          pointer-events: auto;
          display: flex;
          align-items: center;
          gap: 8px;
          flex: 0 0 38px;
          min-width: 0;
          padding: 0 4px 0 8px;
          border-bottom: 0;
          opacity: 0.42;
          cursor: grab;
          user-select: none;
          touch-action: none;
          transition: opacity 140ms ease;
        }

        .reader.is-dragging .reader-header {
          cursor: grabbing;
        }

        .reader:hover .reader-header,
        .reader:focus-within .reader-header,
        .reader:hover .reader-footer,
        .reader:focus-within .reader-footer {
          opacity: 1;
        }

        .book-glyph {
          display: grid;
          place-items: center;
          flex: 0 0 auto;
          width: 24px;
          height: 24px;
          border-radius: 0;
          color: var(--accent);
          background: transparent;
        }

        .book-glyph .icon {
          width: 14px;
          height: 14px;
          fill: none;
          stroke: currentColor;
          stroke-width: 1.8;
          stroke-linecap: round;
          stroke-linejoin: round;
        }

        .book-copy {
          display: none;
          flex: 1 1 auto;
          align-items: baseline;
          gap: 8px;
          min-width: 0;
        }

        .book-title,
        .chapter-title {
          overflow: hidden;
          min-width: 0;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .book-title {
          display: none;
          flex: 0 1 auto;
          max-width: 48%;
          color: var(--text);
          font-size: 11px;
          font-weight: 650;
          text-shadow: 0 1px 2px var(--halo), 0 0 8px var(--halo);
        }

        .chapter-title {
          flex: 1 1 auto;
          color: var(--muted);
          font-size: 10px;
          font-weight: 400;
          text-shadow: 0 1px 2px var(--halo), 0 0 8px var(--halo);
        }

        .toolbar {
          display: flex;
          flex: 0 0 auto;
          align-items: center;
          gap: 1px;
          margin-left: auto;
        }

        .icon-button {
          display: grid;
          place-items: center;
          width: 25px;
          height: 25px;
          padding: 0;
          border-radius: 5px;
          color: var(--muted);
          background: transparent;
          cursor: pointer;
        }

        .icon-button:hover {
          color: var(--text);
          background: transparent;
        }

        .icon-button:focus-visible {
          outline: 1px solid var(--accent);
          outline-offset: 1px;
        }

        .icon-button .icon {
          width: 14px;
          height: 14px;
          fill: none;
          stroke: currentColor;
          stroke-width: 1.8;
          stroke-linecap: round;
          stroke-linejoin: round;
          filter: drop-shadow(0 1px 2px var(--halo));
        }

        .reading-page {
          pointer-events: auto;
          flex: 1 1 auto;
          min-height: 0;
          overflow-x: hidden;
          overflow-y: auto;
          padding: 0 13px 0 10px;
          overscroll-behavior: contain;
          scrollbar-width: none;
        }

        .reading-page:focus,
        .reading-page:focus-visible {
          outline: none;
        }

        .reading-page::-webkit-scrollbar {
          display: none;
        }

        .reading-body {
          margin: 0;
          color: var(--text);
          font-family: "Iowan Old Style", "Palatino Linotype", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "SimSun", serif;
          font-size: var(--reader-font-size);
          font-weight: 400;
          line-height: 1.82;
          letter-spacing: 0;
          opacity: var(--reader-opacity);
          overflow-wrap: break-word;
          text-align: justify;
          text-justify: inter-ideograph;
          text-shadow: 0 1px 2px var(--halo), 0 0 9px var(--halo);
          white-space: pre-wrap;
        }

        .reading-body::selection {
          color: var(--text);
          background: var(--accent-soft);
        }

        .reader-footer {
          pointer-events: auto;
          display: flex;
          align-items: center;
          gap: 8px;
          flex: 0 0 34px;
          padding: 0 8px;
          border-top: 0;
          opacity: 0.3;
          transition: opacity 140ms ease;
        }

        .chapter-count {
          flex: 0 0 auto;
          min-width: 43px;
          color: var(--muted);
          font-size: 9px;
          font-variant-numeric: tabular-nums;
          text-shadow: 0 1px 2px var(--halo), 0 0 7px var(--halo);
          text-align: center;
        }

        .progress-rail {
          position: relative;
          flex: 1 1 auto;
          height: 2px;
          overflow: hidden;
          border-radius: 2px;
          background: rgba(125, 125, 125, 0.2);
        }

        .progress-fill {
          display: block;
          width: 0%;
          height: 100%;
          border-radius: inherit;
          background: var(--accent);
          transition: width 120ms linear;
        }

        .chapter-button {
          display: grid;
          place-items: center;
          flex: 0 0 auto;
          width: 23px;
          height: 23px;
          padding: 0;
          border-radius: 4px;
          color: var(--muted);
          background: transparent;
          cursor: pointer;
        }

        .chapter-button:hover:not(:disabled) {
          color: var(--text);
          background: transparent;
        }

        .chapter-button:disabled {
          color: var(--faint);
          cursor: default;
          opacity: 0.42;
        }

        .chapter-button .icon {
          width: 14px;
          height: 14px;
          fill: none;
          stroke: currentColor;
          stroke-width: 1.8;
          stroke-linecap: round;
          stroke-linejoin: round;
          filter: drop-shadow(0 1px 2px var(--halo));
        }

        .resize-handle {
          display: grid;
          place-items: center;
          flex: 0 0 auto;
          width: 19px;
          height: 23px;
          margin-left: 1px;
          padding: 0;
          border: 0;
          border-radius: 3px;
          color: var(--muted);
          background: transparent;
          cursor: nwse-resize;
          touch-action: none;
        }

        .resize-handle:hover {
          color: var(--text);
        }

        .resize-handle .icon {
          width: 12px;
          height: 12px;
          fill: none;
          stroke: currentColor;
          stroke-width: 1.8;
          stroke-linecap: round;
          stroke-linejoin: round;
          filter: drop-shadow(0 1px 2px var(--halo));
        }

        .reader.is-resizing .resize-handle {
          color: var(--text);
        }

        .reader[data-mode="strip"] {
          bottom: 12px;
          width: min(var(--reader-width), calc(100vw - 28px));
          height: min(var(--reader-height), calc(100vh - 26px));
          max-height: calc(100vh - 26px);
          transform: translateY(8px);
        }

        .panel.is-visible .reader[data-mode="strip"] {
          transform: translateY(0);
        }

        .reader[data-mode="strip"] .reader-header {
          flex-basis: 30px;
          padding-left: 10px;
          border-bottom-color: transparent;
        }

        .reader[data-mode="strip"] .book-glyph {
          width: 20px;
          height: 20px;
        }

        .reader[data-mode="strip"] .book-title {
          display: none;
        }

        .reader[data-mode="strip"] .chapter-title {
          max-width: 100%;
          font-size: 9px;
        }

        .reader[data-mode="strip"] .reading-page {
          padding: 0 10px;
        }

        .reader[data-mode="strip"] .reading-body {
          font-size: max(13px, calc(var(--reader-font-size) - 2px));
          line-height: 1.66;
        }

        .reader[data-mode="strip"] .reader-footer {
          flex-basis: 26px;
          padding: 0 6px;
        }

        .mini-reader {
          position: fixed;
          right: 14px;
          bottom: 12px;
          display: grid;
          place-items: center;
          width: 30px;
          height: 30px;
          padding: 0;
          border: 0;
          border-radius: 0;
          color: #3d63ff;
          background: transparent;
          filter: drop-shadow(0 1px 2px rgba(255, 255, 255, 0.82));
          opacity: 0;
          visibility: hidden;
          pointer-events: none;
          transform: scale(0.9);
          transition: opacity 150ms ease, transform 150ms ease, visibility 150ms ease;
          cursor: grab;
          touch-action: manipulation;
        }

        .panel.is-dragging-mini .mini-reader {
          cursor: grabbing;
        }

        .mini-reader[data-side="left"] {
          left: 14px;
          right: auto;
        }

        .mini-reader[data-theme="ink"] {
          color: #a8d4c4;
          filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.8));
        }

        .panel.is-minimized .mini-reader {
          opacity: 0.48;
          visibility: visible;
          pointer-events: auto;
          transform: scale(1);
        }

        .mini-reader:hover {
          opacity: 0.95;
        }

        .mini-reader .icon {
          width: 19px;
          height: 19px;
          fill: none;
          stroke: currentColor;
          stroke-width: 1.7;
          stroke-linecap: round;
          stroke-linejoin: round;
        }

        .notice {
          position: fixed;
          top: 18px;
          right: 18px;
          max-width: min(300px, calc(100vw - 36px));
          padding: 9px 12px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 7px;
          color: #f1f0ea;
          background: rgba(35, 39, 35, 0.95);
          box-shadow: 0 8px 28px rgba(0, 0, 0, 0.2);
          font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          font-size: 11px;
          line-height: 1.4;
          opacity: 0;
          transform: translateY(-4px);
          transition: opacity 140ms ease, transform 140ms ease;
          pointer-events: none;
        }

        .notice.is-visible {
          opacity: 1;
          transform: translateY(0);
        }

        @media (max-width: 640px) {
          .reader[data-mode="window"] {
            top: auto;
            right: 12px;
            left: 12px;
            bottom: 12px;
            width: auto;
            height: min(var(--reader-height), calc(100vh - 24px));
            max-height: calc(100vh - 24px);
          }

          .reader[data-mode="strip"] {
            bottom: 8px;
            right: 8px;
            left: 8px;
            width: calc(100vw - 16px);
            height: min(var(--reader-height), calc(100vh - 16px));
          }

          .book-title {
            max-width: 42%;
          }
        }

        @media (max-height: 520px) {
          .reader[data-mode="strip"] {
            height: 124px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            transition-duration: 0.01ms !important;
          }
        }
      </style>
      <div class="notice" role="status" aria-live="polite"></div>
      <div class="panel">
        <aside class="reader" role="dialog" aria-label="阅读浮层" tabindex="-1">
          <header class="reader-header">
            <span class="book-glyph">${icon("book")}</span>
            <div class="book-copy">
              <span class="book-title">留白阅读</span>
              <span class="chapter-title">未选择书籍</span>
            </div>
            <div class="toolbar">
              <button class="icon-button" type="button" data-action="mode" title="切换形态" aria-label="切换形态"></button>
              <button class="icon-button" type="button" data-action="close" title="关闭窗口并保留小图标" aria-label="关闭窗口并保留小图标">${icon("close")}</button>
            </div>
          </header>
          <main class="reading-page" tabindex="0" aria-label="正文">
            <article class="reading-body"></article>
          </main>
          <footer class="reader-footer">
            <button class="chapter-button" type="button" data-action="previous" title="上一章" aria-label="上一章">${icon("left")}</button>
            <span class="chapter-count">0 / 0</span>
            <div class="progress-rail" aria-hidden="true"><span class="progress-fill"></span></div>
            <button class="chapter-button" type="button" data-action="next" title="下一章" aria-label="下一章">${icon("right")}</button>
            <button class="resize-handle" type="button" title="拖动调整宽高" aria-label="拖动调整宽高">
              <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><polyline points="13 5 19 5 19 11"/><polyline points="11 19 5 19 5 13"/><line x1="19" x2="5" y1="5" y2="19"/></svg>
            </button>
          </footer>
        </aside>
        <button class="mini-reader" type="button" title="显示阅读框" aria-label="显示阅读框">${icon("book")}</button>
      </div>
    `;

    state.host = host;
    state.shadow = shadow;
    state.panel = shadow.querySelector(".panel");
    state.reader = shadow.querySelector(".reader");
    state.miniReader = shadow.querySelector(".mini-reader");

    bindReaderEvents();
    applySettings();
  }

  function pageLooksDark() {
    const parseColor = (value) => {
      const values = value.match(/[\d.]+/g)?.map(Number);
      if (!values || values.length < 3 || (values.length > 3 && values[3] === 0)) {
        return null;
      }
      return values;
    };

    const bodyColor = parseColor(getComputedStyle(document.body).backgroundColor);
    const htmlColor = parseColor(getComputedStyle(document.documentElement).backgroundColor);
    const color = bodyColor || htmlColor;
    if (color) {
      const [red, green, blue] = color;
      return (0.2126 * red + 0.7152 * green + 0.0722 * blue) < 126;
    }
    return matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function normalizeSettings(saved = {}) {
    const settings = { ...DEFAULT_SETTINGS, ...saved };
    if (!Number.isFinite(Number(saved.height))) {
      settings.height = settings.mode === "window" ? 480 : 138;
    }
    settings.width = Number(settings.width) || DEFAULT_SETTINGS.width;
    settings.height = Number(settings.height) || DEFAULT_SETTINGS.height;
    return settings;
  }

  async function saveSettings() {
    const settings = normalizeSettings(state.settings);
    state.settings = settings;
    await Promise.allSettled([
      chrome.storage.local.set({ settings }),
      chrome.storage.sync.set({ settings })
    ]);
  }

  async function readPersistedSettings() {
    const localStored = await chrome.storage.local.get("settings");
    if (localStored.settings) {
      return normalizeSettings(localStored.settings);
    }
    const synced = await chrome.storage.sync.get("settings").catch(() => ({}));
    const settings = normalizeSettings(synced.settings || {});
    chrome.storage.local.set({ settings }).catch(() => {});
    return settings;
  }

  function applySettings() {
    if (!state.reader) {
      return;
    }

    const settings = normalizeSettings(state.settings);
    state.settings = settings;
    state.reader.dataset.mode = settings.mode;
    state.reader.dataset.side = settings.side;
    const resolvedTheme = settings.theme === "auto"
      ? (pageLooksDark() ? "ink" : "paper")
      : settings.theme;
    state.reader.dataset.theme = resolvedTheme;
    if (state.miniReader) {
      state.miniReader.dataset.theme = resolvedTheme;
      state.miniReader.dataset.side = settings.side;
    }
    state.reader.style.setProperty("--reader-width", `${settings.width}px`);
    state.reader.style.setProperty("--reader-height", `${settings.height}px`);
    state.reader.style.setProperty("--reader-opacity", String(settings.opacity / 100));
    state.reader.style.setProperty("--reader-font-size", `${settings.fontSize}px`);

    const modeButton = state.shadow.querySelector('[data-action="mode"]');
    const isWindowMode = settings.mode === "window";
    modeButton.innerHTML = icon(isWindowMode ? "strip" : "window");
    modeButton.title = isWindowMode ? "切换为底栏" : "切换为浮窗";
    modeButton.setAttribute("aria-label", modeButton.title);
    applyReaderPosition(settings);
    syncVisualState();

    if (state.book && state.isOpen) {
      const expectedPosition = {
        lineIndex: state.lineIndex,
        scrollRatio: state.scrollRatio
      };
      requestAnimationFrame(() => {
        if (!state.book || !state.isOpen || !state.reader) {
          return;
        }
        state.syncingProgress = true;
        restoreReadingPosition(expectedPosition);
        window.setTimeout(() => {
          state.syncingProgress = false;
        }, 120);
      });
    }
  }

  function applyReaderPosition(settings) {
    const reader = state.reader;
    if (!reader) {
      return;
    }
    const margin = 8;
    const position = settings.position;
    const hasCustomPosition = position
      && Number.isFinite(Number(position.xRatio))
      && Number.isFinite(Number(position.yRatio));
    if (hasCustomPosition) {
      reader.dataset.positionMode = "free";
      const width = Math.max(240, Math.min(Number(settings.width) || 720, innerWidth - margin * 2));
      reader.style.width = `${width}px`;
      reader.style.right = "auto";
      reader.style.bottom = "auto";
      const height = reader.offsetHeight || (settings.mode === "strip" ? 138 : Math.min(innerHeight * 0.62, 600));
      const maxLeft = Math.max(margin, innerWidth - width - margin);
      const maxTop = Math.max(margin, innerHeight - height - margin);
      const xRatio = Math.max(0, Math.min(1, Number(position.xRatio)));
      const yRatio = Math.max(0, Math.min(1, Number(position.yRatio)));
      reader.style.left = `${margin + (maxLeft - margin) * xRatio}px`;
      reader.style.top = `${margin + (maxTop - margin) * yRatio}px`;
    } else {
      reader.dataset.positionMode = "docked";
      for (const property of ["left", "top", "right", "bottom", "width"]) {
        reader.style.removeProperty(property);
      }
    }

    const mini = state.miniReader;
    if (!mini) {
      return;
    }
    const savedMiniPosition = settings.miniPosition;
    const miniHasOwnPosition = savedMiniPosition
      && Number.isFinite(Number(savedMiniPosition.xRatio))
      && Number.isFinite(Number(savedMiniPosition.yRatio));
    const miniPosition = miniHasOwnPosition ? savedMiniPosition : (hasCustomPosition ? position : null);
    if (miniPosition) {
      const iconSize = 30;
      const iconMaxLeft = Math.max(margin, innerWidth - iconSize - margin);
      const iconMaxTop = Math.max(margin, innerHeight - iconSize - margin);
      const xRatio = Math.max(0, Math.min(1, Number(miniPosition.xRatio)));
      const yRatio = Math.max(0, Math.min(1, Number(miniPosition.yRatio)));
      mini.dataset.positionMode = "free";
      mini.style.left = `${margin + (iconMaxLeft - margin) * xRatio}px`;
      mini.style.top = `${margin + (iconMaxTop - margin) * yRatio}px`;
      mini.style.right = "auto";
      mini.style.bottom = "auto";
    } else {
      mini.dataset.positionMode = "docked";
      for (const property of ["left", "top", "right", "bottom"]) {
        mini.style.removeProperty(property);
      }
    }
  }

  function syncVisualState() {
    if (!state.panel) {
      return;
    }
    const minimized = Boolean(state.settings.minimized);
    const enabled = state.settings.enabled !== false;
    state.panel.classList.toggle("is-visible", state.isOpen && enabled && !minimized);
    state.panel.classList.toggle("is-minimized", state.isOpen && enabled && minimized);
  }

  function fitPageToLines() {
    const page = state.shadow?.querySelector(".reading-page");
    const body = state.shadow?.querySelector(".reading-body");
    if (!page || !body || !page.isConnected || page.clientHeight <= 0) {
      return { page, lineHeight: 0, padTop: 0, maxScroll: 0 };
    }
    const lineHeight = Number.parseFloat(getComputedStyle(body).lineHeight);
    if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
      return { page, lineHeight: 0, padTop: 0, maxScroll: Math.max(0, page.scrollHeight - page.clientHeight) };
    }
    const header = state.shadow.querySelector(".reader-header");
    const footer = state.shadow.querySelector(".reader-footer");
    const availableHeight = Math.max(
      0,
      state.reader.clientHeight - (header?.offsetHeight || 0) - (footer?.offsetHeight || 0)
    );
    const visibleLines = Math.max(1, Math.floor(availableHeight / lineHeight));
    const fittedHeight = Math.min(availableHeight, visibleLines * lineHeight);
    page.style.flex = `0 0 ${fittedHeight}px`;
    page.style.height = `${fittedHeight}px`;
    page.style.marginTop = "auto";
    page.style.marginBottom = "auto";
    page.style.paddingTop = "0";
    page.style.paddingBottom = "0";
    return {
      page,
      lineHeight,
      padTop: 0,
      maxScroll: Math.max(0, page.scrollHeight - page.clientHeight)
    };
  }

  function clampScrollRatio(value) {
    return Math.max(0, Math.min(1, Number(value) || 0));
  }

  function normalizeLineIndex(value) {
    const raw = value;
    if (raw === undefined || raw === null || raw === "" || !Number.isFinite(Number(raw))) {
      return null;
    }
    return Math.max(0, Math.min(10000000, Math.trunc(Number(raw))));
  }

  function getLineIndexFromScroll(metrics, scrollTop = metrics.page?.scrollTop || 0) {
    if (!metrics.page || metrics.lineHeight <= 0) {
      return normalizeLineIndex(state.lineIndex);
    }
    const top = Math.max(0, Number(scrollTop) || 0);
    if (metrics.maxScroll > 0 && metrics.maxScroll - top <= 2) {
      return Math.ceil(metrics.maxScroll / metrics.lineHeight);
    }
    if (top <= 0.5) {
      return 0;
    }
    return Math.round(top / metrics.lineHeight);
  }

  function captureScrollProgress() {
    const page = state.shadow?.querySelector(".reading-page");
    const body = state.shadow?.querySelector(".reading-body");
    if (!page || !body || page.clientHeight <= 0) {
      return {
        lineIndex: normalizeLineIndex(state.lineIndex),
        scrollRatio: clampScrollRatio(state.scrollRatio)
      };
    }
    const lineHeight = Number.parseFloat(getComputedStyle(body).lineHeight);
    const maxScroll = Math.max(0, page.scrollHeight - page.clientHeight);
    const metrics = { page, lineHeight, maxScroll };
    const lineIndex = getLineIndexFromScroll(metrics, page.scrollTop);
    if (lineIndex !== null) {
      state.lineIndex = lineIndex;
    }
    state.scrollRatio = maxScroll > 2 ? clampScrollRatio(page.scrollTop / maxScroll) : 0;
    return {
      lineIndex: normalizeLineIndex(state.lineIndex),
      scrollRatio: state.scrollRatio
    };
  }

  function snapScrollToLine() {
    const metrics = fitPageToLines();
    if (!metrics.page || metrics.lineHeight <= 0) {
      return metrics;
    }
    const wasAtBottom = metrics.maxScroll - metrics.page.scrollTop <= 2;
    const wasAtTop = metrics.page.scrollTop <= 0.5;
    let target = Math.round(metrics.page.scrollTop / metrics.lineHeight) * metrics.lineHeight;
    if (wasAtBottom) {
      target = metrics.maxScroll;
    } else if (wasAtTop) {
      target = 0;
    }
    target = Math.min(metrics.maxScroll, Math.max(0, target));
    state.isSnappingScroll = true;
    if (Math.abs(metrics.page.scrollTop - target) > 0.5) {
      metrics.page.scrollTop = target;
    }
    state.lineIndex = getLineIndexFromScroll(metrics, target);
    state.scrollRatio = metrics.maxScroll > 0 ? target / metrics.maxScroll : 0;
    updateProgressUI();
    window.clearTimeout(state.snapTimer);
    state.snapTimer = window.setTimeout(() => {
      state.isSnappingScroll = false;
      state.snapTimer = null;
    }, 60);
    return metrics;
  }

  function restoreReadingPosition(position = {}) {
    const metrics = fitPageToLines();
    if (!metrics.page || metrics.page.clientHeight <= 0) {
      return metrics;
    }
    const requestedLine = normalizeLineIndex(position.lineIndex);
    const fallbackRatio = clampScrollRatio(position.scrollRatio ?? state.scrollRatio);
    state.lineIndex = requestedLine;
    state.scrollRatio = fallbackRatio;
    let target = metrics.maxScroll * fallbackRatio;
    if (requestedLine !== null && metrics.lineHeight > 0) {
      target = requestedLine * metrics.lineHeight;
    }
    target = Math.min(metrics.maxScroll, Math.max(0, target));
    if (Math.abs(metrics.page.scrollTop - target) > 0.5) {
      metrics.page.scrollTop = target;
    }
    if (metrics.lineHeight > 0) {
      return snapScrollToLine();
    }
    captureScrollProgress();
    updateProgressUI();
    return metrics;
  }

  function updateProgressUI() {
    if (!state.shadow || !state.book) {
      return;
    }

    const count = state.book.chapters.length;
    const overall = count > 0
      ? Math.max(0, Math.min(1, (state.chapterIndex + state.scrollRatio) / count))
      : 0;
    state.shadow.querySelector(".chapter-count").textContent = `${state.chapterIndex + 1} / ${count}`;
    state.shadow.querySelector(".progress-fill").style.width = `${overall * 100}%`;
    state.shadow.querySelector('[data-action="previous"]').disabled = state.chapterIndex <= 0;
    state.shadow.querySelector('[data-action="next"]').disabled = state.chapterIndex >= count - 1;
  }

  function renderChapter(progress = { lineIndex: state.lineIndex, scrollRatio: state.scrollRatio }) {
    if (!state.reader || !state.book) {
      return;
    }

    const chapter = state.book.chapters[state.chapterIndex];
    if (!chapter) {
      return;
    }

    state.shadow.querySelector(".book-title").textContent = state.book.title || "未命名";
    state.shadow.querySelector(".chapter-title").textContent = chapter.title || `第 ${state.chapterIndex + 1} 章`;
    state.shadow.querySelector(".reading-body").textContent = chapter.text;

    const page = state.shadow.querySelector(".reading-page");
    page.scrollTop = 0;
    fitPageToLines();
    state.lineIndex = normalizeLineIndex(progress?.lineIndex);
    state.scrollRatio = clampScrollRatio(progress?.scrollRatio ?? 0);
    const requestedPosition = {
      lineIndex: state.lineIndex,
      scrollRatio: state.scrollRatio
    };
    updateProgressUI();
    restoreReadingPosition(requestedPosition);

    requestAnimationFrame(() => {
      if (!state.reader || !state.book || !page.isConnected) {
        return;
      }
      restoreReadingPosition({
        lineIndex: state.lineIndex,
        scrollRatio: state.scrollRatio
      });
    });
  }

  function normalizeProgress(progress = {}) {
    return {
      chapter: Math.max(0, Math.trunc(Number(progress.chapter) || 0)),
      lineIndex: normalizeLineIndex(progress.lineIndex),
      scrollRatio: clampScrollRatio(progress.scrollRatio),
      revision: Math.max(0, Number(progress.revision) || 0),
      updatedAt: Math.max(0, Number(progress.updatedAt) || 0),
      writerId: typeof progress.writerId === "string" ? progress.writerId : ""
    };
  }

  function isNewerProgress(progress) {
    return progress.revision > state.progressRevision
      || (progress.revision === state.progressRevision && progress.updatedAt > state.progressUpdatedAt);
  }

  async function persistProgress({ snap = true, position = null } = {}) {
    window.clearTimeout(state.saveTimer);
    state.saveTimer = null;
    if (!state.book?.id) {
      state.progressDirty = false;
      return null;
    }
    if (position) {
      state.lineIndex = normalizeLineIndex(position.lineIndex);
      state.scrollRatio = clampScrollRatio(position.scrollRatio ?? state.scrollRatio);
    } else if (snap && !document.hidden) {
      snapScrollToLine();
    } else {
      captureScrollProgress();
    }
    const bookId = state.book.id;
    const lineIndex = normalizeLineIndex(state.lineIndex);
    const scrollRatio = clampScrollRatio(state.scrollRatio);
    const chapter = state.chapterIndex;
    const writeSeq = ++state.progressWriteSeq;
    state.progressDirty = false;
    const writeTask = (async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: "SAVE_PROGRESS",
          bookId,
          chapter,
          lineIndex,
          scrollRatio,
          writerId: state.instanceId
        });
        if (!response?.ok || !response.progress) {
          throw new Error(response?.error || "保存进度失败");
        }
        if (state.book?.id === bookId) {
          state.progressRevision = Math.max(state.progressRevision, Number(response.progress.revision) || 0);
          state.progressUpdatedAt = Math.max(state.progressUpdatedAt, Number(response.progress.updatedAt) || 0);
        }
        return response.progress;
      } catch (error) {
        if (writeSeq === state.progressWriteSeq && state.book?.id === bookId) {
          state.progressDirty = true;
        }
        throw error;
      }
    })();
    state.progressWrites.add(writeTask);
    try {
      return await writeTask;
    } finally {
      state.progressWrites.delete(writeTask);
    }
  }

  function focusReadingPage() {
    const page = state.shadow?.querySelector(".reading-page") || state.reader;
    if (page && typeof page.focus === "function") {
      page.focus({ preventScroll: true });
    }
  }

  function blurReaderFocus() {
    const active = state.shadow?.activeElement;
    if (active && typeof active.blur === "function") {
      active.blur();
    }
  }

  function queueProgressSave(delay = 160) {
    state.progressDirty = true;
    window.clearTimeout(state.saveTimer);
    state.saveTimer = window.setTimeout(() => {
      persistProgress().catch(() => {});
    }, delay);
  }

  function scheduleProgressSave() {
    if (state.syncingProgress || state.isSnappingScroll) {
      return;
    }
    captureScrollProgress();
    state.progressDirty = true;
    updateProgressUI();
    queueProgressSave(170);
  }

  function showNotice(message) {
    createHost();
    const notice = state.shadow.querySelector(".notice");
    window.clearTimeout(state.noticeTimer);
    notice.textContent = message;
    notice.classList.add("is-visible");
    state.noticeTimer = window.setTimeout(() => {
      notice.classList.remove("is-visible");
    }, 2200);
  }

  async function hydrateBook(bookId = "") {
    const token = ++state.loadToken;
    const [context, persistedSettings] = await Promise.all([
      chrome.storage.local.get("activeBookId"),
      readPersistedSettings()
    ]);
    state.settings = persistedSettings;
    applySettings();

    const targetId = bookId || context.activeBookId || "";
    if (!targetId) {
      showNotice("书架为空，请先导入一本书");
      return false;
    }

    const bookKey = `book:${targetId}`;
    const progressKey = `progress:${targetId}`;
    const stored = await chrome.storage.local.get([bookKey, progressKey, "library"]);
    if (token !== state.loadToken) {
      return false;
    }

    const book = stored[bookKey];
    if (!book?.chapters?.length) {
      showNotice("这本书的数据已失效，请重新导入");
      return false;
    }

    const progress = normalizeProgress(stored[progressKey] || {});
    const chapters = book.chapters;
    state.book = book;
    state.meta = (stored.library || []).find((item) => item.id === targetId) || null;
    state.chapterIndex = Math.max(0, Math.min(chapters.length - 1, Number(progress.chapter) || 0));
    state.lineIndex = progress.lineIndex;
    state.scrollRatio = progress.scrollRatio;
    state.progressRevision = progress.revision;
    state.progressUpdatedAt = progress.updatedAt;
    state.progressDirty = false;
    return true;
  }

  function applyProgress(progress) {
    if (!state.book || !state.shadow) {
      return;
    }
    const chapters = state.book.chapters;
    const nextChapter = Math.max(0, Math.min(chapters.length - 1, Number(progress.chapter) || 0));
    const chapterChanged = nextChapter !== state.chapterIndex;
    const applyToken = ++state.progressApplyToken;
    state.syncingProgress = true;
    state.chapterIndex = nextChapter;
    state.lineIndex = normalizeLineIndex(progress.lineIndex);
    state.scrollRatio = clampScrollRatio(progress.scrollRatio);
    if (chapterChanged) {
      renderChapter(progress);
      requestAnimationFrame(() => {
        if (state.progressApplyToken === applyToken) {
          state.syncingProgress = false;
        }
      });
    } else {
      updateProgressUI();
      restoreReadingPosition(progress);
      if (state.progressApplyToken === applyToken) {
        state.syncingProgress = false;
      }
    }
  }

  function openReader(persistVisible = true) {
    createHost();
    applySettings();
    if (state.settings.enabled === false) {
      syncVisualState();
      return;
    }
    state.isOpen = true;
    syncVisualState();
    if (state.settings.minimized) {
      if (persistVisible) {
        chrome.storage.local.set({ readerVisible: true }).catch(() => {});
      }
      return;
    }
    state.syncingProgress = true;
    renderChapter({ lineIndex: state.lineIndex, scrollRatio: state.scrollRatio });
    focusReadingPage();
    window.setTimeout(() => {
      if (!state.isOpen) {
        state.syncingProgress = false;
        return;
      }
      const page = state.shadow?.querySelector(".reading-page");
      if (page) {
        restoreReadingPosition({ lineIndex: state.lineIndex, scrollRatio: state.scrollRatio });
      }
      window.setTimeout(() => {
        state.syncingProgress = false;
      }, 180);
    }, 80);
    if (persistVisible) {
      chrome.storage.local.set({ readerVisible: true }).catch(() => {});
    }
  }

  async function showReader(bookId = "", persistVisible = true) {
    createHost();
    try {
      const loaded = await hydrateBook(bookId);
      if (!loaded || state.settings.enabled === false) {
        return false;
      }
      openReader(persistVisible);
      return true;
    } catch (error) {
      console.error(error);
      showNotice("读取失败，请刷新页面后重试");
      return false;
    }
  }

  function closeReader(persistVisible = true) {
    const wasOpen = state.isOpen;
    const shouldPersist = wasOpen && state.progressDirty;
    const position = wasOpen
      ? captureScrollProgress()
      : { lineIndex: state.lineIndex, scrollRatio: state.scrollRatio };
    state.isOpen = false;
    blurReaderFocus();
    state.syncingProgress = true;
    window.clearTimeout(state.saveTimer);
    state.saveTimer = null;
    syncVisualState();
    if (shouldPersist) {
      persistProgress({ snap: false, position }).catch(() => {});
    }
    if (persistVisible) {
      chrome.storage.local.set({ readerVisible: false }).catch(() => {});
    }
    window.setTimeout(() => {
      state.syncingProgress = false;
    }, 650);
  }

  async function minimizeReader() {
    if (!state.isOpen || state.settings.minimized) {
      return;
    }
    const shouldPersist = state.progressDirty;
    const position = captureScrollProgress();
    blurReaderFocus();
    state.settings = normalizeSettings({ ...state.settings, minimized: true });
    applySettings();
    if (shouldPersist) {
      persistProgress({ snap: false, position }).catch(() => {});
    }
    await saveSettings().catch(() => {});
  }

  async function restoreReader() {
    if (state.settings.enabled === false) {
      return;
    }
    if (!state.isOpen) {
      await showReader("", true);
      return;
    }
    state.settings = normalizeSettings({ ...state.settings, minimized: false });
    applySettings();
    state.syncingProgress = true;
    renderChapter({ lineIndex: state.lineIndex, scrollRatio: state.scrollRatio });
    focusReadingPage();
    window.setTimeout(() => {
      if (!state.isOpen || state.settings.minimized) {
        state.syncingProgress = false;
        return;
      }
      restoreReadingPosition({ lineIndex: state.lineIndex, scrollRatio: state.scrollRatio });
      window.setTimeout(() => {
        state.syncingProgress = false;
      }, 180);
    }, 80);
    await saveSettings().catch(() => {});
  }

  async function changeChapter(offset, fromScroll = false) {
    if (!state.book || state.chapterTurnBusy) {
      return false;
    }
    const nextIndex = state.chapterIndex + offset;
    if (nextIndex < 0 || nextIndex >= state.book.chapters.length) {
      return false;
    }
    state.chapterTurnBusy = true;
    try {
      state.chapterIndex = nextIndex;
      const targetPosition = {
        lineIndex: fromScroll && offset < 0 ? null : 0,
        scrollRatio: fromScroll && offset < 0 ? 1 : 0
      };
      state.progressDirty = true;
      renderChapter(targetPosition);
      await persistProgress({
        snap: false,
        position: { lineIndex: state.lineIndex, scrollRatio: state.scrollRatio }
      }).catch(() => {});
      return true;
    } finally {
      window.setTimeout(() => {
        state.chapterTurnBusy = false;
      }, 140);
    }
  }

  function handleReaderWheel(event) {
    if (!state.book || state.book.chapters.length < 2) {
      return;
    }
    const page = event.currentTarget;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? page.clientHeight : 1;
    const pixelDelta = event.deltaY * unit;
    if (!pixelDelta) {
      return;
    }
    const direction = pixelDelta > 0 ? 1 : -1;
    const maxScroll = Math.max(0, page.scrollHeight - page.clientHeight);
    const atBottom = maxScroll - page.scrollTop <= 1.5;
    const atTop = page.scrollTop <= 0.5;
    const atEdge = (direction > 0 && atBottom) || (direction < 0 && atTop);
    if (!atEdge) {
      state.wheelAccumulator = 0;
      state.lastWheelDirection = 0;
      return;
    }

    event.preventDefault();
    const now = Date.now();
    if (now - state.lastChapterTurnAt < 850) {
      return;
    }
    if (state.lastWheelDirection !== direction) {
      state.lastWheelDirection = direction;
      state.wheelAccumulator = 0;
    }
    state.wheelAccumulator += Math.abs(pixelDelta);
    if (state.wheelAccumulator < 80) {
      return;
    }
    state.wheelAccumulator = 0;
    const nextIndex = state.chapterIndex + direction;
    if (nextIndex < 0 || nextIndex >= state.book.chapters.length) {
      return;
    }
    state.lastChapterTurnAt = now;
    changeChapter(direction, true).catch(() => {});
  }

  function classifyKeyboardTarget(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
    const editableSelector = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='searchbox'], [role='combobox'], [role='slider'], [role='spinbutton']";
    const controlSelector = "video, audio, [role='listbox'], [role='menu'], [role='menuitem'], [role='tab']";
    const activationSelector = "button, a[href], summary, [role='button'], [role='link']";
    for (const node of path) {
      if (!(node instanceof Element)) {
        continue;
      }
      if (node === document.body || node === document.documentElement) {
        break;
      }
      if (node.matches(editableSelector) || node.closest(editableSelector)) {
        return "editable";
      }
      if (node.matches(controlSelector) || node.closest(controlSelector)) {
        return "control";
      }
      if (node.matches(activationSelector) || node.closest(activationSelector)) {
        return "activation";
      }
    }
    return "reading";
  }

  function getReaderKeyboardAction(event) {
    const isSpace = event.key === " " || event.key === "Spacebar" || event.code === "Space";
    const targetKind = classifyKeyboardTarget(event);
    if (targetKind === "editable" || targetKind === "control") {
      return "";
    }
    if (targetKind === "activation" && isSpace) {
      return "";
    }
    if (isSpace) {
      return event.shiftKey ? "page-up" : "page-down";
    }
    if (event.key === "PageDown") {
      return "page-down";
    }
    if (event.key === "PageUp") {
      return "page-up";
    }
    if (event.shiftKey) {
      return "";
    }
    if (event.key === "ArrowDown") {
      return "line-down";
    }
    if (event.key === "ArrowUp") {
      return "line-up";
    }
    if (event.key === "Home") {
      return "chapter-start";
    }
    if (event.key === "End") {
      return "chapter-end";
    }
    return "";
  }

  function scrollReadingPageTo(targetTop) {
    const metrics = fitPageToLines();
    if (!metrics.page || metrics.page.clientHeight <= 0) {
      return;
    }
    const target = Math.min(metrics.maxScroll, Math.max(0, targetTop));
    if (Math.abs(metrics.page.scrollTop - target) > 0.5) {
      metrics.page.scrollTop = target;
    }
    snapScrollToLine();
    queueProgressSave(150);
  }

  function performKeyboardScroll(action) {
    if (state.chapterTurnBusy) {
      return;
    }
    const metrics = fitPageToLines();
    if (!metrics.page || metrics.page.clientHeight <= 0 || !state.book) {
      return;
    }
    const lineHeight = metrics.lineHeight > 0 ? metrics.lineHeight : 24;
    const scrollTop = metrics.page.scrollTop;
    const maxScroll = metrics.maxScroll;
    const atTop = scrollTop <= 0.5;
    const atBottom = maxScroll - scrollTop <= 2;

    if (action === "line-down" || action === "page-down") {
      if (atBottom) {
        turnChapterFromKeyboard(1, true);
        return;
      }
    } else if (action === "line-up" || action === "page-up") {
      if (atTop) {
        turnChapterFromKeyboard(-1, true);
        return;
      }
    } else if (action === "chapter-start") {
      scrollReadingPageTo(0);
      return;
    } else if (action === "chapter-end") {
      scrollReadingPageTo(maxScroll);
      return;
    }

    const visibleLines = Math.max(1, Math.round(metrics.page.clientHeight / lineHeight));
    const pageLines = Math.max(1, visibleLines - 1);
    let deltaLines = 0;
    if (action === "line-down") {
      deltaLines = 1;
    } else if (action === "line-up") {
      deltaLines = -1;
    } else if (action === "page-down") {
      deltaLines = pageLines;
    } else if (action === "page-up") {
      deltaLines = -pageLines;
    }
    if (!deltaLines) {
      return;
    }

    let target = scrollTop + deltaLines * lineHeight;
    if (target >= maxScroll - 0.5) {
      target = maxScroll;
    } else if (target <= 0.5) {
      target = 0;
    } else {
      target = Math.round(target / lineHeight) * lineHeight;
    }
    scrollReadingPageTo(target);
  }

  function turnChapterFromKeyboard(offset, fromScroll) {
    if (!state.book || state.chapterTurnBusy) {
      return;
    }
    const nextIndex = state.chapterIndex + offset;
    if (nextIndex < 0 || nextIndex >= state.book.chapters.length) {
      return;
    }
    state.lastChapterTurnAt = Date.now();
    changeChapter(offset, fromScroll).catch(() => {});
  }

  function handleReaderKeydown(event) {
    if (!state.isOpen || state.settings.enabled === false || state.settings.minimized || !state.book) {
      return;
    }
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const action = getReaderKeyboardAction(event);
    if (!action) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    performKeyboardScroll(action);
  }

  async function toggleMode() {
    const nextMode = state.settings.mode === "window" ? "strip" : "window";
    let nextHeight = Number(state.settings.height) || DEFAULT_SETTINGS.height;
    if (nextMode === "window" && nextHeight < 220) {
      nextHeight = 480;
    } else if (nextMode === "strip" && nextHeight > 300) {
      nextHeight = 138;
    }
    state.settings = normalizeSettings({ ...state.settings, mode: nextMode, height: nextHeight });
    applySettings();
    await saveSettings();
  }

  function beginDrag(event) {
    if (event.button !== 0 || event.target.closest("button") || !state.reader) {
      return;
    }
    const rect = state.reader.getBoundingClientRect();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    state.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
      handle
    };
    event.preventDefault();
  }

  function moveDrag(event) {
    const drag = state.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 3) {
      return;
    }
    drag.moved = true;
    state.reader.classList.add("is-dragging");
    const margin = 8;
    const maxLeft = Math.max(margin, innerWidth - drag.width - margin);
    const maxTop = Math.max(margin, innerHeight - drag.height - margin);
    const left = Math.max(margin, Math.min(maxLeft, drag.originLeft + deltaX));
    const top = Math.max(margin, Math.min(maxTop, drag.originTop + deltaY));
    state.reader.style.left = `${left}px`;
    state.reader.style.top = `${top}px`;
    state.reader.style.right = "auto";
    state.reader.style.bottom = "auto";
  }

  function endDrag(event) {
    const drag = state.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (drag.handle.hasPointerCapture(event.pointerId)) {
      drag.handle.releasePointerCapture(event.pointerId);
    }
    state.reader.classList.remove("is-dragging");
    state.drag = null;
    if (!drag.moved) {
      return;
    }
    const rect = state.reader.getBoundingClientRect();
    const margin = 8;
    const xRange = Math.max(1, innerWidth - rect.width - margin * 2);
    const yRange = Math.max(1, innerHeight - rect.height - margin * 2);
    state.settings = {
      ...state.settings,
      position: {
        xRatio: Math.max(0, Math.min(1, (rect.left - margin) / xRange)),
        yRatio: Math.max(0, Math.min(1, (rect.top - margin) / yRange))
      }
    };
    saveSettings().catch(() => {});
  }

  function beginResize(event) {
    if (event.button !== 0 || !state.reader) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const rect = state.reader.getBoundingClientRect();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    state.resizeDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: rect.width,
      height: rect.height,
      left: rect.left,
      top: rect.top,
      position: captureScrollProgress(),
      moved: false,
      handle
    };
  }

  function moveResize(event) {
    const drag = state.resizeDrag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 2) {
      return;
    }
    drag.moved = true;
    state.reader.classList.add("is-resizing");
    const margin = 8;
    const minWidth = 320;
    const minHeight = state.settings.mode === "strip" ? 110 : 220;
    const maxWidth = Math.max(minWidth, Math.min(1200, innerWidth - drag.left - margin));
    const maxHeight = Math.max(minHeight, Math.min(820, innerHeight - drag.top - margin));
    const width = Math.max(minWidth, Math.min(maxWidth, drag.width + deltaX));
    const height = Math.max(minHeight, Math.min(maxHeight, drag.height + deltaY));
    state.reader.dataset.positionMode = "free";
    state.reader.style.left = `${drag.left}px`;
    state.reader.style.top = `${drag.top}px`;
    state.reader.style.right = "auto";
    state.reader.style.bottom = "auto";
    state.reader.style.width = `${width}px`;
    state.reader.style.height = `${height}px`;
    state.syncingProgress = true;
    restoreReadingPosition(drag.position);
    window.setTimeout(() => {
      if (!state.resizeDrag) {
        state.syncingProgress = false;
      }
    }, 90);
  }

  function endResize(event) {
    const drag = state.resizeDrag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (drag.handle.hasPointerCapture(event.pointerId)) {
      drag.handle.releasePointerCapture(event.pointerId);
    }
    state.reader.classList.remove("is-resizing");
    state.resizeDrag = null;
    if (!drag.moved) {
      state.syncingProgress = false;
      return;
    }
    const rect = state.reader.getBoundingClientRect();
    const margin = 8;
    const xRange = Math.max(1, innerWidth - rect.width - margin * 2);
    const yRange = Math.max(1, innerHeight - rect.height - margin * 2);
    state.settings = normalizeSettings({
      ...state.settings,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      position: {
        xRatio: Math.max(0, Math.min(1, (rect.left - margin) / xRange)),
        yRatio: Math.max(0, Math.min(1, (rect.top - margin) / yRange))
      }
    });
    saveSettings()
      .catch(() => {})
      .finally(() => {
        state.syncingProgress = false;
      });
  }

  function beginMiniDrag(event) {
    if (event.button !== 0 || !state.miniReader) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const rect = state.miniReader.getBoundingClientRect();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    state.miniDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
      handle
    };
  }

  function moveMiniDrag(event) {
    const drag = state.miniDrag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 3) {
      return;
    }
    drag.moved = true;
    state.panel.classList.add("is-dragging-mini");
    const margin = 8;
    const maxLeft = Math.max(margin, innerWidth - drag.width - margin);
    const maxTop = Math.max(margin, innerHeight - drag.height - margin);
    const left = Math.max(margin, Math.min(maxLeft, drag.left + deltaX));
    const top = Math.max(margin, Math.min(maxTop, drag.top + deltaY));
    state.miniReader.style.left = `${left}px`;
    state.miniReader.style.top = `${top}px`;
    state.miniReader.style.right = "auto";
    state.miniReader.style.bottom = "auto";
  }

  function endMiniDrag(event) {
    const drag = state.miniDrag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (drag.handle.hasPointerCapture(event.pointerId)) {
      drag.handle.releasePointerCapture(event.pointerId);
    }
    state.miniDrag = null;
    state.panel.classList.remove("is-dragging-mini");
    if (!drag.moved) {
      restoreReader().catch(() => {});
      return;
    }
    const rect = state.miniReader.getBoundingClientRect();
    const margin = 8;
    const xRange = Math.max(1, innerWidth - rect.width - margin * 2);
    const yRange = Math.max(1, innerHeight - rect.height - margin * 2);
    state.settings = normalizeSettings({
      ...state.settings,
      miniPosition: {
        xRatio: Math.max(0, Math.min(1, (rect.left - margin) / xRange)),
        yRatio: Math.max(0, Math.min(1, (rect.top - margin) / yRange))
      }
    });
    saveSettings().catch(() => {});
  }

  function bindReaderEvents() {
    window.addEventListener("keydown", handleReaderKeydown, true);
    state.reader.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) {
        return;
      }

      const action = button.dataset.action;
      if (action === "close") {
        minimizeReader().catch(() => {});
      } else if (action === "mode") {
        toggleMode().catch(() => {});
      } else if (action === "previous") {
        changeChapter(-1).catch(() => {});
      } else if (action === "next") {
        changeChapter(1).catch(() => {});
      }
    });

    state.reader.addEventListener("dblclick", (event) => {
      if (event.target.closest("button")) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      minimizeReader().catch(() => {});
    });
    state.miniReader.addEventListener("pointerdown", beginMiniDrag);
    state.miniReader.addEventListener("pointermove", moveMiniDrag);
    state.miniReader.addEventListener("pointerup", endMiniDrag);
    state.miniReader.addEventListener("pointercancel", endMiniDrag);
    state.miniReader.addEventListener("click", (event) => {
      if (event.detail !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      restoreReader().catch(() => {});
    });

    const readingPage = state.shadow.querySelector(".reading-page");
    readingPage.addEventListener("scroll", scheduleProgressSave, { passive: true });
    readingPage.addEventListener("wheel", handleReaderWheel, { passive: false });
    const header = state.shadow.querySelector(".reader-header");
    header.addEventListener("pointerdown", beginDrag);
    header.addEventListener("pointermove", moveDrag);
    header.addEventListener("pointerup", endDrag);
    header.addEventListener("pointercancel", endDrag);
    const resizeHandle = state.shadow.querySelector(".resize-handle");
    resizeHandle.addEventListener("pointerdown", beginResize);
    resizeHandle.addEventListener("pointermove", moveResize);
    resizeHandle.addEventListener("pointerup", endResize);
    resizeHandle.addEventListener("pointercancel", endResize);
    state.shadow.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeReader();
      }
    });
  }

  window.addEventListener("resize", () => {
    if (!state.isOpen || !state.book) {
      return;
    }
    const position = {
      lineIndex: normalizeLineIndex(state.lineIndex),
      scrollRatio: clampScrollRatio(state.scrollRatio)
    };
    window.clearTimeout(state.resizeTimer);
    state.resizeTimer = window.setTimeout(() => {
      if (!state.isOpen || !state.book) {
        return;
      }
      applySettings();
      state.syncingProgress = true;
      restoreReadingPosition(position);
      window.setTimeout(() => {
        state.syncingProgress = false;
      }, 140);
    }, 120);
  });

  async function syncProgressFromGlobal() {
    if (state.progressWrites.size) {
      await Promise.allSettled([...state.progressWrites]);
    }
    if (!state.book?.id) {
      await syncGlobalReader();
      return;
    }
    const bookId = state.book.id;
    const progressKey = `progress:${bookId}`;
    const [context, stored] = await Promise.all([
      chrome.storage.local.get(["activeBookId", "readerVisible"]),
      chrome.storage.local.get(progressKey)
    ]);
    if (state.book?.id !== bookId) {
      return;
    }
    if (
      state.settings.enabled === false
      || context.readerVisible !== true
      || context.activeBookId !== bookId
    ) {
      await syncGlobalReader();
      return;
    }
    const progress = normalizeProgress(stored[progressKey] || {});
    const isNewer = isNewerProgress(progress);
    if (isNewer) {
      state.progressRevision = progress.revision;
      state.progressUpdatedAt = progress.updatedAt;
    }
    if (
      state.isOpen
      && !state.progressDirty
      && state.progressWrites.size === 0
      && progress.writerId !== state.instanceId
      && (isNewer || progress.revision === state.progressRevision)
    ) {
      applyProgress(progress);
    }
  }

  async function syncGlobalReader() {
    if (state.progressDirty && state.book?.id) {
      await persistProgress({ snap: false }).catch(() => {});
    }
    if (state.progressWrites.size) {
      await Promise.allSettled([...state.progressWrites]);
    }
    const [context, persistedSettings] = await Promise.all([
      chrome.storage.local.get(["activeBookId", "readerVisible"]),
      readPersistedSettings()
    ]);
    state.settings = persistedSettings;
    applySettings();

    if (state.settings.enabled === false) {
      closeReader(false);
      return false;
    }

    if (context.readerVisible !== true) {
      closeReader(false);
      return false;
    }

    if (!context.activeBookId) {
      closeReader(false);
      return false;
    }
    const loaded = await hydrateBook(context.activeBookId);
    if (!loaded) {
      closeReader(false);
      return false;
    }
    if (state.isOpen) {
      renderChapter({ lineIndex: state.lineIndex, scrollRatio: state.scrollRatio });
    } else {
      openReader(false);
    }
    return true;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    (async () => {
      if (message?.type === "TOGGLE_READER") {
        if (state.settings.enabled === false) {
          return;
        }
        if (state.isOpen) {
          closeReader();
        } else {
          await showReader();
        }
      } else if (message?.type === "OPEN_READER") {
        if (state.settings.enabled === false) {
          return;
        }
        await showReader(message.bookId || "");
      } else if (message?.type === "CLOSE_READER") {
        closeReader();
      }
    })()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        console.error(error);
        showNotice("阅读器暂时不可用");
        sendResponse({ ok: false, error: error.message });
      });
    return true;
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }

    if (changes.settings?.newValue) {
      const wasEnabled = state.settings.enabled !== false;
      state.settings = { ...DEFAULT_SETTINGS, ...changes.settings.newValue };
      applySettings();
      if (wasEnabled !== (state.settings.enabled !== false)) {
        syncGlobalReader().catch(() => {});
      }
    }

    if (changes.activeBookId || changes.readerVisible) {
      syncGlobalReader().catch(() => {});
    }

    if (state.book?.id) {
      const progressKey = `progress:${state.book.id}`;
      const progress = changes[progressKey]?.newValue;
      if (progress) {
        const normalized = normalizeProgress(progress);
        if (isNewerProgress(normalized)) {
          state.progressRevision = normalized.revision;
          state.progressUpdatedAt = normalized.updatedAt;
          if (
            state.isOpen
            && !state.progressDirty
            && state.progressWrites.size === 0
            && normalized.writerId !== state.instanceId
          ) {
            applyProgress(normalized);
          }
        }
      }
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (state.progressDirty && state.book?.id) {
        persistProgress({ snap: false }).catch(() => {});
      }
      return;
    }
    syncProgressFromGlobal().catch(() => {});
  });

  window.addEventListener("focus", () => {
    if (!document.hidden) {
      syncProgressFromGlobal().catch(() => {});
    }
  });

  window.addEventListener("pagehide", () => {
    if (state.isOpen && state.progressDirty) {
      persistProgress({ snap: false }).catch(() => {});
    }
  });

  syncGlobalReader().catch(() => {});
})();
