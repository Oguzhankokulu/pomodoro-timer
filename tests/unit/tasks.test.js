import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {test, assert, assertEqual, setNow, freshSettings, freshUuid, run} from './harness.js';
import {DataStore} from '../../src/dataStore.js';
import {TaskManager} from '../../src/taskManager.js';

function writeRawData(uuid, content) {
    const dir = GLib.build_filenamev([GLib.get_user_data_dir(), uuid]);
    GLib.mkdir_with_parents(dir, 0o755);
    const file = Gio.File.new_for_path(GLib.build_filenamev([dir, 'data.json']));
    file.replace_contents(
        new TextEncoder().encode(content),
        null, false,
        Gio.FileCreateFlags.REPLACE_DESTINATION,
        null
    );
}

test('DataStore starts empty when missing and persists tasks across reloads', () => {
    const uuid = freshUuid();
    const settings = freshSettings();
    const store1 = new DataStore(uuid);
    const manager = new TaskManager(store1, settings);
    const store2 = new DataStore(uuid);
    try {
        store1.load();
        assertEqual(store1.getData(), {sessions: [], tasks: []});

        manager.addTask('Write tests', 6, 3);
        store2.load();
        assertEqual(store2.getData().tasks.length, 1);
        assertEqual(store2.getData().tasks[0].title, 'Write tests');
    } finally {
        manager.destroy();
        store1.destroy();
        store2.destroy();
    }
});

test('DataStore resets to empty data when data.json is corrupted', () => {
    const uuid = freshUuid();
    writeRawData(uuid, '{not valid json');
    const store = new DataStore(uuid);
    try {
        store.load();
        assertEqual(store.getData(), {sessions: [], tasks: []});
    } finally {
        store.destroy();
    }
});

test('DataStore normalizes malformed data.json fields that are not arrays', () => {
    const uuid = freshUuid();
    writeRawData(uuid, '{"sessions": "bad", "tasks": 42}');
    const store = new DataStore(uuid);
    try {
        store.load();
        assertEqual(store.getData(), {sessions: [], tasks: []});
    } finally {
        store.destroy();
    }
});

test('addTask applies defaults and clamps difficulty without clamping estimated pomodoros', () => {
    setNow('2026-06-01T10:00:00Z');
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    try {
        const defaults = manager.addTask('Defaults');
        assertEqual(defaults.difficulty, 5);
        assertEqual(defaults.pomodorosEstimated, 4);
        assertEqual(defaults.pomodorosCompleted, 0);
        assertEqual(defaults.completedAt, null);
        assertEqual(defaults.repeated, false);

        const low = manager.addTask('Low', -5, -2);
        assertEqual(low.difficulty, 1);
        // NOTE: addTask does not clamp pomodorosEstimated to TaskDefaults bounds.
        assertEqual(low.pomodorosEstimated, -2);

        const zero = manager.addTask('Zero', 0, 0);
        // NOTE: difficulty 0 is falsy in addTask and falls back to default 5 instead of clamping to 1.
        assertEqual(zero.difficulty, 5);
        assertEqual(zero.pomodorosEstimated, 4);

        const high = manager.addTask('High', 99, 100, true);
        assertEqual(high.difficulty, 10);
        assertEqual(high.pomodorosEstimated, 100);
        assertEqual(high.repeated, true);
    } finally {
        manager.destroy();
        store.destroy();
    }
});

test('updateTask modifies specified fields and clamps difficulty to 1..10', () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    try {
        const task = manager.addTask('Original', 5, 3, false);
        manager.updateTask(task.id, {
            title: 'Renamed',
            difficulty: 0,
            pomodorosEstimated: 99,
            repeated: true,
        });

        let updated = manager.getActiveTasks()[0];
        assertEqual(updated.title, 'Renamed');
        assertEqual(updated.difficulty, 1);
        // NOTE: updateTask also stores pomodorosEstimated without clamping.
        assertEqual(updated.pomodorosEstimated, 99);
        assertEqual(updated.repeated, true);

        manager.updateTask(task.id, {difficulty: 25});
        updated = manager.getActiveTasks()[0];
        assertEqual(updated.difficulty, 10);
    } finally {
        manager.destroy();
        store.destroy();
    }
});

test('completeTask moves tasks to completed sorted newest first and clears current task', () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    try {
        setNow('2026-06-01T08:00:00Z');
        const first = manager.addTask('First', 4, 2);
        setNow('2026-06-01T09:00:00Z');
        const second = manager.addTask('Second', 7, 3);
        manager.setCurrentTask(first.id);

        setNow('2026-06-01T10:00:00Z');
        manager.completeTask(first.id);
        assertEqual(manager.getCurrentTask(), null);

        setNow('2026-06-01T11:00:00Z');
        manager.completeTask(second.id);

        assertEqual(manager.getActiveTasks(), []);
        assertEqual(manager.getCompletedTasks().map(t => t.title), ['Second', 'First']);
    } finally {
        manager.destroy();
        store.destroy();
    }
});

test('completing a repeated task resets pomodoros while keeping it active and current', () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    try {
        const task = manager.addTask('Daily review', 3, 2, true);
        manager.setCurrentTask(task.id);
        manager.incrementPomodoro(task.id);
        manager.incrementPomodoro(task.id);
        assertEqual(manager.getCurrentTask().pomodorosCompleted, 2);

        manager.completeTask(task.id);
        assertEqual(manager.getCompletedTasks(), []);
        assertEqual(manager.getActiveTasks().length, 1);
        assertEqual(manager.getActiveTasks()[0].pomodorosCompleted, 0);
        assertEqual(manager.getActiveTasks()[0].completedAt, null);
        assertEqual(manager.getCurrentTask().id, task.id);
    } finally {
        manager.destroy();
        store.destroy();
    }
});

test('deleteTask clears current task only when deleting the selected task', () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    try {
        setNow('2026-06-01T10:00:00Z');
        const keep = manager.addTask('Keep', 5, 2);
        const other = manager.addTask('Other', 5, 2);
        manager.setCurrentTask(keep.id);

        manager.deleteTask(other.id);
        assertEqual(manager.getCurrentTask().id, keep.id);
        assertEqual(manager.getActiveTasks().map(t => t.id), [keep.id]);

        manager.deleteTask(keep.id);
        assertEqual(manager.getCurrentTask(), null);
        assertEqual(manager.getActiveTasks(), []);
    } finally {
        manager.destroy();
        store.destroy();
    }
});

test('incrementPomodoro updates count on disk and ignores unknown ids', () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    try {
        const task = manager.addTask('Focus', 5, 4);
        manager.incrementPomodoro(task.id);
        manager.incrementPomodoro(task.id);
        manager.incrementPomodoro('missing-id');
        assertEqual(manager.getActiveTasks()[0].pomodorosCompleted, 2);
    } finally {
        manager.destroy();
        store.destroy();
    }
});

test('two TaskManagers with separate DataStores on the same uuid preserve each other writes', () => {
    setNow('2026-06-02T10:00:00Z');
    const uuid = freshUuid();
    const settings = freshSettings();
    const shellStore = new DataStore(uuid);
    const prefsStore = new DataStore(uuid);
    const shellManager = new TaskManager(shellStore, settings);
    const prefsManager = new TaskManager(prefsStore, settings);
    try {
        shellStore.load();
        prefsStore.load();

        const shellTask = shellManager.addTask('Shell task', 4, 2);
        const prefsTask = prefsManager.addTask('Prefs task', 8, 3);
        shellManager.incrementPomodoro(shellTask.id);
        prefsManager.updateTask(prefsTask.id, {title: 'Prefs edited'});

        shellStore.load();
        prefsStore.load();
        assertEqual(shellManager.getActiveTasks().map(t => t.title), ['Shell task', 'Prefs edited']);
        assertEqual(prefsManager.getActiveTasks().map(t => t.title), ['Shell task', 'Prefs edited']);
        assertEqual(prefsManager.getActiveTasks()[0].pomodorosCompleted, 1);

        // An edit returns what is on disk, including pomodoros the shell counted
        shellManager.incrementPomodoro(prefsTask.id);
        assertEqual(prefsManager.updateTask(prefsTask.id, {difficulty: 9}).pomodorosCompleted, 1);
        assertEqual(prefsManager.updateTask('missing', {difficulty: 9}), undefined);
    } finally {
        shellManager.destroy();
        prefsManager.destroy();
        shellStore.destroy();
        prefsStore.destroy();
    }
});

test('deleting the current task from a second TaskManager clears selection in the first', () => {
    setNow('2026-06-02T11:00:00Z');
    const uuid = freshUuid();
    const settings = freshSettings();
    const shellStore = new DataStore(uuid);
    const prefsStore = new DataStore(uuid);
    const shellManager = new TaskManager(shellStore, settings);
    const prefsManager = new TaskManager(prefsStore, settings);
    try {
        shellStore.load();
        prefsStore.load();

        const task = shellManager.addTask('Shared current', 5, 2);
        shellManager.setCurrentTask(task.id);
        assert(shellManager.getCurrentTask() !== null);

        prefsManager.deleteTask(task.id);
        assertEqual(shellManager.getCurrentTask(), null);
        // NOTE: getActiveTasks reads cached data until DataStore.load() is called.
        assertEqual(shellManager.getActiveTasks().length, 1);

        shellStore.load();
        assertEqual(shellManager.getActiveTasks(), []);
    } finally {
        shellManager.destroy();
        prefsManager.destroy();
        shellStore.destroy();
        prefsStore.destroy();
    }
});

await run('tasks');
