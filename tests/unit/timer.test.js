import {test, assert, assertEqual, freshSettings, until, run} from './harness.js';
import {PomodoroTimer} from '../../src/timer.js';
import {TimerState, IntervalType, DefaultDurations, Defaults} from '../../src/constants.js';

test('initializes idle on a work interval with default settings', () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        assertEqual(timer.state, TimerState.IDLE);
        assertEqual(timer.intervalType, IntervalType.WORK);
        assertEqual(timer.remainingTime, DefaultDurations.WORK);
        assertEqual(timer.duration, DefaultDurations.WORK);
        assertEqual(timer.completedWorkIntervals, 0);
        assertEqual(timer.intervalsPerSet, Defaults.INTERVALS_PER_SET);
    } finally {
        timer.destroy();
    }
});

test('start, pause, and resume transition state and preserve remaining time', () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        const transitions = [];
        timer.connect('state-changed', (_t, prev, next) => transitions.push([prev, next]));

        timer.start();
        timer.rewindTo(500);
        timer.pause();
        assertEqual(timer.state, TimerState.PAUSED);
        assertEqual(timer.remainingTime, 500);

        timer.pause();
        timer.resume();
        assertEqual(timer.state, TimerState.RUNNING);
        assertEqual(timer.remainingTime, 500);

        timer.start();
        assertEqual(transitions, [
            [TimerState.IDLE, TimerState.RUNNING],
            [TimerState.RUNNING, TimerState.PAUSED],
            [TimerState.PAUSED, TimerState.RUNNING],
        ]);
    } finally {
        timer.destroy();
    }
});

test('reset restores current interval duration without clearing set progress', () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        timer.skip();
        assertEqual(timer.intervalType, IntervalType.SHORT_BREAK);
        assertEqual(timer.completedWorkIntervals, 1);

        timer.start();
        timer.rewindTo(100);
        timer.reset();

        assertEqual(timer.state, TimerState.IDLE);
        assertEqual(timer.intervalType, IntervalType.SHORT_BREAK);
        assertEqual(timer.remainingTime, DefaultDurations.SHORT_BREAK);
        assertEqual(timer.completedWorkIntervals, 1);
    } finally {
        timer.destroy();
    }
});

test('fullReset returns to idle work interval, zeroes progress, and clears saved state', () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        timer.skip();
        timer.skip();
        timer.skip();
        timer.start();
        timer.rewindTo(50);

        const changed = [];
        const ticks = [];
        timer.connect('interval-changed', (_t, type) => changed.push(type));
        timer.connect('tick', (_t, remaining) => ticks.push(remaining));

        timer.fullReset();
        assertEqual(timer.state, TimerState.IDLE);
        assertEqual(timer.intervalType, IntervalType.WORK);
        assertEqual(timer.completedWorkIntervals, 0);
        assertEqual(timer.remainingTime, DefaultDurations.WORK);
        assertEqual(changed, [IntervalType.WORK]);
        assertEqual(ticks, [DefaultDurations.WORK]);
        assertEqual(settings.get_string('session-state'), '');
        assertEqual(settings.get_int('session-remaining-time'), -1);
    } finally {
        timer.destroy();
    }
});

test('skip advances through a full set ending in a long break and emits set-completed', () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        const changed = [];
        const completed = [];
        let setCompletedCount = 0;

        timer.connect('interval-changed', (_t, type) => changed.push(type));
        timer.connect('interval-completed', (_t, type) => completed.push(type));
        timer.connect('set-completed', () => setCompletedCount++);

        for (let i = 0; i < 7; i++)
            timer.skip();

        assertEqual(timer.intervalType, IntervalType.LONG_BREAK);
        assertEqual(timer.remainingTime, DefaultDurations.LONG_BREAK);
        assertEqual(timer.completedWorkIntervals, 0);
        assertEqual(setCompletedCount, 0);

        timer.skip();
        assertEqual(timer.intervalType, IntervalType.WORK);
        assertEqual(timer.remainingTime, DefaultDurations.WORK);
        assertEqual(changed, [
            IntervalType.SHORT_BREAK,
            IntervalType.WORK,
            IntervalType.SHORT_BREAK,
            IntervalType.WORK,
            IntervalType.SHORT_BREAK,
            IntervalType.WORK,
            IntervalType.LONG_BREAK,
            IntervalType.WORK,
        ]);
        // NOTE: skip() does not emit interval-completed, but skipping a long break still emits set-completed.
        assertEqual(completed, []);
        assertEqual(setCompletedCount, 1);
    } finally {
        timer.destroy();
    }
});

test('natural work completion emits completion signals and stops idle when auto-start is off', async () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        const completed = [];
        const changed = [];
        const ticks = [];

        timer.start();
        timer.rewindTo(1);
        timer.connect('interval-completed', (_t, type) => completed.push(type));
        timer.connect('interval-changed', (_t, type) => changed.push(type));
        timer.connect('tick', (_t, remaining) => ticks.push(remaining));

        await until(() => completed.length === 1);
        assertEqual(completed, [IntervalType.WORK]);
        assertEqual(changed, [IntervalType.SHORT_BREAK]);
        assertEqual(ticks, [0, DefaultDurations.SHORT_BREAK]);
        assertEqual(timer.state, TimerState.IDLE);
        assertEqual(timer.intervalType, IntervalType.SHORT_BREAK);
        assertEqual(timer.remainingTime, DefaultDurations.SHORT_BREAK);
        assertEqual(timer.completedWorkIntervals, 1);
    } finally {
        timer.destroy();
    }
});

test('natural completion of a long break emits set-completed and returns to work', async () => {
    const settings = freshSettings();
    settings.set_int('intervals-per-set', 1);
    const timer = new PomodoroTimer(settings);
    try {
        timer.skip();
        assertEqual(timer.intervalType, IntervalType.LONG_BREAK);

        const completed = [];
        let setCompleted = false;
        timer.connect('interval-completed', (_t, type) => completed.push(type));
        timer.connect('set-completed', () => {
            setCompleted = true;
        });

        timer.start();
        timer.rewindTo(1);
        await until(() => setCompleted);

        assertEqual(completed, [IntervalType.LONG_BREAK]);
        assertEqual(timer.intervalType, IntervalType.WORK);
        assertEqual(timer.state, TimerState.IDLE);
    } finally {
        timer.destroy();
    }
});

test('auto-start starts the break after 3 seconds when enabled', async () => {
    const settings = freshSettings();
    settings.set_boolean('auto-start-breaks', true);
    const timer = new PomodoroTimer(settings);
    try {
        let completed = false;
        timer.connect('interval-completed', () => {
            completed = true;
        });

        timer.start();
        timer.rewindTo(1);
        await until(() => completed);
        assertEqual(timer.state, TimerState.IDLE);
        assertEqual(timer.intervalType, IntervalType.SHORT_BREAK);

        await until(() => timer.state === TimerState.RUNNING, 5000);
        assertEqual(timer.state, TimerState.RUNNING);
        assertEqual(timer.intervalType, IntervalType.SHORT_BREAK);
    } finally {
        timer.destroy();
    }
});

test('duration setting changes update remaining time only while idle', () => {
    const settings = freshSettings();
    const timer = new PomodoroTimer(settings);
    try {
        const ticks = [];
        timer.connect('tick', (_t, remaining) => ticks.push(remaining));

        settings.set_int('work-duration', 1200);
        assertEqual(timer.remainingTime, 1200);
        assertEqual(ticks, [1200]);

        timer.start();
        timer.rewindTo(600);
        timer.pause();
        settings.set_int('work-duration', 1800);
        assertEqual(timer.remainingTime, 600);

        timer.reset();
        assertEqual(timer.remainingTime, 1800);
    } finally {
        timer.destroy();
    }
});

test('running timer destroyed for screen lock restores paused with saved progress', () => {
    const settings = freshSettings();
    let timer1 = new PomodoroTimer(settings);
    let timer2 = null;
    try {
        timer1.skip();
        timer1.start();
        timer1.rewindTo(123);
        timer1.destroy();
        timer1 = null;

        timer2 = new PomodoroTimer(settings);
        assertEqual(timer2.state, TimerState.PAUSED);
        assertEqual(timer2.intervalType, IntervalType.SHORT_BREAK);
        assertEqual(timer2.remainingTime, 123);
        assertEqual(timer2.completedWorkIntervals, 1);

        timer2.resume();
        assertEqual(timer2.state, TimerState.RUNNING);
        assertEqual(timer2.remainingTime, 123);
    } finally {
        if (timer1)
            timer1.destroy();
        if (timer2)
            timer2.destroy();
    }
});

test('saved state with non-positive remaining time is ignored on startup', () => {
    const settings = freshSettings();
    settings.set_string('session-state', TimerState.RUNNING);
    settings.set_string('session-interval-type', IntervalType.SHORT_BREAK);
    settings.set_int('session-remaining-time', 0);
    settings.set_int('session-completed-intervals', 2);

    const timer = new PomodoroTimer(settings);
    try {
        assert(timer.state === TimerState.IDLE);
        assertEqual(timer.intervalType, IntervalType.WORK);
        assertEqual(timer.remainingTime, DefaultDurations.WORK);
        assertEqual(timer.completedWorkIntervals, 0);
    } finally {
        timer.destroy();
    }
});

await run('timer');
