(function () {
  const BLOCK_TAGS = new Set([
    "address", "article", "aside", "blockquote", "div", "dl", "dt", "dd",
    "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6",
    "header", "hr", "li", "main", "nav", "ol", "p", "pre", "section",
    "table", "td", "th", "tr", "ul"
  ]);

  function normalizeText(text) {
    return text
      .replace(/\r\n?/g, "\n")
      .replace(/\u00a0/g, " ")
      .replace(/[\t\f\v]+/g, " ")
      .replace(/ +\n/g, "\n")
      .replace(/\n +/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function getChapterTitle(line, fallback) {
    const clean = line.replace(/^[\s#*]+|[\s#*]+$/g, "").trim();
    return clean.length > 0 && clean.length <= 80 ? clean : fallback;
  }

  function splitLongText(text, targetLength = 6200) {
    const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
    if (paragraphs.length < 2) {
      return [text];
    }

    const chunks = [];
    let current = "";
    for (const paragraph of paragraphs) {
      if (current && current.length + paragraph.length + 2 > targetLength) {
        chunks.push(current);
        current = paragraph;
      } else {
        current += `${current ? "\n\n" : ""}${paragraph}`;
      }
    }
    if (current) {
      chunks.push(current);
    }
    return chunks;
  }

  function splitTextIntoChapters(rawText, filename) {
    const text = normalizeText(rawText);
    if (!text) {
      throw new Error("文件中没有可阅读的文字");
    }

    const lines = text.split("\n");
    const headingPattern = /^(?:第[零〇一二三四五六七八九十百千万两\d]+[章节卷回部篇]|chapter\s+\d+|序章|楔子|尾声|后记).*$/i;
    const starts = [];

    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (trimmed && trimmed.length <= 80 && headingPattern.test(trimmed)) {
        starts.push(index);
      }
    });

    if (starts.length >= 2) {
      const chapters = [];
      for (let index = 0; index < starts.length; index += 1) {
        const start = starts[index];
        const end = starts[index + 1] ?? lines.length;
        const body = normalizeText(lines.slice(start + 1, end).join("\n"));
        chapters.push({
          title: getChapterTitle(lines[start], `第 ${chapters.length + 1} 章`),
          text: body || getChapterTitle(lines[start], `第 ${chapters.length + 1} 章`)
        });
      }
      return chapters;
    }

    const chunks = splitLongText(text);
    const baseTitle = filename.replace(/\.(txt|md|text)$/i, "") || "未命名";
    return chunks.map((chunk, index) => {
      const firstLine = chunk.split("\n").find((line) => line.trim());
      return {
        title: chunks.length === 1
          ? getChapterTitle(firstLine || "", baseTitle)
          : `${baseTitle} · ${index + 1}`,
        text: chunk
      };
    });
  }

  function resolveZipPath(baseFile, relativeHref) {
    const decodedHref = decodeURIComponent(relativeHref.split("#")[0]);
    const baseParts = baseFile.split("/").slice(0, -1);
    const hrefParts = decodedHref.split("/");

    for (const part of hrefParts) {
      if (!part || part === ".") {
        continue;
      }
      if (part === "..") {
        baseParts.pop();
      } else {
        baseParts.push(part);
      }
    }
    return baseParts.join("/");
  }

  function firstByLocalName(document, localName) {
    const elements = document.getElementsByTagName("*");
    for (const element of elements) {
      if (element.localName?.toLowerCase() === localName.toLowerCase()) {
        return element;
      }
    }
    return null;
  }

  function elementsByLocalName(root, localName) {
    return Array.from(root.getElementsByTagName("*")).filter(
      (element) => element.localName?.toLowerCase() === localName.toLowerCase()
    );
  }

  function elementText(root, localName) {
    const element = elementsByLocalName(root, localName)[0];
    return element?.textContent?.trim() || "";
  }

  function htmlToText(html, fallbackTitle) {
    const document = new DOMParser().parseFromString(html, "text/html");
    document.querySelectorAll("script, style, svg, nav, noscript, template").forEach((node) => node.remove());

    const title = document.querySelector("h1, h2, h3")?.textContent?.trim()
      || document.querySelector("title")?.textContent?.trim()
      || fallbackTitle;
    const body = document.body;
    if (!body) {
      return { title, text: "" };
    }

    const walker = document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const parts = [];
    let node = walker.currentNode;

    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.nodeValue.replace(/\s+/g, " "));
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === "BR") {
          parts.push("\n");
        } else if (BLOCK_TAGS.has(node.tagName.toLowerCase())) {
          if (parts.length && !parts[parts.length - 1].endsWith("\n")) {
            parts.push("\n");
          }
        }
      }
      node = walker.nextNode();
    }

    return {
      title,
      text: normalizeText(parts.join(""))
    };
  }

  async function parseEpub(file) {
    if (typeof JSZip === "undefined") {
      throw new Error("未加载 EPUB 解析组件");
    }

    const zip = await JSZip.loadAsync(file);
    if (zip.file("META-INF/encryption.xml")) {
      throw new Error("暂不支持带 DRM 加密的 EPUB");
    }

    const containerFile = zip.file("META-INF/container.xml");
    if (!containerFile) {
      throw new Error("EPUB 缺少 container.xml");
    }

    const containerXml = await containerFile.async("string");
    const containerDocument = new DOMParser().parseFromString(containerXml, "application/xml");
    const rootfile = firstByLocalName(containerDocument, "rootfile");
    const opfPath = rootfile?.getAttribute("full-path");
    if (!opfPath) {
      throw new Error("EPUB 缺少内容清单");
    }

    const opfFile = zip.file(opfPath);
    if (!opfFile) {
      throw new Error("无法读取 EPUB 内容清单");
    }

    const opfXml = await opfFile.async("string");
    const opfDocument = new DOMParser().parseFromString(opfXml, "application/xml");
    const manifestItems = elementsByLocalName(opfDocument, "item");
    const spineItems = elementsByLocalName(opfDocument, "itemref");
    const manifest = new Map();

    manifestItems.forEach((item) => {
      const id = item.getAttribute("id");
      const href = item.getAttribute("href");
      if (id && href) {
        manifest.set(id, {
          href: resolveZipPath(opfPath, href),
          mediaType: item.getAttribute("media-type") || ""
        });
      }
    });

    const chapters = [];
    for (const spineItem of spineItems) {
      if (spineItem.getAttribute("linear") === "no") {
        continue;
      }
      const manifestItem = manifest.get(spineItem.getAttribute("idref"));
      if (!manifestItem || !/xhtml|html|xml/i.test(manifestItem.mediaType)) {
        continue;
      }

      const chapterFile = zip.file(manifestItem.href);
      if (!chapterFile) {
        continue;
      }

      const chapterHtml = await chapterFile.async("string");
      const fallbackTitle = `第 ${chapters.length + 1} 章`;
      const chapter = htmlToText(chapterHtml, fallbackTitle);
      if (chapter.text.length < 10) {
        continue;
      }

      const chapterTitle = chapter.title || fallbackTitle;
      let chapterText = chapter.text;
      if (chapterTitle && chapterText.startsWith(chapterTitle)) {
        const withoutHeading = chapterText.slice(chapterTitle.length).replace(/^\s+/, "");
        if (withoutHeading.length >= 10) {
          chapterText = withoutHeading;
        }
      }
      chapters.push({
        title: chapterTitle,
        text: chapterText
      });
    }

    if (!chapters.length) {
      throw new Error("EPUB 中没有可阅读的正文");
    }

    const title = elementText(opfDocument, "title") || file.name.replace(/\.epub$/i, "");
    const author = elementText(opfDocument, "creator");
    return {
      title,
      author,
      format: "EPUB",
      chapters
    };
  }

  async function parseFile(file) {
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    if (extension === "epub") {
      return parseEpub(file);
    }
    if (["txt", "text", "md", "markdown"].includes(extension) || file.type.startsWith("text/")) {
      const rawText = await file.text();
      return {
        title: file.name.replace(/\.(txt|text|md|markdown)$/i, "") || "未命名",
        author: "",
        format: extension === "md" || extension === "markdown" ? "MD" : "TXT",
        chapters: splitTextIntoChapters(rawText, file.name)
      };
    }
    throw new Error("请选择 TXT、Markdown 或 EPUB 文件");
  }

  window.LeafBookParser = {
    parseFile,
    splitTextIntoChapters
  };
})();
