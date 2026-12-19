(function () {
  "use strict";
  if (!window.katex) return;

  var STOP = new Set([
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "to", "of", "in", "on", "at", "by", "for", "or", "and", "but", "if",
    "then", "than", "as", "it", "its", "we", "he", "she", "they", "this",
    "that", "these", "those", "with", "from", "not", "no", "so", "do",
    "does", "did", "can", "may", "must", "will", "would", "should", "could",
    "have", "has", "had", "you", "your", "our", "their", "there", "here",
    "which", "what", "when", "where", "how", "why", "who", "whom"
  ]);

  function classify(raw) {
    if (!raw) return "plain";
    if (/[\u4e00-\u9fff]/.test(raw)) return "plain";
    if (/^["“”‘]/.test(raw)) return "plain";
    if (/[\\^_=<>]/.test(raw)) return "strong";
    if (/^[.,;:?!]+$/.test(raw)) return "plain";
    var core = raw.replace(/^[(\[{]+/, "").replace(/[)\]}.,;:?!]+$/, "");
    if (!core) return "plain";
    if (STOP.has(core.toLowerCase())) return "plain";
    if (/^[A-Za-z]{3,}$/.test(core)) return "plain";
    if (/^[A-Za-z0-9()\[\]{},+\-*/.^_\\']+$/.test(raw)) return "weak";
    return "plain";
  }

  function prevToken(parts, i) {
    for (var j = i - 1; j >= 0; j--) {
      if (j % 2 === 0) return j;
    }
    return -1;
  }

  function nextToken(parts, i) {
    for (var j = i + 1; j < parts.length; j++) {
      if (j % 2 === 0) return j;
    }
    return parts.length;
  }

  function splitMath(text) {
    var parts = text.split(/(\s+)/);
    var spans = [];
    var covered = new Array(parts.length).fill(false);
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 !== 0) continue;
      var tok = parts[i];
      if (!tok || covered[i] || !/[\\^_=<>]/.test(tok)) continue;
      var l = i, r = i;
      var j = prevToken(parts, l);
      while (j >= 0 && !covered[j] && classify(parts[j]) !== "plain") {
        l = j;
        j = prevToken(parts, l);
      }
      j = nextToken(parts, r);
      while (j < parts.length && classify(parts[j]) !== "plain") {
        r = j;
        j = nextToken(parts, r);
      }
      for (var k = l; k <= r; k++) {
        if (k % 2 === 0) covered[k] = true;
      }
      spans.push([l, r]);
      i = r;
    }
    return { parts: parts, spans: spans };
  }

  function renderTextNode(node) {
    var text = node.nodeValue;
    if (!text || !/[\\^_=<>]/.test(text)) return;
    var data = splitMath(text);
    if (!data.spans.length) return;
    var parts = data.parts;
    var frag = document.createDocumentFragment();
    var pos = 0;
    data.spans.forEach(function (span) {
      var l = span[0], r = span[1];
      if (l > pos) frag.appendChild(document.createTextNode(parts.slice(pos, l).join("")));
      var tex = parts.slice(l, r + 1).join("");
      var el = document.createElement("span");
      el.className = "math-inline";
      try {
        el.innerHTML = window.katex.renderToString(tex, {
          throwOnError: true,
          strict: "ignore",
          displayMode: false,
          trust: false
        });
      } catch (e) {
        el.textContent = tex;
      }
      frag.appendChild(el);
      pos = r + 1;
    });
    if (pos < parts.length) frag.appendChild(document.createTextNode(parts.slice(pos).join("")));
    node.parentNode.replaceChild(frag, node);
  }

  function renderRoot(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) {
      var parent = walker.currentNode.parentElement;
      if (parent && parent.closest(".katex")) continue;
      nodes.push(walker.currentNode);
    }
    nodes.forEach(renderTextNode);
  }

  function init() {
    document.querySelectorAll(".qtext, .txt, .ans").forEach(renderRoot);
    document.documentElement.classList.add("math-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
