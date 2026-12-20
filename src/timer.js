// Timer state machine for Pomodoro Timer
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {TimerState, IntervalType} from './constants.js';

export const PomodoroTimer = GObject.registerClass(
    {
        GTypeName: 'PomodoroTimerTimer',
        Signals: {
            tick: {param_types: [GObject.TYPE_INT]},
            'state-changed': {
                param_types: [GObject.TYPE_STRING, GObject.TYPE_STRING],
            },
            'interval-changed': {param_types: [GObject.TYPE_STRING]},
            'interval-completed': {param_types: [GObject.TYPE_STRING]},
            'set-completed': {},
        },
    },
    class PomodoroTimer extends GObject.Object {
        constructor(settings) {
            super();
            this._settings = settings;
            this._state = TimerState.IDLE;
            this._intervalType = IntervalType.WORK;
            this._remainingTime = this._getDuration(IntervalType.WORK);
            this._completedWorkIntervals = 0;
            this._timeoutId = null;
            this._autoStartTimeoutId = null;

            // Restore saved state from GSettings (for screen lock persistence)
            this._restoreState();

            this._settingsChangedId = this._settings.connect(
                'changed',
                (_settings, key) => {
                    // Ignore session state changes to prevent feedback loops
                    if (key.startsWith('session-'))
                        return;

                    if (this._state === TimerState.IDLE) {
                        this._remainingTime = this._getDuration(this._intervalType);
                        this.emit('tick', this._remainingTime);
                    }
                }
            );
        }

        _getDuration(intervalType) {
            switch (intervalType) {
            case IntervalType.WORK:
                return this._settings.get_int('work-duration');
            case IntervalType.SHORT_BREAK:
                return this._settings.get_int('short-break-duration');
            case IntervalType.LONG_BREAK:
                return this._settings.get_int('long-break-duration');
            default:
                return 1500;
            }
        }

        _getIntervalsPerSet() {
            return this._settings.get_int('intervals-per-set');
        }

        _setState(newState) {
            if (this._state !== newState) {
                const oldState = this._state;
                this._state = newState;
                this.emit('state-changed', oldState, newState);
                this._saveState();
            }
        }

        start() {
            if (this._state === TimerState.RUNNING)
                return;
            if (this._state === TimerState.IDLE)
                this._remainingTime = this._getDuration(this._intervalType);

            this._setState(TimerState.RUNNING);
            this._startTicking();
        }

        pause() {
            if (this._state !== TimerState.RUNNING)
                return;
            this._stopTicking();
            this._setState(TimerState.PAUSED);
        }

        resume() {
            if (this._state !== TimerState.PAUSED)
                return;
            this._setState(TimerState.RUNNING);
            this._startTicking();
        }

        reset() {
            this._stopTicking();
            this._remainingTime = this._getDuration(this._intervalType);
            this._setState(TimerState.IDLE);
            this.emit('tick', this._remainingTime);
        }

        rewindTo(seconds) {
            const duration = this._getDuration(this._intervalType);
            this._remainingTime = Math.max(0, Math.min(duration, seconds));
            this.emit('tick', this._remainingTime);
        }

        fullReset() {
            this._stopTicking();
            this._intervalType = IntervalType.WORK;
            this._completedWorkIntervals = 0;
            this._remainingTime = this._getDuration(IntervalType.WORK);
            this._setState(TimerState.IDLE);
            this._clearSavedState();
            this.emit('interval-changed', this._intervalType);
            this.emit('tick', this._remainingTime);
        }

        skip() {
            this._stopTicking();
            this._advanceToNextInterval();
            this._setState(TimerState.IDLE);
        }

        _advanceToNextInterval() {
            const prevType = this._intervalType;

            if (this._intervalType === IntervalType.WORK) {
                this._completedWorkIntervals++;
                if (this._completedWorkIntervals >= this._getIntervalsPerSet()) {
                    this._intervalType = IntervalType.LONG_BREAK;
                    this._completedWorkIntervals = 0;
                } else {
                    this._intervalType = IntervalType.SHORT_BREAK;
                }
            } else {
                this._intervalType = IntervalType.WORK;
            }

            this._remainingTime = this._getDuration(this._intervalType);
            this.emit('interval-changed', this._intervalType);
            this.emit('tick', this._remainingTime);

            if (prevType === IntervalType.LONG_BREAK)
                this.emit('set-completed');
        }

        _startTicking() {
            if (this._timeoutId)
                return;

            this._timeoutId = GLib.timeout_add_seconds(
                GLib.PRIORITY_DEFAULT,
                1,
                () => {
                    if (this._state !== TimerState.RUNNING) {
                        this._timeoutId = null;
                        return GLib.SOURCE_REMOVE;
                    }

                    this._remainingTime--;
                    this.emit('tick', this._remainingTime);

                    if (this._remainingTime <= 0) {
                        this._onIntervalComplete();
                        return GLib.SOURCE_REMOVE;
                    }
                    return GLib.SOURCE_CONTINUE;
                }
            );
        }

        _stopTicking() {
            if (this._timeoutId) {
                GLib.source_remove(this._timeoutId);
                this._timeoutId = null;
            }
            if (this._autoStartTimeoutId) {
                GLib.source_remove(this._autoStartTimeoutId);
                this._autoStartTimeoutId = null;
            }
        }

        _onIntervalComplete() {
            this._timeoutId = null;
            const completedType = this._intervalType;

            this._setState(TimerState.IDLE);
            this.emit('interval-completed', completedType);
            this._advanceToNextInterval();

            const autoStartBreaks = this._settings.get_boolean('auto-start-breaks');
            const autoStartWork = this._settings.get_boolean('auto-start-work');
            const shouldAutoStart =
                (completedType === IntervalType.WORK && autoStartBreaks) ||
                (completedType !== IntervalType.WORK && autoStartWork);

            if (shouldAutoStart) {
                this._autoStartTimeoutId = GLib.timeout_add(
                    GLib.PRIORITY_DEFAULT, 3000, () => {
                        this._autoStartTimeoutId = null;
                        if (this._state === TimerState.IDLE)
                            this.start();
                        return GLib.SOURCE_REMOVE;
                    }
                );
            }
        }

        // State persistence methods for screen lock survival
        _saveState() {
            this._settings.set_string('session-state', this._state);
            this._settings.set_string('session-interval-type', this._intervalType);
            this._settings.set_int('session-remaining-time', this._remainingTime);
            this._settings.set_int(
                'session-completed-intervals',
                this._completedWorkIntervals
            );
        }

        _restoreState() {
            const savedState = this._settings.get_string('session-state');
            const savedIntervalType = this._settings.get_string(
                'session-interval-type'
            );
            const savedRemainingTime = this._settings.get_int(
                'session-remaining-time'
            );
            const savedCompletedIntervals = this._settings.get_int(
                'session-completed-intervals'
            );

            // Only restore if we have valid saved state
            if (savedState && savedIntervalType && savedRemainingTime > 0) {
                this._intervalType = savedIntervalType;
                this._remainingTime = savedRemainingTime;
                this._completedWorkIntervals = savedCompletedIntervals;

                // Restore as PAUSED so nothing auto-resumes.
                // The user can resume with one click.
                if (savedState === TimerState.RUNNING ||
                    savedState === TimerState.PAUSED)
                    this._state = TimerState.PAUSED;
            }
        }

        _clearSavedState() {
            this._settings.set_string('session-state', '');
            this._settings.set_string('session-interval-type', '');
            this._settings.set_int('session-remaining-time', -1);
            this._settings.set_int('session-completed-intervals', 0);
        }

        get state() {
            return this._state;
        }

        get intervalType() {
            return this._intervalType;
        }

        get remainingTime() {
            return this._remainingTime;
        }

        get duration() {
            return this._getDuration(this._intervalType);
        }

        get completedWorkIntervals() {
            return this._completedWorkIntervals;
        }

        get intervalsPerSet() {
            return this._getIntervalsPerSet();
        }

        destroy() {
            // Save state before destruction (for screen lock persistence)
            this._saveState();
            Gio.Settings.sync(); // Flush to disk before process exits
            this._stopTicking();
            if (this._settingsChangedId) {
                this._settings.disconnect(this._settingsChangedId);
                this._settingsChangedId = null;
            }
        }
    }
);
