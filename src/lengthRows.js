// Rows of the Session Lengths submenu
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {DurationLimits} from './constants.js';
import {formatTime} from './utils.js';

// Duration adjustment menu item with +/- buttons and editable entry
export const DurationAdjustMenuItem = GObject.registerClass(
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
export const IntervalCountMenuItem = GObject.registerClass(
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
            this._valueLabel.text = `${this._settings.get_int('intervals-per-set')}`;
        }

        destroy() {
            this._settings?.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
            super.destroy();
        }
    }
);
