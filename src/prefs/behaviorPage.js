import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {
    createDurationRow,
    createIntervalCountRow,
    createKeybindingRow,
    createSoundPickerRow,
    createSwitchRow,
    createVolumeRow,
    onSettingChanged,
} from './rows.js';

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {Gio.Settings} settings
 */
export function createBehaviorPage(window, settings) {
    const page = new Adw.PreferencesPage({
        title: 'Behavior',
        icon_name: 'preferences-other-symbolic',
    });

    const durationsGroup = new Adw.PreferencesGroup({
        title: 'Session Lengths',
        description: 'Adjust timer lengths and intervals',
    });
    page.add(durationsGroup);
    for (const [key, title] of [
        ['work-duration', 'Work duration'],
        ['short-break-duration', 'Short break duration'],
        ['long-break-duration', 'Long break duration'],
    ])
        durationsGroup.add(createDurationRow(settings, key, title, window));
    durationsGroup.add(createIntervalCountRow(settings, window));

    // Timer Group
    const timerGroup = new Adw.PreferencesGroup({
        title: 'Timer',
        description: 'Automatically start next interval',
    });
    page.add(timerGroup);

    timerGroup.add(
        createSwitchRow(
            settings,
            'auto-start-breaks',
            'Auto-start Breaks',
            'Start break timer automatically after work'
        )
    );
    timerGroup.add(
        createSwitchRow(
            settings,
            'auto-start-work',
            'Auto-start Work',
            'Start work timer automatically after break'
        )
    );

    // Sound Group
    const soundGroup = new Adw.PreferencesGroup({
        title: 'Sounds',
        description: 'Configure sound effects',
    });
    page.add(soundGroup);

    soundGroup.add(
        createSwitchRow(
            settings,
            'sound-enabled',
            'Enable Sounds',
            'Play sounds for timer events'
        )
    );
    soundGroup.add(
        createSwitchRow(
            settings,
            'tick-sound-enabled',
            'Tick Sound',
            'Play ticking sound while running'
        )
    );
    const tickWorkOnlyRow = createSwitchRow(
        settings,
        'tick-sound-work-only',
        'Tick Only During Work',
        'Stay silent during breaks'
    );
    settings.bind('tick-sound-enabled', tickWorkOnlyRow, 'sensitive', Gio.SettingsBindFlags.GET);
    soundGroup.add(tickWorkOnlyRow);

    soundGroup.add(createVolumeRow(
        window, settings, 'event-sound-volume',
        'Event Volume', 'Volume for start and complete sounds'
    ));
    soundGroup.add(createVolumeRow(
        window, settings, 'tick-sound-volume',
        'Tick Volume', 'Volume for ticking sound'
    ));

    for (const [key, title] of [
        ['custom-start-sound', 'Custom Start Sound'],
        ['custom-complete-sound', 'Custom Complete Sound'],
        ['custom-tick-sound', 'Custom Tick Sound'],
    ])
        soundGroup.add(createSoundPickerRow(settings, key, title, window));

    // System Group
    const systemGroup = new Adw.PreferencesGroup({
        title: 'System',
        description: 'System integration settings',
    });
    page.add(systemGroup);

    systemGroup.add(
        createSwitchRow(
            settings,
            'suspend-inhibitor-enabled',
            'Prevent Auto-suspend',
            'Keep system awake during pomodoro. Disables idle detection.'
        )
    );

    // Away from Desk Group
    const idleGroup = new Adw.PreferencesGroup({
        title: 'Away from Desk',
        description: 'Detect inactivity and handle idle time during work sessions',
    });
    page.add(idleGroup);

    idleGroup.add(
        createSwitchRow(
            settings,
            'idle-detection-enabled',
            'Enable Idle Detection',
            'Detect inactivity during work sessions. Disables auto-suspend prevention.'
        )
    );

    const idleModeModel = new Gtk.StringList();
    idleModeModel.append('Auto-pause');
    idleModeModel.append('Ask on Return');

    const idleModeMap = ['auto-pause', 'ask-on-return'];
    const idleModeRow = new Adw.ComboRow({
        title: 'Idle Mode',
        subtitle: 'Auto-pause pauses the timer; Ask on Return lets you discard or keep idle time',
        model: idleModeModel,
    });

    const currentMode = settings.get_string('idle-detection-mode');
    const modeIdx = idleModeMap.indexOf(currentMode);
    if (modeIdx >= 0)
        idleModeRow.selected = modeIdx;

    idleModeRow.connect('notify::selected', () => {
        const idx = idleModeRow.selected;
        if (idx >= 0 && idx < idleModeMap.length)
            settings.set_string('idle-detection-mode', idleModeMap[idx]);
    });
    idleGroup.add(idleModeRow);

    const idleThresholdRow = new Adw.SpinRow({
        title: 'Idle Threshold',
        subtitle: 'Minutes of inactivity before triggering',
        adjustment: new Gtk.Adjustment({
            lower: 1,
            upper: 30,
            step_increment: 1,
            value: settings.get_int('idle-threshold') / 60,
        }),
    });
    idleThresholdRow.connect('notify::value', () => {
        settings.set_int('idle-threshold', idleThresholdRow.value * 60);
    });
    onSettingChanged(window, settings, 'idle-threshold', () => {
        idleThresholdRow.value = settings.get_int('idle-threshold') / 60;
    });
    idleGroup.add(idleThresholdRow);

    // Mode and threshold only apply when idle detection is enabled
    for (const row of [idleModeRow, idleThresholdRow])
        settings.bind('idle-detection-enabled', row, 'sensitive', Gio.SettingsBindFlags.GET);

    // Mutual exclusion: idle detection and suspend inhibitor conflict
    for (const [key, other] of [
        ['suspend-inhibitor-enabled', 'idle-detection-enabled'],
        ['idle-detection-enabled', 'suspend-inhibitor-enabled'],
    ]) {
        onSettingChanged(window, settings, key, () => {
            if (settings.get_boolean(key))
                settings.set_boolean(other, false);
        });
    }

    // Keybindings Group
    const keybindingsGroup = new Adw.PreferencesGroup({
        title: 'Keybindings',
        description: 'Set keyboard shortcuts. A modifier key (Ctrl, Alt, or Super) is required. Backspace to clear.',
    });
    page.add(keybindingsGroup);

    for (const [key, title] of [
        ['keybinding-toggle', 'Start / Pause'],
        ['keybinding-skip', 'Skip Interval'],
        ['keybinding-reset', 'Reset'],
        ['keybinding-reset-all', 'Reset All'],
    ])
        keybindingsGroup.add(createKeybindingRow(settings, key, title));

    return page;
}
