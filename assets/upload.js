/* ============================================================
  丽泽 — 上传中心逻辑（原生 JS，无依赖）
   ============================================================ */
(() => {
  "use strict";

  const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
  const ALLOWED_EXT = new Set(["pdf", "png", "jpg", "jpeg", "webp", "gif", "doc", "docx", "ppt", "pptx", "zip", "rar", "7z", "txt", "md", "html", "htm", "csv"]);
  const MAX_SIZE = 200 * 1024 * 1024;
  const LS_LANG = "annales-lang";
  const LS_COURSE = "annales-upload-course";

  const state = {
    lang: "zh",
    courses: {},
    taxonomy: { semesters: [], subjects: [], categories: [] },
    queue: [],
    busy: false,
    readOnly: !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
  };

  const $ = (sel) => document.querySelector(sel);
  const el = {
    langBtns: document.querySelectorAll(".lang-switch button"),
    semesterSelect: $("#semesterSelect"),
    subjectSelect: $("#subjectSelect"),
    categorySelect: $("#categorySelect"),
    courseSelect: $("#courseSelect"),
    customCourseField: $("#customCourseField"),
    customCourseInput: $("#customCourseInput"),
    chapterInput: $("#chapterInput"),
    yearInput: $("#yearInput"),
    dropzone: $("#dropzone"),
    fileInput: $("#fileInput"),
    queue: $("#queue"),
    queueEmpty: $("#queueEmpty"),
    uploadBtn: $("#uploadBtn"),
    clearBtn: $("#clearBtn"),
    status: $("#uploadStatus")
  };

  let nextId = 1;

  /* ---------------- 工具 ---------------- */

  function t(key) {
    const dict = window.I18N[state.lang] || window.I18N.zh;
    return dict[key] ?? key;
  }

  function taxLabel(kind, key) {
    if (!key) return "";
    const entry = (state.taxonomy[kind] || []).find((x) => x.key === key);
    if (entry && state.lang === "fr") return entry.fr || key;
    return key;
  }

  function extOf(name) {
    const m = /\.([^.]+)$/.exec(String(name || ""));
    return m ? m[1].toLowerCase() : "";
  }

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function setStatus(text, cls) {
    el.status.textContent = text || "";
    el.status.className = `upload-status${cls ? ` ${cls}` : ""}`;
  }

  /* ---------------- i18n ---------------- */

  function applyI18n() {
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "fr";
    document.title = t("uploadPageTitle");

    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
    el.langBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.lang === state.lang));
    });

    localStorage.setItem(LS_LANG, state.lang);
  }

  function setLang(lang) {
    if (lang !== "fr" && lang !== "zh") return;
    if (lang === state.lang) return;
    state.lang = lang;
    applyI18n();
    renderSelects();
    renderQueue();
  }

  /* ---------------- 下拉选项 ---------------- */

  function fillSelector(kind, select, placeholderKey) {
    const previous = select.value;
    select.innerHTML = "";
    const ph = document.createElement("option");
    ph.value = "";
    ph.textContent = t(placeholderKey);
    select.appendChild(ph);
    for (const entry of state.taxonomy[kind] || []) {
      const opt = document.createElement("option");
      opt.value = entry.key;
      opt.textContent = taxLabel(kind, entry.key);
      select.appendChild(opt);
    }
    if (previous && [...select.options].some((o) => o.value === previous)) select.value = previous;
  }

  function courseLabel(code) {
    const meta = state.courses[code] || {};
    const name = state.lang === "fr" ? (meta.name || meta.nameZh) : (meta.nameZh || meta.name);
    return name ? `${code} · ${name}` : code;
  }

  function syncCustomField() {
    el.customCourseField.hidden = el.courseSelect.value !== "__custom__";
  }

  function renderCourseOptions() {
    const sel = el.courseSelect;
    const previous = sel.value;
    sel.innerHTML = "";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = t("uploadTypeAuto") === "自动" ? "（可选，不指定课程）" : "（optionnel）";
    sel.appendChild(placeholder);

    for (const code of Object.keys(state.courses).sort()) {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = courseLabel(code);
      sel.appendChild(opt);
    }

    const custom = document.createElement("option");
    custom.value = "__custom__";
    custom.textContent = t("uploadCustomCourse");
    sel.appendChild(custom);

    const saved = localStorage.getItem(LS_COURSE) || "";
    const wanted = previous || saved;
    if (wanted && [...sel.options].some((o) => o.value === wanted)) {
      sel.value = wanted;
    }
    syncCustomField();
  }

  function renderSelects() {
    fillSelector("semesters", el.semesterSelect, "uploadChooseSemester");
    fillSelector("subjects", el.subjectSelect, "uploadChooseSubject");
    fillSelector("categories", el.categorySelect, "uploadChooseCategory");
    renderCourseOptions();
  }

  function getCourse() {
    const v = el.courseSelect.value;
    if (v === "__custom__") {
      return el.customCourseInput.value.trim().toUpperCase().replace(/\s+/g, "");
    }
    return v;
  }

  /* ---------------- 队列 ---------------- */

  function renderQueue() {
    el.queue.innerHTML = "";
    el.queueEmpty.hidden = state.queue.length > 0;

    for (const item of state.queue) {
      const row = document.createElement("div");
      row.className = "upload-item";

      const ext = extOf(item.file.name);
      if (item.url) {
        const img = document.createElement("img");
        img.className = "upload-thumb";
        img.src = item.url;
        img.alt = "";
        row.appendChild(img);
      } else {
        const extBox = document.createElement("span");
        extBox.className = "upload-ext";
        extBox.textContent = (ext || "FILE").toUpperCase();
        row.appendChild(extBox);
      }

      const main = document.createElement("div");
      main.className = "upload-item-main";
      const name = document.createElement("div");
      name.className = "upload-item-name";
      name.textContent = item.file.name;
      name.title = item.file.name;
      const meta = document.createElement("div");
      meta.className = "upload-item-meta";
      meta.textContent = formatSize(item.file.size);
      main.append(name, meta);
      row.appendChild(main);

      const st = document.createElement("span");
      st.className = `upload-item-status ${item.status}`;
      if (item.status === "pending") {
        st.textContent = "";
      } else if (item.status === "uploading") {
        st.textContent = t("uploadItemUploading");
      } else if (item.status === "done") {
        st.textContent = t("uploadItemDone");
      } else {
        st.textContent = item.error || t("uploadItemError");
        st.title = item.error || "";
      }
      row.appendChild(st);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-btn upload-item-remove";
      remove.textContent = "✕";
      remove.setAttribute("aria-label", t("uploadRemove"));
      remove.title = t("uploadRemove");
      remove.disabled = state.busy;
      remove.addEventListener("click", () => removeItem(item.id));
      row.appendChild(remove);

      el.queue.appendChild(row);
    }

    const hasPending = state.queue.some((q) => q.status === "pending" || q.status === "error");
    el.uploadBtn.disabled = state.busy || !hasPending || state.readOnly;
    el.clearBtn.disabled = state.busy || state.queue.length === 0;
    el.fileInput.disabled = state.busy;
  }

  function removeItem(id) {
    if (state.busy) return;
    const idx = state.queue.findIndex((q) => q.id === id);
    if (idx < 0) return;
    const [item] = state.queue.splice(idx, 1);
    if (item.url) URL.revokeObjectURL(item.url);
    renderQueue();
  }

  function clearAll() {
    if (state.busy) return;
    for (const item of state.queue) {
      if (item.url) URL.revokeObjectURL(item.url);
    }
    state.queue = [];
    setStatus("");
    renderQueue();
  }

  let skippedType = 0;
  let skippedBig = 0;

  function addFiles(fileList) {
    if (state.busy || state.readOnly) {
      if (state.readOnly) setStatus(t("uploadReadOnly"), "error");
      return;
    }
    const files = Array.from(fileList || []);
    skippedType = 0;
    skippedBig = 0;

    for (const original of files) {
      let name = original.name || "";
      let ext = extOf(name);

      if (!name) {
        const mimeExt = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf" })[original.type] || "bin";
        name = `paste-${Date.now()}.${mimeExt}`;
        ext = mimeExt;
      }
      if (!ALLOWED_EXT.has(ext)) {
        skippedType += 1;
        continue;
      }
      if (original.size > MAX_SIZE) {
        skippedBig += 1;
        continue;
      }

      const dup = state.queue.some((q) => q.file.name === name && q.file.size === original.size);
      if (dup) continue;

      let file = original;
      if (file.name !== name) {
        try {
          file = new File([original], name, { type: original.type, lastModified: original.lastModified || Date.now() });
        } catch {
          file = original;
        }
      }

      state.queue.push({
        id: nextId++,
        file,
        url: IMAGE_EXTS.has(ext) ? URL.createObjectURL(file) : null,
        status: "pending",
        error: ""
      });
    }

    const notes = [];
    if (skippedType) notes.push(`${skippedType} ${t("uploadInvalidType")}`);
    if (skippedBig) notes.push(`${skippedBig} ${t("uploadBigFile")}`);
    if (notes.length) setStatus(notes.join(" · "), "error");
    else setStatus("");

    renderQueue();
  }

  /* ---------------- 上传 ---------------- */

  async function uploadAll() {
    if (state.busy) return;
    if (state.readOnly) {
      setStatus(t("uploadReadOnly"), "error");
      return;
    }

    const semester = el.semesterSelect.value;
    const subject = el.subjectSelect.value;
    const category = el.categorySelect.value;
    if (!semester || !subject || !category) {
      setStatus(t("uploadNeedPath"), "error");
      if (!semester) el.semesterSelect.focus();
      else if (!subject) el.subjectSelect.focus();
      else el.categorySelect.focus();
      return;
    }

    const course = getCourse();
    const pending = state.queue.filter((q) => q.status === "pending" || q.status === "error");
    if (!pending.length) return;

    const year = el.yearInput.value.trim();

    state.busy = true;
    if (course) localStorage.setItem(LS_COURSE, course);
    let ok = 0;
    let fail = 0;
    const total = pending.length;

    renderQueue();
    setStatus(`${t("uploadProgress")} 0/${total}`, "");

    for (const item of pending) {
      item.status = "uploading";
      item.error = "";
      renderQueue();

      try {
        const q = new URLSearchParams();
        q.set("semester", semester);
        q.set("subject", subject);
        q.set("category", category);
        q.set("name", item.file.name);
        if (course) q.set("course", course);
        const chapter = el.chapterInput ? el.chapterInput.value.trim() : "";
        if (chapter) q.set("chapter", chapter);
        if (year) q.set("year", year);

        const res = await fetch(`api/upload?${q.toString()}`, {
          method: "POST",
          body: item.file,
          cache: "no-store"
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        if (data.ok) {
          item.status = "done";
          ok += 1;
        } else {
          item.status = "error";
          item.error = data.error || `HTTP ${res.status}`;
          fail += 1;
        }
      } catch (err) {
        item.status = "error";
        item.error = String(err && err.message ? err.message : err);
        fail += 1;
      }

      renderQueue();
      setStatus(`${t("uploadProgress")} ${ok + fail}/${total}`, "");
    }

    state.busy = false;
    renderQueue();

    if (fail) {
      setStatus(`${t("uploadStatusDone")} ${ok}/${total} · ${t("uploadStatusError")}`, "error");
    } else {
      setStatus(`${t("uploadStatusDone")} ${ok}/${total}`, "ok");
    }
  }

  /* ---------------- 绑定 ---------------- */

  function bind() {
    el.langBtns.forEach((btn) => {
      btn.addEventListener("click", () => setLang(btn.dataset.lang));
    });

    el.courseSelect.addEventListener("change", syncCustomField);

    el.dropzone.addEventListener("click", () => {
      if (!state.busy) el.fileInput.click();
    });
    el.dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!state.busy) el.fileInput.click();
      }
    });

    el.dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.dropzone.classList.add("dragover");
    });
    el.dropzone.addEventListener("dragleave", () => {
      el.dropzone.classList.remove("dragover");
    });
    el.dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      el.dropzone.classList.remove("dragover");
      addFiles(e.dataTransfer ? e.dataTransfer.files : []);
    });

    el.fileInput.addEventListener("change", () => {
      addFiles(el.fileInput.files);
      el.fileInput.value = "";
    });

    document.addEventListener("paste", (e) => {
      const files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) {
        e.preventDefault();
        addFiles(files);
      }
    });

    el.uploadBtn.addEventListener("click", uploadAll);
    el.clearBtn.addEventListener("click", clearAll);
  }

  /* ---------------- 启动 ---------------- */

  async function loadData() {
    const bust = `?v=${Date.now()}`;
    try {
      const res = await fetch(`data/courses.json${bust}`, { cache: "no-store" });
      state.courses = res.ok ? await res.json() : {};
    } catch {
      state.courses = {};
    }
    try {
      const res = await fetch(`data/taxonomy.json${bust}`, { cache: "no-store" });
      state.taxonomy = res.ok ? await res.json() : { semesters: [], subjects: [], categories: [] };
    } catch {
      state.taxonomy = { semesters: [], subjects: [], categories: [] };
    }
    renderSelects();
  }

  function init() {
    const saved = localStorage.getItem(LS_LANG);
    state.lang = saved === "fr" || saved === "zh" ? saved : "zh";
    applyI18n();
    bind();
    renderQueue();
    loadData();
    if (state.readOnly) {
      el.dropzone.setAttribute("aria-disabled", "true");
      el.dropzone.style.opacity = ".55";
      setStatus(t("uploadReadOnly"), "error");
    }
  }

  init();
})();
