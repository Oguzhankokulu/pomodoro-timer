// Rows shared by the preferences pages
import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {DurationLimits} from '../constants.js';

/**
 * Runs the callback when a setting changes, until the window closes.
 *
 * @param {Adw.PreferencesWindow} window
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {() => void} callback
 */
export function onSettingChanged(window, settings, key, callback) {
    const id = settings.connect(`changed::${key}`, callback);
    window.connect('close-request', () => {
        settings.disconnect(id);
        return false;
    });
}

/**
 * Lets the user choose a file and passes its path to onPicked.
 *
 * @param {Adw.PreferencesWindow} window
 * @param {string} title
 * @param {string} filterName
 * @param {string[]} mimeTypes
 * @param {(path: string) => void} onPicked
 */
export function pickFile(window, title, filterName, mimeTypes, onPicked) {
    const filter = new Gtk.FileFilter();
    filter.set_name(filterName);
    for (const mimeType of mimeTypes)
        filter.add_mime_type(mimeType);
    const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
    filters.append(filter);

    const dialog = new Gtk.FileDialog({title, filters});
    dialog.open(window, null, (_dialog, result) => {
        try {
            onPicked(dialog.open_finish(result).get_path());
        } catch {
            // User cancelled the dialog
        }
    });
}

/**
 * Creates a switch for a boolean setting.
 *
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 * @param {string} subtitle
 */
export function createSwitchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({
        title,
        subtitle,
    });
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

/**
 * Creates a row that opens a web page.
 *
 * @param {Adw.PreferencesWindow} window
 * @param {string} title
 * @param {string} uri
 * @param {string} [subtitle]
 */
export function createLinkRow(window, title, uri, subtitle = '') {
    const row = new Adw.ActionRow({title, subtitle, activatable: true});
    row.add_suffix(new Gtk.Image({
        icon_name: 'adw-external-link-symbolic',
        valign: Gtk.Align.CENTER,
    }));
    row.connect('activated', () => {
        new Gtk.UriLauncher({uri}).launch(window, null, null);
    });
    return row;
}

/**
 * Creates a color button for a setting that stores the color as text.
 *
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 */
export function createColorRow(settings, key, title) {
    const row = new Adw.ActionRow({title});
    const rgba = new Gdk.RGBA();
    rgba.parse(settings.get_string(key));

    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({with_alpha: false}),
        rgba,
        valign: Gtk.Align.CENTER,
    });
    button.connect('notify::rgba', () => {
        settings.set_string(key, button.rgba.to_string());
    });

    row.add_suffix(button);
    return {row, button};
}

/**
 * Creates a slider in percent for a volume stored from 0 to 1.
 *
 * @param {Adw.PreferencesWindow} window
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 * @param {string} subtitle
 */
export function createVolumeRow(window, settings, key, title, subtitle) {
    const percent = () => Math.round(settings.get_double(key) * 100);
    const adjustment = new Gtk.Adjustment({
        lower: 0,
        upper: 100,
        step_increment: 5,
        page_increment: 10,
        value: percent(),
    });
    adjustment.connect('value-changed', () => {
        settings.set_double(key, adjustment.value / 100);
    });
    onSettingChanged(window, settings, key, () => {
        adjustment.value = percent();
    });
    return new Adw.SpinRow({title, subtitle, adjustment, digits: 0});
}

/**
 * Creates minute and second fields for a setting stored in seconds.
 *
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 * @param {Adw.PreferencesWindow} window
 */
export function createDurationRow(settings, key, title, window) {
    const row = new Adw.ActionRow({
        title,
        subtitle: 'Minutes : seconds',
    });
    const minutes = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({
            lower: 0,
            upper: 90,
            step_increment: 1,
        }),
        numeric: true,
        width_chars: 2,
        valign: Gtk.Align.CENTER,
        tooltip_text: `${title} minutes`,
    });
    const seconds = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({
            lower: 0,
            upper: 59,
            step_increment: 1,
        }),
        numeric: true,
        width_chars: 2,
        valign: Gtk.Align.CENTER,
        tooltip_text: `${title} seconds`,
    });
    let syncing = false;
    let updatingSettings = false;
    const syncFromSettings = () => {
        syncing = true;
        const value = settings.get_int(key);
        minutes.value = Math.floor(value / 60);
        seconds.value = value % 60;
        syncing = false;
    };
    syncFromSettings();
    const updateSettings = () => {
        if (syncing)
            return;
        const value = minutes.get_value_as_int() * 60 + seconds.get_value_as_int();
        const boundedValue = Math.max(DurationLimits.MIN,
            Math.min(DurationLimits.MAX, value));
        updatingSettings = true;
        settings.set_int(key, boundedValue);
        updatingSettings = false;
        if (boundedValue !== value)
            syncFromSettings();
    };
    minutes.connect('value-changed', updateSettings);
    seconds.connect('value-changed', updateSettings);
    onSettingChanged(window, settings, key, () => {
        if (!updatingSettings)
            syncFromSettings();
    });

    row.add_suffix(minutes);
    row.add_suffix(new Gtk.Label({label: ':'}));
    row.add_suffix(seconds);
    row.add_suffix(createResetButton(settings, key));
    return row;
}

/**
 * Creates the field for the number of work sessions before a long break.
 *
 * @param {Gio.Settings} settings
 * @param {Adw.PreferencesWindow} window
 */
export function createIntervalCountRow(settings, window) {
    const key = 'intervals-per-set';
    const row = new Adw.SpinRow({
        title: 'Intervals per set',
        subtitle: 'Work sessions before a long break',
        adjustment: new Gtk.Adjustment({
            lower: 1,
            upper: 10,
            step_increment: 1,
            value: settings.get_int(key),
        }),
    });
    row.connect('notify::value', () => settings.set_int(key, row.value));
    onSettingChanged(window, settings, key, () => {
        row.value = settings.get_int(key);
    });
    row.add_suffix(createResetButton(settings, key));
    return row;
}

function createResetButton(settings, key) {
    const button = new Gtk.Button({
        icon_name: 'edit-clear-symbolic',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
        tooltip_text: 'Reset to default',
    });
    button.connect('clicked', () => settings.reset(key));
    return button;
}

/**
 * Creates a row that picks a custom sound or goes back to the default one.
 *
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 * @param {Adw.PreferencesWindow} window
 */
export function createSoundPickerRow(settings, key, title, window) {
    const currentPath = settings.get_string(key);
    const row = new Adw.ActionRow({
        title,
        use_markup: false,
    });
    row.subtitle = currentPath ? currentPath.split('/').pop() : 'Default';

    const browseBtn = new Gtk.Button({
        label: 'Browse',
        valign: Gtk.Align.CENTER,
    });
    browseBtn.connect('clicked', () => {
        pickFile(window, `Select ${title}`, 'Audio Files', [
            'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/flac',
        ], path => {
            settings.set_string(key, path);
            row.subtitle = path.split('/').pop();
        });
    });
    row.add_suffix(browseBtn);

    const resetBtn = new Gtk.Button({
        icon_name: 'edit-clear-symbolic',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
        tooltip_text: 'Reset to default',
    });
    resetBtn.connect('clicked', () => {
        settings.set_string(key, '');
        row.subtitle = 'Default';
    });
    row.add_suffix(resetBtn);

    return row;
}

/**
 * Creates a row that records a new keyboard shortcut.
 *
 * @param {Gio.Settings} settings
 * @param {string} key
 * @param {string} title
 */
export function createKeybindingRow(settings, key, title) {
    const row = new Adw.ActionRow({title});

    const current = settings.get_strv(key);
    const shortcutLabel = new Gtk.ShortcutLabel({
        accelerator: current.length > 0 ? current[0] : '',
        disabled_text: 'New shortcut…',
        valign: Gtk.Align.CENTER,
    });

    const btn = new Gtk.Button({
        child: shortcutLabel,
        has_frame: false,
        valign: Gtk.Align.CENTER,
    });
    row.add_suffix(btn);
    row.activatable_widget = btn;

    btn.connect('clicked', () => {
        const editor = new Gtk.Window({
            title: `Set ${title}`,
            modal: true,
            hide_on_close: true,
            transient_for: /** @type {Gtk.Window} */ (btn.get_root()),
            width_request: 480,
            height_request: 260,
            child: new Gtk.Label({
                label: 'Press a key combination\n\nBackspace to clear · Escape to cancel',
                valign: Gtk.Align.CENTER,
                halign: Gtk.Align.CENTER,
            }),
        });

        const ctl = new Gtk.EventControllerKey();
        editor.add_controller(ctl);

        ctl.connect('key-pressed', (_widget, keyval, keycode, state) => {
            let mask = state & Gtk.accelerator_get_default_mod_mask();
            mask &= ~Gdk.ModifierType.LOCK_MASK;

            if (!mask && keyval === Gdk.KEY_Escape) {
                editor.close();
                return Gdk.EVENT_STOP;
            }

            if (keyval === Gdk.KEY_BackSpace) {
                settings.set_strv(key, []);
                shortcutLabel.accelerator = '';
                editor.close();
                return Gdk.EVENT_STOP;
            }

            if (
                !isValidBinding(mask, keycode, keyval) ||
                !Gtk.accelerator_valid(keyval, mask)
            )
                return Gdk.EVENT_STOP;

            const accel = Gtk.accelerator_name_with_keycode(
                null, keyval, keycode, mask
            );
            settings.set_strv(key, [accel]);
            shortcutLabel.accelerator = accel;
            editor.close();
            return Gdk.EVENT_STOP;
        });

        editor.present();
    });

    return row;
}

function isValidBinding(mask, keycode, keyval) {
    if (mask === 0)
        return false;
    if (
        mask === Gdk.ModifierType.SHIFT_MASK && keycode !== 0 &&
        ((keyval >= Gdk.KEY_a && keyval <= Gdk.KEY_z) ||
         (keyval >= Gdk.KEY_A && keyval <= Gdk.KEY_Z) ||
         (keyval >= Gdk.KEY_0 && keyval <= Gdk.KEY_9) ||
         keyval === Gdk.KEY_space ||
         isKeyvalForbidden(keyval))
    )
        return false;
    return true;
}

function isKeyvalForbidden(keyval) {
    return [
        Gdk.KEY_Home, Gdk.KEY_Left, Gdk.KEY_Up, Gdk.KEY_Right,
        Gdk.KEY_Down, Gdk.KEY_Page_Up, Gdk.KEY_Page_Down, Gdk.KEY_End,
        Gdk.KEY_Tab, Gdk.KEY_KP_Enter, Gdk.KEY_Return,
        Gdk.KEY_Mode_switch,
    ].includes(keyval);
}
