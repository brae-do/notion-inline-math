// content.js — ⌘⇧E converts the next $...$ / $$...$$. Esc stops.
if (window.__notionInlineEqLoaded) {
  // keep first listener set
} else {
window.__notionInlineEqLoaded = true;

const HUD_Z = 2147483646;

const pageRoot = () =>
  document.querySelector(".notion-page-content") ||
  document.querySelector(".notion-frame") ||
  document.querySelector("main") ||
  document.body;

const isCodeCtx = el => !!el?.closest?.(".notion-code-block, pre, code");
const isMathAlready = el => !!el?.closest?.(".notion-equation, .katex");

function isModShift(e, letter) {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const byKey = e.key === letter || e.key === letter.toLowerCase();
  const byCode = e.code === "Key" + letter;
  return (byKey || byCode) && e.shiftKey && (isMac ? e.metaKey : e.ctrlKey) && !e.altKey;
}
const isInlineEqHotkey = e => isModShift(e, "E");
const isHighlightHotkey = e => isModShift(e, "H");
function isRunAllHotkey(e) {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  return (e.key === "Enter") && e.shiftKey && (isMac ? e.metaKey : e.ctrlKey) && !e.altKey;
}

function ownerBlock(el) {
  return el?.closest?.("[data-block-id]") || null;
}

function blockOf(node) {
  const el = node && (node.nodeType === 3 ? node.parentElement : node);
  return el?.closest?.("[data-block-id], .notion-selectable, .notion-text-block, .notion-list-block, .notion-to_do-block, .notion-bulleted_list-block, .notion-numbered_list-block, li") || el;
}

// --- $$ matching: never treat the second $ of $$ as a single-dollar opener.
function findDollarSpans(text) {
  const spans = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    if (text[i] === "\\") { i += 2; continue; }
    if (text[i] !== "$") { i++; continue; }

    const dbl = text[i + 1] === "$";
    const open = i;
    const openLen = dbl ? 2 : 1;
    let k = open + openLen;
    let close = -1;

    while (k < n) {
      if (text[k] === "\\") { k += 2; continue; }
      if (text[k] !== "$") { k++; continue; }
      if (dbl) {
        if (text[k + 1] === "$") { close = k + 2; break; }
        k++;
        continue;
      }
      if (text[k + 1] === "$") { k += 2; continue; }
      close = k + 1;
      break;
    }

    if (close === -1) {
      i = open + openLen;
      continue;
    }

    const innerStart = open + openLen;
    const innerEnd = close - openLen;
    if (innerEnd > innerStart) {
      spans.push({ open, innerStart, innerEnd, close, dbl });
    }
    i = close;
  }
  return spans;
}

function eqEqLen(text, i) {
  const isEq = c => c === "=" || c === "＝";
  if (!isEq(text[i])) return 0;
  let j = i + 1;
  while (j < text.length && /[\u200b\u200c\u200d\ufeff\u00ad\u2060]/.test(text[j])) j++;
  if (!isEq(text[j])) return 0;
  return j + 1 - i;
}

function findMarkSpans(text) {
  const dollars = findDollarSpans(text);
  const inDollar = k => dollars.some(d => k >= d.open && k < d.close);
  const spans = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    if (inDollar(i)) { i++; continue; }
    if (text[i] === "\\") { i += 2; continue; }
    const openLen = eqEqLen(text, i);
    if (!openLen) { i++; continue; }
    const open = i;
    let k = i + openLen;
    let close = -1;
    let closeLen = 2;
    while (k < n) {
      if (inDollar(k)) { k++; continue; }
      if (text[k] === "\\") { k += 2; continue; }
      const nlen = eqEqLen(text, k);
      if (nlen) { close = k + nlen; closeLen = nlen; break; }
      k++;
    }
    if (close === -1) { i += openLen; continue; }
    const innerStart = open + openLen;
    const innerEnd = close - closeLen;
    if (innerEnd > innerStart) spans.push({ open, innerStart, innerEnd, close });
    i = close;
  }
  return spans;
}

function* textNodesInBlock(block) {
  if (!block) return;
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
      if (!n.parentElement) return NodeFilter.FILTER_REJECT;
      if (isCodeCtx(n.parentElement)) return NodeFilter.FILTER_REJECT;
      if (isMathAlready(n.parentElement)) return NodeFilter.FILTER_REJECT;
      const inner = ownerBlock(n.parentElement);
      if (inner && block.hasAttribute?.("data-block-id") && inner !== block) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let cur;
  while ((cur = w.nextNode())) yield cur;
}

function piecesFrom(block, piecesFromLoose = false) {
  const pieces = [];
  let offset = 0;
  function rec(node) {
    if (node.nodeType === 3) {
      if (!node.nodeValue) return;
      if (isCodeCtx(node.parentElement)) return;
      if (isMathAlready(node.parentElement)) return;
      pieces.push({ kind: "text", tn: node, offset, text: node.nodeValue });
      offset += node.nodeValue.length;
      return;
    }
    if (node.nodeType !== 1) return;
    if (isCodeCtx(node)) return;
    if (node.matches?.(".notion-equation")) {
      pieces.push({ kind: "eq", el: node, offset, text: "\uFFFC" });
      offset += 1;
      return;
    }
    if (
      !piecesFromLoose &&
      node.hasAttribute?.("data-block-id") &&
      block.hasAttribute?.("data-block-id") &&
      node !== block
    ) return;
    for (const c of node.childNodes) rec(c);
  }
  rec(block);
  return { pieces, text: pieces.map(p => p.text).join("") };
}

function pointAt(pieces, absOff) {
  if (!pieces.length) return null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const end = p.offset + p.text.length;
    if (absOff < end || (absOff === end && i === pieces.length - 1)) {
      if (p.kind === "eq") return { kind: "eq", el: p.el, tn: p.el, off: 0 };
      return { kind: "text", tn: p.tn, off: Math.min(absOff - p.offset, p.text.length) };
    }
  }
  const last = pieces[pieces.length - 1];
  if (last.kind === "eq") return { kind: "eq", el: last.el, tn: last.el, off: 0 };
  return { kind: "text", tn: last.tn, off: last.text.length };
}

function setRangeAbs(pieces, startAbs, endAbs) {
  const a = pointAt(pieces, startAbs);
  const b = pointAt(pieces, endAbs);
  if (!a || !b) return null;
  const r = document.createRange();
  try {
    if (a.kind === "eq") r.setStartBefore(a.el);
    else r.setStart(a.tn, a.off);
    if (b.kind === "eq") r.setEndAfter(b.el);
    else r.setEnd(b.tn, b.off);
  } catch {
    return null;
  }
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  return r;
}

function eachPageBlock(cb) {
  const root = pageRoot();
  if (!root) return;
  const blocks = root.querySelectorAll("[data-block-id]");
  if (blocks.length) {
    blocks.forEach(cb);
    return;
  }
  cb(root);
}

function findSpanWithInner(text, inner) {
  return findDollarSpans(text).concat(findMarkSpans(text))
    .find(s => text.slice(s.innerStart, s.innerEnd) === inner);
}

function isEquationEl(n) {
  if (!n || n.nodeType !== 1) return false;
  const cls = n.className && String(n.className) || "";
  return n.matches?.(".notion-equation, [role='math']")
    || /\bnotion-equation\b/.test(cls)
    || /\bequation\b/.test(cls) && /notion/i.test(cls);
}

function collectAllText(root) {
  const pieces = [];
  let offset = 0;
  function rec(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      if (node.nodeValue) {
        pieces.push({ kind: "text", tn: node, offset, text: node.nodeValue });
        offset += node.nodeValue.length;
      }
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.matches?.("script,style,noscript")) return;
    if (isEquationEl(node)) {
      pieces.push({ kind: "eq", el: node, offset, text: "\uFFFC" });
      offset += 1;
      return;
    }
    for (const c of node.childNodes) rec(c);
  }
  rec(root);
  return { pieces, text: pieces.map(p => p.text).join("") };
}

function collectWith(finder, needle) {
  const items = [];
  const seen = new Set();
  const addFrom = (block, loose) => {
    const { pieces, text } = piecesFrom(block, loose);
    if (needle && !text.includes(needle) && !(needle === "==" && text.includes("="))) return;
    for (const span of finder(text)) {
      const key = `${span.open}:${span.close}:${text.slice(span.innerStart, span.innerEnd)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ block, pieces, span, inner: text.slice(span.innerStart, span.innerEnd) });
    }
  };
  eachPageBlock(block => addFrom(block, false));
  if (!items.length && finder === findMarkSpans) {
    const root = pageRoot();
    if (root) addFrom(root, true);
  }
  return items;
}
const collectItems = () => collectWith(findDollarSpans, "$");

function collectMarks() {
  const items = [];
  const seen = new Set();
  const roots = [];
  const pr = pageRoot();
  if (pr) roots.push(pr);
  if (document.body && document.body !== pr) roots.push(document.body);

  for (const root of roots) {
    const { pieces, text } = collectAllText(root);
    let spans = findMarkSpans(text);
    if (!spans.length && text.includes("==")) {
      spans = (function naive(t) {
        const out = [];
        let i = 0;
        while (i < t.length) {
          const openLen = eqEqLen(t, i);
          if (!openLen) { i++; continue; }
          let k = i + openLen;
          let close = -1;
          let closeLen = 2;
          while (k < t.length) {
            const nlen = eqEqLen(t, k);
            if (nlen) { close = k + nlen; closeLen = nlen; break; }
            k++;
          }
          if (close === -1) { i += openLen; continue; }
          if (close - closeLen > i + openLen) {
            out.push({ open: i, innerStart: i + openLen, innerEnd: close - closeLen, close });
          }
          i = close;
        }
        return out;
      })(text);
    }
    for (const span of spans) {
      const inner = text.slice(span.innerStart, span.innerEnd);
      const key = `${span.open}:${inner}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ block: root, pieces, span, inner });
    }
    if (items.length) return items;
  }
  return items;
}

function pickAfterCaret(items, sel) {
  if (!items.length) return null;
  if (!sel || !sel.anchorNode) return items[0];
  const aNode = sel.anchorNode;
  const aOff = sel.anchorOffset;
  for (const it of items) {
    const start = pointAt(it.pieces, it.span.open);
    if (!start || !start.tn) continue;
    if (start.tn === aNode) {
      const p = it.pieces.find(x => x.tn === aNode);
      const absCaret = p ? p.offset + aOff : -1;
      if (absCaret >= 0 && it.span.open >= absCaret) return it;
      continue;
    }
    try {
      const pos = aNode.compareDocumentPosition(start.tn);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return it;
    } catch {}
  }
  return items[0];
}

function nextItemFrom(all) {
  if (!all.length) return null;
  const sel = window.getSelection();
  return pickAfterCaret(all, sel) || all[0];
}
const nextItem = () => nextItemFrom(collectItems());
const nextMark = () => nextItemFrom(collectMarks());

function focusBlock(block) {
  if (!block) return;
  const leaf = block.querySelector?.('[contenteditable="true"]') || block;
  try { leaf.click?.(); } catch {}
  try { leaf.focus?.({ preventScroll: true }); } catch {}
}

// Select the inner latex (across split text nodes), then delete the $$ / $ wrappers.
function prepareItem(item) {
  const { block, span, inner } = item;
  focusBlock(block);

  let { pieces } = piecesFrom(block);
  if (!pieces.length) return false;

  const closer = setRangeAbs(pieces, span.innerEnd, span.close);
  if (!closer) return false;
  document.execCommand("delete");

  const afterClose = piecesFrom(block);
  const openerLen = span.innerStart - span.open;
  const opener = afterClose.text.slice(span.open, span.open + openerLen);
  const openerOk = openerLen >= 2
    ? (opener === "$$" || opener.replace(/[\u200b\u200c\u200d\ufeff\u00ad\u2060]/g, "") === "==" || opener === "＝＝")
    : opener === "$";
  if (!openerOk) {
    const again = findSpanWithInner(afterClose.text, inner);
    if (!again) {
      const r = setRangeAbs(afterClose.pieces, span.open, span.open + inner.length);
      return !!r;
    }
    setRangeAbs(afterClose.pieces, again.open, again.innerStart);
    document.execCommand("delete");
    const last = piecesFrom(block);
    const hit = findSpanWithInner(last.text, inner)
      || { open: again.open, innerEnd: again.open + inner.length };
    return !!setRangeAbs(last.pieces, hit.open ?? again.open, (hit.open ?? again.open) + inner.length);
  }

  setRangeAbs(afterClose.pieces, span.open, span.open + openerLen);
  document.execCommand("delete");

  const last = piecesFrom(block);
  const start = span.open;
  return !!setRangeAbs(last.pieces, start, start + inner.length);
}

let lastBlock = null;
let armed = false;
let gen = 0;
let hudVisible = false;
let runningAll = false;
let abortAll = false;
let hPassThrough = false;

function makeHUD() {
  let hud = document.getElementById("eq-hud");
  if (hud) return hud;
  hud = document.createElement("div");
  hud.id = "eq-hud";
  Object.assign(hud.style, {
    position: "fixed", top: "8px", right: "8px",
    background: "rgba(20,20,20,0.9)", color: "#fff",
    font: "12px system-ui, sans-serif", padding: "8px 10px",
    borderRadius: "8px", zIndex: String(HUD_Z), pointerEvents: "none",
    boxShadow: "0 2px 12px rgba(0,0,0,0.3)", maxWidth: "360px", lineHeight: "1.4"
  });
  document.documentElement.appendChild(hud);
  return hud;
}

function setHudDetail(msg) {
  makeHUD().innerHTML =
    `<b>${msg}</b><br/>` +
    "<b>⌘⇧E</b> next $ / $$ · <b>⌘⇧H</b> next ==…== (any contents)<br/>" +
    "<b>⌘⇧Enter</b> whole page · <b>Esc</b> stops";
  makeHUD().style.display = "block";
  hudVisible = true;
}

function showHUD() {
  setHudDetail("Ready. Esc stops");
}

function hideHUD() {
  const h = document.getElementById("eq-hud");
  if (h) h.style.display = "none";
  hudVisible = false;
  const b = document.getElementById("eq-box");
  if (b) b.style.display = "none";
}

function stopSession() {
  gen += 1;
  abortAll = true;
  armed = false;
  runningAll = false;
  lastBlock = null;
  hideHUD();
}

function sleep(ms, myGen) {
  return new Promise(resolve => {
    setTimeout(() => resolve(gen === myGen), ms);
  });
}

function waitUntil(pred, timeout, myGen) {
  const end = Date.now() + timeout;
  return new Promise(resolve => {
    const tick = () => {
      if (gen !== myGen) return resolve(false);
      if (pred()) return resolve(true);
      if (Date.now() >= end) return resolve(!!pred());
      setTimeout(tick, 10);
    };
    tick();
  });
}

function itemKey(it) {
  const id = it.block?.getAttribute?.("data-block-id") || "";
  return `${it.kind}:${id}:${it.span.open}:${it.inner}`;
}

function collectWork() {
  const all = [];
  eachPageBlock(block => {
    const { pieces, text } = piecesFrom(block);
    if (!text) return;
    const marks = findMarkSpans(text);
    const dollars = findDollarSpans(text);
    const covered = new Set();
    for (const m of marks) {
      const inner = text.slice(m.innerStart, m.innerEnd);
      const innerDollars = findDollarSpans(inner);
      all.push({
        kind: innerDollars.length ? "eq-mark" : "mark",
        block,
        pieces,
        span: m,
        inner,
        innerDollars
      });
      for (const d of dollars) {
        if (d.open >= m.open && d.close <= m.close) covered.add(d.open);
      }
    }
    for (const d of dollars) {
      if (covered.has(d.open)) continue;
      all.push({
        kind: "eq",
        block,
        pieces,
        span: d,
        inner: text.slice(d.innerStart, d.innerEnd)
      });
    }
  });
  all.sort((a, b) => {
    if (a.block === b.block) return a.span.open - b.span.open;
    if (!a.block) return 1;
    if (!b.block) return -1;
    const pos = a.block.compareDocumentPosition(b.block);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return a.span.open - b.span.open;
  });
  return all;
}

function dispatchModShiftLetter(letter) {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  const el = (node && (node.nodeType === 3 ? node.parentElement : node))
    || document.activeElement
    || document.body;
  const opts = {
    key: letter,
    code: "Key" + letter,
    keyCode: letter.charCodeAt(0),
    which: letter.charCodeAt(0),
    shiftKey: true,
    metaKey: isMac,
    ctrlKey: !isMac,
    altKey: false,
    bubbles: true,
    cancelable: true,
    composed: true
  };
  for (const type of ["keydown", "keypress", "keyup"]) {
    el.dispatchEvent(new KeyboardEvent(type, opts));
  }
}

function clickSelectionAction(re) {
  const nodes = document.querySelectorAll('[aria-label], [title], [role="button"], button');
  for (const el of nodes) {
    const label = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""} ${el.textContent || ""}`;
    if (re.test(label)) {
      el.click();
      return true;
    }
  }
  return false;
}

function findEquationDialog() {
  const dialogs = document.querySelectorAll('div[role="dialog"]');
  for (const d of dialogs) {
    if (d.querySelector('[contenteditable="true"], textarea')) return d;
  }
  return null;
}

function countEquations(root = document) {
  return (root.querySelectorAll ? root.querySelectorAll(".notion-equation") : []).length;
}

function confirmEquationDialog(dialogEl) {
  const editor = dialogEl.querySelector('[contenteditable="true"], textarea');
  if (editor) {
    try { editor.focus(); } catch {}
    const opts = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
    editor.dispatchEvent(new KeyboardEvent("keydown", opts));
    editor.dispatchEvent(new KeyboardEvent("keypress", opts));
    editor.dispatchEvent(new KeyboardEvent("keyup", opts));
  }
}

function clickDialogDone(dialogEl) {
  const btn = Array.from(dialogEl.querySelectorAll('[role="button"], button'))
    .find(b => /^(done|apply|ok)$/i.test((b.textContent || "").trim()))
    || dialogEl.querySelector('div[role="button"] .enter')?.closest('[role="button"]');
  if (btn) btn.click();
}

function armAutoConfirm(myGen, after) {
  const deadline = Date.now() + 2000;
  const finish = async () => {
    if (gen !== myGen) return;
    await waitUntil(() => !findEquationDialog(), 800, myGen);
    if (after && gen === myGen) after();
  };
  const tick = () => {
    if (gen !== myGen) return;
    const dlg = findEquationDialog();
    if (dlg) {
      confirmEquationDialog(dlg);
      setTimeout(() => {
        if (gen !== myGen) return;
        const still = findEquationDialog();
        if (still) clickDialogDone(still);
        finish();
      }, 60);
      return;
    }
    if (Date.now() < deadline) setTimeout(tick, 30);
    else finish();
  };
  setTimeout(tick, 30);
}

function firstDollarInMark(item) {
  const d = item.innerDollars && item.innerDollars[0];
  if (!d) return null;
  return {
    ...item,
    kind: "eq",
    span: {
      open: item.span.innerStart + d.open,
      innerStart: item.span.innerStart + d.innerStart,
      innerEnd: item.span.innerStart + d.innerEnd,
      close: item.span.innerStart + d.close
    },
    inner: item.inner.slice(d.innerStart, d.innerEnd)
  };
}

async function convertDollarsInsideMarks(block, myGen) {
  for (let i = 0; i < 40; i++) {
    if (gen !== myGen) return;
    const { text } = piecesFrom(block);
    const marks = findMarkSpans(text);
    if (!marks.length) return;
    const dollars = findDollarSpans(text).filter(d =>
      marks.some(m => d.open >= m.open && d.close <= m.close)
    );
    if (!dollars.length) return;
    const d = dollars[0];
    prepareItem({
      block,
      span: d,
      inner: text.slice(d.innerStart, d.innerEnd)
    });
    await applyEquation(myGen);
  }
}

async function highlightAndStripMark(block, myGen) {
  const marks = collectMarks().filter(it => it.block === block);
  if (marks.length) {
    const mark = marks[0];
    const { pieces } = piecesFrom(block);
    if (!setRangeAbs(pieces, mark.span.innerStart, mark.span.innerEnd)) return false;
    await applyHighlight(myGen);
    if (gen !== myGen) return false;
    const again = collectMarks().filter(it => it.block === block);
    if (again.length) prepareItem(again[0]);
    return true;
  }
  const eqs = block.querySelectorAll(".notion-equation");
  if (!eqs.length) return false;
  const r = document.createRange();
  r.selectNode(eqs[eqs.length - 1]);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  await applyHighlight(myGen);
  return gen === myGen;
}

async function applyEquation(myGen) {
  const before = countEquations();
  clickSelectionAction(/equation|inline equation|create equation|math equation/i);
  dispatchModShiftLetter("E");
  const opened = await waitUntil(() => !!findEquationDialog(), 700, myGen);
  if (gen !== myGen) return false;
  if (opened) {
    const dlg = findEquationDialog();
    if (dlg) {
      confirmEquationDialog(dlg);
      await sleep(80, myGen);
      if (gen !== myGen) return false;
      const still = findEquationDialog();
      if (still) clickDialogDone(still);
      await waitUntil(() => !findEquationDialog(), 900, myGen);
    }
  }
  const converted = await waitUntil(() => countEquations() > before, 500, myGen);
  await sleep(280, myGen);
  return converted && gen === myGen;
}

async function applyHighlight(myGen) {
  dispatchModShiftLetter("H");
  await sleep(70, myGen);
  if (gen !== myGen) return false;
  clickSelectionAction(/yellow/i);
  await sleep(40, myGen);
  if (gen !== myGen) return false;
  clickSelectionAction(/highlight|background/i);
  await sleep(40, myGen);
  return gen === myGen;
}

async function sendRealHotkey(letter) {
  try {
    return await chrome.runtime.sendMessage({ t: "HOTKEY", letter });
  } catch {
    return { ok: false };
  }
}

async function runPage() {
  if (runningAll) return;
  if (!collectItems().length && !collectMarks().length) return;
  runningAll = true;
  abortAll = false;
  armed = true;
  setHudDetail("Starting page run…");

  const att = await chrome.runtime.sendMessage({ t: "DEBUG_ATTACH" }).catch(() => ({ ok: false }));
  if (!att?.ok) {
    setHudDetail("Allow the debugger prompt (needed to press real ⌘⇧E). Then try again.");
    runningAll = false;
    return;
  }

  let eqs = 0;
  let marks = 0;
  try {
    const nEq = collectItems().length;
    while (!abortAll && collectItems().length && eqs < 250) {
      setHudDetail(`Equation ${eqs + 1}/${Math.max(nEq, eqs + 1)}… Esc stops`);
      const r = await sendRealHotkey("E");
      if (!r?.ok) {
        setHudDetail("Could not send ⌘⇧E. Use the shortcut by hand.");
        return;
      }
      await sleep(1, gen);
      if (findEquationDialog()) await waitUntil(() => !findEquationDialog(), 120, gen);
      eqs += 1;
    }

    const nMk = collectMarks().length;
    for (let i = 0; i < nMk && !abortAll; i++) {
      if (!collectMarks().length) break;
      setHudDetail(`Highlight ${i + 1}/${nMk}… Esc stops`);
      const r = await sendRealHotkey("H");
      if (!r?.ok) break;
      await sleep(1, gen);
      marks += 1;
    }

    if (!abortAll) {
      setHudDetail(`Done. ${eqs} equations, ${marks} highlights.`);
      await sleep(600, gen);
    }
  } finally {
    await chrome.runtime.sendMessage({ t: "DEBUG_DETACH" }).catch(() => {});
    runningAll = false;
    if (!abortAll) stopSession();
  }
}

function convertNext() {
  const item = nextItemFrom(collectItems());
  if (!item) {
    stopSession();
    return false;
  }
  const myGen = ++gen;
  armed = true;
  lastBlock = item.block;
  setHudDetail("Converting equation… Esc stops");
  const ok = prepareItem(item);
  if (ok) armAutoConfirm(myGen);
  return ok;
}

function isEqChar(c) {
  return c === "=" || c === "＝";
}

function isZw(c) {
  return /[\u200b\u200c\u200d\ufeff\u00ad\u2060]/.test(c);
}

function allTextNodes(root) {
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let n;
  while ((n = w.nextNode())) out.push(n);
  return out;
}

function posAfterRange(range, texts) {
  const n = range.endContainer;
  const o = range.endOffset;
  if (n.nodeType === 3) {
    if (o < n.nodeValue.length) return { node: n, off: o };
    const i = texts.indexOf(n);
    if (i >= 0 && i + 1 < texts.length) return { node: texts[i + 1], off: 0 };
    return null;
  }
  const child = n.childNodes[o];
  if (child) {
    if (child.nodeType === 3) return { node: child, off: 0 };
    const inner = allTextNodes(child);
    if (inner.length) return { node: inner[0], off: 0 };
  }
  for (const t of texts) {
    const pos = n.compareDocumentPosition(t);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return { node: t, off: 0 };
  }
  return null;
}

function posBeforeRange(range, texts) {
  const n = range.startContainer;
  const o = range.startOffset;
  if (n.nodeType === 3) {
    if (o > 0) return { node: n, off: o };
    const i = texts.indexOf(n);
    if (i > 0) return { node: texts[i - 1], off: texts[i - 1].nodeValue.length };
    return null;
  }
  if (o > 0) {
    const child = n.childNodes[o - 1];
    if (child) {
      if (child.nodeType === 3) return { node: child, off: child.nodeValue.length };
      const inner = allTextNodes(child);
      if (inner.length) {
        const last = inner[inner.length - 1];
        return { node: last, off: last.nodeValue.length };
      }
    }
  }
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    const pos = n.compareDocumentPosition(t);
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return { node: t, off: t.nodeValue.length };
  }
  return null;
}

function rangeOfEqualsAfter(innerRange, texts) {
  const start = posAfterRange(innerRange, texts);
  if (!start) return null;
  let node = start.node;
  let off = start.off;
  let taken = 0;
  const r = document.createRange();
  let set = false;
  while (node && taken < 2) {
    const s = node.nodeValue || "";
    if (off < s.length && isZw(s[off])) { off++; continue; }
    if (off < s.length && isEqChar(s[off])) {
      if (!set) { r.setStart(node, off); set = true; }
      off++;
      taken++;
      r.setEnd(node, off);
      continue;
    }
    if (off >= s.length) {
      const i = texts.indexOf(node);
      if (i < 0 || i + 1 >= texts.length) break;
      node = texts[i + 1];
      off = 0;
      continue;
    }
    break;
  }
  return set && taken > 0 ? r : null;
}

function rangeOfEqualsBefore(innerRange, texts) {
  const start = posBeforeRange(innerRange, texts);
  if (!start) return null;
  let node = start.node;
  let off = start.off;
  let taken = 0;
  const r = document.createRange();
  let set = false;
  while (node && taken < 2) {
    const s = node.nodeValue || "";
    if (off > 0 && isZw(s[off - 1])) { off--; continue; }
    if (off > 0 && isEqChar(s[off - 1])) {
      off--;
      taken++;
      if (!set) { r.setEnd(node, start.off); set = true; }
      r.setStart(node, off);
      continue;
    }
    if (off <= 0) {
      const i = texts.indexOf(node);
      if (i <= 0) break;
      node = texts[i - 1];
      off = node.nodeValue.length;
      continue;
    }
    break;
  }
  return set && taken > 0 ? r : null;
}

function deleteEqualsInRange(range) {
  const t = range.toString().replace(/[\u200b\u200c\u200d\ufeff\u00ad\u2060]/g, "");
  if (t !== "==" && t !== "=" && t !== "＝＝" && t !== "＝") return false;
  const a = range.startContainer;
  const b = range.endContainer;
  if (a.nodeType !== 3 || b.nodeType !== 3) return false;
  if (a === b) {
    a.deleteData(range.startOffset, range.endOffset - range.startOffset);
    return true;
  }
  a.deleteData(range.startOffset, a.nodeValue.length - range.startOffset);
  if (b.nodeValue) b.deleteData(0, Math.min(range.endOffset, b.nodeValue.length));
  return true;
}

function isBreakOnly(s) {
  return !!s && /^[\n\r\u200b\u200c\u200d\ufeff\u00ad\u2060\u00a0]*$/.test(s) && /[\n\r]/.test(s);
}

function stripBreaksAroundSelection() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const r = sel.getRangeAt(0);
  const root = pageRoot() || document.body;
  const texts = allTextNodes(root);
  const after = posAfterRange(r, texts);
  if (after && isBreakOnly(after.node.nodeValue.slice(after.off))) {
    after.node.deleteData(after.off, after.node.nodeValue.length - after.off);
  }
  const texts2 = allTextNodes(root);
  const before = posBeforeRange(r, texts2);
  if (before && isBreakOnly(before.node.nodeValue.slice(0, before.off))) {
    before.node.deleteData(0, before.off);
  }
}

function stripEqualsAroundSelection() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const inner = sel.getRangeAt(0).cloneRange();
  const root = pageRoot() || document.body;
  const texts = allTextNodes(root);
  const after = rangeOfEqualsAfter(inner, texts);
  if (after) deleteEqualsInRange(after);
  const texts2 = allTextNodes(root);
  const before = rangeOfEqualsBefore(inner, texts2);
  if (before) deleteEqualsInRange(before);
  stripBreaksAroundSelection();
}

function equationFromSelection() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const node = sel.getRangeAt(0).commonAncestorContainer;
  const el = node.nodeType === 3 ? node.parentElement : node;
  return el?.closest?.(".notion-equation") || el?.querySelector?.(".notion-equation") || null;
}

let pendingEqualsStrip = false;

function highlightNext() {
  const item = nextItemFrom(collectMarks());
  if (!item) {
    const raw = (pageRoot() || document.body || {}).textContent || "";
    const seen = /==/.test(raw) || /＝＝/.test(raw);
    setHudDetail(seen
      ? "See == in the page text but couldn't select it"
      : "No ==…== in the document text");
    return false;
  }
  armed = true;
  lastBlock = item.block;
  focusBlock(item.block);
  const ok = !!setRangeAbs(item.pieces, item.span.innerStart, item.span.innerEnd);
  if (!ok) {
    setHudDetail("Found ==…== but selection failed");
    return false;
  }
  setHudDetail("Highlighting ==…==");
  pendingEqualsStrip = true;
  return true;
}

function onKey(e) {
  if (e.key === "Escape" || e.key === "Esc") {
    if (armed || hudVisible) {
      e.preventDefault();
      e.stopImmediatePropagation();
      stopSession();
    }
    return;
  }

  if (isRunAllHotkey(e)) {
    e.preventDefault();
    e.stopImmediatePropagation();
    runPage();
    return;
  }
  if (isInlineEqHotkey(e)) {
    if (e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    convertNext();
    return;
  }
  if (isHighlightHotkey(e)) {
    highlightNext();
  }
}

function onHighlightKeyUp(e) {
  if (!isHighlightHotkey(e) || !pendingEqualsStrip) return;
  pendingEqualsStrip = false;
  stripEqualsAroundSelection();
}

window.addEventListener("keydown", onKey, true);
window.addEventListener("keyup", onHighlightKeyUp, true);

chrome.runtime.onMessage.addListener(m => {
  if (m?.t === "RUN_ALL") runPage();
  else if (m?.t === "RUN_CONVERT") convertNext();
});
}
