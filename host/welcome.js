/* Welcome screen, templates and the "Duck music under voice" helper. Templates are built with
 * SoundCraft's own commands (the same ones its menus run), so everything stays editable. */
'use strict';

const RATE = 48000;
const secs = (s) => Math.round(s * RATE);
const TICKS_PER_BEAT = 960;

/** A simple starter beat: kick on 1 and 3, snare on 2 and 4, closed hats on every eighth. */
async function addBeat(clip, bars, { hats = true } = {}) {
  for (let bar = 0; bar < bars; bar++) {
    for (let beat = 0; beat < 4; beat++) {
      const at = (bar * 4 + beat) * TICKS_PER_BEAT;
      await scExec('midi.note_add', { clip, pitch: beat % 2 ? 38 : 36, start_ticks: at, length_ticks: 240, velocity: beat % 2 ? 100 : 112 });
      if (hats) for (const half of [0, 480]) await scExec('midi.note_add', { clip, pitch: 42, start_ticks: at + half, length_ticks: 120, velocity: half ? 70 : 90 });
    }
  }
}

async function clipOn(trackName, startS, lengthS) {
  const r = await scExec('midi.new_clip', { track: trackName, start: secs(startS), length: secs(lengthS) });
  return r.clip;
}

async function freshSession(name, bpm) {
  await scExec('transport.stop', {}).catch(() => {});
  await scExec('session.new', { name, template: 'blank' });
  await scExec('event.tempo', { bpm });
  projectNamed = false;
}

async function markers(list) {
  for (const [name, at] of list) await scExec('markers.add', { name, at: secs(at) }).catch(() => {});
}

async function tidyView(lengthS) {
  const d = await scDoc('full');
  await scExec('track.height', { tracks: d.tracks.map((t) => t.id), height: 'small' }).catch(() => {});
  await scExec('view.zoom_fit', { width_px: Math.max(600, (SC.frame.clientWidth || 1200) - 420) }).catch(() => {});
  await scExec('edit.select_none', {}).catch(() => {});
  await scExec('transport.rtz', {}).catch(() => {});
  // Show the first MIDI clip in the MIDI editor, ready for the Pencil.
  const first = d.tracks.find((t) => t.kind && /instrument|midi/i.test(String(t.kind)) && (t.clips || []).length);
  if (first) await scExec('edit.select', { clips: [first.clips[0].id], tracks: [first.id] }).catch(() => {});
  void lengthS;
}

/** Show "Duck music under voice" only when there are Voice and Music tracks. */
async function updateDuckButton() {
  try {
    const d = await scDoc('summary');
    const names = (d.tracks || []).map((t) => t.name);
    document.getElementById('duck-music').hidden = !(names.some((n) => /voice|speech|narrat/i.test(n)) && names.some((n) => /music|bed/i.test(n)));
  } catch (e) { /* editor busy */ }
}

const TEMPLATES = [
  {
    id: 'jingle', title: 'Jingle', detail: '20 seconds at 120 bpm · Melody, Drums and Bass tracks with a starter beat',
    async build() {
      await freshSession('My jingle', 120);
      await scExec('track.new', { rows: [
        { kind: 'instrument', format: 'stereo', name: 'Melody', instrument: 'subtractive_synth' },
        { kind: 'instrument', format: 'stereo', name: 'Drums', instrument: 'drum_synth' },
        { kind: 'instrument', format: 'stereo', name: 'Bass', instrument: 'subtractive_synth' },
      ] });
      await clipOn('Melody', 0, 20);
      const drums = await clipOn('Drums', 0, 20);
      await clipOn('Bass', 0, 20);
      await addBeat(drums, 2);
      await scExec('mix.volume', { tracks: ['Bass'], db: -3 });
      await scExec('mix.insert', { track: 'Melody', slot: 0, plugin: 'room_reverb' }).catch(() => {});
      await markers([['Intro', 0], ['Main tune', 4], ['Ending', 16]]);
      await tidyView(20);
      return 'Jingle ready: draw your tune in the Melody clip with the Pencil (MIDI Editor below). The Drums clip has two bars of beat to copy or change.';
    },
  },
  {
    id: 'backing', title: 'Backing track / music bed', detail: '60 seconds at 100 bpm · Chords, Bass, Drums and a track for your own sounds',
    async build() {
      await freshSession('My backing track', 100);
      await scExec('track.new', { rows: [
        { kind: 'instrument', format: 'stereo', name: 'Chords', instrument: 'subtractive_synth' },
        { kind: 'instrument', format: 'stereo', name: 'Bass', instrument: 'subtractive_synth' },
        { kind: 'instrument', format: 'stereo', name: 'Drums', instrument: 'drum_synth' },
        { kind: 'audio', format: 'stereo', name: 'Sounds' },
      ] });
      await clipOn('Chords', 0, 60);
      await clipOn('Bass', 0, 60);
      const drums = await clipOn('Drums', 0, 60);
      await addBeat(drums, 2);
      await scExec('mix.volume', { tracks: ['Chords'], db: -4 });
      await scExec('mix.insert', { track: 'Chords', slot: 0, plugin: 'plate_reverb' }).catch(() => {});
      await scExec('mix.insert', { track: 'Chords', slot: 1, plugin: 'chorus' }).catch(() => {});
      await markers([['Intro', 0], ['Verse', 9.6], ['Chorus', 28.8], ['Verse 2', 38.4], ['Outro', 52.8]]);
      await tidyView(60);
      return 'Backing track ready: one bar at 100 bpm is 2.4 seconds. Draw chords and a bass line; add your own sounds to the Sounds track with Add a sound.';
    },
  },
  {
    id: 'advert', title: 'Podcast or radio advert', detail: '30 seconds · Voice, Music and Sound effects tracks; voice EQ and compressor ready',
    async build() {
      await freshSession('My advert', 120);
      await scExec('track.new', { rows: [
        { kind: 'audio', format: 'mono', name: 'Voice' },
        { kind: 'audio', format: 'stereo', name: 'Music' },
        { kind: 'audio', format: 'stereo', name: 'Sound effects' },
      ] });
      await scExec('mix.insert', { track: 'Voice', slot: 0, plugin: 'eq_7band', params: { hpf_on: 1, hpf_freq: 90 } }).catch(() => {});
      await scExec('mix.insert', { track: 'Voice', slot: 1, plugin: 'compressor', params: { threshold: -24, ratio: 3, makeup: 4 } }).catch(() => {});
      await scExec('mix.volume', { tracks: ['Music'], db: -6 });
      await markers([['Hook', 0], ['Message', 5], ['Call to action', 22], ['End', 30]]);
      await scExec('markers.add', { name: '30 s', at: secs(30) }).catch(() => {});
      await tidyView(30);
      return 'Advert ready: click Add a sound for your voice-over and music (each arrives on a new track: drag the clip into Voice or Music). Then Duck music under voice.';
    },
  },
  {
    id: 'video', title: 'Soundtrack to a video', detail: 'Pick a video: it plays beside the editor in time with your music. Music, Sound effects and Video sound tracks',
    needsVideo: true,
    async build(video) {
      await freshSession('My soundtrack', 120);
      await scExec('track.new', { rows: [
        { kind: 'instrument', format: 'stereo', name: 'Music', instrument: 'subtractive_synth' },
        { kind: 'instrument', format: 'stereo', name: 'Drums', instrument: 'drum_synth' },
        { kind: 'audio', format: 'stereo', name: 'Sound effects' },
      ] });
      const length = await openVideo(video);
      await clipOn('Music', 0, Math.max(4, length || 20));
      await clipOn('Drums', 0, Math.max(4, length || 20));
      if (length) await scExec('markers.add', { name: 'Video ends', at: secs(length) }).catch(() => {});
      await importVideoSound(video);
      await tidyView(length || 20);
      return 'Soundtrack ready: press Space and the video plays in time. Its own sound is on the "Video sound" track.';
    },
  },
];

async function buildTemplate(t, video) {
  const status = document.getElementById('welcome-loading');
  closeVideo();
  try {
    const message = await t.build(video);
    await simpleLayout();
    hideWelcome();
    toast(message, { ms: 14000 });
    document.dispatchEvent(new Event('soundcraft-project'));
  } catch (e) {
    status.hidden = false;
    status.textContent = `Could not make the template: ${e.message}`;
  }
}

/* Duck music under voice: volume automation on Music, down 15 dB wherever a Voice clip plays. */
async function duckMusic() {
  if (!SC.ready) return;
  const d = await scDoc('full');
  const find = (re) => (d.tracks || []).find((t) => re.test(t.name));
  const voice = find(/voice|vo\b|speech|narrat/i);
  const music = find(/music|bed/i);
  if (!voice || !music) { toast('Name one track "Voice" and one "Music" first (double-click a track name to rename it).', { warn: true }); return; }
  const clips = (voice.clips || []).filter((c) => !c.muted).sort((a, b) => a.start - b.start);
  if (!clips.length) { toast('Put your voice-over on the Voice track first.', { warn: true }); return; }
  const ramp = secs(0.3), down = -15;
  const level = music.volume_db || 0;
  // Merge voice clips that are close together into one ducked region.
  const regions = [];
  for (const c of clips) {
    const last = regions[regions.length - 1];
    if (last && c.start - last.end < secs(1)) last.end = Math.max(last.end, c.end); else regions.push({ start: c.start, end: c.end });
  }
  await scExec('automation.clear', { track: music.name, param: 'volume' }).catch(() => {});
  await scExec('automation.set_point', { track: music.name, param: 'volume', at: 0, value: level });
  for (const r of regions) {
    await scExec('automation.set_point', { track: music.name, param: 'volume', at: Math.max(0, r.start - ramp), value: level });
    await scExec('automation.set_point', { track: music.name, param: 'volume', at: r.start, value: level + down });
    await scExec('automation.set_point', { track: music.name, param: 'volume', at: r.end, value: level + down });
    await scExec('automation.set_point', { track: music.name, param: 'volume', at: r.end + ramp, value: level });
  }
  await scExec('track.view', { tracks: [music.name], view: 'volume' }).catch(() => {});
  toast(`Music turned down ${-down} dB under ${regions.length} part(s) of the voice. You can drag the points on the Music track's volume line.`);
}

function showPane(id) {
  for (const p of ['welcome-main', 'welcome-templates', 'welcome-tour']) document.getElementById(p).hidden = p !== id;
}
function showWelcome() {
  document.getElementById('welcome').hidden = false;
  if (SC.ready) showPane('welcome-main');
  refreshResume();
}
function hideWelcome() { document.getElementById('welcome').hidden = true; }
let projectStarted = false;
async function refreshResume() {
  const copy = await recoveryInfo().catch(() => null);
  const b = document.getElementById('w-resume');
  b.hidden = !copy;
  if (copy) b.textContent = `Carry on with my last project (${copy.name}, ${new Date(copy.time).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })})`;
}

window.addEventListener('DOMContentLoaded', () => {
  const list = document.getElementById('template-list');
  const videoInput = document.getElementById('w-video-file');
  let pendingVideoTemplate = null;
  for (const t of TEMPLATES) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'big template';
    b.innerHTML = `<strong></strong><span></span>`;
    b.querySelector('strong').textContent = t.title;
    b.querySelector('span').textContent = t.detail;
    b.addEventListener('click', () => {
      if (t.needsVideo) { pendingVideoTemplate = t; videoInput.value = ''; videoInput.click(); return; }
      buildTemplate(t);
    });
    list.append(b);
  }
  videoInput.addEventListener('change', () => { if (videoInput.files[0] && pendingVideoTemplate) buildTemplate(pendingVideoTemplate, videoInput.files[0]); });

  document.getElementById('w-new').onclick = () => { document.getElementById('w-replace-warning').hidden = !projectStarted; showPane('welcome-templates'); };
  document.getElementById('w-back').onclick = () => showPane('welcome-main');
  document.getElementById('w-tour').onclick = () => showPane('welcome-tour');
  document.getElementById('w-tour-back').onclick = () => showPane('welcome-main');
  document.getElementById('w-close').onclick = hideWelcome;
  document.getElementById('open-welcome').onclick = showWelcome;
  document.getElementById('w-open').onclick = () => { hideWelcome(); closeVideo(); scShortcut('o', { ctrl: true }); };
  document.getElementById('w-resume').onclick = async () => { hideWelcome(); closeVideo(); await restoreRecovery(); };
  document.getElementById('duck-music').onclick = duckMusic;
  document.addEventListener('soundcraft-project', () => { projectStarted = true; setTimeout(updateDuckButton, 2500); });
  setInterval(updateDuckButton, 15000);
  showWelcome();
  document.addEventListener('soundcraft-ready', () => {
    document.getElementById('welcome-loading').hidden = true;
    showPane('welcome-main');
  });
  // Save reminder every 10 minutes once a project is open.
  setInterval(() => { if (projectStarted && SC.ready) toast('Reminder: click Save project to keep a copy in your work folder.', { ms: 10000 }); }, 10 * 60 * 1000);
});
