/* ============================================================
  丽泽 — 前端逻辑（原生 JS，无依赖）
   ============================================================ */
(() => {
  "use strict";

  const PREVIEWABLE = new Set(["pdf", "png", "jpg", "jpeg", "webp", "gif", "html", "htm", "svg"]);
  const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg"]);
  const TEXT_EXTS = new Set(["txt", "m", "tex", "md", "csv", "url", "json"]);
  const AUDIO_EXTS = new Set(["wav", "mp3", "ogg", "m4a", "flac"]);
  // 来源优先级：ISEP 的排前面，UTT 等外部学校的排最后
  const SOURCE_RANK = { ISEP: 0, UTT: 2 };
  const LS_LANG = "annales-lang";
  const LS_DOWNLOAD_AGREED = "isep-download-agreed-v1";
  const IS_LOCAL = ["127.0.0.1", "localhost", "[::1]", "::1"].includes(location.hostname);
  const STATIC_MODE = window.ISEP_STATIC === true;
  const ADMIN_TOKEN_KEY = "isep-admin-token";
  const GITHUB_OWNER = "2162588905ynh-ux";
  const GITHUB_REPO = "lize";
  const GITHUB_BRANCH = "main";
  const GITHUB_TOKEN_KEY = "isep-github-token";
  const CATEGORY_TYPES = {
    "试卷": "examen", "课件": "cours", "笔记": "notes", "练习": "exercice",
    "实验": "tp", "项目": "projet", "教材": "livre", "截图": "autre", "其他": "autre"
  };

  const state = {
    lang: "zh",
    papers: [],
    courses: {},
    taxonomy: { semesters: [], subjects: [], categories: [] },
    query: "",
    semester: "",
    subject: "",
    year: "",
    category: "all",
    generatedAt: null,
    batchMode: false,
    batchDeleting: false,
    visibleIds: [],
    selected: new Set(),
    expanded: new Set(),
    focus: null,
    scrollToKey: null
  };

  const $ = (sel) => document.querySelector(sel);
  const el = {
    search: $("#search"),
    langBtns: document.querySelectorAll(".lang-switch button"),
    statTotal: $("#statTotal"),
    statCourses: $("#statCourses"),
    statYears: $("#statYears"),
    filterSemester: $("#filterSemester"),
    filterSubject: $("#filterSubject"),
    filterYear: $("#filterYear"),
    chips: $("#categoryChips"),
    rescan: $("#rescan"),
    batchToggle: $("#batchToggle"),
    batchBar: $("#batchBar"),
    batchCount: $("#batchCount"),
    batchSelectAll: $("#batchSelectAll"),
    batchClear: $("#batchClear"),
    batchDelete: $("#batchDelete"),
    grid: $("#grid"),
    tree: $("#tree"),
    breadcrumb: $("#breadcrumb"),
    empty: $("#empty"),
    resultCount: $("#resultCount"),
    builtAt: $("#builtAt"),
    viewer: $("#viewer"),
    viewerType: $("#viewerType"),
    viewerTitle: $("#viewerTitle"),
    viewerSub: $("#viewerSub"),
    pdfBox: $("#pdfBox"),
    viewerImage: $("#viewerImage"),
    viewerFrame: $("#viewerFrame"),
    viewerText: $("#viewerText"),
    viewerAudio: $("#viewerAudio"),
    viewerFallback: $("#viewerFallback"),
    viewerReadonly: $("#viewerReadonly"),
    viewerDownload: $("#viewerDownload"),
    viewerOpen: $("#viewerOpen"),
    viewerClose: $("#viewerClose"),
    pdfTools: $("#pdfTools"),
    pdfSearchInput: $("#pdfSearchInput"),
    pdfSearchPrev: $("#pdfSearchPrev"),
    pdfSearchNext: $("#pdfSearchNext"),
    pdfSearchInfo: $("#pdfSearchInfo"),
    editDialog: $("#editDialog"),
    editForm: $("#editForm"),
    editType: $("#editType"),
    editDialogTitle: $("#editDialogTitle"),
    editCurrent: $("#editCurrent"),
    editClose: $("#editClose"),
    editTitleInput: $("#editTitleInput"),
    editFilenameInput: $("#editFilenameInput"),
    editSemester: $("#editSemester"),
    editSubject: $("#editSubject"),
    editCategory: $("#editCategory"),
    editCourseInput: $("#editCourseInput"),
    editYearInput: $("#editYearInput"),
    editAcademicYearInput: $("#editAcademicYearInput"),
    editCourseNameInput: $("#editCourseNameInput"),
    editCourseNameZhInput: $("#editCourseNameZhInput"),
    editSourceInput: $("#editSourceInput"),
    editChapterInput: $("#editChapterInput"),
    editTagsInput: $("#editTagsInput"),
    editRemoteHint: $("#editRemoteHint"),
    editPathPreview: $("#editPathPreview"),
    editError: $("#editError"),
    editSave: $("#editSave"),
    editCancel: $("#editCancel"),
    disclaimerDialog: $("#disclaimerDialog"),
    disclaimerClose: $("#disclaimerClose"),
    disclaimerDecline: $("#disclaimerDecline"),
    disclaimerAgree: $("#disclaimerAgree"),
    disclaimerOpeners: document.querySelectorAll(".disclaimer-open"),
    buildTag: $("#buildTag")
  };

  let editingPaper = null;
  let editSaving = false;
  let pendingDownloadAction = null;

  /* ---------------- i18n / 分类标签 ---------------- */

  function t(key) {
    const dict = window.I18N[state.lang] || window.I18N.zh;
    return dict[key] ?? key;
  }

  function taxLabel(kind, key) {
    if (!key) return "";
    const list = state.taxonomy[kind] || [];
    const entry = list.find((x) => x.key === key);
    if (entry && state.lang === "fr") return entry.fr || key;
    return key;
  }

  function taxKeys(kind) {
    const list = state.taxonomy[kind] || [];
    return list.map((x) => x.key);
  }

  function orderedKeys(kind, present) {
    const order = taxKeys(kind);
    const extra = [...present].filter((k) => !order.includes(k)).sort();
    return order.filter((k) => present.has(k)).concat(extra);
  }

  function applyI18n() {
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "fr";
    document.title = t("pageTitle");

    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
    document.querySelectorAll("[data-i18n-title]").forEach((node) => {
      node.title = t(node.dataset.i18nTitle);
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
    renderFilters();
    render();
  }

  /* ---------------- 数据 ---------------- */

  function courseLabel(code) {
    const meta = state.courses[code] || {};
    const name = state.lang === "fr" ? (meta.name || meta.nameZh) : (meta.nameZh || meta.name);
    return name ? `${code} · ${name}` : code;
  }

  function courseNameOnly(p) {
    const meta = state.courses[p.course] || {};
    const custom = state.lang === "fr" ? (p.courseName || p.courseNameZh) : (p.courseNameZh || p.courseName);
    if (custom) return custom;
    return state.lang === "fr" ? (meta.name || "") : (meta.nameZh || "");
  }

  function categoryLabel(p) {
    if (p.category) return taxLabel("categories", p.category);
    return t(`type_${p.type || "autre"}`) || p.type || "autre";
  }

  function yearLabel(p) {
    if (p.academicYear) return p.academicYear;
    return typeof p.year === "number" ? String(p.year) : "";
  }

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  async function loadData() {
    const bust = `?v=${Date.now()}`;
    let idx;
    try {
      const res = await fetch(`data/index.json${bust}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      idx = await res.json();
    } catch (err) {
      showFatal(
        state.lang === "fr"
          ? "Impossible de lire data/index.json. Lancez node tools/build-index.mjs, puis servez le site via node serve.mjs (n'ouvrez pas index.html en double-clic)."
          : "读取 data/index.json 失败。请先运行 node tools/build-index.mjs 生成索引，再用 node serve.mjs 启动本地服务器打开（不要双击 index.html）。"
      );
      return;
    }

    state.papers = Array.isArray(idx.papers) ? idx.papers : [];
    state.generatedAt = idx.generatedAt || null;
    const validIds = new Set(state.papers.map((p) => p.id));
    for (const id of [...state.selected]) {
      if (!validIds.has(id)) state.selected.delete(id);
    }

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

    renderFilters();
    renderStats();
    render();
    maybeOpenFromHash();

    if (state.generatedAt) {
      const d = new Date(state.generatedAt);
      el.builtAt.textContent = Number.isNaN(d.getTime())
        ? ""
        : d.toLocaleString(state.lang === "zh" ? "zh-CN" : "fr-FR", {
            year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit"
          });
    }
  }

  /* ---------------- 筛选控件 ---------------- */

  function fillSelect(select, options, current) {
    select.innerHTML = "";
    const all = document.createElement("option");
    all.value = "";
    all.textContent = t("all");
    select.appendChild(all);
    for (const { value, label } of options) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      select.appendChild(opt);
    }
    select.value = current;
    if (select.value !== current) select.value = "";
  }

  function renderFilters() {
    const semPresent = new Set(state.papers.map((p) => p.semester).filter(Boolean));
    const subPresent = new Set(state.papers.map((p) => p.subject).filter(Boolean));
    const catPresent = new Set(state.papers.map((p) => p.category).filter(Boolean));
    const years = [...new Set(state.papers.map((p) => p.year).filter((y) => typeof y === "number"))]
      .sort((a, b) => b - a);
    const hasUnknownYear = state.papers.some((p) => typeof p.year !== "number");

    if (state.semester && !semPresent.has(state.semester)) state.semester = "";
    if (state.subject && !subPresent.has(state.subject)) state.subject = "";
    if (state.year && state.year !== "none" && !years.includes(Number(state.year))) state.year = "";
    if (state.category !== "all" && !catPresent.has(state.category)) state.category = "all";

    fillSelect(
      el.filterSemester,
      orderedKeys("semesters", semPresent).map((k) => ({ value: k, label: taxLabel("semesters", k) })),
      state.semester
    );
    fillSelect(
      el.filterSubject,
      orderedKeys("subjects", subPresent).map((k) => ({ value: k, label: taxLabel("subjects", k) })),
      state.subject
    );
    const yearOpts = years.map((y) => ({ value: String(y), label: String(y) }));
    if (hasUnknownYear) yearOpts.push({ value: "none", label: t("yearUnknown") });
    fillSelect(el.filterYear, yearOpts, state.year);

    const order = ["all", ...orderedKeys("categories", catPresent)];
    el.chips.innerHTML = "";
    for (const cat of order) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.category = cat;
      btn.setAttribute("aria-pressed", String(state.category === cat));
      btn.textContent = cat === "all" ? t("all") : taxLabel("categories", cat);
      btn.addEventListener("click", () => {
        state.category = cat;
        resetBrowse();
        renderFilters();
        render();
      });
      el.chips.appendChild(btn);
    }
  }

  function renderStats() {
    const courses = new Set(state.papers.map((p) => p.course || p.subject).filter(Boolean));
    const years = new Set(state.papers.map((p) => p.year).filter((y) => typeof y === "number"));
    el.statTotal.textContent = String(state.papers.length);
    el.statCourses.textContent = String(courses.size);
    el.statYears.textContent = String(years.size);
  }

  /* ---------------- 渲染 ---------------- */

  function rankOf(kind, key) {
    const i = taxKeys(kind).indexOf(key);
    return i < 0 ? 999 : i;
  }

  function sourceRank(p) {
    const s = String(p.source || "").toUpperCase();
    if (s === "ISEP") return 0;
    if (s === "UTT") return 2;
    return 1;
  }

  function matches(p) {
    if (state.semester && p.semester !== state.semester) return false;
    if (state.subject && p.subject !== state.subject) return false;

    if (state.year === "none" && typeof p.year === "number") return false;
    if (state.year && state.year !== "none" && String(p.year) !== state.year) return false;

    if (state.category !== "all" && p.category !== state.category) return false;

    if (!state.query) return true;
    const q = state.query.toLowerCase();
    const meta = state.courses[p.course] || {};
    const haystack = [
      p.title, p.course, p.year, p.academicYear, p.type,
      p.semester, p.subject, p.category, p.source,
      p.chapter,
      p.courseName, p.courseNameZh,
      meta.name, meta.nameZh,
      ...(p.tags || [])
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(q);
  }

  function sortPapers(a, b) {
    const ra = sourceRank(a), rb = sourceRank(b);
    if (ra !== rb) return ra - rb;
    const sa = rankOf("semesters", a.semester), sb = rankOf("semesters", b.semester);
    if (sa !== sb) return sa - sb;
    const ua = rankOf("subjects", a.subject), ub = rankOf("subjects", b.subject);
    if (ua !== ub) return ua - ub;
    const ca = rankOf("categories", a.category), cb = rankOf("categories", b.category);
    if (ca !== cb) return ca - cb;
    const ya = typeof a.year === "number" ? a.year : -1;
    const yb = typeof b.year === "number" ? b.year : -1;
    if (yb !== ya) return yb - ya;
    if (a.course !== b.course) return a.course.localeCompare(b.course);
    return a.title.localeCompare(b.title, state.lang === "zh" ? "zh" : "fr");
  }

  /* ---------------- 层级树（学科 / 课程 / 类型 / 章节） ---------------- */

  const NODE_GENERAL_COURSE = "__general__";
  const NODE_UNCATEGORIZED = "__uncategorized__";

  function subjectNodeLabel(subject) {
    return taxLabel("subjects", subject) || (state.lang === "fr" ? "Autres" : "其他");
  }

  function courseNodeKey(p) {
    return p.course || NODE_GENERAL_COURSE;
  }

  function courseNodeLabel(key, sample, subjectKey) {
    if (key === NODE_GENERAL_COURSE) return t("treeCourseGeneral");
    const meta = state.courses[key] || {};
    const fallback = sample || state.papers.find((p) => p.course === key) || {};
    const name = state.lang === "fr"
      ? (meta.name || fallback.courseName || fallback.courseNameZh || meta.nameZh || "")
      : (meta.nameZh || fallback.courseNameZh || fallback.courseName || meta.name || "");
    const subjectName = subjectKey ? subjectNodeLabel(subjectKey) : "";
    if (name && name === subjectName) return key;
    return name ? `${key} · ${name}` : key;
  }

  function categoryNodeKey(p) {
    return p.category || NODE_UNCATEGORIZED;
  }

  function categoryNodeLabel(key) {
    return key === NODE_UNCATEGORIZED ? t("type_autre") : (taxLabel("categories", key) || key);
  }

  function chapterNodeLabel(key) {
    return key || t("treeUncategorized");
  }

  function treeKeySubject(subject) {
    return `s:${subject}`;
  }
  function treeKeyCourse(subject, courseKey) {
    return `c:${subject}|${courseKey}`;
  }
  function treeKeyCategory(subject, courseKey, category) {
    return `k:${subject}|${courseKey}|${category}`;
  }
  function treeKeyChapter(subject, courseKey, category, chapter) {
    return `h:${subject}|${courseKey}|${category}|${chapter}`;
  }

  function pathToNodeKey(path) {
    if (!path || !("subject" in path)) return "";
    if ("chapter" in path) return treeKeyChapter(path.subject, path.courseKey, path.category, path.chapter);
    if ("category" in path) return treeKeyCategory(path.subject, path.courseKey, path.category);
    if ("courseKey" in path) return treeKeyCourse(path.subject, path.courseKey);
    return treeKeySubject(path.subject);
  }

  function expandPath(path) {
    if (!path || !("subject" in path)) return;
    state.expanded.add(treeKeySubject(path.subject));
    if ("courseKey" in path) state.expanded.add(treeKeyCourse(path.subject, path.courseKey));
    if ("category" in path) state.expanded.add(treeKeyCategory(path.subject, path.courseKey, path.category));
    if ("chapter" in path) state.expanded.add(treeKeyChapter(path.subject, path.courseKey, path.category, path.chapter));
  }

  function resetBrowse() {
    state.focus = null;
    state.expanded.clear();
    state.scrollToKey = null;
  }

  function buildTree(list) {
    const subjects = new Map();
    for (const p of list) {
      const subject = p.subject || "";
      const ck = courseNodeKey(p);
      const cat = categoryNodeKey(p);
      const chapter = p.chapter || "";
      if (!subjects.has(subject)) subjects.set(subject, new Map());
      const courses = subjects.get(subject);
      if (!courses.has(ck)) courses.set(ck, { count: 0, sample: p, categories: new Map() });
      const course = courses.get(ck);
      course.count++;
      if (!course.categories.has(cat)) course.categories.set(cat, { count: 0, items: new Map() });
      const category = course.categories.get(cat);
      category.count++;
      if (!category.items.has(chapter)) category.items.set(chapter, []);
      category.items.get(chapter).push(p);
    }
    return subjects;
  }

  function appendFilesGrid(parent, papers) {
    const grid = document.createElement("div");
    grid.className = "grid tree-files";
    for (const p of papers) makeCard(p, grid);
    parent.appendChild(grid);
  }

  function makeTreeRow(level, key, label, meta, expanded, path) {
    const node = document.createElement("div");
    node.className = "tree-node";
    node.dataset.level = level;
    node.dataset.nodeKey = key;

    const row = document.createElement("button");
    row.type = "button";
    row.className = "tree-row";
    row.setAttribute("aria-expanded", String(expanded));

    const chevron = document.createElement("span");
    chevron.className = "tree-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "▸";

    const labelEl = document.createElement("span");
    labelEl.className = "tree-label";
    labelEl.textContent = label;

    const metaEl = document.createElement("span");
    metaEl.className = "tree-meta";
    metaEl.textContent = meta;

    row.append(chevron, labelEl, metaEl);
    row.addEventListener("click", () => {
      if (state.expanded.has(key)) state.expanded.delete(key);
      else state.expanded.add(key);
      state.focus = path;
      state.scrollToKey = key;
      render();
    });
    node.appendChild(row);
    return node;
  }

  function renderTree(list) {
    if (!el.tree) return;
    el.tree.innerHTML = "";
    el.tree.hidden = false;

    const head = document.createElement("div");
    head.className = "tree-head";
    const h2 = document.createElement("h2");
    h2.textContent = t("treeTitle");
    const hint = document.createElement("p");
    hint.textContent = t("treeHint");
    head.append(h2, hint);

    const frame = document.createElement("div");
    frame.className = "tree-frame";
    const root = document.createElement("div");
    root.className = "tree-root";

    const subjects = buildTree(list);
    const subjectKeys = orderedKeys("subjects", new Set(subjects.keys()));

    for (const subject of subjectKeys) {
      const courses = subjects.get(subject);
      const subjectKey = treeKeySubject(subject);
      const subjectExpanded = state.expanded.has(subjectKey);
      const subjectTotal = [...courses.values()].reduce((n, c) => n + c.count, 0);
      const subjectPath = { subject };
      const subjectNode = makeTreeRow(
        "subject",
        subjectKey,
        subjectNodeLabel(subject),
        `${courses.size} ${t("statCourses")} · ${subjectTotal} ${t("statPapers")}`,
        subjectExpanded,
        subjectPath
      );
      if (subjectExpanded) {
        const courseWrap = document.createElement("div");
        courseWrap.className = "tree-children";
        const courseKeys = [...courses.keys()].sort((a, b) => {
          if (a === NODE_GENERAL_COURSE) return 1;
          if (b === NODE_GENERAL_COURSE) return -1;
          return a.localeCompare(b);
        });
        for (const ck of courseKeys) {
          const course = courses.get(ck);
          const courseKey = treeKeyCourse(subject, ck);
          const courseExpanded = state.expanded.has(courseKey);
          const coursePath = { subject, courseKey: ck };
          const courseNode = makeTreeRow(
            "course",
            courseKey,
            courseNodeLabel(ck, course.sample, subject),
            `${course.count} ${t("statPapers")}`,
            courseExpanded,
            coursePath
          );
          if (courseExpanded) {
            const catWrap = document.createElement("div");
            catWrap.className = "tree-children";
            const catKeys = orderedKeys("categories", new Set(course.categories.keys()));
            for (const cat of catKeys) {
              const category = course.categories.get(cat);
              const catKey = treeKeyCategory(subject, ck, cat);
              const catExpanded = state.expanded.has(catKey);
              const catPath = { subject, courseKey: ck, category: cat };
              const catNode = makeTreeRow(
                "category",
                catKey,
                categoryNodeLabel(cat),
                `${category.count} ${t("statPapers")}`,
                catExpanded,
                catPath
              );
              if (catExpanded) {
                const chapterKeys = [...category.items.keys()];
                const onlyUncategorized = chapterKeys.length === 1 && chapterKeys[0] === "";
                if (onlyUncategorized) {
                  appendFilesGrid(catNode, category.items.get(""));
                } else {
                  const chapterWrap = document.createElement("div");
                  chapterWrap.className = "tree-children";
                  const isExam = (category.items.values().next().value?.[0]?.category === "试卷");
                  chapterKeys.sort((a, b) => {
                    if (a === "") return 1;
                    if (b === "") return -1;
                    const cmp = a.localeCompare(b, state.lang === "zh" ? "zh" : "fr", { numeric: true });
                    return isExam ? -cmp : cmp;
                  });
                  for (const chapter of chapterKeys) {
                    const files = category.items.get(chapter);
                    const chapterKey = treeKeyChapter(subject, ck, cat, chapter);
                    const chapterExpanded = state.expanded.has(chapterKey);
                    const chapterPath = { subject, courseKey: ck, category: cat, chapter };
                    const chapterNode = makeTreeRow(
                      "chapter",
                      chapterKey,
                      chapterNodeLabel(chapter),
                      `${files.length} ${t("statPapers")}`,
                      chapterExpanded,
                      chapterPath
                    );
                    if (chapterExpanded) appendFilesGrid(chapterNode, files);
                    chapterWrap.appendChild(chapterNode);
                  }
                  catNode.appendChild(chapterWrap);
                }
              }
              catWrap.appendChild(catNode);
            }
            courseNode.appendChild(catWrap);
          }
          courseWrap.appendChild(courseNode);
        }
        subjectNode.appendChild(courseWrap);
      }
      root.appendChild(subjectNode);
    }
    frame.appendChild(root);
    el.tree.append(head, frame);
  }

  function renderBreadcrumb() {
    if (!el.breadcrumb) return;
    el.breadcrumb.innerHTML = "";
    if (state.query.trim() || state.batchMode) {
      el.breadcrumb.hidden = true;
      return;
    }
    el.breadcrumb.hidden = false;
    const focus = state.focus;
    const crumbs = [];
    if (focus && "subject" in focus) {
      crumbs.push({
        label: subjectNodeLabel(focus.subject),
        path: { subject: focus.subject }
      });
    }
    if (focus && "courseKey" in focus) {
      crumbs.push({
        label: courseNodeLabel(focus.courseKey, null, focus.subject),
        path: { subject: focus.subject, courseKey: focus.courseKey }
      });
    }
    if (focus && "category" in focus) {
      crumbs.push({
        label: categoryNodeLabel(focus.category),
        path: { subject: focus.subject, courseKey: focus.courseKey, category: focus.category }
      });
    }
    if (focus && "chapter" in focus) {
      crumbs.push({
        label: chapterNodeLabel(focus.chapter),
        path: { subject: focus.subject, courseKey: focus.courseKey, category: focus.category, chapter: focus.chapter }
      });
    }

    const rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "crumb" + (crumbs.length ? "" : " crumb-current");
    rootBtn.textContent = t("crumbAll");
    if (!crumbs.length) rootBtn.setAttribute("aria-current", "page");
    if (crumbs.length) {
      rootBtn.addEventListener("click", () => {
        state.focus = null;
        state.scrollToKey = null;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    } else {
      rootBtn.disabled = true;
    }
    el.breadcrumb.appendChild(rootBtn);

    crumbs.forEach((crumb, idx) => {
      const sep = document.createElement("span");
      sep.className = "crumb-sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "/";
      el.breadcrumb.appendChild(sep);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "crumb" + (idx === crumbs.length - 1 ? " crumb-current" : "");
      btn.textContent = crumb.label;
      if (idx === crumbs.length - 1) {
        btn.setAttribute("aria-current", "page");
        btn.disabled = true;
      } else {
        btn.addEventListener("click", () => {
          expandPath(crumb.path);
          state.focus = crumb.path;
          state.scrollToKey = pathToNodeKey(crumb.path);
          render();
        });
      }
      el.breadcrumb.appendChild(btn);
    });
  }

  function revealPaper(p) {
    const subject = p.subject || "";
    const ck = courseNodeKey(p);
    const cat = categoryNodeKey(p);
    const chapter = p.chapter || "";
    const path = chapter
      ? { subject, courseKey: ck, category: cat, chapter }
      : { subject, courseKey: ck, category: cat };
    expandPath(path);
    state.focus = path;
    state.scrollToKey = pathToNodeKey(path);
    render();
  }

  function afterRenderScroll() {
    if (!state.scrollToKey || !el.tree) return;
    const key = state.scrollToKey;
    state.scrollToKey = null;
    requestAnimationFrame(() => {
      const node = [...el.tree.querySelectorAll("[data-node-key]")].find((n) => n.dataset.nodeKey === key);
      if (node) node.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }

  function render() {
    const list = state.papers.filter(matches).sort(sortPapers);

    state.visibleIds = list.map((p) => p.id);

    if (state.papers.length === 0) {
      showEmptyState(t("emptyTitle"), t("emptyBody"), t("emptyHint"));
      updateBatchUI();
      return;
    }
    if (list.length === 0) {
      showEmptyState(t("noResultsTitle"), t("noResultsBody"), null);
      updateBatchUI();
      return;
    }

    el.empty.hidden = true;
    const browsing = !state.query.trim() && !state.batchMode;
    if (browsing) {
      el.grid.hidden = true;
      el.grid.innerHTML = "";
      renderBreadcrumb();
      renderTree(list);
      const subjectsCount = new Set(list.map((p) => p.subject).filter(Boolean)).size;
      if (el.resultCount) {
        el.resultCount.textContent = t("treeSummary")
          .replace("{total}", String(list.length))
          .replace("{subjects}", String(subjectsCount));
      }
    } else {
      if (el.tree) {
        el.tree.hidden = true;
        el.tree.innerHTML = "";
      }
      renderBreadcrumb();
      updateResultCount(list.length);
      el.grid.innerHTML = "";
      el.grid.hidden = false;
      const frag = document.createDocumentFragment();
      for (const p of list) makeCard(p, frag);
      el.grid.appendChild(frag);
    }
    updateBatchUI();
    afterRenderScroll();
  }

  function updateResultCount(shown) {
    if (!el.resultCount) return;
    el.resultCount.textContent = t("resultCount")
      .replace("{shown}", String(shown))
      .replace("{total}", String(state.papers.length));
  }

  function showEmptyState(title, bodyHtml, hint) {
    el.grid.hidden = true;
    if (el.tree) {
      el.tree.hidden = true;
      el.tree.innerHTML = "";
    }
    if (el.breadcrumb) {
      el.breadcrumb.hidden = true;
      el.breadcrumb.innerHTML = "";
    }
    el.empty.hidden = false;
    el.empty.innerHTML = "";

    const art = document.createElement("div");
    art.className = "empty-art";
    art.setAttribute("aria-hidden", "true");
    art.innerHTML = '<svg viewBox="0 0 64 64"><path d="M14 8h26l10 10v38H14z"/><path d="M40 8v10h10"/><path d="M22 30h20M22 38h20M22 46h12"/></svg>';

    const h2 = document.createElement("h2");
    h2.textContent = title;

    const p = document.createElement("p");
    p.innerHTML = bodyHtml;

    el.empty.append(art, h2, p);

    if (hint) {
      const hp = document.createElement("p");
      hp.className = "empty-hint";
      hp.innerHTML = hint;
      el.empty.appendChild(hp);
    }
  }

  function showFatal(msg) {
    el.grid.hidden = true;
    if (el.tree) {
      el.tree.hidden = true;
      el.tree.innerHTML = "";
    }
    if (el.breadcrumb) {
      el.breadcrumb.hidden = true;
      el.breadcrumb.innerHTML = "";
    }
    el.empty.hidden = false;
    el.empty.innerHTML = "";
    const h2 = document.createElement("h2");
    h2.textContent = state.lang === "fr" ? "Erreur de chargement" : "加载失败";
    const p = document.createElement("p");
    p.textContent = msg;
    el.empty.append(h2, p);
  }

  function askAdminToken(force) {
    if (IS_LOCAL) return "";
    let token = force ? "" : localStorage.getItem(ADMIN_TOKEN_KEY) || "";
    if (!token) {
      const input = window.prompt(t("adminPrompt"));
      if (input === null) return null;
      token = input.trim();
      if (!token) return null;
    }
    return token;
  }

  async function postWrite(url, body) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = askAdminToken(attempt > 0);
      if (token === null) {
        const err = new Error(t("adminCancelled"));
        err.cancelled = true;
        throw err;
      }
      const headers = { "Content-Type": "application/json" };
      if (token) headers["x-admin-token"] = token;
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      });
      if (res.status === 403 && !IS_LOCAL && attempt === 0) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        continue;
      }
      if (res.ok) {
        if (!IS_LOCAL && token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
      } else if (res.status === 403 && !IS_LOCAL) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
      }
      return res;
    }
    throw new Error(t("adminCancelled"));
  }

  function askGithubToken(force) {
    let token = force ? "" : localStorage.getItem(GITHUB_TOKEN_KEY) || "";
    if (!token) {
      const input = window.prompt(t("githubPrompt"));
      if (input === null) return null;
      token = input.trim();
      if (!token) return null;
    }
    return token;
  }

  async function ghApi(token, path, options = {}) {
    const res = await fetch("https://api.github.com" + path, {
      method: options.method || "GET",
      headers: {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Authorization": "Bearer " + token,
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((data && data.message) || `GitHub API ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function githubEdit(body, paper) {
    const ext = String(paper.ext || "").toLowerCase();
    const base = String(body.basename || "").trim();
    if (!base || /[\\/:*?"<>|]/.test(base) || base === "." || base === "..") {
      throw new Error(t("editInvalidName"));
    }
    const oldPath = paper.file;
    if (!oldPath || !oldPath.startsWith("papers/")) throw new Error("Invalid file path");
    const newPath = `papers/${body.semester}/${body.subject}/${body.category}/${base}${ext ? "." + ext : ""}`;
    const repo = `/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = askGithubToken(attempt > 0);
      if (token === null) {
        const err = new Error(t("adminCancelled"));
        err.cancelled = true;
        throw err;
      }
      try {
        const idxRes = await fetch("data/index.json", { cache: "no-store" });
        if (!idxRes.ok) throw new Error(`HTTP ${idxRes.status}`);
        const idx = await idxRes.json();
        const item = (idx.papers || []).find((p) => p.file === oldPath);
        if (!item) throw new Error("index item not found");
        const ref = await ghApi(token, `${repo}/git/ref/heads/${GITHUB_BRANCH}`);
        const headSha = ref.object.sha;
        const commit = await ghApi(token, `${repo}/git/commits/${headSha}`);
        const baseTreeSha = commit.tree.sha;
        const treeRes = await ghApi(token, `${repo}/git/trees/${baseTreeSha}?recursive=1`);
        const tree = Array.isArray(treeRes.tree) ? treeRes.tree : [];
        const oldEntry = tree.find((e) => e.path === oldPath && e.type === "blob");
        if (!oldEntry) throw new Error(t("editMissing"));
        if (newPath !== oldPath && tree.some((e) => e.path === newPath && e.type === "blob")) {
          throw new Error(t("editExists"));
        }
        const indexEntry = tree.find((e) => e.path === "data/index.json" && e.type === "blob");
        if (!indexEntry) throw new Error("data/index.json not found");
        const updated = {
          ...item,
          title: body.title || base || item.title || "",
          semester: body.semester,
          subject: body.subject,
          category: body.category,
          course: body.course || "",
          chapter: body.chapter || "",
          year: body.year === "" ? "" : body.year,
          academicYear: body.academicYear || "",
          yearSource: "manual",
          courseName: body.courseName || "",
          courseNameZh: body.courseNameZh || "",
          source: body.source || "",
          tags: body.tags || [],
          type: CATEGORY_TYPES[body.category] || "autre",
          file: newPath
        };
        const idPath = newPath.replace(/^papers\//, "");
        updated.id = ext ? idPath.slice(0, -(ext.length + 1)) : idPath;
        idx.papers = (idx.papers || []).map((p) => (p.file === oldPath ? updated : p));
        idx.generatedAt = new Date().toISOString();
        const changes = [
          { path: "data/index.json", mode: indexEntry.mode || "100644", type: "blob", content: JSON.stringify(idx, null, 2) + "\n" }
        ];
        if (newPath !== oldPath) {
          changes.push({ path: oldPath, mode: oldEntry.mode || "100644", type: "blob", sha: null });
          changes.push({ path: newPath, mode: oldEntry.mode || "100644", type: "blob", sha: oldEntry.sha });
        }
        const newTree = await ghApi(token, `${repo}/git/trees`, {
          method: "POST",
          body: { base_tree: baseTreeSha, tree: changes }
        });
        const message = `Edit metadata: ${oldPath}${newPath !== oldPath ? " → " + newPath : ""}`;
        const newCommit = await ghApi(token, `${repo}/git/commits`, {
          method: "POST",
          body: { message, tree: newTree.sha, parents: [headSha] }
        });
        await ghApi(token, `${repo}/git/refs/heads/${GITHUB_BRANCH}`, {
          method: "PATCH",
          body: { sha: newCommit.sha, force: false }
        });
        localStorage.setItem(GITHUB_TOKEN_KEY, token);
        state.papers = idx.papers;
        state.generatedAt = idx.generatedAt;
        renderFilters();
        renderStats();
        render();
        return;
      } catch (err) {
        if (err && !err.cancelled && (err.status === 401 || err.status === 403)) {
          localStorage.removeItem(GITHUB_TOKEN_KEY);
          if (attempt === 0) continue;
        }
        throw err;
      }
    }
    throw new Error(t("adminCancelled"));
  }

  async function deletePaper(p, btn) {
    const msg = t("deleteConfirm").replace("{title}", p.title || p.file || "");
    if (!window.confirm(msg)) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = t("deleting");
    }
    try {
      if (STATIC_MODE) {
        await githubDelete([p.file]);
        window.alert(t("githubCommitted"));
      } else {
        const res = await postWrite("api/delete", { file: p.file });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        await loadData();
      }
    } catch (err) {
      if (err && err.cancelled) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = t("delete");
        }
        return;
      }
      console.error("删除失败：", err);
      window.alert(`${t("deleteFail")}：${err.message || err}`);
      if (btn) {
        btn.disabled = false;
        btn.textContent = t("delete");
      }
    }
  }

  /** 公网静态版删除：一次提交中移除文件、sidecar 并更新 data/index.json */
  async function githubDelete(files, messagePrefix) {
    const wanted = new Set((files || []).filter((f) => typeof f === "string" && f.startsWith("papers/")));
    if (!wanted.size) throw new Error("Invalid file path");
    const repo = `/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = askGithubToken(attempt > 0);
      if (token === null) {
        const err = new Error(t("adminCancelled"));
        err.cancelled = true;
        throw err;
      }
      try {
        const idxRes = await fetch("data/index.json", { cache: "no-store" });
        if (!idxRes.ok) throw new Error(`HTTP ${idxRes.status}`);
        const idx = await idxRes.json();
        const indexedFiles = new Set((idx.papers || []).map((p) => p.file));
        const deleteFiles = [...wanted].filter((f) => indexedFiles.has(f));
        if (!deleteFiles.length) throw new Error("index item not found");
        const ref = await ghApi(token, `${repo}/git/ref/heads/${GITHUB_BRANCH}`);
        const headSha = ref.object.sha;
        const commit = await ghApi(token, `${repo}/git/commits/${headSha}`);
        const baseTreeSha = commit.tree.sha;
        const treeRes = await ghApi(token, `${repo}/git/trees/${baseTreeSha}?recursive=1`);
        const tree = Array.isArray(treeRes.tree) ? treeRes.tree : [];
        const indexEntry = tree.find((e) => e.path === "data/index.json" && e.type === "blob");
        if (!indexEntry) throw new Error("data/index.json not found");
        const changes = [];
        for (const file of deleteFiles) {
          const target = tree.find((e) => e.path === file && e.type === "blob");
          if (target) {
            changes.push({ path: file, mode: target.mode || "100644", type: "blob", sha: null });
          }
          const slash = file.lastIndexOf("/");
          const base = file.slice(slash + 1);
          const dot = base.lastIndexOf(".");
          const metaPath = file.slice(0, slash + 1) + (dot > 0 ? base.slice(0, dot) : base) + ".meta.json";
          const metaEntry = tree.find((e) => e.path === metaPath && e.type === "blob");
          if (metaEntry) {
            changes.push({ path: metaPath, mode: metaEntry.mode || "100644", type: "blob", sha: null });
          }
        }
        if (!changes.length) throw new Error("file not found");
        idx.papers = (idx.papers || []).filter((p) => !deleteFiles.includes(p.file));
        idx.count = idx.papers.length;
        idx.generatedAt = new Date().toISOString();
        changes.push({
          path: "data/index.json",
          mode: indexEntry.mode || "100644",
          type: "blob",
          content: JSON.stringify(idx, null, 2) + "\n"
        });
        const newTree = await ghApi(token, `${repo}/git/trees`, {
          method: "POST",
          body: { base_tree: baseTreeSha, tree: changes }
        });
        const suffix = deleteFiles.length > 5
          ? ` (+${deleteFiles.length - 5})`
          : "";
        const message = `${messagePrefix || "Delete"}: ${deleteFiles.slice(0, 5).join(", ")}${suffix}`;
        const newCommit = await ghApi(token, `${repo}/git/commits`, {
          method: "POST",
          body: { message, tree: newTree.sha, parents: [headSha] }
        });
        await ghApi(token, `${repo}/git/refs/heads/${GITHUB_BRANCH}`, {
          method: "PATCH",
          body: { sha: newCommit.sha, force: false }
        });
        localStorage.setItem(GITHUB_TOKEN_KEY, token);
        state.papers = idx.papers;
        state.generatedAt = idx.generatedAt;
        renderFilters();
        renderStats();
        render();
        return;
      } catch (err) {
        if (err && !err.cancelled && (err.status === 401 || err.status === 403)) {
          localStorage.removeItem(GITHUB_TOKEN_KEY);
          if (attempt === 0) continue;
        }
        throw err;
      }
    }
    throw new Error(t("adminCancelled"));
  }

  function editStem(file) {
    const base = String(file || "").split("/").pop() || "";
    const dot = base.lastIndexOf(".");
    return dot > 0 ? base.slice(0, dot) : base;
  }

  function fillEditSelect(select, kind, current) {
    if (!select) return;
    const keys = taxKeys(kind);
    const list = current && !keys.includes(current) ? [...keys, current] : keys;
    select.innerHTML = "";
    for (const key of list) {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = taxLabel(kind, key);
      select.appendChild(opt);
    }
    select.value = current || list[0] || "";
  }

  function updateEditPath() {
    if (!editingPaper || !el.editPathPreview) return;
    const ext = (editingPaper.ext || "").toLowerCase();
    const stem = (el.editFilenameInput?.value || "").trim() || editStem(editingPaper.file);
    const semester = el.editSemester?.value || "";
    const subject = el.editSubject?.value || "";
    const category = el.editCategory?.value || "";
    el.editPathPreview.textContent = semester && subject && category
      ? `papers/${semester}/${subject}/${category}/${stem}${ext ? "." + ext : ""}`
      : "—";
  }

  function openEdit(p) {
    if (!el.editDialog) return;
    editingPaper = p;
    editSaving = false;
    el.editType.textContent = categoryLabel(p);
    el.editType.dataset.type = p.type || "autre";
    el.editCurrent.textContent = p.file || "";
    el.editTitleInput.value = p.title || "";
    el.editFilenameInput.value = editStem(p.file);
    fillEditSelect(el.editSemester, "semesters", p.semester || "");
    fillEditSelect(el.editSubject, "subjects", p.subject || "");
    fillEditSelect(el.editCategory, "categories", p.category || "");
    el.editCourseInput.value = p.course || "";
    if (el.editChapterInput) el.editChapterInput.value = p.chapter || "";
    el.editYearInput.value = p.year ? String(p.year) : "";
    el.editAcademicYearInput.value = p.academicYear || "";
    el.editCourseNameInput.value = p.courseName || "";
    el.editCourseNameZhInput.value = p.courseNameZh || "";
    el.editSourceInput.value = p.source || "";
    el.editTagsInput.value = Array.isArray(p.tags) ? p.tags.join(", ") : "";
    if (el.editRemoteHint) el.editRemoteHint.hidden = !STATIC_MODE;
    el.editError.hidden = true;
    el.editError.textContent = "";
    el.editSave.disabled = false;
    el.editSave.textContent = t("save");
    updateEditPath();
    el.editDialog.style.removeProperty("display");
    if (!el.editDialog.open) el.editDialog.showModal();
    el.editTitleInput.focus();
    el.editTitleInput.select();
  }

  function closeEdit() {
    if (editSaving) return;
    if (el.editDialog?.open) el.editDialog.close();
    editingPaper = null;
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (!editingPaper || editSaving) return;
    if (!el.editSemester.value || !el.editSubject.value || !el.editCategory.value) {
      el.editError.hidden = false;
      el.editError.textContent = t("editNeedPath");
      return;
    }
    const yearRaw = el.editYearInput.value.trim();
    const yearNum = yearRaw ? Number(yearRaw) : NaN;
    if (yearRaw && (!Number.isFinite(yearNum) || yearNum < 1900 || yearNum > 2100)) {
      el.editError.hidden = false;
      el.editError.textContent = t("editYear") + " : 1900–2100";
      return;
    }
    const body = {
      file: editingPaper.file,
      title: el.editTitleInput.value.trim(),
      basename: el.editFilenameInput.value.trim(),
      semester: el.editSemester.value,
      subject: el.editSubject.value,
      category: el.editCategory.value,
      course: el.editCourseInput.value.trim(),
      chapter: (el.editChapterInput?.value || "").trim(),
      year: yearRaw ? yearNum : "",
      academicYear: el.editAcademicYearInput.value.trim(),
      courseName: el.editCourseNameInput.value.trim(),
      courseNameZh: el.editCourseNameZhInput.value.trim(),
      source: el.editSourceInput.value.trim(),
      tags: el.editTagsInput.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
    };
    editSaving = true;
    el.editError.hidden = true;
    el.editSave.disabled = true;
    el.editSave.textContent = t("editing");
    try {
      if (STATIC_MODE) {
        await githubEdit(body, editingPaper);
        window.alert(t("editSuccess") + " · " + t("githubCommitted"));
      } else {
        const res = await postWrite("api/edit", body);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        await loadData();
      }
      editSaving = false;
      el.editDialog.close();
      editingPaper = null;
      if (el.viewer?.open) closeViewer();
    } catch (err) {
      if (err && err.cancelled) return;
      console.error("保存编辑失败：", err);
      el.editError.hidden = false;
      el.editError.textContent = `${t("editFail")}：${err.message || err}`;
    } finally {
      editSaving = false;
      el.editSave.disabled = false;
      el.editSave.textContent = t("save");
    }
  }

  function updateBatchUI() {
    document.body.classList.toggle("batch-mode", state.batchMode);
    if (el.batchToggle) {
      el.batchToggle.hidden = false;
      el.batchToggle.classList.toggle("active", state.batchMode);
      el.batchToggle.textContent = t(state.batchMode ? "batchExit" : "batchSelect");
    }
    if (el.batchBar) el.batchBar.hidden = !state.batchMode;
    if (el.batchCount) {
      el.batchCount.textContent = t("batchCount").replace("{n}", String(state.selected.size));
    }
    if (el.batchDelete) {
      el.batchDelete.disabled = state.selected.size === 0 || state.batchDeleting;
      el.batchDelete.textContent = state.batchDeleting
        ? t("deleting")
        : t("batchDelete") + (state.selected.size ? ` (${state.selected.size})` : "");
    }
    if (el.batchSelectAll) el.batchSelectAll.disabled = state.visibleIds.length === 0;
  }

  function toggleBatchMode() {
    state.batchMode = !state.batchMode;
    if (!state.batchMode) state.selected.clear();
    render();
  }

  function toggleSelected(id, force) {
    if (!state.batchMode) return;
    const on = force === undefined ? !state.selected.has(id) : Boolean(force);
    if (on) state.selected.add(id);
    else state.selected.delete(id);
    const card = [...el.grid.querySelectorAll(".card")].find((c) => c.dataset.id === id);
    if (card) {
      card.classList.toggle("selected", on);
      const check = card.querySelector(".card-check");
      if (check) check.checked = on;
    }
    updateBatchUI();
  }

  function selectAllVisible() {
    for (const id of state.visibleIds) state.selected.add(id);
    render();
  }

  function clearSelection() {
    state.selected.clear();
    render();
  }

  async function deleteSelected() {
    if (state.batchDeleting) return;
    const files = state.papers
      .filter((p) => state.selected.has(p.id))
      .map((p) => p.file);
    if (files.length === 0) return;
    const msg = t("batchConfirm").replace("{n}", String(files.length));
    if (!window.confirm(msg)) return;
    state.batchDeleting = true;
    updateBatchUI();
    try {
      if (STATIC_MODE) {
        await githubDelete(files, "Delete files");
        state.selected.clear();
        state.batchMode = false;
        window.alert(t("githubCommitted"));
      } else {
        const res = await postWrite("api/delete-batch", { files });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        state.selected.clear();
        state.batchMode = false;
        await loadData();
      }
    } catch (err) {
      if (err && err.cancelled) return;
      console.error("批量删除失败：", err);
      window.alert(`${t("batchDeleteFail")}：${err.message || err}`);
    } finally {
      state.batchDeleting = false;
      updateBatchUI();
    }
  }

  function makeCard(p, parent) {
    const card = document.createElement("div");
    card.className = "card" + (state.batchMode && state.selected.has(p.id) ? " selected" : "");
    card.dataset.type = p.type || "autre";
    card.dataset.id = p.id;
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", p.title);

    const top = document.createElement("div");
    top.className = "card-top";

    if (state.batchMode) {
      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "card-check";
      check.checked = state.selected.has(p.id);
      check.setAttribute("aria-label", t("batchSelect"));
      check.addEventListener("click", (e) => e.stopPropagation());
      check.addEventListener("change", () => toggleSelected(p.id, check.checked));
      top.appendChild(check);
    }

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.dataset.type = p.type || "autre";
    badge.textContent = categoryLabel(p);
    top.appendChild(badge);

    const course = document.createElement("span");
    course.className = "card-course";
    course.textContent = p.course || taxLabel("subjects", p.subject) || "—";
    top.appendChild(course);

    const yearText = yearLabel(p);
    if (yearText) {
      const year = document.createElement("span");
      year.className = "card-year";
      year.textContent = yearText;
      top.appendChild(year);
    }

    if (!state.batchMode) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "card-edit";
      edit.textContent = t("edit");
      edit.title = t("edit");
      edit.addEventListener("click", (e) => {
        e.stopPropagation();
        openEdit(p);
      });
      edit.addEventListener("keydown", (e) => e.stopPropagation());
      top.appendChild(edit);
    }

    if (!state.batchMode) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "card-delete";
      del.textContent = t("delete");
      del.title = t("delete");
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        deletePaper(p, del);
      });
      del.addEventListener("keydown", (e) => e.stopPropagation());
      top.appendChild(del);
    }

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = p.title || p.file;
    card.title = title.textContent;

    const sub = document.createElement("div");
    sub.className = "card-source";
    const pathBits = [taxLabel("semesters", p.semester), taxLabel("subjects", p.subject)].filter(Boolean);
    if (p.source) pathBits.push(p.source);
    sub.textContent = pathBits.join(" · ");
    sub.title = pathBits.join(" · ");

    const foot = document.createElement("div");
    foot.className = "card-foot";

    const ext = document.createElement("span");
    ext.className = "ext";
    ext.textContent = (p.ext || "file").toUpperCase();
    foot.appendChild(ext);

    const cname = document.createElement("span");
    cname.textContent = courseNameOnly(p);
    foot.appendChild(cname);

    const size = document.createElement("span");
    size.className = "size";
    size.textContent = formatSize(p.size);
    foot.appendChild(size);

    card.append(top, title, sub, foot);
    card.addEventListener("click", () => {
      if (state.batchMode) toggleSelected(p.id);
      else openViewer(p);
    });
    card.addEventListener("keydown", (e) => {
      if (e.target !== card) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (state.batchMode) toggleSelected(p.id);
        else openViewer(p);
      }
    });
    parent.appendChild(card);
  }

  /* ---------------- 详情 / 预览 ---------------- */

  // PDF.js：把每页渲染成 canvas，任何浏览器都能滚动翻页（iframe 内嵌 PDF 在手机上不行）
  // 按需加载：首页不下载 320KB 的 pdf.js，也不阻塞首屏
  let pdfJsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/pdfjs/pdf.worker.min.js";
      return Promise.resolve(window.pdfjsLib);
    }
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "assets/pdfjs/pdf.min.js";
      s.async = true;
      s.onload = () => {
        if (!window.pdfjsLib) { reject(new Error("pdf.js loaded without pdfjsLib")); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/pdfjs/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      };
      s.onerror = () => reject(new Error("pdf.js load failed"));
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  function warmPdfJs() {
    if (window.pdfjsLib || pdfJsPromise) return;
    setTimeout(() => {
      loadPdfJs().then(() => {
        // 预取 worker，第一次点开 PDF 时少一次网络等待
        fetch("assets/pdfjs/pdf.worker.min.js", { cache: "force-cache" }).catch(() => {});
      }).catch(() => {});
    }, 1200);
  }

  let pdfRenderToken = 0;
  let activePdfDoc = null;
  let activePdfObserver = null;
  let activePdfSearch = null;
  let viewerToken = 0;
  let pdfSearchSeq = 0;
  let pdfSearchLastTerm = "";
  let pdfSearchTimer = null;

  function destroyActivePdf() {
    activePdfSearch = null;
    if (activePdfObserver) {
      activePdfObserver.disconnect();
      activePdfObserver = null;
    }
    if (activePdfDoc) {
      const doc = activePdfDoc;
      activePdfDoc = null;
      try { doc.destroy(); } catch (_) { /* ignore */ }
    }
  }

  /**
   * PDF.js 渲染：大文件（教材可达 500 页 / 140MB）不能一次性把每页都渲染成 canvas，
   * 否则浏览器内存会爆、弹窗卡死。这里先放占位、滚动到附近才渲染，最多并发 2 页。
   */
  async function renderPdfInto(box, url) {
    const token = ++pdfRenderToken;
    box.hidden = false;
    box.innerHTML = "";
    const loading = document.createElement("p");
    loading.className = "pdf-loading";
    loading.textContent = t("loadingDoc");
    box.appendChild(loading);

    try {
      destroyActivePdf();
      const task = window.pdfjsLib.getDocument({
        url,
        disableAutoFetch: true,
        rangeChunkSize: 65536
      });
      task.onProgress = ({ loaded, total }) => {
        if (token !== pdfRenderToken || !total) return;
        loading.textContent = `${t("loadingDoc")} ${Math.round((loaded / total) * 100)}%`;
      };
      const doc = await task.promise;
      if (token !== pdfRenderToken) { try { doc.destroy(); } catch (_) { /* ignore */ } return false; }
      activePdfDoc = doc;

      // 至少按 2 倍像素渲染：高分屏不糊，普通屏也有超采样
      const dpr = Math.max(2, Math.min(window.devicePixelRatio || 1, 2.5));
      const boxWidth = Math.max(320, (box.clientWidth || 900) - 32);
      const first = await doc.getPage(1);
      if (token !== pdfRenderToken) return false;
      const firstBase = first.getViewport({ scale: 1 });
      const pageCssWidth = Math.floor(boxWidth);
      const ratio = firstBase.height / firstBase.width;
      const estHeight = Math.max(80, Math.round(pageCssWidth * ratio));

      box.innerHTML = "";
      el.viewerFallback.hidden = true;
      const numPages = doc.numPages;

      const slots = [];
      for (let i = 1; i <= numPages; i++) {
        const slot = document.createElement("div");
        slot.className = "pdf-slot";
        slot.dataset.page = String(i);
        slot.style.width = `${pageCssWidth}px`;
        slot.style.height = `${estHeight}px`;
        box.appendChild(slot);
        slots.push(slot);
      }

      let activeRenders = 0;
      const pending = [];
      let closed = false;

      const renderPage = async (slot, pageNum) => {
        try {
          const page = await doc.getPage(pageNum);
          if (token !== pdfRenderToken || closed) return;
          const vp1 = page.getViewport({ scale: 1 });
          const scale = pageCssWidth / vp1.width;
          const viewport = page.getViewport({ scale: scale * dpr });
          const canvas = document.createElement("canvas");
          canvas.className = "pdf-page";
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = `${pageCssWidth}px`;
          canvas.style.height = `${Math.floor(pageCssWidth * (vp1.height / vp1.width))}px`;
          await page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport }).promise;
          if (token !== pdfRenderToken || closed) return;
          slot.style.height = "auto";
          slot.style.background = "transparent";
          slot.replaceChildren(canvas);
          slot.dataset.state = "done";
        } catch (err) {
          if (token !== pdfRenderToken || closed) return;
          console.error(`PDF 第 ${pageNum} 页渲染失败：`, err);
          slot.dataset.state = "error";
          slot.style.height = "auto";
          slot.innerHTML = "";
          const p = document.createElement("p");
          p.className = "pdf-page-error";
          p.textContent = t("pdfPageError");
          slot.appendChild(p);
        }
      };

      const pump = () => {
        if (closed || token !== pdfRenderToken) return;
        while (activeRenders < 2 && pending.length) {
          const item = pending.shift();
          activeRenders++;
          renderPage(item.slot, item.num).finally(() => {
            activeRenders--;
            if (token === pdfRenderToken && !closed) pump();
          });
        }
      };

      const schedule = (slot) => {
        if (slot.dataset.state) return;
        slot.dataset.state = "queued";
        pending.push({ slot, num: Number(slot.dataset.page) });
        pump();
      };

      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const slot = entry.target;
            io.unobserve(slot);
            schedule(slot);
          }
        },
        { root: box, rootMargin: "800px 0px", threshold: 0 }
      );
      activePdfObserver = io;
      for (const s of slots) io.observe(s);

      const pageDataCache = new Map();
      let hitList = [];
      let hitCursor = -1;
      let searchRun = 0;

      const clearMarks = () => {
        box.querySelectorAll(".pdf-hit").forEach((n) => n.remove());
      };

      const getPageData = async (pageNum) => {
        if (pageDataCache.has(pageNum)) return pageDataCache.get(pageNum);
        const page = await doc.getPage(pageNum);
        const content = await page.getTextContent();
        let text = "";
        const items = [];
        for (const raw of content.items) {
          if (!raw || typeof raw.str !== "string" || !raw.str.trim()) continue;
          if (text) text += " ";
          const start = text.length;
          text += raw.str;
          items.push({
            start,
            end: text.length,
            transform: raw.transform,
            width: raw.width,
            height: raw.height
          });
        }
        const data = { text, lower: text.toLowerCase(), items };
        pageDataCache.set(pageNum, data);
        return data;
      };

      const clearHits = () => {
        searchRun++;
        hitList = [];
        hitCursor = -1;
        clearMarks();
      };

      const search = async (query, onProgress) => {
        clearHits();
        const term = String(query || "").trim().toLowerCase();
        if (!term) return { total: 0 };
        const run = searchRun;
        for (let n = 1; n <= numPages; n++) {
          if (run !== searchRun || token !== pdfRenderToken) return null;
          let data;
          try {
            data = await getPageData(n);
          } catch (err) {
            console.error(`PDF 第 ${n} 页文字提取失败：`, err);
            data = { lower: "", items: [] };
          }
          if (run !== searchRun || token !== pdfRenderToken) return null;
          let pos = 0;
          while ((pos = data.lower.indexOf(term, pos)) !== -1) {
            hitList.push({ page: n, start: pos, end: pos + term.length });
            pos += Math.max(1, term.length);
          }
          if (typeof onProgress === "function") onProgress(n, numPages);
          if (n % 4 === 0) await new Promise((r) => setTimeout(r, 0));
        }
        return { total: hitList.length };
      };

      const showHit = async (index) => {
        if (!hitList.length) return null;
        hitCursor = ((index % hitList.length) + hitList.length) % hitList.length;
        const hit = hitList[hitCursor];
        clearMarks();
        const slot = slots[hit.page - 1];
        if (!slot) return null;
        if (!slot.dataset.state) schedule(slot);
        slot.scrollIntoView({ block: "center", behavior: "smooth" });
        // 等这一页渲染完再画高亮，否则 renderPage 的 replaceChildren 会把高亮擦掉
        await new Promise((resolve) => {
          if (slot.dataset.state === "done" || slot.dataset.state === "error" || token !== pdfRenderToken) {
            resolve();
            return;
          }
          const timer = setInterval(() => {
            if (slot.dataset.state === "done" || slot.dataset.state === "error" || token !== pdfRenderToken) {
              clearInterval(timer);
              resolve();
            }
          }, 40);
        });
        if (token !== pdfRenderToken) return null;
        try {
          const page = await doc.getPage(hit.page);
          if (token !== pdfRenderToken) return null;
          const vp1 = page.getViewport({ scale: 1 });
          const scale = pageCssWidth / vp1.width;
          const viewport = page.getViewport({ scale });
          const data = await getPageData(hit.page);
          for (const it of data.items) {
            if (it.end <= hit.start || it.start >= hit.end) continue;
            const tx = window.pdfjsLib.Util.transform(viewport.transform, it.transform);
            const fontHeight = Math.hypot(tx[2], tx[3]);
            const mark = document.createElement("div");
            mark.className = "pdf-hit";
            mark.style.left = `${Math.max(0, tx[4])}px`;
            mark.style.top = `${Math.max(0, tx[5] - fontHeight)}px`;
            mark.style.width = `${Math.max(6, it.width * viewport.scale)}px`;
            mark.style.height = `${Math.max(8, fontHeight * 1.15)}px`;
            slot.appendChild(mark);
          }
        } catch (err) {
          console.error("PDF 搜索高亮失败：", err);
        }
        return { index: hitCursor, total: hitList.length, page: hit.page };
      };

      activePdfSearch = {
        numPages,
        search,
        showHit,
        step: (delta) => showHit(hitCursor + delta),
        hasHits: () => hitList.length > 0,
        clear: () => { clearHits(); }
      };

      return true;
    } catch (err) {
      if (token !== pdfRenderToken) return false;
      console.error("PDF 渲染失败：", err, {
        url,
        workerSrc: window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions.workerSrc,
        version: window.pdfjsLib && window.pdfjsLib.version,
      });
      box.hidden = true;
      box.innerHTML = "";
      return false;
    }
  }

  /** 显示兜底提示（无法预览时给出明确文案，而不是留一块空白） */
  function showFallback(message) {
    if (!el.viewerFallback) return;
    el.viewerFallback.hidden = false;
    const fp = el.viewerFallback.querySelector("p");
    if (fp) fp.textContent = message;
  }

  /* ---------------- 版权声明 / 下载前确认 ---------------- */

  function openDisclaimer(mode = "info") {
    if (!el.disclaimerDialog) return;
    if (mode !== "download") pendingDownloadAction = null;
    if (el.disclaimerAgree) el.disclaimerAgree.hidden = mode !== "download";
    el.disclaimerDialog.dataset.mode = mode;
    el.disclaimerDialog.style.removeProperty("display");
    if (!el.disclaimerDialog.open) el.disclaimerDialog.showModal();
  }

  function closeDisclaimer() {
    pendingDownloadAction = null;
    if (el.disclaimerDialog?.open) el.disclaimerDialog.close();
  }

  function acceptDisclaimer() {
    const action = pendingDownloadAction;
    pendingDownloadAction = null;
    localStorage.setItem(LS_DOWNLOAD_AGREED, "1");
    if (el.disclaimerDialog?.open) el.disclaimerDialog.close();
    if (action) action();
  }

  function pdfFormat(key, vars) {
    return t(key).replace(/\{(\w+)\}/g, (_, name) => (vars && name in vars ? vars[name] : `{${name}}`));
  }

  function setPdfSearchInfo(text) {
    if (el.pdfSearchInfo) el.pdfSearchInfo.textContent = text || "";
  }

  async function runPdfSearch(rawTerm) {
    if (!el.pdfSearchInfo) return;
    const term = String(rawTerm || "").trim();
    const seq = ++pdfSearchSeq;
    pdfSearchLastTerm = term;
    if (!term) {
      if (activePdfSearch) activePdfSearch.clear();
      setPdfSearchInfo("");
      return;
    }
    if (!activePdfSearch) {
      setPdfSearchInfo(t("loadingDoc"));
      return;
    }
    setPdfSearchInfo(pdfFormat("pdfSearching", { done: 0, total: activePdfSearch.numPages }));
    let result;
    try {
      result = await activePdfSearch.search(term, (done, total) => {
        if (seq === pdfSearchSeq) setPdfSearchInfo(pdfFormat("pdfSearching", { done, total }));
      });
    } catch (err) {
      console.error("PDF 搜索失败：", err);
      if (seq === pdfSearchSeq) setPdfSearchInfo(t("pdfSearchReadError"));
      return;
    }
    if (seq !== pdfSearchSeq || result === null) return;
    if (!result.total) {
      setPdfSearchInfo(t("pdfSearchNoResults"));
      return;
    }
    const info = await activePdfSearch.showHit(0);
    if (seq === pdfSearchSeq && info) {
      setPdfSearchInfo(pdfFormat("pdfSearchResult", { index: info.index + 1, total: info.total, page: info.page }));
    }
  }

  async function stepPdfSearch(delta) {
    const term = ((el.pdfSearchInput && el.pdfSearchInput.value) || "").trim();
    if (!term) return;
    if (!activePdfSearch || term !== pdfSearchLastTerm || !activePdfSearch.hasHits()) {
      await runPdfSearch(term);
      return;
    }
    const info = await activePdfSearch.step(delta);
    if (info) {
      setPdfSearchInfo(pdfFormat("pdfSearchResult", { index: info.index + 1, total: info.total, page: info.page }));
    }
  }

  function openViewer(p) {
    const myToken = ++viewerToken;
    pdfRenderToken++;
    destroyActivePdf();
    el.viewerType.textContent = categoryLabel(p);
    el.viewerType.dataset.type = p.type || "autre";
    el.viewerTitle.textContent = p.title || p.file;

    const parts = [];
    const pathBits = [taxLabel("semesters", p.semester), taxLabel("subjects", p.subject)].filter(Boolean);
    if (pathBits.length) parts.push(pathBits.join(" / "));
    if (p.course) parts.push(p.course);
    const cname = courseNameOnly(p);
    if (cname) parts.push(cname);
    const yl = yearLabel(p);
    if (yl) parts.push(yl);
    const size = formatSize(p.size);
    if (size) parts.push(size);
    el.viewerSub.textContent = parts.join(" · ");

    const ext = (p.ext || "").toLowerCase();
    const canPreview = PREVIEWABLE.has(ext);
    const isImage = IMAGE_EXTS.has(ext);
    const wantsPdf = ext === "pdf";
    // PDF 一律用 PDF.js canvas 渲染：桌面 Edge/Chrome 的 <iframe> 内嵌 PDF 可能空白，
    // 之前已经出现过白屏。渲染失败则显示兜底提示，不留白。
    const useCanvas = wantsPdf && !!el.pdfBox;

    pdfSearchSeq++;
    pdfSearchLastTerm = "";
    clearTimeout(pdfSearchTimer);
    if (el.pdfTools) el.pdfTools.hidden = !wantsPdf;
    if (el.pdfSearchInput) el.pdfSearchInput.value = "";
    setPdfSearchInfo("");

    if (el.pdfBox) {
      el.pdfBox.hidden = true;
      el.pdfBox.innerHTML = "";
    }
    if (el.viewerImage) {
      el.viewerImage.hidden = true;
      el.viewerImage.removeAttribute("src");
    }
    el.viewerFrame.hidden = true;
    el.viewerFrame.removeAttribute("src");
    el.viewerFallback.hidden = true;
    if (el.viewerText) {
      el.viewerText.hidden = true;
      el.viewerText.textContent = "";
    }
    if (el.viewerAudio) {
      el.viewerAudio.pause();
      el.viewerAudio.hidden = true;
      el.viewerAudio.removeAttribute("src");
    }

    const restrictDownload = p.category === "课件" || p.type === "cours";
    if (el.viewerReadonly) {
      el.viewerReadonly.hidden = !restrictDownload;
      el.viewerReadonly.textContent = restrictDownload ? t("coursewareReadonly") : "";
    }
    if (restrictDownload) {
      el.viewerDownload.hidden = true;
      el.viewerDownload.removeAttribute("href");
      el.viewerDownload.removeAttribute("download");
      el.viewerOpen.hidden = true;
      el.viewerOpen.removeAttribute("href");
    } else {
      el.viewerDownload.hidden = false;
      el.viewerDownload.href = p.file;
      el.viewerDownload.setAttribute("download", "");
      el.viewerOpen.hidden = false;
      el.viewerOpen.href = p.file;
    }

    // 先打开弹窗，再渲染：否则隐藏状态下 box.clientWidth 为 0，canvas 宽度会算错
    el.viewer.style.removeProperty("display");
    if (!el.viewer.open) el.viewer.showModal();

    if (isImage && el.viewerImage) {
      el.viewerImage.src = p.file;
      el.viewerImage.alt = p.title || p.file;
      el.viewerImage.hidden = false;
    } else if (wantsPdf) {
      if (useCanvas) {
        el.pdfBox.hidden = false;
        el.pdfBox.innerHTML = `<p class="pdf-loading">${t("loadingDoc")}</p>`;
        loadPdfJs()
          .then(() => {
            if (myToken !== viewerToken) return null;
            return renderPdfInto(el.pdfBox, p.file);
          })
          .then((ok) => {
            if (myToken !== viewerToken) return;
            if (!ok) {
              showFallback(t("pdfError"));
              return;
            }
            if (el.pdfSearchInput && el.pdfSearchInput.value.trim()) runPdfSearch(el.pdfSearchInput.value);
          })
          .catch((err) => {
            console.error("PDF 预览初始化失败：", err);
            if (myToken !== viewerToken) return;
            showFallback(t("pdfError"));
          });
      } else {
        showFallback(t("pdfError"));
      }
    } else if (AUDIO_EXTS.has(ext) && el.viewerAudio) {
      el.viewerAudio.src = p.file;
      el.viewerAudio.hidden = false;
    } else if (TEXT_EXTS.has(ext) && el.viewerText) {
      el.viewerText.hidden = false;
      el.viewerText.textContent = t("loadingDoc");
      fetch(p.file, { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .then((text) => {
          if (myToken !== viewerToken) return;
          const MAX = 400000;
          if (text.length > MAX) text = text.slice(0, MAX) + t(restrictDownload ? "textPreviewTruncatedReadonly" : "textPreviewTruncated");
          el.viewerText.textContent = text;
        })
        .catch((err) => {
          if (myToken !== viewerToken) return;
          console.error("文本预览失败：", err);
          el.viewerText.hidden = true;
          el.viewerText.textContent = "";
          showFallback(t("previewUnavailable"));
        });
    } else if (ext === "html" || ext === "htm") {
      // 说明页等纯静态 HTML 直接提取文字显示：部分手机/内嵌浏览器里 iframe 会白屏
      el.viewerText.hidden = false;
      el.viewerText.textContent = t("loadingDoc");
      fetch(p.file, { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .then((raw) => {
          if (myToken !== viewerToken) return;
          const doc = new DOMParser().parseFromString(raw, "text/html");
          const interactive = doc.querySelector(
            "script, iframe, canvas, video, audio, form, input, select, textarea, button, object, embed"
          );
          if (interactive) {
            el.viewerText.hidden = true;
            el.viewerText.textContent = "";
            el.viewerFrame.hidden = false;
            el.viewerFrame.src = p.file;
            return;
          }
          doc.querySelectorAll("script, style, noscript, template").forEach((n) => n.remove());
          doc.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
          doc
            .querySelectorAll("p, div, li, tr, h1, h2, h3, h4, h5, h6, section, article, table, ul, ol")
            .forEach((n) => n.append("\n"));
          const text = ((doc.body && doc.body.textContent) || "")
            .replace(/\u00a0/g, " ")
            .replace(/[ \t]+\n/g, "\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
          if (!text) {
            el.viewerText.hidden = true;
            el.viewerText.textContent = "";
            el.viewerFrame.hidden = false;
            el.viewerFrame.src = p.file;
            return;
          }
          el.viewerText.textContent = text;
        })
        .catch(() => {
          if (myToken !== viewerToken) return;
          el.viewerText.hidden = true;
          el.viewerText.textContent = "";
          el.viewerFrame.hidden = false;
          el.viewerFrame.src = p.file;
        });
    } else if (canPreview) {
      el.viewerFrame.hidden = false;
      el.viewerFrame.src = p.file;
    } else {
      showFallback(t("previewUnavailable"));
    }

    history.replaceState(null, "", `#${encodeURIComponent(p.id)}`);
  }

  function cleanupViewer() {
    pdfRenderToken++;
    viewerToken++;
    pdfSearchSeq++;
    clearTimeout(pdfSearchTimer);
    destroyActivePdf();
    if (el.pdfTools) el.pdfTools.hidden = true;
    if (el.pdfSearchInput) el.pdfSearchInput.value = "";
    setPdfSearchInfo("");
    if (el.pdfBox) {
      el.pdfBox.hidden = true;
      el.pdfBox.innerHTML = "";
    }
    if (el.viewerImage) {
      el.viewerImage.hidden = true;
      el.viewerImage.removeAttribute("src");
    }
    if (el.viewerText) {
      el.viewerText.hidden = true;
      el.viewerText.textContent = "";
    }
    if (el.viewerAudio) {
      el.viewerAudio.pause();
      el.viewerAudio.hidden = true;
      el.viewerAudio.removeAttribute("src");
    }
    el.viewerFrame.hidden = true;
    el.viewerFrame.removeAttribute("src");
    if (el.viewerFallback) el.viewerFallback.hidden = true;
  }

  function closeViewer() {
    if (el.viewer.open) {
      el.viewer.close(); // close 事件里统一清理
    } else {
      cleanupViewer();
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  function maybeOpenFromHash() {
    const id = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (!id) return;
    const p = state.papers.find((x) => x.id === id);
    if (p) openViewer(p);
  }

  /* ---------------- 事件 ---------------- */

  /** 让本地服务器重跑 tools/build-index.mjs，然后重新载入索引 */
  async function rescan() {
    const btn = el.rescan;
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    btn.textContent = t("rescanning");
    let ok = false;
    try {
      const res = await fetch("api/rebuild", { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) throw new Error(data.output || "rebuild failed");
      await loadData();
      ok = true;
      btn.textContent = t("rescanOk");
    } catch (err) {
      console.error("重新扫描失败：", err);
      btn.textContent = t("rescanFail");
    } finally {
      setTimeout(() => {
        btn.textContent = t("rescan");
        btn.disabled = false;
      }, ok ? 1600 : 2600);
    }
  }

  function bind() {
    el.langBtns.forEach((btn) => {
      btn.addEventListener("click", () => setLang(btn.dataset.lang));
    });

    let timer;
    el.search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.query = el.search.value.trim();
        render();
      }, 140);
    });

    el.filterSemester.addEventListener("change", () => {
      state.semester = el.filterSemester.value;
      resetBrowse();
      render();
    });

    el.filterSubject.addEventListener("change", () => {
      state.subject = el.filterSubject.value;
      resetBrowse();
      render();
    });

    el.filterYear.addEventListener("change", () => {
      state.year = el.filterYear.value;
      resetBrowse();
      render();
    });

    el.rescan?.addEventListener("click", rescan);
    el.batchToggle?.addEventListener("click", toggleBatchMode);
    el.batchSelectAll?.addEventListener("click", selectAllVisible);
    el.batchClear?.addEventListener("click", clearSelection);
    el.batchDelete?.addEventListener("click", deleteSelected);

    el.editForm?.addEventListener("submit", saveEdit);
    el.editClose?.addEventListener("click", closeEdit);
    el.editCancel?.addEventListener("click", closeEdit);
    el.editSemester?.addEventListener("change", updateEditPath);
    el.editSubject?.addEventListener("change", updateEditPath);
    el.editCategory?.addEventListener("change", updateEditPath);
    el.editFilenameInput?.addEventListener("input", updateEditPath);
    el.editDialog?.addEventListener("click", (e) => {
      if (e.target === el.editDialog) closeEdit();
    });
    el.editDialog?.addEventListener("close", () => {
      editingPaper = null;
      editSaving = false;
      if (el.editSave) {
        el.editSave.disabled = false;
        el.editSave.textContent = t("save");
      }
    });

    el.disclaimerOpeners.forEach((btn) => {
      btn.addEventListener("click", () => openDisclaimer("info"));
    });
    el.disclaimerClose?.addEventListener("click", closeDisclaimer);
    el.disclaimerDecline?.addEventListener("click", closeDisclaimer);
    el.disclaimerAgree?.addEventListener("click", acceptDisclaimer);
    el.disclaimerDialog?.addEventListener("click", (e) => {
      if (e.target === el.disclaimerDialog) closeDisclaimer();
    });
    el.disclaimerDialog?.addEventListener("close", () => {
      pendingDownloadAction = null;
    });

    [el.viewerDownload, el.viewerOpen].forEach((link) => {
      link?.addEventListener("click", (event) => {
        if (localStorage.getItem(LS_DOWNLOAD_AGREED) === "1") return;
        event.preventDefault();
        pendingDownloadAction = () => link.click();
        openDisclaimer("download");
      });
    });

    if (el.pdfSearchInput) {
      el.pdfSearchInput.addEventListener("input", () => {
        clearTimeout(pdfSearchTimer);
        pdfSearchTimer = setTimeout(() => runPdfSearch(el.pdfSearchInput.value), 350);
      });
      el.pdfSearchInput.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const term = el.pdfSearchInput.value.trim();
        if (!term) return;
        if (term === pdfSearchLastTerm && activePdfSearch && activePdfSearch.hasHits()) {
          stepPdfSearch(e.shiftKey ? -1 : 1);
        } else {
          runPdfSearch(term);
        }
      });
    }
    el.pdfSearchPrev?.addEventListener("click", () => stepPdfSearch(-1));
    el.pdfSearchNext?.addEventListener("click", () => stepPdfSearch(1));

    el.viewer.addEventListener("click", (e) => {
      if (e.target === el.viewer) closeViewer();
    });

    el.viewer.addEventListener("close", () => {
      cleanupViewer();
      history.replaceState(null, "", location.pathname + location.search);
    });

    window.addEventListener("hashchange", () => {
      if (!location.hash) {
        if (el.viewer.open) el.viewer.close();
        return;
      }
      maybeOpenFromHash();
    });
  }

  /* ---------------- 启动 ---------------- */

  function init() {
    const saved = localStorage.getItem(LS_LANG);
    state.lang = saved === "fr" || saved === "zh" ? saved : "zh";
    if (el.buildTag) el.buildTag.textContent = "v26";
    document.querySelectorAll("dialog").forEach((dialog) => {
      if (!dialog.open) dialog.style.display = "none";
    });
    if (STATIC_MODE) {
      document.querySelectorAll(".upload-top-link, #upload, #rescan")
        .forEach((node) => { node.hidden = true; });
    }
    applyI18n();
    bind();
    loadData();
    warmPdfJs();
  }

  init();
})();
