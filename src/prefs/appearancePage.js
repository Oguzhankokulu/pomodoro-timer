import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {createColorRow, createSwitchRow} from './rows.js';

/**
 * Builds the page for the panel button, the colors and the animations.
 *
 * @param {Gio.Settings} settings
 */
export function createAppearancePage(settings) {
    const page = new Adw.PreferencesPage({
        title: 'Appearance',
        icon_name: 'applications-graphics-symbolic',
    });

    const panelGroup = new Adw.PreferencesGroup({
        title: 'Panel Button',
        description: 'Configure panel button appearance',
    });
    page.add(panelGroup);

    panelGroup.add(
        createSwitchRow(
            settings,
            'show-timer-always',
            'Always Show Timer',
            'Show timer even when not running'
        )
    );

    panelGroup.add(createSwitchRow(
        settings, 'compact-menu', 'Compact Menu',
        'Show the timer and primary controls in the panel menu'
    ));

    const themeGroup = new Adw.PreferencesGroup({
        title: 'Theme',
        description: 'Configure extension colors',
    });
    page.add(themeGroup);

    const systemThemeRow = createSwitchRow(
        settings,
        'use-system-theme',
        'Use System Theme',
        'Blend with GNOME theme colors instead of red'
    );
    themeGroup.add(systemThemeRow);

    const customColorsRow = new Adw.ExpanderRow({
        title: 'Custom Colors',
        subtitle: 'Pick your own ring and button colors',
        show_enable_switch: true,
    });
    settings.bind(
        'custom-colors-enabled',
        customColorsRow,
        'enable-expansion',
        Gio.SettingsBindFlags.DEFAULT
    );
    themeGroup.add(customColorsRow);

    const colors = [
        ['custom-ring-color', 'Ring'],
        ['custom-button-background', 'Main Button'],
        ['custom-button-text', 'Main Button Text'],
    ].map(([key, title]) => {
        const {row, button} = createColorRow(settings, key, title);
        customColorsRow.add_row(row);
        return {key, button};
    });

    const resetColorsRow = new Adw.ActionRow({title: 'Reset Colors'});
    const resetColorsBtn = new Gtk.Button({
        label: 'Reset',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    resetColorsBtn.connect('clicked', () => {
        for (const {key, button} of colors) {
            const rgba = new Gdk.RGBA();
            rgba.parse(/** @type {string} */ (settings.get_default_value(key).unpack()));
            button.rgba = rgba;
            settings.reset(key);
        }
    });
    resetColorsRow.add_suffix(resetColorsBtn);
    customColorsRow.add_row(resetColorsRow);

    systemThemeRow.connect('notify::active', () => {
        if (systemThemeRow.active)
            customColorsRow.enable_expansion = false;
    });
    customColorsRow.connect('notify::enable-expansion', () => {
        if (customColorsRow.enable_expansion)
            systemThemeRow.active = false;
    });

    const animationsGroup = new Adw.PreferencesGroup({
        title: 'Animations',
        description: 'Needs animations turned on in your system settings',
    });
    page.add(animationsGroup);

    animationsGroup.add(
        createSwitchRow(
            settings,
            'magnetic-buttons',
            'Magnetic Buttons',
            'Buttons lean toward the pointer and bump into each other'
        )
    );

    animationsGroup.add(
        createSwitchRow(
            settings,
            'icon-number-animations',
            'Icon and Number Animations',
            'The tomato flips, the ring glides, numbers hop and arrows spin'
        )
    );

    return page;
}
