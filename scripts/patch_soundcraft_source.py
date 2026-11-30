"""School patches for the SoundCraft browser build (wasm32 only; the desktop app is unchanged).

Usage:  python scripts/patch_soundcraft_source.py <soundcraft source checkout>

James's rule for student tools: show only options that work in the browser. SoundCraft's web build
shows the same menus as the desktop app, so this patch, for the browser build only:

1. Hides menu items that cannot work in a browser (they need a folder on the computer, a typed
   file path, recording/audio-input hardware, MIDI input devices, video, or a desktop window), plus
   the catalogue items SoundCraft marks as "not available yet" or that have no command behind them
   (they are always greyed out). Submenus left empty disappear too.
2. Refuses those commands if a keyboard shortcut or the page asks for them:
   "That isn't available in the browser version."
3. Hides the Record button in the transport, and the record-enable and input-monitor buttons on
   tracks (the browser version cannot record; README: no recording, no MIDI input on the web).

Every replacement checks that the code it changes is still there, so a future SoundCraft version
that moves it stops the build instead of building something unpatched.
"""
from pathlib import Path
import sys

if len(sys.argv) != 2:
    raise SystemExit(__doc__)
root = Path(sys.argv[1])
ui = root / 'crates/ui-egui/src'


def patch(relative, old, new, count=1):
    path = ui / relative
    text = path.read_text(encoding='utf-8')
    found = text.count(old)
    if found != count:
        raise SystemExit(f'{relative}: expected {count} copy/copies of the code to patch, found {found}:\n{old}')
    path.write_text(text.replace(old, new), encoding='utf-8', newline='\n')
    print(f'patched {relative}')


# Command ids hidden in the browser, with the reason (also listed in the report).
HIDDEN = {
    # Need a typed path on the computer (the browser only has pickers for sessions, audio and MIDI).
    'file.import_video': 'video import asks for a typed path; there is no file picker for it in the browser',
    'video.offset': 'video track (cannot import video in the browser)',
    'window.video': 'video window (cannot import video in the browser)',
    'window.video_universe': 'video window (cannot import video in the browser)',
    'setup.video_sync_offset': 'video sync (cannot import video in the browser)',
    'file.import_clip_groups': 'asks for a typed path',
    'file.export_clip_groups': 'clip-group files cannot be imported again in the browser',
    'file.import_aaf': 'asks for a typed path and a media folder',
    'file.preview_aaf': 'asks for a typed path and a media folder',
    'window.import_aaf': 'asks for a typed path and a media folder',
    'file.import_session_data': 'asks for a typed path',
    'session.save_template': 'templates live in a folder on the computer',
    'session.save_copy': 'tested: fails in the browser ("operation not supported on this platform")',
    'session.revert': 'tested: fails in the browser (re-reads the saved file from a path)',
    'file.send_to_sibelius': 'tested: freezes the editor in the browser (File > Export > MusicXML works)',
    'track.save_preset': 'track presets cannot be loaded again in the browser',
    'track.load_preset': 'asks for a typed path',
    'mix.sampler_load': 'asks for a typed path (drag a sound onto the Sampler instead)',
    'setup.disk_allocation': 'record folders on the computer',
    # Recording and inputs: the browser version cannot record audio or MIDI.
    'transport.record': 'the browser version cannot record',
    'mix.record_arm': 'the browser version cannot record',
    'mix.input_monitor': 'there is no audio input in the browser version',
    'options.loop_record': 'the browser version cannot record',
    'options.quickpunch': 'the browser version cannot record',
    'options.countoff': 'count-off only applies to recording',
    'options.midi_merge': 'MIDI recording option',
    'setup.click_countoff': 'count-off only applies to recording',
    'setup.midi_studio': 'no MIDI devices in the browser version',
    'setup.midi_beat_clock': 'no MIDI devices in the browser version',
    'setup.midi_input_filter': 'no MIDI input in the browser version',
    'setup.midi_input_devices': 'no MIDI input in the browser version',
    'setup.peripherals': 'control surfaces / sync hardware',
    'setup.external_timecode_offset': 'sync hardware',
    # Audio hardware: the browser picks the output; these settings apply only in the desktop app.
    'setup.hardware': 'audio device settings apply only in the desktop app',
    'setup.playback_engine': 'audio device settings apply only in the desktop app',
    'window.playback_engine': 'audio device settings apply only in the desktop app',
    'ui.audio_device': 'audio device settings apply only in the desktop app',
    'window.io_setup': 'hardware inputs and outputs',
    'setup.io': 'hardware inputs and outputs',
    # Desktop windows and app management.
    'app.quit': 'a browser tab is closed with the browser',
    'app.checkForUpdates': 'the page is updated by the school',
    'setup.transcription_settings': 'speech transcription is not part of the browser version',
}

hidden_rust = '\n'.join(f'    "{cmd}",' for cmd in sorted(HIDDEN))

# 1 + 2. Menus: prune hidden, placeholder and command-less leaves; refuse hidden commands.
patch('menus.rs', '''    for (path, _) in MENU_WINDOWS {
        insert_path(&mut roots, path);
    }
    roots
}
''', '''    for (path, _) in MENU_WINDOWS {
        insert_path(&mut roots, path);
    }
    #[cfg(target_arch = "wasm32")]
    {
        let extra = ui_aliases();
        school_prune(&mut roots, &extra);
    }
    roots
}

/// School patch: commands the browser version cannot run. Hidden from the menus and refused.
pub const SCHOOL_HIDDEN: &[&str] = &[
''' + hidden_rust + '''
];

/// School patch: the message for a hidden command.
pub const SCHOOL_REFUSED: &str = "That isn't available in the browser version.";

/// School patch: is this command hidden in the browser version?
pub fn school_hidden(id: &str) -> bool {
    cfg!(target_arch = "wasm32") && SCHOOL_HIDDEN.contains(&id)
}

/// School patch: drop hidden, placeholder and command-less leaves, then empty submenus.
#[cfg(target_arch = "wasm32")]
fn school_prune(nodes: &mut Vec<MenuNode>, extra: &[(&str, &str)]) {
    nodes.retain_mut(|n| {
        if n.children.is_empty() {
            if catalog::is_placeholder(&n.path) {
                return false;
            }
            return match command_for_path(&n.path, extra) {
                Some(id) => !school_hidden(&id),
                None => false,
            };
        }
        school_prune(&mut n.children, extra);
        !n.children.is_empty()
    });
}
''')

patch('menus.rs', '''pub fn invoke_menu(app: &mut SoundApp, id: &str, path: &str) {
''', '''pub fn invoke_menu(app: &mut SoundApp, id: &str, path: &str) {
    if school_hidden(id) {
        app.ui.status = SCHOOL_REFUSED.to_string();
        return;
    }
''')

patch('app/commands.rs', '''    pub fn run(&mut self, id: &str, params: Value) -> Result<Value, String> {
        let _language = crate::localization::enter(self.ui.language);
''', '''    pub fn run(&mut self, id: &str, params: Value) -> Result<Value, String> {
        let _language = crate::localization::enter(self.ui.language);
        if crate::menus::school_hidden(id) {
            self.ui.status = crate::menus::SCHOOL_REFUSED.to_string();
            return Err(crate::menus::SCHOOL_REFUSED.to_string());
        }
''')

# SoundCraft menu: Quit (and the updater, already off unless update services are allowed).
patch('menus.rs', '''                        ui.separator();
                        if ui.button(crate::localization::text("Quit")).clicked() {
                            let _ = crate::dialogs::run_or_ask(app, "app.quit", json!({}));
                        }
''', '''                        if !school_hidden("app.quit") {
                            ui.separator();
                            if ui.button(crate::localization::text("Quit")).clicked() {
                                let _ = crate::dialogs::run_or_ask(app, "app.quit", json!({}));
                            }
                        }
''')

# 3. Record button in the transport.
patch('toolbar.rs', '''                let (r, resp) = ui.allocate_exact_size(vec2(38.0, 28.0), Sense::click());
                key(ui.painter(), r, &resp, if recording { Color32::from_rgb(110, 30, 30) } else { key_fill(&resp) });''',
'''                if !crate::menus::school_hidden("transport.record") {
                let (r, resp) = ui.allocate_exact_size(vec2(38.0, 28.0), Sense::click());
                key(ui.painter(), r, &resp, if recording { Color32::from_rgb(110, 30, 30) } else { key_fill(&resp) });''')
patch('toolbar.rs', '''                if resp.clicked() {
                    let _ = app.run("transport.record", json!({}));
                }
            });''', '''                if resp.clicked() {
                    let _ = app.run("transport.record", json!({}));
                }
                }
            });''')

# Record-enable and input-monitor keys on track headers (Edit window) and channel strips (Mix window).
patch('edit_window/header.rs', '''            (HeaderKey::Rec, m.record_arm, false, "mix.record_arm", records),
            (HeaderKey::Input, m.input_monitor, false, "mix.input_monitor", records),''',
'''            (HeaderKey::Rec, m.record_arm, false, "mix.record_arm", records && !crate::menus::school_hidden("mix.record_arm")),
            (HeaderKey::Input, m.input_monitor, false, "mix.input_monitor", records && !crate::menus::school_hidden("mix.input_monitor")),''')
patch('mix_window.rs', '''    if track.kind.has_playlist() {
        let input_label = crate::localized_format!("Input monitoring for {}", track.name);''',
'''    if track.kind.has_playlist() && !crate::menus::school_hidden("mix.record_arm") {
        let input_label = crate::localized_format!("Input monitoring for {}", track.name);''')

print(f'{len(HIDDEN)} commands hidden in the browser build')
