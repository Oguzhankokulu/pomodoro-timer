import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {createSwitchRow, pickFile} from './rows.js';

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {import('gi://Gio').default.Settings} settings
 */
export function createFocusPage(window, settings) {
    const page = new Adw.PreferencesPage({
        title: 'Focus',
        icon_name: 'pomodoro-focus-symbolic',
    });

    // Wallpaper Group
    const wallpaperGroup = new Adw.PreferencesGroup({
        title: 'Wallpaper',
        description: 'Change wallpaper during work sessions',
    });

    wallpaperGroup.add(
        createSwitchRow(
            settings,
            'focus-wallpaper-enabled',
            'Change Wallpaper',
            'Switch to a focus wallpaper during work sessions'
        )
    );
    page.add(wallpaperGroup);

    const wallpaperModel = new Gtk.StringList();
    wallpaperModel.append('Anime');
    wallpaperModel.append('Cloudscape');
    wallpaperModel.append('Dark Academia');
    wallpaperModel.append('Forest');
    wallpaperModel.append('Minecraft');
    wallpaperModel.append('Custom Image');

    const wallpaperOptionMap = ['anime', 'cloudscape', 'dark-academia', 'forest', 'minecraft', 'custom'];
    const wallpaperRow = new Adw.ComboRow({
        title: 'Wallpaper',
        subtitle: 'Select a focus wallpaper',
        model: wallpaperModel,
    });

    const currentOption = settings.get_string('focus-wallpaper-option');
    const currentIdx = wallpaperOptionMap.indexOf(currentOption);
    if (currentIdx >= 0)
        wallpaperRow.selected = currentIdx;

    wallpaperRow.connect('notify::selected', () => {
        const idx = wallpaperRow.selected;
        if (idx >= 0 && idx < wallpaperOptionMap.length)
            settings.set_string('focus-wallpaper-option', wallpaperOptionMap[idx]);
    });
    wallpaperGroup.add(wallpaperRow);

    // Custom wallpaper path row
    const customPathRow = new Adw.ActionRow({
        title: 'Custom Image',
        subtitle: settings.get_string('focus-custom-wallpaper') || 'No file selected',
    });

    const browseBtn = new Gtk.Button({
        label: 'Browse',
        valign: Gtk.Align.CENTER,
    });
    browseBtn.connect('clicked', () => {
        pickFile(window, 'Select Focus Wallpaper', 'Images', [
            'image/png', 'image/jpeg', 'image/webp',
        ], path => {
            settings.set_string('focus-custom-wallpaper', path);
            customPathRow.subtitle = path;
        });
    });
    customPathRow.add_suffix(browseBtn);
    customPathRow.activatable_widget = browseBtn;

    // Only show custom path row when "Custom Image" is selected
    customPathRow.visible = wallpaperOptionMap[wallpaperRow.selected] === 'custom';
    wallpaperRow.connect('notify::selected', () => {
        customPathRow.visible = wallpaperOptionMap[wallpaperRow.selected] === 'custom';
    });
    wallpaperGroup.add(customPathRow);

    // Distraction Control Group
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

    // Task Automation Group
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
