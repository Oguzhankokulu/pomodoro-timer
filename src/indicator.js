// Panel Indicator for Pomodoro Timer
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';

import {TimerState, IntervalType, DurationLimits} from './constants.js';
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

const MAGNETIC_OFFSET = 3;

// Duration adjustment menu item with +/- buttons and editable entry
const DurationAdjustMenuItem = GObject.registerClass(
    {GTypeName: 'PomodoroTimerDurationAdjustMenuItem'},
    class DurationAdjustMenuItem extends PopupMenu.PopupBaseMenuItem {
        constructor(label, settingsKey, settings, defaultValue, animations) {
            super({reactive: false, style_class: 'pomodoro-menu-row'});
            this._settingsKey = settingsKey;
            this._settings = settings;
            this._defaultValue = defaultValue;
            this._animations = animations;
            this._isEditing = false;

            const box = new St.BoxLayout({
                x_expand: true,
                style_class: 'pomodoro-duration-row',
            });

            this._labelWidget = new St.Label({
                text: label,
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                style_class: 'pomodoro-duration-label',
            });

            this._resetBtn = new St.Button({
                style_class: 'pomodoro-adjust-button pomodoro-reset-btn',
                child: new St.Label({text: '↺'}),
            });
            this._resetBtn.connect('clicked', () => this._resetToDefault());

            this._minusBtn = new St.Button({
                style_class: 'pomodoro-adjust-button',
                child: new St.Label({text: '−'}),
            });
            this._minusBtn.connect('clicked', () =>
                this._adjustDuration(-DurationLimits.STEP)
            );

            // Clickable label that becomes an entry on click
            this._durationBtn = new St.Button({
                style_class: 'pomodoro-duration-value-btn',
            });
            this._durationLabel = new St.Label({
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'pomodoro-duration-value',
            });
            this._durationBtn.set_child(this._durationLabel);
            this._durationBtn.connect('clicked', () => this._startEditing());

            // Hidden entry for editing
            this._entry = new St.Entry({
                style_class: 'pomodoro-duration-entry',
                visible: false,
            });
            this._entry.clutter_text.connect('activate', () => this._finishEditing());
            this._entry.clutter_text.connect('key-focus-out', () =>
                this._finishEditing()
            );

            this._plusBtn = new St.Button({
                style_class: 'pomodoro-adjust-button',
                child: new St.Label({text: '+'}),
            });
            this._plusBtn.connect('clicked', () =>
                this._adjustDuration(DurationLimits.STEP)
            );

            box.add_child(this._labelWidget);
            box.add_child(this._resetBtn);
            box.add_child(this._minusBtn);
            box.add_child(this._durationBtn);
            box.add_child(this._entry);
            box.add_child(this._plusBtn);
            this.add_child(box);

            this._updateDisplay();

            this._settingsChangedId = this._settings.connect(
                `changed::${settingsKey}`,
                () => {
                    if (!this._isEditing)
                        this._updateDisplay();
                }
            );
        }

        _startEditing() {
            this._isEditing = true;
            this._durationBtn.visible = false;
            this._entry.visible = true;
            this._entry.text = this._durationLabel.text;
            this._entry.grab_key_focus();
            this._entry.clutter_text.set_selection(0, -1);
        }

        _finishEditing() {
            if (!this._isEditing)
                return;
            this._isEditing = false;

            const text = this._entry.text.trim();
            const seconds = this._parseTimeInput(text);

            if (
                seconds !== null &&
        seconds >= DurationLimits.MIN &&
        seconds <= DurationLimits.MAX
            )
                this._settings.set_int(this._settingsKey, seconds);

            this._entry.visible = false;
            this._durationBtn.visible = true;
            this._updateDisplay();
        }

        _parseTimeInput(text) {
            // Accept MM:SS or just MM format
            const colonMatch = text.match(/^(\d{1,2}):(\d{1,2})$/);
            if (colonMatch) {
                const mins = parseInt(colonMatch[1], 10);
                const secs = parseInt(colonMatch[2], 10);
                if (mins >= 0 && mins <= 90 && secs >= 0 && secs < 60)
                    return mins * 60 + secs;

                return null;
            }

            // Just minutes
            const minsMatch = text.match(/^(\d{1,2})$/);
            if (minsMatch) {
                const mins = parseInt(minsMatch[1], 10);
                if (mins >= 0 && mins <= 90)
                    return mins * 60;
            }

            return null;
        }

        _resetToDefault() {
            this._finishEditing();
            this._settings.set_int(this._settingsKey, this._defaultValue);
            this._animations.spin(this._resetBtn.child);
        }

        _adjustDuration(delta) {
            this._finishEditing();
            const current = this._settings.get_int(this._settingsKey);
            const newValue = Math.max(
                DurationLimits.MIN,
                Math.min(DurationLimits.MAX, current + delta)
            );
            if (newValue === current) {
                this._animations.shake(this._durationLabel);
                return;
            }
            this._settings.set_int(this._settingsKey, newValue);
            this._animations.hop(this._durationLabel, Math.sign(delta));
        }

        _updateDisplay() {
            const seconds = this._settings.get_int(this._settingsKey);
            this._durationLabel.text = formatTime(seconds);
        }

        destroy() {
            this._settings?.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
            super.destroy();
        }
    }
);

// Interval count adjustment menu item with +/- buttons
const IntervalCountMenuItem = GObject.registerClass(
    {GTypeName: 'PomodoroTimerIntervalCountMenuItem'},
    class IntervalCountMenuItem extends PopupMenu.PopupBaseMenuItem {
        constructor(settings, animations) {
            super({reactive: false, style_class: 'pomodoro-menu-row'});
            this._settings = settings;
            this._animations = animations;

            const box = new St.BoxLayout({
                x_expand: true,
                style_class: 'pomodoro-duration-row',
            });

            this._labelWidget = new St.Label({
                text: 'Intervals:',
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                style_class: 'pomodoro-duration-label',
            });

            this._resetBtn = new St.Button({
                style_class: 'pomodoro-adjust-button pomodoro-reset-btn',
                child: new St.Label({text: '↺'}),
            });
            this._resetBtn.connect('clicked', () => this._resetToDefault());

            this._minusBtn = new St.Button({
                style_class: 'pomodoro-adjust-button',
                child: new St.Label({text: '−'}),
            });
            this._minusBtn.connect('clicked', () => this._adjust(-1));

            this._valueLabel = new St.Label({
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'pomodoro-duration-value pomodoro-interval-value',
            });
            this._updateDisplay();

            this._plusBtn = new St.Button({
                style_class: 'pomodoro-adjust-button',
                child: new St.Label({text: '+'}),
            });
            this._plusBtn.connect('clicked', () => this._adjust(1));

            box.add_child(this._labelWidget);
            box.add_child(this._resetBtn);
            box.add_child(this._minusBtn);
            box.add_child(this._valueLabel);
            box.add_child(this._plusBtn);
            this.add_child(box);

            this._settingsChangedId = this._settings.connect(
                'changed::intervals-per-set',
                () => {
                    this._updateDisplay();
                }
            );
        }

        _resetToDefault() {
            this._settings.set_int('intervals-per-set', 4);
            this._animations.spin(this._resetBtn.child);
        }

        _adjust(delta) {
            const current = this._settings.get_int('intervals-per-set');
            const newValue = Math.max(1, Math.min(10, current + delta));
            if (newValue === current) {
                this._animations.shake(this._valueLabel);
                return;
            }
            this._settings.set_int('intervals-per-set', newValue);
            this._animations.hop(this._valueLabel, delta);
        }

        _updateDisplay() {
            this._valueLabel.text = this._settings
        .get_int('intervals-per-set')
        .toString();
        }

        destroy() {
            this._settings?.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
            super.destroy();
        }
    }
);

// Dialog shown when user returns from idle in "ask-on-return" mode
const AwayDialog = GObject.registerClass(
    {GTypeName: 'PomodoroTimerAwayDialog'},
    class AwayDialog extends ModalDialog.ModalDialog {
        constructor(idleDuration) {
            super({destroyOnClose: true});

            const mins = Math.floor(idleDuration / 60);
            const secs = idleDuration % 60;
            const timeStr = mins > 0
                ? `${mins} minute${mins !== 1 ? 's' : ''}${secs > 0 ? ` ${secs}s` : ''}`
                : `${secs} second${secs !== 1 ? 's' : ''}`;

            const content = new Dialog.MessageDialogContent({
                title: 'Welcome Back!',
                description: `You were away for ${timeStr}.\nWhat should we do with this time?`,
            });
            this.contentLayout.add_child(content);

            this._choice = 'discard';

            this.addButton({
                label: 'Discard Time',
                action: () => {
                    this._choice = 'discard';
                    this.close();
                },
                default: true,
            });

            this.addButton({
                label: 'Keep as Focus Time',
                action: () => {
                    this._choice = 'keep';
                    this.close();
                },
            });
        }

        get choice() {
            return this._choice;
        }
    });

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

            this._useSystemTheme = this._settings.get_boolean('use-system-theme');
            this._useCustomColors = this._settings.get_boolean('custom-colors-enabled');
            this._textFollowsPointer = this._settings.get_boolean('text-follows-pointer');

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
                    this._updateTaskSection();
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

            this._resetBtn = this._createBtn('icon', {
                child: new St.Icon({icon_name: 'view-refresh-symbolic', icon_size: 16}),
                accessible_name: 'Reset',
            });
            this._resetBtn.connect('clicked', () => {
                this._timer.reset();
                this._animations.spin(this._resetBtn.child);
            });

            this._startPauseBtn = this._createBtn('primary', {
                label: 'Start',
                x_expand: true,
            });
            this._startPauseBtn.connect('clicked', () => {
                this._onStartPauseClicked();
            });
            this._startPauseBtn.connect('style-changed', () => this._updateAccent());

            this._skipBtn = this._createBtn('icon', {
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
            this._fullResetBtn = this._createBtn('flat', {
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
            this._taskSection = new PopupMenu.PopupMenuSection();
            this.menu.addMenuItem(this._taskSection);
            this._buildTaskSection();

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

        _buildTaskSection() {
            this._taskSection.removeAll();

            const currentTask = this._taskManager.getCurrentTask();

            if (currentTask) {
                // Task info row
                const taskInfoItem = new PopupMenu.PopupBaseMenuItem({
                    reactive: false,
                    style_class: 'pomodoro-menu-row',
                });
                const taskInfoBox = new St.BoxLayout({
                    x_expand: true,
                    style_class: 'pomodoro-task-indicator',
                });

                const completeBtn = this._createBtn('check', {
                    child: new St.Icon({icon_name: 'object-select-symbolic', icon_size: 12}),
                    accessible_name: 'Complete Task',
                    y_align: Clutter.ActorAlign.CENTER,
                });
                completeBtn.connect('clicked', () => {
                    this._taskManager.completeTask(currentTask.id);
                    this._updateTaskSection();
                });
                taskInfoBox.add_child(completeBtn);

                const titleLabel = new St.Label({
                    text: currentTask.title,
                    x_expand: true,
                    y_align: Clutter.ActorAlign.CENTER,
                    style_class: 'pomodoro-task-title',
                });
                titleLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
                taskInfoBox.add_child(titleLabel);

                taskInfoBox.add_child(new St.Label({
                    text: `${currentTask.pomodorosCompleted}/${currentTask.pomodorosEstimated}`,
                    y_align: Clutter.ActorAlign.CENTER,
                    style_class: 'pomodoro-task-progress',
                }));

                taskInfoItem.add_child(taskInfoBox);
                this._taskSection.addMenuItem(taskInfoItem);
            }

            // Change/select task submenu
            const activeTasks = this._taskManager.getActiveTasks();
            if (activeTasks.length > 0) {
                const changeLabel = currentTask ? 'Change Task' : 'Select Task';
                const changeItem = new PopupMenu.PopupSubMenuMenuItem(changeLabel);
                const currentId = currentTask ? currentTask.id : '';

                for (const task of activeTasks) {
                    const taskItem = new PopupMenu.PopupMenuItem(
                        `${task.title}  (${task.pomodorosCompleted}/${task.pomodorosEstimated})`
                    );
                    if (task.id === currentId)
                        taskItem.setOrnament(PopupMenu.Ornament.DOT);
                    else
                        taskItem.setOrnament(PopupMenu.Ornament.NONE);

                    taskItem.connect('activate', () => {
                        this._taskManager.setCurrentTask(task.id);
                        this._updateTaskSection();
                    });
                    changeItem.menu.addMenuItem(taskItem);
                }

                if (currentTask) {
                    changeItem.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
                    const clearItem = new PopupMenu.PopupMenuItem('No Task');
                    clearItem.connect('activate', () => {
                        this._taskManager.setCurrentTask('');
                        this._updateTaskSection();
                    });
                    changeItem.menu.addMenuItem(clearItem);
                }

                this._taskSection.addMenuItem(changeItem);
            } else if (!currentTask) {
                const emptyItem = new PopupMenu.PopupMenuItem('No tasks', {reactive: false});
                emptyItem.setSensitive(false);
                this._taskSection.addMenuItem(emptyItem);
            }
        }

        _updateTaskSection() {
            if (this._taskRebuildId)
                return;
            this._taskRebuildId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._taskRebuildId = null;
                this._buildTaskSection();
                return GLib.SOURCE_REMOVE;
            });
        }

        _connectTimerSignals() {
            this._timerSignals = [];

            this._timerSignals.push(
                this._timer.connect('tick', (timer, remaining) => {
                    this._timerLabel.text = formatTime(remaining);
                    this._updateMenuTimer();
                })
            );

            this._timerSignals.push(
                this._timer.connect('state-changed', (timer, oldState, newState) => {
                    this._updateUI();
                    if (newState === TimerState.RUNNING && oldState === TimerState.IDLE) {
                        this._soundManager.playStartSound();
                        this._suspendInhibitor.inhibit();
                        if (this._timer.intervalType === IntervalType.WORK)
                            this._focusModeManager.activate();
                    } else if (
                        newState === TimerState.RUNNING &&
            oldState === TimerState.PAUSED
                    ) {
                        this._suspendInhibitor.inhibit();
                        if (this._timer.intervalType === IntervalType.WORK)
                            this._focusModeManager.activate();
                    } else if (
                        newState === TimerState.PAUSED ||
            newState === TimerState.IDLE
                    ) {
                        this._suspendInhibitor.uninhibit();
                        this._focusModeManager.deactivate();
                    }
                    this._syncTickSound();
                    this._syncIdleMonitoring();
                })
            );

            this._timerSignals.push(
                this._timer.connect('interval-changed', (_timer, intervalType) => {
                    this._updateUI();
                    if (intervalType === IntervalType.WORK &&
                      this._timer.state === TimerState.RUNNING)
                        this._focusModeManager.activate();
                    else
                        this._focusModeManager.deactivate();
                })
            );

            this._timerSignals.push(
                this._timer.connect('interval-completed', (_timer, intervalType) => {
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
                        this._updateTaskSection();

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
                })
            );

            this._timerSignals.push(
                this._timer.connect('set-completed', () => {

                })
            );
        }

        _connectSettingsSignals() {
            this._settingsSignals = [];
            const updateUI = () => this._updateUI();

            this._settingsSignals.push(
                this._settings.connect('changed::show-icon', updateUI)
            );
            this._settingsSignals.push(
                this._settings.connect('changed::show-timer-always', updateUI)
            );
            this._settingsSignals.push(
                this._settings.connect('changed::intervals-per-set', () => this._updateMenuTimer())
            );
            this._settingsSignals.push(
                this._settings.connect('changed::compact-menu', () => this._updateMenuMode())
            );
            this._settingsSignals.push(
                this._settings.connect('changed::current-task-id', () => {
                    this._dataStore.load();
                    this._updateTaskSection();
                })
            );
            this._settingsSignals.push(
                this._settings.connect('changed::use-system-theme', () => {
                    this._useSystemTheme = this._settings.get_boolean('use-system-theme');
                    this._applyTheme();
                })
            );
            const onCustomColorsChanged = () => {
                this._useCustomColors = this._settings.get_boolean('custom-colors-enabled');
                this._applyTheme();
            };
            for (const key of [
                'custom-colors-enabled',
                'custom-ring-color',
                'custom-button-background',
                'custom-button-text',
            ]) {
                this._settingsSignals.push(
                    this._settings.connect(`changed::${key}`, onCustomColorsChanged)
                );
            }
            this._settingsSignals.push(
                this._settings.connect('changed::text-follows-pointer', () => {
                    this._textFollowsPointer = this._settings.get_boolean('text-follows-pointer');
                })
            );
            for (const key of ['tick-sound-enabled', 'tick-sound-work-only']) {
                this._settingsSignals.push(
                    this._settings.connect(`changed::${key}`, () => this._syncTickSound())
                );
            }
            this._settingsSignals.push(
                this._settings.connect('changed::idle-detection-enabled', () => {
                    this._syncIdleMonitoring();
                })
            );
            this._settingsSignals.push(
                this._settings.connect('changed::idle-detection-mode', () => {
                    this._syncIdleMonitoring();
                })
            );
            this._settingsSignals.push(
                this._settings.connect('changed::idle-threshold', () => {
                    this._syncIdleMonitoring();
                })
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

        _btnClass(kind) {
            const themed = this._useSystemTheme && !this._useCustomColors;
            switch (kind) {
            case 'primary':
                return themed ? 'button default pomodoro-primary-btn-themed' : 'pomodoro-primary-btn';
            case 'icon':
                return `pomodoro-icon-btn ${themed ? 'button' : 'pomodoro-neutral-btn'}`;
            case 'check':
                return 'pomodoro-check-btn';
            default:
                return 'pomodoro-flat-btn';
            }
        }

        _styleBtn(btn, kind) {
            btn.style_class = this._btnClass(kind);
            if (kind === 'primary' && this._useCustomColors) {
                const background = this._settings.get_string('custom-button-background');
                const text = this._settings.get_string('custom-button-text');
                btn.add_style_class_name('pomodoro-primary-btn-custom');
                btn.set_style(`background-color: ${background}; color: ${text};`);
            } else {
                btn.set_style(null);
            }
        }

        _createBtn(kind, params) {
            const btn = new St.Button(params);
            this._styleBtn(btn, kind);
            this._addPressFeedback(btn);
            this._addMagneticLabel(btn);
            return btn;
        }

        _addPressFeedback(btn) {
            btn.set_pivot_point(0.5, 0.5);
            btn.connect('notify::pressed', () => {
                const scale = btn.pressed ? 0.97 : 1;
                btn.ease({
                    scale_x: scale,
                    scale_y: scale,
                    duration: 120,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
            });
        }

        _addMagneticLabel(btn) {
            btn.connect('motion-event', (actor, event) => {
                if (!this._textFollowsPointer || !btn.hover || !St.Settings.get().enable_animations)
                    return Clutter.EVENT_PROPAGATE;

                const [, x, y] = btn.transform_stage_point(...event.get_coords());
                btn.child.translation_x = (x / btn.width - 0.5) * 2 * MAGNETIC_OFFSET;
                btn.child.translation_y = (y / btn.height - 0.5) * 2 * MAGNETIC_OFFSET;
                return Clutter.EVENT_PROPAGATE;
            });
            btn.connect('notify::hover', () => {
                if (btn.hover) {
                    btn.child.remove_transition('translation-x');
                    btn.child.remove_transition('translation-y');
                    return;
                }

                btn.child.ease({
                    translation_x: 0,
                    translation_y: 0,
                    duration: 150,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
            });
        }

        _updateAccent() {
            let color = null;
            if (this._useCustomColors) {
                color = this._settings.get_string('custom-ring-color');
            } else if (this._useSystemTheme) {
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
            this._styleBtn(this._startPauseBtn, 'primary');
            this._styleBtn(this._resetBtn, 'icon');
            this._styleBtn(this._skipBtn, 'icon');
            this._updateAccent();
        }

        destroy() {
            if (this._taskRebuildId) {
                GLib.source_remove(this._taskRebuildId);
                this._taskRebuildId = null;
            }

            this._awayDialog?.destroy();
            this._awayDialog = null;

            this._idleMonitor?.destroy();
            this._idleMonitor = null;

            if (this._menuOpenId) {
                this.menu.disconnect(this._menuOpenId);
                this._menuOpenId = null;
            }

            this._timerSignals?.forEach(id => this._timer.disconnect(id));
            this._timerSignals = null;

            this._settingsSignals?.forEach(id => this._settings.disconnect(id));
            this._settingsSignals = null;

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
