/* SoundCraft for iMedia: the bridge between this page and the editor in the frame.
 *
 * The editor (official SoundCraft web build in ./app/) runs in a same-origin iframe and offers
 * window.soundcraft (request / execute / commands / docInspect / uiInspect / screenshot).
 * Two small hooks inside the frame let this page:
 *  - catch a file the editor is about to download (saves, bounces) instead of downloading it,
 *    to make MP3s and crash copies;
 *  - answer the editor's own file picker with a file the page already has (crash copy, video sound).
 */
'use strict';

const SC = {
  frame: null,
  ready: false,
  captureNext: null, // function({name, blob}) -> true to swallow the download
  pendingFile: null, // File to hand to the editor's next file picker
  listeners: [],
};

function scWin() { return SC.frame && SC.frame.contentWindow; }

async function scExec(command, params = {}) {
  return scWin().soundcraft.execute(command, params);
}
async function scRequest(method, params = {}) {
  return scWin().soundcraft.request(method, params);
}
async function scDoc(detail = 'full') {
  return scWin().soundcraft.docInspect({ detail });
}

/** Press a keyboard shortcut inside the editor (the same as a student pressing it). */
function scShortcut(key, { ctrl = false, shift = false, alt = false } = {}) {
  const w = scWin();
  const canvas = w.document.getElementById('soundcraft_canvas');
  const target = canvas || w.document;
  canvas && canvas.focus && canvas.focus();
  const code = key.length === 1 ? 'Key' + key.toUpperCase() : key;
  for (const type of ['keydown', 'keyup']) {
    target.dispatchEvent(new w.KeyboardEvent(type, { key: key.length === 1 ? (shift ? key.toUpperCase() : key.toLowerCase()) : key, code, ctrlKey: ctrl, shiftKey: shift, altKey: alt, bubbles: true, cancelable: true }));
  }
}

/** Run something that makes the editor download a file and get the file instead. */
function scCapture(start, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { SC.captureNext = null; reject(new Error('The editor did not hand over the file.')); }, timeoutMs);
    SC.captureNext = (file) => { clearTimeout(timer); SC.captureNext = null; resolve(file); return true; };
    Promise.resolve().then(start).catch((e) => { clearTimeout(timer); SC.captureNext = null; reject(e); });
  });
}

/** Open a file in the editor through its own file picker (Open Session / Import Audio). */
function scGiveFile(file, shortcut) {
  SC.pendingFile = file;
  scShortcut(shortcut.key, shortcut);
  setTimeout(() => { if (SC.pendingFile === file) SC.pendingFile = null; }, 4000);
}

function installFrameHooks(w) {
  const blobs = new Map();
  const origCreate = w.URL.createObjectURL.bind(w.URL);
  w.URL.createObjectURL = function (obj) {
    const url = origCreate(obj);
    if (obj instanceof w.Blob) blobs.set(url, obj);
    return url;
  };
  const origRevoke = w.URL.revokeObjectURL.bind(w.URL);
  w.URL.revokeObjectURL = function (url) { setTimeout(() => blobs.delete(url), 60000); return origRevoke(url); };
  const origClick = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () {
    const blob = blobs.get(this.href);
    if (blob && this.download && SC.captureNext) {
      const handler = SC.captureNext;
      if (handler({ name: this.download, blob })) return;
    }
    if (blob && this.download) SC.listeners.forEach((l) => l({ name: this.download, blob }));
    return origClick.call(this);
  };
  const origInputClick = w.HTMLInputElement.prototype.click;
  w.HTMLInputElement.prototype.click = function () {
    if (this.type === 'file' && SC.pendingFile) {
      const file = SC.pendingFile;
      SC.pendingFile = null;
      const dt = new w.DataTransfer();
      dt.items.add(new w.File([file], file.name, { type: file.type }));
      this.files = dt.files;
      setTimeout(() => {
        this.dispatchEvent(new w.Event('input', { bubbles: true }));
        this.dispatchEvent(new w.Event('change', { bubbles: true }));
      }, 0);
      return;
    }
    return origInputClick.call(this);
  };
}

function waitForEditor() {
  return new Promise((resolve) => {
    const tick = () => {
      const w = scWin();
      if (w && w.soundcraft && w.document.getElementById('soundcraft_loading') === null) {
        resolve();
      } else setTimeout(tick, 150);
    };
    tick();
  });
}

function toast(message, { warn = false, ms = 7000 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (warn ? ' warn' : '');
  const text = document.createElement('span');
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
  close.onclick = () => el.remove();
  el.append(text, close);
  box.append(el);
  if (ms) setTimeout(() => el.remove(), ms);
}

function setStatus(text) { document.getElementById('export-status').textContent = text || ''; }

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
}

/** The simple layout: the session view, with the MIDI editor below; Tracks/Clips lists closed. */
async function simpleLayout() {
  await scExec('ui.dock', { operation: 'close', panel: 'tracks' }).catch(() => {});
  await scExec('ui.dock', { operation: 'close', panel: 'clips' }).catch(() => {});
  await scExec('ui.dock', { operation: 'open', panel: 'midi' }).catch(() => {});
  // Keep the tracks big: the MIDI editor gets about a third of the height.
  const h = Math.round(Math.max(180, Math.min(320, (SC.frame.clientHeight || 650) * 0.36)));
  await scExec('ui.dock', { operation: 'resizeSplit', path: [], size: { FixedSecond: h } }).catch(() => {});
}
async function fullLayout() {
  await scExec('ui.dock.reset', {}).catch(() => {});
}

window.addEventListener('DOMContentLoaded', () => {
  SC.frame = document.getElementById('editor');
  // Hooks go in before the editor's own code runs.
  SC.frame.addEventListener('load', () => installFrameHooks(SC.frame.contentWindow));
  SC.frame.src = './app/?empty';
  waitForEditor().then(async () => {
    SC.ready = true;
    await simpleLayout();
    document.dispatchEvent(new Event('soundcraft-ready'));
  });

  const toggle = document.getElementById('toggle-tools');
  toggle.addEventListener('click', async () => {
    const full = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed', String(full));
    toggle.textContent = full ? 'Simple tools' : 'More tools';
    if (full) await fullLayout(); else await simpleLayout();
  });
  document.getElementById('fullscreen-toggle').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });
  const bar = document.getElementById('host-toolbar');
  const show = document.getElementById('show-toolbar');
  document.getElementById('hide-toolbar').addEventListener('click', () => { bar.hidden = true; show.hidden = false; });
  show.addEventListener('click', () => { bar.hidden = false; show.hidden = true; });
  // One open drop-down at a time; clicking the editor closes them.
  const drops = [...document.querySelectorAll('#host-toolbar > details')];
  drops.forEach((d) => d.addEventListener('toggle', () => { if (d.open) drops.forEach((o) => { if (o !== d) o.open = false; }); }));
  window.addEventListener('blur', () => setTimeout(() => { if (document.activeElement === SC.frame) drops.forEach((d) => { d.open = false; }); }, 0));
});
