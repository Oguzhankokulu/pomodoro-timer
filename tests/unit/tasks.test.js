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

test('DataStore starts empty when missing and persists tasks across reloads', async () => {
    const uuid = freshUuid();
    const settings = freshSettings();
    const store1 = new DataStore(uuid);
    const manager = new TaskManager(store1, settings);
    const store2 = new DataStore(uuid);
    await store1.load();
    assertEqual(store1.getData(), {sessions: [], tasks: []});

    await manager.addTask('Write tests', 6, 3);
    await store2.load();
    assertEqual(store2.getData().tasks.length, 1);
    assertEqual(store2.getData().tasks[0].title, 'Write tests');
});

test('DataStore resets to empty data when data.json is corrupted', async () => {
    const uuid = freshUuid();
    writeRawData(uuid, '{not valid json');
    const store = new DataStore(uuid);
    await store.load();
    assertEqual(store.getData(), {sessions: [], tasks: []});
});

test('DataStore normalizes malformed data.json fields that are not arrays', async () => {
    const uuid = freshUuid();
    writeRawData(uuid, '{"sessions": "bad", "tasks": 42}');
    const store = new DataStore(uuid);
    await store.load();
    assertEqual(store.getData(), {sessions: [], tasks: []});
});

test('addTask applies defaults and clamps difficulty without clamping estimated pomodoros', async () => {
    setNow('2026-06-01T10:00:00Z');
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    const defaults = await manager.addTask('Defaults');
    assertEqual(defaults.difficulty, 5);
    assertEqual(defaults.pomodorosEstimated, 4);
    assertEqual(defaults.pomodorosCompleted, 0);
    assertEqual(defaults.completedAt, null);
    assertEqual(defaults.repeated, false);

    const low = await manager.addTask('Low', -5, -2);
    assertEqual(low.difficulty, 1);
    // NOTE: addTask does not clamp pomodorosEstimated to TaskDefaults bounds.
    assertEqual(low.pomodorosEstimated, -2);

    const zero = await manager.addTask('Zero', 0, 0);
    // NOTE: difficulty 0 is falsy in addTask and falls back to default 5 instead of clamping to 1.
    assertEqual(zero.difficulty, 5);
    assertEqual(zero.pomodorosEstimated, 4);

    const high = await manager.addTask('High', 99, 100, true);
    assertEqual(high.difficulty, 10);
    assertEqual(high.pomodorosEstimated, 100);
    assertEqual(high.repeated, true);
});

test('updateTask modifies specified fields and clamps difficulty to 1..10', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    const task = await manager.addTask('Original', 5, 3, false);
    await manager.updateTask(task.id, {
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

    await manager.updateTask(task.id, {difficulty: 25});
    updated = manager.getActiveTasks()[0];
    assertEqual(updated.difficulty, 10);
});

test('completeTask moves tasks to completed sorted newest first and clears current task', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    setNow('2026-06-01T08:00:00Z');
    const first = await manager.addTask('First', 4, 2);
    setNow('2026-06-01T09:00:00Z');
    const second = await manager.addTask('Second', 7, 3);
    manager.setCurrentTask(first.id);

    setNow('2026-06-01T10:00:00Z');
    await manager.completeTask(first.id);
    assertEqual(manager.getCurrentTask(), undefined);

    setNow('2026-06-01T11:00:00Z');
    await manager.completeTask(second.id);

    assertEqual(manager.getActiveTasks(), []);
    assertEqual(manager.getCompletedTasks().map(t => t.title), ['Second', 'First']);
});

test('completing a repeated task resets pomodoros while keeping it active and current', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    const task = await manager.addTask('Daily review', 3, 2, true);
    manager.setCurrentTask(task.id);
    await manager.countPomodoro(task.id);
    await manager.countPomodoro(task.id);
    assertEqual(manager.getCurrentTask().pomodorosCompleted, 2);

    await manager.completeTask(task.id);
    assertEqual(manager.getCompletedTasks(), []);
    assertEqual(manager.getActiveTasks().length, 1);
    assertEqual(manager.getActiveTasks()[0].pomodorosCompleted, 0);
    assertEqual(manager.getActiveTasks()[0].completedAt, null);
    assertEqual(manager.getCurrentTask().id, task.id);
});

test('deleteTask clears current task only when deleting the selected task', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    setNow('2026-06-01T10:00:00Z');
    const keep = await manager.addTask('Keep', 5, 2);
    const other = await manager.addTask('Other', 5, 2);
    manager.setCurrentTask(keep.id);

    await manager.deleteTask(other.id);
    assertEqual(manager.getCurrentTask().id, keep.id);
    assertEqual(manager.getActiveTasks().map(t => t.id), [keep.id]);

    await manager.deleteTask(keep.id);
    assertEqual(manager.getCurrentTask(), undefined);
    assertEqual(manager.getActiveTasks(), []);
});

test('incrementPomodoro updates count on disk and ignores unknown ids', async () => {
    const store = new DataStore(freshUuid());
    const settings = freshSettings();
    const manager = new TaskManager(store, settings);
    const task = await manager.addTask('Focus', 5, 4);
    await manager.countPomodoro(task.id);
    await manager.countPomodoro(task.id);
    await manager.countPomodoro('missing-id');
    assertEqual(manager.getActiveTasks()[0].pomodorosCompleted, 2);
});

test('two TaskManagers with separate DataStores on the same uuid preserve each other writes', async () => {
    setNow('2026-06-02T10:00:00Z');
    const uuid = freshUuid();
    const settings = freshSettings();
    const shellStore = new DataStore(uuid);
    const prefsStore = new DataStore(uuid);
    const shellManager = new TaskManager(shellStore, settings);
    const prefsManager = new TaskManager(prefsStore, settings);
    await shellStore.load();
    await prefsStore.load();

    const shellTask = await shellManager.addTask('Shell task', 4, 2);
    const prefsTask = await prefsManager.addTask('Prefs task', 8, 3);
    await shellManager.countPomodoro(shellTask.id);
    await prefsManager.updateTask(prefsTask.id, {title: 'Prefs edited'});

    await shellStore.load();
    await prefsStore.load();
    assertEqual(shellManager.getActiveTasks().map(t => t.title), ['Shell task', 'Prefs edited']);
    assertEqual(prefsManager.getActiveTasks().map(t => t.title), ['Shell task', 'Prefs edited']);
    assertEqual(prefsManager.getActiveTasks()[0].pomodorosCompleted, 1);

    // An edit returns what is on disk, including pomodoros the shell counted
    await shellManager.countPomodoro(prefsTask.id);
    assertEqual((await prefsManager.updateTask(prefsTask.id, {difficulty: 9})).pomodorosCompleted, 1);
    assertEqual(await prefsManager.updateTask('missing', {difficulty: 9}), undefined);
});

test('deleting the current task from a second TaskManager clears selection in the first', async () => {
    setNow('2026-06-02T11:00:00Z');
    const uuid = freshUuid();
    const settings = freshSettings();
    const shellStore = new DataStore(uuid);
    const prefsStore = new DataStore(uuid);
    const shellManager = new TaskManager(shellStore, settings);
    const prefsManager = new TaskManager(prefsStore, settings);
    await shellStore.load();
    await prefsStore.load();

    const task = await shellManager.addTask('Shared current', 5, 2);
    shellManager.setCurrentTask(task.id);
    assert(shellManager.getCurrentTask() !== null);

    await prefsManager.deleteTask(task.id);
    assertEqual(shellManager.getCurrentTask(), undefined);
    // NOTE: getActiveTasks reads cached data until await DataStore.load() is called.
    assertEqual(shellManager.getActiveTasks().length, 1);

    await shellStore.load();
    assertEqual(shellManager.getActiveTasks(), []);
});

test('changes made at the same time are all saved, in order', async () => {
    const uuid = freshUuid();
    const store = new DataStore(uuid);
    await Promise.all(Array.from({length: 20}, (_, i) =>
        store.update(({tasks}) => tasks.push({id: String(i)}))));

    const reader = new DataStore(uuid);
    await reader.load();
    assertEqual(reader.getData().tasks.map(t => t.id), Array.from({length: 20}, (_, i) => String(i)));
});

test('changes from two stores in the same process are all saved', async () => {
    const uuid = freshUuid();
    const stores = [new DataStore(uuid), new DataStore(uuid)];
    await Promise.all(Array.from({length: 10}, (_, i) =>
        stores[i % 2].update(({tasks}) => tasks.push({id: String(i)}))));

    await stores[0].load();
    assertEqual(stores[0].getData().tasks.length, 10);
});

test('a file that cannot be read is left alone and later changes still work', async () => {
    const uuid = freshUuid();
    writeRawData(uuid, '{"sessions": [], "tasks": [{"id": "kept"}]}');
    const path = GLib.build_filenamev([GLib.get_user_data_dir(), uuid, 'data.json']);
    const store = new DataStore(uuid);

    GLib.chmod(path, 0o000);
    assertEqual(await store.update(({tasks}) => tasks.push({id: 'lost'})), undefined);
    GLib.chmod(path, 0o644);

    await store.update(({tasks}) => tasks.push({id: 'new'}));
    assertEqual(store.getData().tasks.map(t => t.id), ['kept', 'new']);
});

test('the current task is cleared only after the completed task is on disk', async () => {
    const uuid = freshUuid();
    const settings = freshSettings();
    const manager = new TaskManager(new DataStore(uuid), settings);
    const task = await manager.addTask('Report', 5, 1);
    manager.setCurrentTask(task.id);

    const prefsStore = new DataStore(uuid);
    let seen = null;
    const id = settings.connect('changed::current-task-id', () => {
        seen = prefsStore.load().then(() => prefsStore.getData().tasks[0].completedAt);
    });
    await manager.completeTask(task.id);
    settings.disconnect(id);
    assert(await seen, 'the task was still open on disk');
});

test('countPomodoro completes a finished task only when asked and never a repeated one', async () => {
    const settings = freshSettings();
    const manager = new TaskManager(new DataStore(freshUuid()), settings);
    const manual = await manager.addTask('Manual', 5, 1);
    assertEqual((await manager.countPomodoro(manual.id, false)).completedAt, null);

    const repeated = await manager.addTask('Repeated', 5, 1, true);
    assertEqual((await manager.countPomodoro(repeated.id, true)).completedAt, null);

    const auto = await manager.addTask('Auto', 5, 2);
    manager.setCurrentTask(auto.id);
    assertEqual((await manager.countPomodoro(auto.id, true)).completedAt, null);
    assert((await manager.countPomodoro(auto.id, true)).completedAt, 'the task stayed open');
    assertEqual(settings.get_string('current-task-id'), '');
});

await run('tasks');
