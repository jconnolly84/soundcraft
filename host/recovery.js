/* Crash copies. SoundCraft's own autosave writes to a folder on the computer, which a browser
 * doesn't have, so this page asks SoundCraft for its session file (the same .scraftz as Save
 * project) every minute while there are changes, and keeps the newest one
 * in this browser's IndexedDB. "Carry on with my last project" opens it again. */
'use strict';

const RECOVERY_DB = 'soundcraft-school';
const RECOVERY_EVERY_MS = 60 * 1000;

function recoveryDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(RECOVERY_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('copies');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function recoveryPut(value) {
  const db = await recoveryDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('copies', 'readwrite');
    tx.objectStore('copies').put(value, 'last');
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  db.close();
}
async function recoveryGet() {
  const db = await recoveryDb();
  const value = await new Promise((resolve, reject) => {
    const req = db.transaction('copies').objectStore('copies').get('last');
    req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
  });
  db.close();
  return value;
}
async function recoveryInfo() {
  const copy = await recoveryGet();
  return copy ? { name: copy.name, time: copy.time, size: copy.blob.size } : null;
}

let recoveryBusy = false;
let lastCopyChange = null;
async function takeRecoveryCopy(force = false) {
  if (!SC.ready || recoveryBusy || document.body.classList.contains('exporting')) return;
  recoveryBusy = true;
  try {
    const d = await scDoc('summary');
    const change = JSON.stringify([d.name, d.undo, d.redo, (d.tracks || []).length]);
    if (!force && (!d.dirty || change === lastCopyChange)) return;
    if (!(d.tracks || []).length) return;
    // Save Session Copy fails in the browser, so this is SoundCraft's normal Save, caught by the
    // page instead of downloaded (SoundCraft then shows "saved"; Save project still downloads).
    const file = await scCapture(() => scExec('session.save', { path: `${d.name || 'Untitled'}.scs`, replace: true }), 60000);
    await recoveryPut({ name: d.name || 'Untitled', time: Date.now(), blob: file.blob, fileName: file.name });
    lastCopyChange = change;
    const el = document.getElementById('recovery-last');
    if (el) el.textContent = `Last copy: ${d.name}, ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${(file.blob.size / 1048576).toFixed(1)} MB).`;
  } catch (e) {
    console.warn('recovery copy failed', e);
  } finally {
    recoveryBusy = false;
  }
}

async function restoreRecovery() {
  const copy = await recoveryGet();
  if (!copy) { toast('There is no copy of a project in this browser.', { warn: true }); return; }
  await scExec('transport.stop', {}).catch(() => {});
  const file = new File([copy.blob], copy.fileName || `${copy.name}.scraftz`, { type: 'application/octet-stream' });
  scGiveFile(file, { key: 'o', ctrl: true });
  toast(`Opened your last project (${copy.name}). Click Save project to keep it.`);
  document.dispatchEvent(new Event('soundcraft-project'));
}

window.addEventListener('DOMContentLoaded', () => {
  setInterval(() => takeRecoveryCopy(false), RECOVERY_EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') takeRecoveryCopy(false); });
});
