import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {TaskDefaults} from '../constants.js';
import {onSettingChanged} from './rows.js';

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {import('gi://Gio').default.Settings} settings
 * @param {import('../dataStore.js').DataStore} dataStore
 * @param {import('../taskManager.js').TaskManager} taskManager
 */
export function createTasksPage(window, settings, dataStore, taskManager) {
    const page = new Adw.PreferencesPage({
        title: 'Tasks',
        icon_name: 'view-list-symbolic',
    });

    // Add task group
    const addGroup = new Adw.PreferencesGroup({
        title: 'Add Task',
    });
    page.add(addGroup);

    const titleEntry = new Adw.EntryRow({title: 'Task Title'});
    addGroup.add(titleEntry);

    const difficultyRow = new Adw.SpinRow({
        title: 'Difficulty',
        subtitle: '1 (easy) to 10 (hard)',
        adjustment: new Gtk.Adjustment({
            lower: TaskDefaults.MIN_DIFFICULTY,
            upper: TaskDefaults.MAX_DIFFICULTY,
            step_increment: 1,
            value: TaskDefaults.DEFAULT_DIFFICULTY,
        }),
    });
    addGroup.add(difficultyRow);

    const estimateRow = new Adw.SpinRow({
        title: 'Estimated Pomodoros',
        adjustment: new Gtk.Adjustment({
            lower: TaskDefaults.MIN_ESTIMATED_POMODOROS,
            upper: TaskDefaults.MAX_ESTIMATED_POMODOROS,
            step_increment: 1,
            value: TaskDefaults.DEFAULT_ESTIMATED_POMODOROS,
        }),
    });
    addGroup.add(estimateRow);

    const repeatedRow = new Adw.SwitchRow({
        title: 'Repeated Task',
        subtitle: 'Task stays active with progress reset on completion',
    });
    addGroup.add(repeatedRow);

    const addBtnRow = new Adw.ActionRow();
    const addBtn = new Gtk.Button({
        label: 'Add Task',
        css_classes: ['suggested-action'],
        valign: Gtk.Align.CENTER,
        hexpand: true,
    });
    addBtnRow.set_child(addBtn);
    addGroup.add(addBtnRow);

    // Active tasks group
    const activeGroup = new Adw.PreferencesGroup({
        title: 'Active Tasks',
    });
    page.add(activeGroup);

    // Completed tasks group
    const completedGroup = new Adw.PreferencesGroup({
        title: 'History',
    });
    page.add(completedGroup);

    // Track rows for proper removal
    let activeRows = [];
    let completedRows = [];

    const refreshTasks = () => {
        dataStore.load();
        const currentTaskId = settings.get_string('current-task-id');

        // Remove old active rows
        for (const row of activeRows)
            activeGroup.remove(row);
        activeRows = [];

        // Populate active tasks
        const active = taskManager.getActiveTasks();
        for (const task of active) {
            const isCurrent = task.id === currentTaskId;
            const row = new Adw.ActionRow({
                title: `${isCurrent ? '● ' : ''}${task.title}`,
                subtitle: `Difficulty: ${task.difficulty} · Progress: ${task.pomodorosCompleted}/${task.pomodorosEstimated}${isCurrent ? ' · Current' : ''}`,
            });

            if (task.repeated) {
                row.add_prefix(new Gtk.Image({
                    icon_name: 'media-playlist-repeat-symbolic',
                    tooltip_text: 'Repeated Task',
                }));
            }

            const assignBtn = new Gtk.Button({
                icon_name: isCurrent ? 'starred-symbolic' : 'media-playback-start-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: isCurrent ? ['flat', 'accent'] : ['flat'],
                tooltip_text: isCurrent ? 'Current Task' : 'Set as Current',
                sensitive: !isCurrent,
            });
            assignBtn.connect('clicked', () => {
                settings.set_string('current-task-id', task.id);
                refreshTasks();
            });
            row.add_suffix(assignBtn);

            const editBtn = new Gtk.Button({
                icon_name: 'document-edit-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
                tooltip_text: 'Edit',
            });
            editBtn.connect('clicked', () => {
                showEditDialog(window, task, fields => {
                    taskManager.updateTask(task.id, fields);
                    refreshTasks();
                });
            });
            row.add_suffix(editBtn);

            const completeBtn = new Gtk.Button({
                icon_name: 'object-select-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
                tooltip_text: 'Complete',
            });
            completeBtn.connect('clicked', () => {
                taskManager.completeTask(task.id);
                refreshTasks();
            });
            row.add_suffix(completeBtn);

            const deleteBtn = new Gtk.Button({
                icon_name: 'user-trash-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat', 'error'],
                tooltip_text: 'Delete',
            });
            deleteBtn.connect('clicked', () => {
                taskManager.deleteTask(task.id);
                refreshTasks();
            });
            row.add_suffix(deleteBtn);

            activeGroup.add(row);
            activeRows.push(row);
        }

        if (active.length === 0) {
            const emptyRow = new Adw.ActionRow({
                title: 'No active tasks',
                subtitle: 'Add a task above to get started',
            });
            activeGroup.add(emptyRow);
            activeRows.push(emptyRow);
        }

        // Remove old completed rows
        for (const row of completedRows)
            completedGroup.remove(row);
        completedRows = [];

        const done = taskManager.getCompletedTasks();

        if (done.length > 0) {
            const expander = new Adw.ExpanderRow({
                title: `Completed (${done.length})`,
                show_enable_switch: false,
            });

            for (const task of done) {
                const dateStr = new Date(task.completedAt).toLocaleDateString();
                const row = new Adw.ActionRow({
                    title: task.title,
                    subtitle: `Difficulty: ${task.difficulty} · ${task.pomodorosCompleted} pomodoros · ${dateStr}`,
                });

                const editBtn = new Gtk.Button({
                    icon_name: 'document-edit-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat'],
                    tooltip_text: 'Edit',
                });
                editBtn.connect('clicked', () => {
                    showEditDialog(window, task, fields => {
                        taskManager.updateTask(task.id, fields);
                        refreshTasks();
                    });
                });
                row.add_suffix(editBtn);

                const deleteBtn = new Gtk.Button({
                    icon_name: 'user-trash-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat', 'error'],
                    tooltip_text: 'Delete',
                });
                deleteBtn.connect('clicked', () => {
                    taskManager.deleteTask(task.id);
                    refreshTasks();
                });
                row.add_suffix(deleteBtn);

                expander.add_row(row);
            }

            completedGroup.add(expander);
            completedRows.push(expander);
        }
    };

    addBtn.connect('clicked', () => {
        const title = titleEntry.text.trim();
        if (!title)
            return;
        taskManager.addTask(title, difficultyRow.value, estimateRow.value, repeatedRow.active);
        titleEntry.text = '';
        difficultyRow.value = TaskDefaults.DEFAULT_DIFFICULTY;
        estimateRow.value = TaskDefaults.DEFAULT_ESTIMATED_POMODOROS;
        repeatedRow.active = false;
        refreshTasks();
    });

    refreshTasks();

    // Sync with shell process changes (e.g. completing a task from dropdown)
    onSettingChanged(window, settings, 'current-task-id', refreshTasks);

    return page;
}

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {any} task
 * @param {(fields: object) => void} onSave
 */
function showEditDialog(window, task, onSave) {
    const dialog = new Adw.MessageDialog({
        heading: 'Edit Task',
        close_response: 'cancel',
        transient_for: window,
        modal: true,
    });
    dialog.add_response('cancel', 'Cancel');
    dialog.add_response('save', 'Save');
    dialog.set_response_appearance('save', Adw.ResponseAppearance.SUGGESTED);

    const box = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        margin_top: 12,
    });

    const titleEntry = new Adw.EntryRow({title: 'Task Title'});
    titleEntry.text = task.title;
    const titleGroup = new Adw.PreferencesGroup();
    titleGroup.add(titleEntry);
    box.append(titleGroup);

    const difficultyRow = new Adw.SpinRow({
        title: 'Difficulty',
        subtitle: '1 (easy) to 10 (hard)',
        adjustment: new Gtk.Adjustment({
            lower: TaskDefaults.MIN_DIFFICULTY,
            upper: TaskDefaults.MAX_DIFFICULTY,
            step_increment: 1,
            value: task.difficulty,
        }),
    });
    const estimateRow = new Adw.SpinRow({
        title: 'Estimated Pomodoros',
        adjustment: new Gtk.Adjustment({
            lower: TaskDefaults.MIN_ESTIMATED_POMODOROS,
            upper: TaskDefaults.MAX_ESTIMATED_POMODOROS,
            step_increment: 1,
            value: task.pomodorosEstimated,
        }),
    });
    const repeatedRow = new Adw.SwitchRow({
        title: 'Repeated Task',
        subtitle: 'Task stays active with progress reset on completion',
        active: !!task.repeated,
    });
    const fieldsGroup = new Adw.PreferencesGroup();
    fieldsGroup.add(difficultyRow);
    fieldsGroup.add(estimateRow);
    fieldsGroup.add(repeatedRow);
    box.append(fieldsGroup);

    dialog.set_extra_child(box);

    dialog.connect('response', (_dialog, response) => {
        if (response === 'save') {
            const title = titleEntry.text.trim();
            if (title) {
                onSave({
                    title,
                    difficulty: difficultyRow.value,
                    pomodorosEstimated: estimateRow.value,
                    repeated: repeatedRow.active,
                });
            }
        }
    });

    dialog.present();
}
