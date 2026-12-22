import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gst from 'gi://Gst?version=1.0';

const SOUND_FILES = {
    START: {file: 'start.ogg', customKey: 'custom-start-sound'},
    TICK: {file: 'tick.ogg', customKey: 'custom-tick-sound'},
    COMPLETE: {file: 'complete.ogg', customKey: 'custom-complete-sound'},
};

export class SoundManager {
    constructor(extensionPath, settings) {
        this._settings = settings;
        this._soundsDir = GLib.build_filenamev([extensionPath, 'assets', 'sounds']);
        this._tickTimeoutId = null;
        this._eventPlayer = null;
        this._tickPlayer = null;
        this._soundPlayer = null;
    }

    // Left until the first sound, because starting GStreamer during login has
    // crashed the shell
    _ensurePlayers() {
        if (this._eventPlayer || this._soundPlayer)
            return;

        try {
            Gst.init_check(null);
            this._eventPlayer = this._createPlayer('pomodoro-event');
            this._tickPlayer = this._createPlayer('pomodoro-tick');
        } catch (e) {
            console.warn(`Pomodoro: GStreamer unavailable: ${e.message}`);
        }

        if (!this._eventPlayer) {
            this._soundPlayer = global.display.get_sound_player();
            return;
        }

        this._applyVolume();
        this._settings.connectObject(
            'changed::event-sound-volume', () => this._applyVolume(),
            'changed::tick-sound-volume', () => this._applyVolume(),
            this
        );
    }

    _createPlayer(name) {
        const player = /** @type {any} */ (Gst.ElementFactory.make('playbin', name));
        if (!player)
            return null;

        const bus = player.get_bus();
        bus.add_signal_watch();
        bus.connectObject(
            'message::eos', () => player.set_state(Gst.State.NULL),
            'message::error', (_bus, msg) => {
                const [error] = msg.parse_error();
                console.error(`Pomodoro: GStreamer error (${name}): ${error.message}`);
                player.set_state(Gst.State.NULL);
            },
            this
        );
        return player;
    }

    _destroyPlayer(player) {
        player.set_state(Gst.State.NULL);
        const bus = player.get_bus();
        bus.disconnectObject(this);
        bus.remove_signal_watch();
    }

    _applyVolume() {
        this._eventPlayer.set_property('volume', this._settings.get_double('event-sound-volume'));
        this._tickPlayer.set_property('volume', this._settings.get_double('tick-sound-volume'));
    }

    _getFile(sound) {
        const customPath = this._settings.get_string(sound.customKey);
        if (customPath) {
            const file = Gio.File.new_for_path(customPath);
            if (file.query_exists(null))
                return file;
        }
        return Gio.File.new_for_path(GLib.build_filenamev([this._soundsDir, sound.file]));
    }

    _playSound(sound, playerField) {
        if (!this._settings.get_boolean('sound-enabled'))
            return;

        this._ensurePlayers();
        const file = this._getFile(sound);
        if (this._soundPlayer) {
            this._soundPlayer.play_from_file(file, sound.file, null);
            return;
        }

        const player = this[playerField];
        player.set_state(Gst.State.NULL);
        player.set_property('uri', file.get_uri());
        this._applyVolume();
        player.set_state(Gst.State.PLAYING);
    }

    playStartSound() {
        this._playSound(SOUND_FILES.START, '_eventPlayer');
    }

    playCompleteSound() {
        this._playSound(SOUND_FILES.COMPLETE, '_eventPlayer');
    }

    _playTickSound() {
        this._playSound(SOUND_FILES.TICK, '_tickPlayer');
    }

    startTickLoop() {
        this.stopTickLoop();
        if (!this._settings.get_boolean('tick-sound-enabled'))
            return;

        this._playTickSound();
        this._tickTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            this._playTickSound();
            return GLib.SOURCE_CONTINUE;
        });
    }

    stopTickLoop() {
        if (this._tickTimeoutId) {
            GLib.source_remove(this._tickTimeoutId);
            this._tickTimeoutId = null;
        }
    }

    destroy() {
        this.stopTickLoop();
        this._settings.disconnectObject(this);
        if (this._eventPlayer) {
            this._destroyPlayer(this._eventPlayer);
            this._destroyPlayer(this._tickPlayer);
        }
        this._eventPlayer = null;
        this._tickPlayer = null;
        this._soundPlayer = null;
    }
}
