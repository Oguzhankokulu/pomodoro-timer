import Gio from 'gi://Gio';

export class FocusModeManager {
    constructor(settings) {
        this._settings = settings;
        this._isActive = false;

        this._savedWallpaperUri = null;
        this._savedWallpaperUriDark = null;
        this._savedShowBanners = null;
        this._savedEventSounds = null;

        this._bgSettings = new Gio.Settings({
            schema: 'org.gnome.desktop.background',
        });
        this._notifSettings = new Gio.Settings({
            schema: 'org.gnome.desktop.notifications',
        });
        this._soundSettings = new Gio.Settings({
            schema: 'org.gnome.desktop.sound',
        });

        // The shell may have crashed during a work session
        this._recoverOrphanedState();
    }

    activate() {
        if (this._isActive)
            return;

        this._saveDesktopState();
        this._applyFocusMode();
        this._isActive = true;
    }

    deactivate() {
        if (!this._isActive)
            return;

        this._restoreDesktopState();
        this._isActive = false;
    }

    _saveDesktopState() {
        this._savedWallpaperUri = this._bgSettings.get_string('picture-uri');
        this._savedWallpaperUriDark = this._bgSettings.get_string('picture-uri-dark');
        this._savedShowBanners = this._notifSettings.get_boolean('show-banners');
        this._savedEventSounds = this._soundSettings.get_boolean('event-sounds');

        // Kept in the settings too, so that it survives a crash
        this._settings.set_string('focus-saved-wallpaper-uri', this._savedWallpaperUri);
        this._settings.set_string('focus-saved-wallpaper-uri-dark', this._savedWallpaperUriDark);
        this._settings.set_string('focus-saved-show-banners', String(this._savedShowBanners));
        this._settings.set_string('focus-saved-event-sounds', String(this._savedEventSounds));
    }

    _applyFocusMode() {
        if (this._settings.get_boolean('focus-wallpaper-enabled')) {
            const wallpaperUri = this._getWallpaperUri();
            if (wallpaperUri) {
                this._bgSettings.set_string('picture-uri', wallpaperUri);
                this._bgSettings.set_string('picture-uri-dark', wallpaperUri);
            }
        }

        if (this._settings.get_boolean('focus-dnd-enabled'))
            this._notifSettings.set_boolean('show-banners', false);

        if (this._settings.get_boolean('focus-mute-sounds'))
            this._soundSettings.set_boolean('event-sounds', false);
    }

    _restoreDesktopState() {
        if (this._savedWallpaperUri !== null) {
            this._bgSettings.set_string('picture-uri', this._savedWallpaperUri);
            this._bgSettings.set_string('picture-uri-dark', this._savedWallpaperUriDark);
        }
        if (this._savedShowBanners !== null)
            this._notifSettings.set_boolean('show-banners', this._savedShowBanners);
        if (this._savedEventSounds !== null)
            this._soundSettings.set_boolean('event-sounds', this._savedEventSounds);

        this._savedWallpaperUri = null;
        this._savedWallpaperUriDark = null;
        this._savedShowBanners = null;
        this._savedEventSounds = null;

        this._clearPersistedState();
    }

    _recoverOrphanedState() {
        const uri = this._settings.get_string('focus-saved-wallpaper-uri');
        if (!uri)
            return;

        this._savedWallpaperUri = uri;
        this._savedWallpaperUriDark = this._settings.get_string('focus-saved-wallpaper-uri-dark');

        const banners = this._settings.get_string('focus-saved-show-banners');
        this._savedShowBanners = banners === 'true';

        const sounds = this._settings.get_string('focus-saved-event-sounds');
        this._savedEventSounds = sounds === 'true';

        this._restoreDesktopState();
    }

    _clearPersistedState() {
        this._settings.set_string('focus-saved-wallpaper-uri', '');
        this._settings.set_string('focus-saved-wallpaper-uri-dark', '');
        this._settings.set_string('focus-saved-show-banners', '');
        this._settings.set_string('focus-saved-event-sounds', '');
    }

    _getWallpaperUri() {
        const path = this._settings.get_string('focus-custom-wallpaper');
        if (!path)
            return null;

        const file = Gio.File.new_for_path(path);
        return file.query_exists(null) ? file.get_uri() : null;
    }

    destroy() {
        this.deactivate();
        this._bgSettings = null;
        this._notifSettings = null;
        this._soundSettings = null;
    }
}
