/* Save and export, using SoundCraft's own commands. SoundCraft can't write MP3, so the page
 * catches its WAV bounce and encodes the MP3 itself with lamejs (LGPL, unmodified lame.min.js). */
'use strict';

const SAMPLE_RATE_FALLBACK = 48000;

function safeName(text) {
  return (text || 'My project').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'My project';
}

/** The project's end: the end of the last clip (at least one second). */
async function projectRange() {
  const d = await scDoc('full');
  let end = 0;
  for (const t of d.tracks || []) for (const c of t.clips || []) end = Math.max(end, c.end || 0);
  return { start: 0, end: Math.max(end, d.sample_rate || SAMPLE_RATE_FALLBACK), name: safeName(d.name), rate: d.sample_rate || SAMPLE_RATE_FALLBACK };
}

function wavToMp3(arrayBuffer, kbps = 192) {
  const view = new DataView(arrayBuffer);
  // Find the fmt and data chunks.
  let pos = 12, channels = 2, rate = 48000, bits = 16, dataOff = 0, dataLen = 0;
  while (pos + 8 <= view.byteLength) {
    const id = String.fromCharCode(view.getUint8(pos), view.getUint8(pos + 1), view.getUint8(pos + 2), view.getUint8(pos + 3));
    const size = view.getUint32(pos + 4, true);
    if (id === 'fmt ') { channels = view.getUint16(pos + 10, true); rate = view.getUint32(pos + 12, true); bits = view.getUint16(pos + 22, true); }
    if (id === 'data') { dataOff = pos + 8; dataLen = Math.min(size, view.byteLength - dataOff); break; }
    pos += 8 + size + (size & 1);
  }
  if (bits !== 16 || !dataOff) throw new Error('Unexpected WAV from the editor');
  const frames = dataLen / (2 * channels);
  const samples = new Int16Array(arrayBuffer, dataOff, frames * channels);
  const left = new Int16Array(frames), right = new Int16Array(frames);
  for (let i = 0; i < frames; i++) { left[i] = samples[i * channels]; right[i] = samples[i * channels + (channels > 1 ? 1 : 0)]; }
  const enc = new lamejs.Mp3Encoder(2, rate, kbps);
  const out = [];
  const block = 1152 * 8;
  for (let i = 0; i < frames; i += block) {
    const buf = enc.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block));
    if (buf.length) out.push(new Uint8Array(buf));
  }
  const tail = enc.flush();
  if (tail.length) out.push(new Uint8Array(tail));
  return new Blob(out, { type: 'audio/mpeg' });
}

async function bounceWav(range, format = 'wav') {
  const file = await scCapture(() => scExec('file.bounce_mix', { path: `${range.name}.${format}`, format, bit_depth: format === 'wav' ? 16 : 24, start: range.start, end: range.end }));
  return file.blob;
}

const EXPORTS = {
  async mp3() {
    const range = await projectRange();
    setStatus('Mixing…');
    const wav = await bounceWav(range);
    setStatus('Making the MP3…');
    await new Promise((r) => setTimeout(r, 30));
    const mp3 = wavToMp3(await wav.arrayBuffer());
    downloadBlob(mp3, `${range.name}.mp3`);
    return `${range.name}.mp3 (${(mp3.size / 1048576).toFixed(1)} MB)`;
  },
  async wav() {
    const range = await projectRange();
    await scExec('file.bounce_mix', { path: `${range.name}.wav`, format: 'wav', bit_depth: 16, start: range.start, end: range.end });
    return `${range.name}.wav`;
  },
  async flac() {
    const range = await projectRange();
    await scExec('file.bounce_mix', { path: `${range.name}.flac`, format: 'flac', bit_depth: 24, start: range.start, end: range.end });
    return `${range.name}.flac`;
  },
  async stems() {
    const range = await projectRange();
    const r = await scExec('file.bounce_stems', { dir: 'stems', format: 'wav', start: range.start, end: range.end });
    return `${(r.files || []).length} WAV files (your browser may ask to allow several downloads)`;
  },
  async midi() {
    const range = await projectRange();
    await scExec('file.export_midi', { path: `${range.name}.mid` });
    return `${range.name}.mid`;
  },
  async score() {
    const range = await projectRange();
    await scExec('file.print_score', { path: `${range.name} score.svg` });
    return `${range.name} score.svg (open it in the browser and print)`;
  },
  async musicxml() {
    const range = await projectRange();
    await scExec('file.export_sibelius', { path: `${range.name}.musicxml` });
    return `${range.name}.musicxml`;
  },
};

async function runExport(kind) {
  if (!SC.ready || document.body.classList.contains('exporting')) return;
  document.body.classList.add('exporting');
  document.getElementById('export-more').open = false;
  const t0 = performance.now();
  try {
    await scExec('transport.stop', {}).catch(() => {});
    const what = await EXPORTS[kind]();
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    setStatus(`Ready: ${what}`);
    toast(`Exported ${what} in ${secs} s. It is in your Downloads.`);
    window.lastExport = { kind, what, ms: performance.now() - t0 };
  } catch (e) {
    const msg = String(e && e.message || e);
    setStatus('');
    toast(/MIDI|notes|tracks/i.test(msg) && kind !== 'mp3' ? `Nothing to export: ${msg}` : `Export failed: ${msg}`, { warn: true, ms: 12000 });
    window.lastExport = { kind, error: msg };
  } finally {
    document.body.classList.remove('exporting');
  }
}

/* Save project: SoundCraft's own Save Session (a .scraftz download). Asks for a name the first time. */
let projectNamed = false;
function askName(current) {
  return new Promise((resolve) => {
    const dlg = document.getElementById('name-dialog');
    const input = document.getElementById('name-input');
    const preview = document.getElementById('name-preview');
    const form = document.getElementById('name-form');
    input.value = current && current !== 'Untitled' ? current : '';
    const update = () => { preview.textContent = `${safeName(input.value)}.scraftz`; };
    update();
    input.oninput = update;
    dlg.hidden = false;
    input.focus();
    form.onsubmit = (e) => { e.preventDefault(); dlg.hidden = true; resolve(safeName(input.value)); };
    document.getElementById('name-cancel').onclick = () => { dlg.hidden = true; resolve(null); };
  });
}

async function saveProject() {
  if (!SC.ready) return;
  const d = await scDoc('summary');
  let name = d.name;
  if (!projectNamed || !name || name === 'Untitled') {
    name = await askName(name);
    if (!name) return;
    projectNamed = true;
    await scExec('setup.session', { name }).catch(() => {});
  }
  try {
    await scExec('session.save', { path: `${name}.scs`, replace: true });
    toast(`Saved ${name}.scraftz to your Downloads.`);
    document.dispatchEvent(new Event('soundcraft-saved'));
  } catch (e) {
    toast(`Save failed: ${e.message}`, { warn: true, ms: 12000 });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => runExport(b.dataset.export)));
  document.getElementById('save-project').addEventListener('click', saveProject);
  document.getElementById('add-sound').addEventListener('click', () => { if (SC.ready) scShortcut('i', { ctrl: true, shift: true }); });
});
