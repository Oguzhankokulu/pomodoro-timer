// Panel Indicator for Pomodoro Timer
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {TimerState, IntervalType} from './constants.js';
import {formatTime, getIntervalDisplayName} from './utils.js';
import {PomodoroTimer} from './timer.js';
import {SoundManager} from './sound.js';
import {SuspendInhibitor} from './suspendInhibitor.js';
import {FocusModeManager} from './focusMode.js';
import {DataStore} from './dataStore.js';
import {StatsTracker} from './statsTracker.js';
import {TaskManager} from './taskManager.js';
import {IdleMonitor} from './idleMonitor.js';
import {Animations} from './animations.js';
import {ProgressRing} from './ring.js';
import {AwayDialog} from './awayDialog.js';
import {DurationAdjustMenuItem, IntervalCountMenuItem} from './lengthRows.js';
import {MenuButtons} from './menuButtons.js';
import {TaskSection} from './taskSection.js';

export const PomodoroIndicator = GObject.registerClass(
    {GTypeName: 'PomodoroTimerIndicator'},
    class PomodoroIndicator extends PanelMenu.Button {
        constructor(settings, extensionPath, uuid, extension) {
            super(0.5, 'Pomodoro Timer');
            this._settings = settings;
            this._extensionPath = extensionPath;
            this._uuid = uuid;
            this._extension = extension;
            this._timer = new PomodoroTimer(settings);
            this._soundManager = new SoundManager(extensionPath, settings);
            this._suspendInhibitor = new SuspendInhibitor(settings);
            this._focusModeManager = new FocusModeManager(settings, extensionPath);
            this._dataStore = new DataStore(uuid);
            this._dataStore.load();
            this._statsTracker = new StatsTracker(this._dataStore);
            this._taskManager = new TaskManager(this._dataStore, settings);
            this._sessionStarted = false;
            this._idleMonitor = new IdleMonitor(settings);
            this._animations = new Animations(settings);
            this._awayDialog = null;
            this._idleRemainingTime = null;
            this._awaitingReturn = false;

            this._buttons = new MenuButtons(settings);

            this._buildPanelButton();

            // Clear default click gesture to allow vfunc_event to handle mouse events
            // This is required for GNOME 49+ where ClutterClickGesture intercepts button events
            this.clear_actions();

            this._buildMenu();
            this._updateAccent();
            this._connectTimerSignals();
            this._connectSettingsSignals();

            // Reload data from disk when popup opens (syncs with prefs changes)
            this._menuOpenId = this.menu.connect('open-state-changed', (_menu, isOpen) => {
                this._animations.squish(this._icon);
                if (isOpen) {
                    this._updateMenuMode();
                    this._updateMenuTimer();
                    this._dataStore.load();
                    this._taskSection.queueRebuild();
                }
            });

            // Restore session started flag for screen lock persistence
            this._sessionStarted = this._settings.get_boolean('session-started');

            this._updateUI();
            this._syncIdleMonitoring();
        }

        vfunc_event(event) {
            if (event.type() === Clutter.EventType.BUTTON_PRESS) {
                const button = event.get_button();

                // Left click (button 1) - Toggle menu
                if (button === 1) {
                    this.menu.toggle();
                    return Clutter.EVENT_STOP;
                }

                // Right click (button 3) - Start/Pause
                if (button === 3) {
                    this._onStartPauseClicked();
                    return Clutter.EVENT_STOP;
                }

                // Middle click (button 2) - Skip
                if (button === 2) {
                    this._timer.skip();
                    return Clutter.EVENT_STOP;
                }
            }

            return Clutter.EVENT_PROPAGATE;
        }

        _buildPanelButton() {
            const box = new St.BoxLayout({
                style_class: 'panel-status-menu-box pomodoro-panel-box',
            });

            this._iconName = 'fruit.png';
            this._icon = new St.Icon({
                gicon: this._createIcon(this._iconName),
                style_class: 'system-status-icon pomodoro-icon',
            });

            this._timerLabel = new St.Label({
                text: '25:00',
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'pomodoro-timer-label',
            });

            box.add_child(this._icon);
            box.add_child(this._timerLabel);
            this.add_child(box);
        }

        _createIcon(name) {
            const path = GLib.build_filenamev([
                this._extensionPath,
                'assets',
                'images',
                name,
            ]);
            return Gio.FileIcon.new(Gio.File.new_for_path(path));
        }

        _buildMenu() {
            this.menu.box.add_style_class_name('pomodoro-menu');

            // Timer
            const timerItem = new PopupMenu.PopupBaseMenuItem({
                reactive: false,
                style_class: 'pomodoro-menu-row',
            });
            const timerBox = new St.Widget({
                layout_manager: new Clutter.BinLayout(),
                x_expand: true,
            });
            this._ring = new ProgressRing({
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
            });
            // Fill up from empty every time the ring appears
            this._ring.connect('notify::mapped', () => {
                this._ring.remove_transition('progress');
                if (!this._ring.mapped)
                    return;

                this._ring.progress = 0;
                this._updateMenuTimer();
            });
            timerBox.add_child(this._ring);

            const timerText = new St.Widget({
                layout_manager: new Clutter.BoxLayout({
                    orientation: Clutter.Orientation.VERTICAL,
                }),
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                y_expand: true,
            });
            this._sessionLabel = new St.Label({
                text: 'Work',
                x_align: Clutter.ActorAlign.CENTER,
                style_class: 'pomodoro-session-label',
            });
            this._timeLabel = new St.Label({
                x_align: Clutter.ActorAlign.CENTER,
                style_class: 'pomodoro-time-label',
            });
            this._countLabel = new St.Label({
                x_align: Clutter.ActorAlign.CENTER,
                style_class: 'pomodoro-count-label',
            });
            timerText.add_child(this._sessionLabel);
            timerText.add_child(this._timeLabel);
            timerText.add_child(this._countLabel);
            timerBox.add_child(timerText);
            timerItem.add_child(timerBox);
            this.menu.addMenuItem(timerItem);

            // Controls
            const controlsItem = new PopupMenu.PopupBaseMenuItem({
                reactive: false,
                style_class: 'pomodoro-menu-row',
            });
            const controlsBox = new St.BoxLayout({
                style_class: 'pomodoro-button-row',
                x_expand: true,
            });

            this._resetBtn = this._buttons.create('icon', {
                child: new St.Icon({icon_name: 'view-refresh-symbolic', icon_size: 16}),
                accessible_name: 'Reset',
            });
            this._resetBtn.connect('clicked', () => {
                this._timer.reset();
                this._animations.spin(this._resetBtn.child);
            });

            this._startPauseBtn = this._buttons.create('primary', {
                label: 'Start',
                x_expand: true,
            });
            this._startPauseBtn.connect('clicked', () => {
                this._onStartPauseClicked();
            });
            this._startPauseBtn.connect('style-changed', () => this._updateAccent());

            this._skipBtn = this._buttons.create('icon', {
                child: new St.Icon({icon_name: 'media-skip-forward-symbolic', icon_size: 16}),
                accessible_name: 'Skip',
            });
            this._skipBtn.connect('clicked', () => {
                this._timer.skip();
            });

            controlsBox.add_child(this._resetBtn);
            controlsBox.add_child(this._startPauseBtn);
            controlsBox.add_child(this._skipBtn);
            controlsItem.add_child(controlsBox);
            this.menu.addMenuItem(controlsItem);

            const fullResetItem = new PopupMenu.PopupBaseMenuItem({
                reactive: false,
                style_class: 'pomodoro-menu-row',
            });
            this._fullResetBtn = this._buttons.create('flat', {
                label: 'Reset All',
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
            });
            this._fullResetBtn.connect('clicked', () => this.resetAll());
            fullResetItem.add_child(this._fullResetBtn);
            this.menu.addMenuItem(fullResetItem);

            // Current task section
            this._taskSeparator = new PopupMenu.PopupSeparatorMenuItem();
            this.menu.addMenuItem(this._taskSeparator);
            this._taskSection = new TaskSection(this._taskManager, this._buttons);
            this.menu.addMenuItem(this._taskSection);

            this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            // Duration adjustments
            this._lengthsItem = new PopupMenu.PopupSubMenuMenuItem('Session Lengths');
            for (const [label, key, defaultValue] of [
                ['Work:', 'work-duration', 1500],
                ['Short Break:', 'short-break-duration', 300],
                ['Long Break:', 'long-break-duration', 900],
            ]) {
                this._lengthsItem.menu.addMenuItem(new DurationAdjustMenuItem(
                    label, key, this._settings, defaultValue, this._animations
                ));
            }
            this._lengthsItem.menu.addMenuItem(
                new IntervalCountMenuItem(this._settings, this._animations)
            );
            this.menu.addMenuItem(this._lengthsItem);

            const settingsItem = new PopupMenu.PopupImageMenuItem(
                'Settings and Stats', 'emblem-system-symbolic'
            );
            settingsItem.connect('activate', () => this._extension.openPreferences());
            this.menu.addMenuItem(settingsItem);

            this._updateMenuMode();
        }

        _updateMenuMode() {
            const compact = this._settings.get_boolean('compact-menu');
            if (compact)
                this._lengthsItem.menu.close();

            this._ring.visible = !compact;
            this._taskSeparator.visible = !compact;
            this._taskSection.actor.visible = !compact;
            this._lengthsItem.visible = !compact;
        }

        _connectTimerSignals() {
            this._timer.connectObject(
                'tick', (_timer, remaining) => {
                    this._timerLabel.text = formatTime(remaining);
                    this._updateMenuTimer();
                },
                'state-changed', (_timer, oldState) => this._onStateChanged(oldState),
                'interval-changed', () => {
                    this._updateUI();
                    this._syncFocusMode();
                },
                'interval-completed', (_timer, intervalType) => this._onIntervalCompleted(intervalType),
                this
            );
        }

        _onStateChanged(oldState) {
            this._updateUI();
            if (this._timer.state === TimerState.RUNNING) {
                if (oldState === TimerState.IDLE)
                    this._soundManager.playStartSound();
                this._suspendInhibitor.inhibit();
            } else {
                this._suspendInhibitor.uninhibit();
            }
            this._syncFocusMode();
            this._syncTickSound();
            this._syncIdleMonitoring();
        }

        _syncFocusMode() {
            if (this._timer.state === TimerState.RUNNING &&
                this._timer.intervalType === IntervalType.WORK)
                this._focusModeManager.activate();
            else
                this._focusModeManager.deactivate();
        }

        _onIntervalCompleted(intervalType) {
            this._soundManager.playCompleteSound();
            if (intervalType === IntervalType.WORK) {
                const currentTask = this._taskManager.getCurrentTask();
                const taskId = currentTask ? currentTask.id : null;
                const dur = this._settings.get_int('work-duration');
                this._statsTracker.logSession(dur, taskId);
                if (taskId) {
                    this._taskManager.incrementPomodoro(taskId);
                    if (this._settings.get_boolean('auto-complete-tasks')) {
                        const task = this._taskManager.getCurrentTask();
                        if (task && !task.repeated && task.pomodorosCompleted >= task.pomodorosEstimated) {
                            this._taskManager.completeTask(taskId);
                            if (this._settings.get_boolean('notify-enabled'))
                                Main.notify('Pomodoro Timer', `Task "${task.title}" completed!`);
                        }
                    }
                }
                this._taskSection.queueRebuild();

                if (this._settings.get_boolean('notify-enabled')) {
                    const total = this._settings.get_int('intervals-per-set');
                    const done = this._timer.completedWorkIntervals + 1;
                    if (done >= total)
                        Main.notify('Pomodoro Timer', 'All sessions complete! Time for a well-deserved long break.');
                    else
                        Main.notify('Pomodoro Timer', 'Work session complete, good job! Time for a short break.');
                }
            } else if (this._settings.get_boolean('notify-enabled')) {
                if (intervalType === IntervalType.SHORT_BREAK)
                    Main.notify('Pomodoro Timer', 'Break is over. Ready for the next session!');
                else if (intervalType === IntervalType.LONG_BREAK)
                    Main.notify('Pomodoro Timer', 'Long break is over. A new set begins!');
            }
        }

        _connectSettingsSignals() {
            const updateUI = () => this._updateUI();
            const updateTheme = () => {
                this._buttons.reload();
                this._applyTheme();
            };
            const syncTickSound = () => this._syncTickSound();
            const syncIdleMonitoring = () => this._syncIdleMonitoring();

            this._settings.connectObject(
                'changed::show-icon', updateUI,
                'changed::show-timer-always', updateUI,
                'changed::intervals-per-set', () => this._updateMenuTimer(),
                'changed::compact-menu', () => this._updateMenuMode(),
                'changed::current-task-id', () => {
                    this._dataStore.load();
                    this._taskSection.queueRebuild();
                },
                'changed::use-system-theme', updateTheme,
                'changed::custom-colors-enabled', updateTheme,
                'changed::custom-ring-color', updateTheme,
                'changed::custom-button-background', updateTheme,
                'changed::custom-button-text', updateTheme,
                'changed::text-follows-pointer', () => this._buttons.reload(),
                'changed::tick-sound-enabled', syncTickSound,
                'changed::tick-sound-work-only', syncTickSound,
                'changed::idle-detection-enabled', syncIdleMonitoring,
                'changed::idle-detection-mode', syncIdleMonitoring,
                'changed::idle-threshold', syncIdleMonitoring,
                this
            );
        }

        _syncTickSound() {
            const workOnly = this._settings.get_boolean('tick-sound-work-only');
            if (this._timer.state === TimerState.RUNNING &&
                (!workOnly || this._timer.intervalType === IntervalType.WORK))
                this._soundManager.startTickLoop();
            else
                this._soundManager.stopTickLoop();
        }

        // --- Idle Detection ---

        _shouldMonitorIdle() {
            return this._settings.get_boolean('idle-detection-enabled') &&
              this._timer.state === TimerState.RUNNING &&
              this._timer.intervalType === IntervalType.WORK;
        }

        _syncIdleMonitoring() {
            // Keep a pending return only while monitoring still applies to work
            if (this._awaitingReturn) {
                if (!this._settings.get_boolean('idle-detection-enabled') ||
                    this._timer.intervalType !== IntervalType.WORK) {
                    this._awaitingReturn = false;
                    this._idleRemainingTime = null;
                    this._idleMonitor.stop();
                }
                return;
            }

            if (this._shouldMonitorIdle()) {
                this._idleMonitor.stop();
                this._idleMonitor.start(
                    () => this._onUserIdle(),
                    idleDuration => this._onUserReturn(idleDuration)
                );
            } else {
                this._idleMonitor.stop();
            }
        }

        _onUserIdle() {
            const mode = this._settings.get_string('idle-detection-mode');

            if (mode === 'auto-pause') {
                this._timer.pause();
            } else if (mode === 'ask-on-return') {
                this._idleRemainingTime = this._timer.remainingTime;
                this._awaitingReturn = true;
                this._timer.pause();
            }
        }

        _onUserReturn(idleDuration) {
            const mode = this._settings.get_string('idle-detection-mode');

            if (mode === 'auto-pause') {
                if (this._settings.get_boolean('notify-enabled'))
                    Main.notify('Pomodoro Timer', 'Timer paused while you were away.');
            } else if (mode === 'ask-on-return') {
                this._awaitingReturn = false;
                this._showAwayDialog(idleDuration);
            }
        }

        _showAwayDialog(idleDuration) {
            if (this._awayDialog)
                return;

            // Timer is already paused from _onUserIdle
            this._awayDialog = new AwayDialog(idleDuration);
            const dialog = this._awayDialog;

            dialog.connect('closed', () => {
                const choice = dialog.choice;
                this._awayDialog = null;

                if (choice === 'keep' && this._idleRemainingTime !== null) {
                    const effectiveRemaining = this._idleRemainingTime - idleDuration;
                    this._timer.rewindTo(Math.max(1, effectiveRemaining));
                }

                this._idleRemainingTime = null;
                this._timer.resume();
            });

            this._awayDialog.open();
        }

        // Public methods for keybinding actions
        toggleTimer() {
            this._onStartPauseClicked();
        }

        skipInterval() {
            this._timer.skip();
        }

        resetTimer() {
            this._timer.reset();
        }

        resetAll() {
            this._sessionStarted = false;
            this._settings.set_boolean('session-started', false);
            this._timer.fullReset();
        }

        _onStartPauseClicked() {
            switch (this._timer.state) {
            case TimerState.IDLE:
                this._sessionStarted = true;
                this._settings.set_boolean('session-started', true);
                this._timer.start();
                break;
            case TimerState.RUNNING:
                this._timer.pause();
                break;
            case TimerState.PAUSED:
                this._timer.resume();
                break;
            }
        }

        _updateUI() {
            const state = this._timer.state;
            const intervalType = this._timer.intervalType;

            this._timerLabel.text = formatTime(this._timer.remainingTime);

            const sessionName = getIntervalDisplayName(intervalType);
            if (this._sessionLabel.text !== sessionName) {
                this._sessionLabel.text = sessionName;
                this._animations.pop(this._sessionLabel);
            }

            // Panel visibility based on settings and session state
            const showIcon = this._settings.get_boolean('show-icon');
            const showTimerAlways = this._settings.get_boolean('show-timer-always');

            this._icon.visible = showIcon;
            this._timerLabel.visible = showTimerAlways || this._sessionStarted;

            this._updateMenuTimer();

            let startPauseText;
            switch (state) {
            case TimerState.IDLE:
                startPauseText = 'Start';
                break;
            case TimerState.RUNNING:
                startPauseText = 'Pause';
                break;
            case TimerState.PAUSED:
                startPauseText = 'Resume';
                break;
            }
            if (this._startPauseBtn.label !== startPauseText) {
                this._startPauseBtn.label = startPauseText;
                this._animations.slideIn(this._startPauseBtn.child);
            }

            this._updateIconStyle();
        }

        _updateMenuTimer() {
            if (!this.menu.isOpen)
                return;

            const remaining = this._timer.remainingTime;
            this._timeLabel.text = formatTime(remaining);

            const total = this._timer.intervalsPerSet;
            let current = this._timer.completedWorkIntervals;
            if (this._timer.intervalType === IntervalType.WORK)
                current++;
            else if (this._timer.intervalType === IntervalType.LONG_BREAK)
                current = total;
            this._countLabel.text = `${current} of ${total}`;

            const step = 1 / this._timer.duration;
            const progress = Math.max(0, 1 - remaining * step);
            const isClose = Math.abs(progress - this._ring.progress) < 2 * step;
            if (isClose && this._timer.state === TimerState.RUNNING)
                this._animations.glide(this._ring, progress, Math.min(1, progress + step));
            else if (isClose && this._timer.state === TimerState.PAUSED)
                this._ring.remove_transition('progress');
            else
                this._animations.sweep(this._ring, progress);
        }

        _updateIconStyle() {
            const state = this._timer.state;
            const intervalType = this._timer.intervalType;

            this._icon.remove_style_class_name('pomodoro-work');
            this._icon.remove_style_class_name('pomodoro-break');
            this._icon.remove_style_class_name('pomodoro-paused');

            // Swap icon based on interval type
            const iconName =
        intervalType === IntervalType.WORK ? 'fruit.png' : 'coffee.png';
            if (this._iconName !== iconName) {
                this._iconName = iconName;
                this._animations.flip(this._icon, () => {
                    this._icon.gicon = this._createIcon(this._iconName);
                });
            }

            if (state === TimerState.PAUSED)
                this._icon.add_style_class_name('pomodoro-paused');
            else if (intervalType === IntervalType.WORK)
                this._icon.add_style_class_name('pomodoro-work');
            else
                this._icon.add_style_class_name('pomodoro-break');
        }

        _updateAccent() {
            let color = null;
            if (this._buttons.useCustomColors) {
                color = this._settings.get_string('custom-ring-color');
            } else if (this._buttons.useSystemTheme) {
                // Match the theme's default button, ignoring its hover shades
                const btn = this._startPauseBtn;
                if (!btn.mapped || btn.hover || btn.pressed)
                    return;
                const node = btn.get_theme_node();
                const background = node.get_background_color();
                const {red, green, blue} = background.alpha > 0
                    ? background : node.get_foreground_color();
                color = `rgb(${red}, ${green}, ${blue})`;
            }

            this._ring.set_style(color ? `-ring-color: ${color};` : null);
            this._sessionLabel.set_style(color ? `color: ${color};` : null);
        }

        _applyTheme() {
            this._buttons.style(this._startPauseBtn, 'primary');
            this._buttons.style(this._resetBtn, 'icon');
            this._buttons.style(this._skipBtn, 'icon');
            this._updateAccent();
        }

        destroy() {
            this._awayDialog?.destroy();
            this._awayDialog = null;

            this._idleMonitor?.destroy();
            this._idleMonitor = null;

            if (this._menuOpenId) {
                this.menu.disconnect(this._menuOpenId);
                this._menuOpenId = null;
            }

            this._timer.disconnectObject(this);
            this._settings.disconnectObject(this);

            this._soundManager?.destroy();
            this._soundManager = null;

            this._suspendInhibitor?.destroy();
            this._suspendInhibitor = null;

            this._focusModeManager?.destroy();
            this._focusModeManager = null;

            this._taskManager?.destroy();
            this._taskManager = null;

            this._statsTracker?.destroy();
            this._statsTracker = null;

            this._dataStore?.destroy();
            this._dataStore = null;

            this._animations?.destroy();
            this._animations = null;

            this._timer?.destroy();
            this._timer = null;

            super.destroy();
        }
    }
);
