import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {createLinkRow, createSwitchRow, pickFile} from './rows.js';

/**
 * Builds the page for what changes on the desktop during work sessions.
 *
 * @param {Adw.PreferencesWindow} window
 * @param {import('gi://Gio').default.Settings} settings
 */
export function createFocusPage(window, settings) {
    const page = new Adw.PreferencesPage({
        title: 'Focus',
        icon_name: 'pomodoro-focus-symbolic',
    });

    const wallpaperGroup = new Adw.PreferencesGroup({
        title: 'Wallpaper',
        description: 'Change wallpaper during work sessions',
    });

    wallpaperGroup.add(
        createSwitchRow(
            settings,
            'focus-wallpaper-enabled',
            'Change Wallpaper',
            'Switch to your chosen picture during work sessions'
        )
    );
    page.add(wallpaperGroup);

    const pictureRow = new Adw.ActionRow({
        title: 'Picture',
        use_markup: false,
    });
    pictureRow.subtitle = settings.get_string('focus-custom-wallpaper') || 'No picture selected';

    const browseBtn = new Gtk.Button({
        label: 'Browse',
        valign: Gtk.Align.CENTER,
    });
    browseBtn.connect('clicked', () => {
        pickFile(window, 'Select Focus Wallpaper', 'Images', [
            'image/png', 'image/jpeg', 'image/webp',
        ], path => {
            settings.set_string('focus-custom-wallpaper', path);
            pictureRow.subtitle = path;
        });
    });
    pictureRow.add_suffix(browseBtn);
    pictureRow.activatable_widget = browseBtn;
    wallpaperGroup.add(pictureRow);

    wallpaperGroup.add(
        createLinkRow(
            window,
            'Earlier Wallpapers',
            'https://github.com/Oguzhankokulu/pomodoro-timer/tree/main/wallpapers',
            'No longer built in, but you can download them from GitHub'
        )
    );

    const distractionGroup = new Adw.PreferencesGroup({
        title: 'Notifications',
        description: 'Control system notifications during work sessions',
    });
    page.add(distractionGroup);

    distractionGroup.add(
        createSwitchRow(
            settings,
            'focus-dnd-enabled',
            'Do Not Disturb',
            'Suppress notification banners'
        )
    );
    distractionGroup.add(
        createSwitchRow(
            settings,
            'focus-mute-sounds',
            'Mute Notification Sounds',
            'Silence system event sounds'
        )
    );
    distractionGroup.add(
        createSwitchRow(
            settings,
            'notify-enabled',
            'Pomodoro Notifications',
            'Show system notifications for session events'
        )
    );

    const automationGroup = new Adw.PreferencesGroup({
        title: 'Task Automation',
        description: 'Automatically manage task completion',
    });
    page.add(automationGroup);

    automationGroup.add(
        createSwitchRow(
            settings,
            'auto-complete-tasks',
            'Auto-complete Tasks',
            'Complete non-repeated tasks when estimated pomodoros are reached'
        )
    );

    return page;
}
