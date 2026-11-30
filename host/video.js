/* Soundtrack to a video. SoundCraft's own video track needs a file path, which the browser
 * version can't give it, so this page shows the video in a small window that follows
 * SoundCraft's playhead (it reads the transport about ten times a second), and imports the
 * video's own sound through SoundCraft's Import Audio (which reads MP4/MOV/WebM sound). */
'use strict';

let videoUrl = null;
let videoTimer = null;

function closeVideo() {
  const panel = document.getElementById('video-panel');
  const player = document.getElementById('video-player');
  clearInterval(videoTimer); videoTimer = null;
  player.pause(); player.removeAttribute('src'); player.load();
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = null;
  panel.hidden = true;
}

/** Show the video and start following the playhead. Resolves with its length in seconds. */
function openVideo(file) {
  closeVideo();
  const panel = document.getElementById('video-panel');
  const player = document.getElementById('video-player');
  videoUrl = URL.createObjectURL(file);
  player.src = videoUrl;
  panel.hidden = false;
  return new Promise((resolve) => {
    const done = () => { startFollowing(); resolve(Number.isFinite(player.duration) ? player.duration : 0); };
    player.onloadedmetadata = done;
    player.onerror = () => { toast('This browser cannot play that video. Try an MP4 (H.264) file.', { warn: true, ms: 12000 }); resolve(0); };
  });
}

function startFollowing() {
  const player = document.getElementById('video-player');
  let busy = false;
  videoTimer = setInterval(async () => {
    if (busy || !SC.ready) return;
    busy = true;
    try {
      const s = await scExec('transport.status', {});
      const t = (s.position || 0) / RATE;
      if (s.playing) {
        if (Math.abs(player.currentTime - t) > 0.2) player.currentTime = Math.min(t, player.duration || t);
        if (player.paused && t < (player.duration || Infinity)) player.play().catch(() => {});
      } else {
        if (!player.paused) player.pause();
        if (Math.abs(player.currentTime - t) > 0.04) player.currentTime = Math.min(t, player.duration || t);
      }
    } catch (e) { /* editor busy */ } finally { busy = false; }
  }, 100);
}

/** Put the video's own sound on a track called "Video sound" (muted-down, not deleted). */
async function importVideoSound(file) {
  const before = new Set(((await scDoc('summary')).tracks || []).map((t) => t.id));
  scGiveFile(file, { key: 'i', ctrl: true, shift: true });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const d = await scDoc('summary');
    const added = (d.tracks || []).find((t) => !before.has(t.id) && (t.clips || []).length);
    if (added) {
      await scExec('track.rename', { track: added.id, name: 'Video sound' }).catch(() => {});
      await scExec('mix.volume', { tracks: ['Video sound'], db: -10 }).catch(() => {});
      return true;
    }
  }
  toast('The video has no sound SoundCraft can read, so there is no Video sound track. The video still plays in time.', { ms: 12000 });
  return false;
}

window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('video-close').addEventListener('click', closeVideo);
});
