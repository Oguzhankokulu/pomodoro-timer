import {test, assertEqual, setNow, freshSettings, freshUuid, run} from './harness.js';
import {DataStore} from '../../src/dataStore.js';
import {StatsTracker} from '../../src/statsTracker.js';
import {TaskManager} from '../../src/taskManager.js';
import {toLocalDateString} from '../../src/utils.js';

test('toLocalDateString formats dates in local time across UTC midnight and year rollover', () => {
    assertEqual(toLocalDateString(new Date('2026-12-19T22:30:00Z')), '2026-12-20');
    assertEqual(toLocalDateString(new Date('2026-12-31T21:00:00Z')), '2027-01-01');
    assertEqual(toLocalDateString(new Date('2026-01-05T00:00:00Z')), '2026-01-05');
});

test('empty data returns zeroed stats across all views', async () => {
    setNow('2026-06-15T10:00:00Z');
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    await store.load();

    const week = stats.getWeekStats();
    assertEqual(week.length, 7);
    assertEqual(week.every(d => d.pomodoroCount === 0 && d.totalMinutes === 0), true);

    const month = stats.getMonthStats();
    assertEqual(month.map(w => w.label), ['W1', 'W2', 'W3', 'W4']);
    assertEqual(month.every(w => w.pomodoroCount === 0 && w.totalMinutes === 0), true);

    const year = stats.getYearStats();
    assertEqual(year.length, 12);
    assertEqual(year.every(m => m.pomodoroCount === 0 && m.totalMinutes === 0), true);

    assertEqual(stats.getAllTimeStats(), {
        totalSessions: 0,
        totalHours: 0,
        currentStreak: 0,
        bestStreak: 0,
    });
    assertEqual(stats.getEfficiency(), 0);
    assertEqual(stats.getTaskCompletionStats(), {
        totalCompleted: 0,
        avgDifficulty: 0,
        avgPomodoros: 0,
    });
});

test('getWeekStats buckets the last 7 days with weekday labels and ignores older sessions', async () => {
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    setNow('2026-06-08T10:00:00Z');
    await stats.logSession(1500);
    setNow('2026-06-09T10:00:00Z');
    await stats.logSession(1500);
    setNow('2026-06-15T08:00:00Z');
    await stats.logSession(1500);
    setNow('2026-06-15T10:00:00Z');
    await stats.logSession(1500);

    setNow('2026-06-15T12:00:00Z');
    const week = stats.getWeekStats();
    assertEqual(week.map(d => d.date), [
        '2026-06-09',
        '2026-06-10',
        '2026-06-11',
        '2026-06-12',
        '2026-06-13',
        '2026-06-14',
        '2026-06-15',
    ]);
    assertEqual(week.map(d => d.label), ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon']);
    assertEqual(week.map(d => d.pomodoroCount), [1, 0, 0, 0, 0, 0, 2]);
    assertEqual(week.map(d => d.totalMinutes), [25, 0, 0, 0, 0, 0, 50]);
});

test('getMonthStats groups the last 28 days into four 7-day buckets', async () => {
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    setNow('2026-05-31T10:00:00Z');
    await stats.logSession(1500);
    setNow('2026-06-01T10:00:00Z');
    await stats.logSession(1500);
    setNow('2026-06-14T10:00:00Z');
    await stats.logSession(1800);
    setNow('2026-06-15T10:00:00Z');
    await stats.logSession(1200);
    setNow('2026-06-22T10:00:00Z');
    await stats.logSession(1500);
    setNow('2026-06-28T09:00:00Z');
    await stats.logSession(1500);

    setNow('2026-06-28T10:00:00Z');
    assertEqual(stats.getMonthStats(), [
        {label: 'W1', totalMinutes: 25, pomodoroCount: 1},
        {label: 'W2', totalMinutes: 30, pomodoroCount: 1},
        {label: 'W3', totalMinutes: 20, pomodoroCount: 1},
        {label: 'W4', totalMinutes: 50, pomodoroCount: 2},
    ]);
});

test('getYearStats groups the last 12 months across a year boundary', async () => {
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    setNow('2025-06-20T10:00:00Z');
    await stats.logSession(1500);
    setNow('2025-07-05T10:00:00Z');
    await stats.logSession(1500);
    setNow('2025-12-31T10:00:00Z');
    await stats.logSession(1800);
    setNow('2026-01-02T10:00:00Z');
    await stats.logSession(900);
    setNow('2026-06-10T10:00:00Z');
    await stats.logSession(3000);

    setNow('2026-06-15T10:00:00Z');
    const year = stats.getYearStats();
    assertEqual(year.map(m => m.label), [
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    ]);
    assertEqual(year.map(m => m.totalMinutes), [25, 0, 0, 0, 0, 30, 15, 0, 0, 0, 0, 50]);
    assertEqual(year.map(m => m.pomodoroCount), [1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1]);
});

test('all-time streak crosses a month boundary and deduplicates same-day sessions', async () => {
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    setNow('2026-01-30T08:00:00Z');
    await stats.logSession(1800);
    setNow('2026-01-30T11:00:00Z');
    await stats.logSession(1800);
    setNow('2026-01-31T10:00:00Z');
    await stats.logSession(1800);
    setNow('2026-02-01T10:00:00Z');
    await stats.logSession(1800);

    setNow('2026-02-01T12:00:00Z');
    assertEqual(stats.getAllTimeStats(), {
        totalSessions: 4,
        totalHours: 2,
        currentStreak: 3,
        bestStreak: 3,
    });
});

test('current streak remains active when the last session was yesterday', async () => {
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    setNow('2026-03-10T10:00:00Z');
    await stats.logSession(1500);
    setNow('2026-03-11T10:00:00Z');
    await stats.logSession(1500);

    setNow('2026-03-12T10:00:00Z');
    assertEqual(stats.getAllTimeStats(), {
        totalSessions: 2,
        totalHours: 0.8,
        currentStreak: 2,
        bestStreak: 2,
    });
});

test('broken streak resets currentStreak while preserving bestStreak', async () => {
    const store = new DataStore(freshUuid());
    const stats = new StatsTracker(store);
    for (const day of ['01', '02', '03', '04', '06', '07']) {
        setNow(`2026-04-${day}T10:00:00Z`);
        stats.logSession(1800);
    }
    await store.load();

    setNow('2026-04-07T12:00:00Z');
    assertEqual(stats.getAllTimeStats(), {
        totalSessions: 6,
        totalHours: 3,
        currentStreak: 2,
        bestStreak: 4,
    });

    setNow('2026-04-09T10:00:00Z');
    assertEqual(stats.getAllTimeStats(), {
        totalSessions: 6,
        totalHours: 3,
        currentStreak: 0,
        bestStreak: 4,
    });
});

test('getEfficiency counts only completed tasks and floors zero pomodoros to one', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const tasks = new TaskManager(store, settings);
    const stats = new StatsTracker(store);
    setNow('2026-04-05T10:00:00Z');
    const oldTask = await tasks.addTask('Old', 8, 2);
    await tasks.countPomodoro(oldTask.id);
    await tasks.countPomodoro(oldTask.id);
    await tasks.completeTask(oldTask.id);

    setNow('2026-04-30T10:00:00Z');
    const monthTask = await tasks.addTask('Month', 6, 2);
    await tasks.countPomodoro(monthTask.id);
    await tasks.countPomodoro(monthTask.id);
    await tasks.completeTask(monthTask.id);

    setNow('2026-05-12T10:00:00Z');
    const weekTask = await tasks.addTask('Week', 9, 3);
    await tasks.countPomodoro(weekTask.id);
    await tasks.countPomodoro(weekTask.id);
    await tasks.countPomodoro(weekTask.id);
    await tasks.completeTask(weekTask.id);

    setNow('2026-05-15T08:00:00Z');
    const todayTask = await tasks.addTask('Today', 4, 1);
    await tasks.completeTask(todayTask.id);

    setNow('2026-05-15T09:00:00Z');
    const activeTask = await tasks.addTask('Active', 10, 1);
    await tasks.countPomodoro(activeTask.id);

    // A task finished without any pomodoros counts as one
    assertEqual(stats.getEfficiency(), 3.4);
});

test('getTaskCompletionStats averages only completed tasks and keeps zero pomodoros as zero', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const tasks = new TaskManager(store, settings);
    const stats = new StatsTracker(store);
    setNow('2026-05-10T10:00:00Z');
    const first = await tasks.addTask('First', 8, 3);
    await tasks.countPomodoro(first.id);
    await tasks.countPomodoro(first.id);
    await tasks.countPomodoro(first.id);
    await tasks.completeTask(first.id);

    setNow('2026-05-11T10:00:00Z');
    const second = await tasks.addTask('Second', 3, 2);
    await tasks.completeTask(second.id);

    setNow('2026-05-12T10:00:00Z');
    const active = await tasks.addTask('Active', 10, 5);
    await tasks.countPomodoro(active.id);

    assertEqual(stats.getTaskCompletionStats(), {
        totalCompleted: 2,
        avgDifficulty: 5.5,
        avgPomodoros: 1.5,
    });
});

await run('stats');
