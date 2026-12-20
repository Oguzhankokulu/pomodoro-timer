import Adw from 'gi://Adw';
import Cairo from 'cairo';
import Gdk from 'gi://Gdk';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import {TaskDefaults} from '../constants.js';
import {onSettingChanged} from './rows.js';

const RING_SIZE = 72;
const RING_WIDTH = 6;

/**
 *
 * @param {Adw.PreferencesWindow} window
 * @param {import('gi://Gio').default.Settings} settings
 * @param {import('../dataStore.js').DataStore} dataStore
 * @param {import('../taskManager.js').TaskManager} taskManager
 */
export function createTasksPage(window, settings, dataStore, taskManager) {
    loadStyles();

    const page = new Adw.PreferencesPage({
        title: 'Tasks',
        icon_name: 'view-list-symbolic',
    });
    const currentGroup = new Adw.PreferencesGroup({title: 'Current Task'});
    page.add(currentGroup);
    const nextGroup = new Adw.PreferencesGroup({title: 'Up Next'});
    page.add(nextGroup);
    const completedGroup = new Adw.PreferencesGroup();
    page.add(completedGroup);

    const openRows = new Set();
    let taskRows = [];

    const addTaskRow = (group, row) => {
        group.add(row);
        taskRows.push({group, row});
    };

    // Rows opened by the user stay open when the list is rebuilt
    const rememberOpen = (key, open) => {
        if (open)
            openRows.add(key);
        else
            openRows.delete(key);
    };

    const createExpander = (key, params, fill) => {
        const row = new Adw.ExpanderRow({...params, use_markup: false});
        let filled = false;
        row.connect('notify::expanded', () => {
            rememberOpen(key, row.expanded);
            if (row.expanded && !filled) {
                filled = true;
                fill(row);
            }
        });
        row.expanded = openRows.has(key);
        return row;
    };

    const createDetails = (task, onChanged) => createDetailRows(task, fields => {
        Object.assign(task, taskManager.updateTask(task.id, fields));
        onChanged();
    }, () => {
        taskManager.deleteTask(task.id);
        refresh();
    });

    const complete = task => {
        taskManager.completeTask(task.id);
        refresh();
    };

    const addCurrentTask = task => {
        const {card, editButton, update} = createCurrentCard(task, () => complete(task));
        addTaskRow(currentGroup, card);

        const key = `current-${task.id}`;
        editButton.active = openRows.has(key);
        editButton.connect('toggled', () => rememberOpen(key, editButton.active));
        for (const row of createDetails(task, update)) {
            editButton.bind_property('active', row, 'visible', GObject.BindingFlags.SYNC_CREATE);
            addTaskRow(currentGroup, row);
        }
    };

    const addUpcomingTask = task => {
        const update = () => {
            row.title = task.title;
            row.subtitle = describeProgress(task);
        };
        const row = createExpander(task.id, {}, expander => {
            for (const detail of createDetails(task, update))
                expander.add_row(detail);
        });
        update();

        const checkButton = new Gtk.Button({
            icon_name: 'object-select-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['task-check'],
            tooltip_text: 'Complete Task',
        });
        checkButton.connect('clicked', () => complete(task));
        row.add_prefix(checkButton);

        const startButton = new Gtk.Button({
            icon_name: 'media-playback-start-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat', 'circular'],
            tooltip_text: 'Work on This',
        });
        startButton.connect('clicked', () => taskManager.setCurrentTask(task.id));
        row.add_suffix(startButton);

        addTaskRow(nextGroup, row);
    };

    const createCompletedTask = task => {
        const update = () => {
            row.title = task.title;
            row.subtitle = describeCompleted(task);
        };
        const row = createExpander(task.id, {}, expander => {
            for (const detail of createDetails(task, update))
                expander.add_row(detail);
        });
        update();
        return row;
    };

    const refresh = () => {
        dataStore.load();
        for (const {group, row} of taskRows)
            group.remove(row);
        taskRows = [];

        const currentId = settings.get_string('current-task-id');
        const active = taskManager.getActiveTasks();
        const current = active.find(task => task.id === currentId);
        if (current) {
            addCurrentTask(current);
        } else {
            addTaskRow(currentGroup, new Adw.ActionRow({
                title: 'No current task',
                subtitle: active.length > 0
                    ? 'Press play on a task to work on it'
                    : 'Add a task below to get started',
            }));
        }

        for (const task of active) {
            if (task !== current)
                addUpcomingTask(task);
        }

        const completed = taskManager.getCompletedTasks();
        if (completed.length > 0) {
            const expander = createExpander('completed', {title: 'Completed'}, row => {
                for (const task of completed)
                    row.add_row(createCompletedTask(task));
            });
            expander.add_suffix(new Gtk.Label({
                label: `${completed.length}`,
                css_classes: ['dim-label', 'numeric'],
            }));
            addTaskRow(completedGroup, expander);
        }
    };

    for (const row of createAddRows((title, fields) => {
        taskManager.addTask(title, fields.difficulty, fields.pomodorosEstimated, fields.repeated);
        refresh();
    }))
        nextGroup.add(row);

    refresh();

    // The panel menu can change the current task while this window is open
    onSettingChanged(window, settings, 'current-task-id', refresh);

    return page;
}

/**
 *
 * @param {(title: string, fields: any) => void} onAdd
 */
function createAddRows(onAdd) {
    const entry = new Adw.EntryRow({title: 'Add a Task'});
    const difficultyRow = createDifficultyRow(TaskDefaults.DEFAULT_DIFFICULTY);
    const estimateRow = createEstimateRow(TaskDefaults.DEFAULT_ESTIMATED_POMODOROS);
    const repeatedRow = createRepeatedRow(false);
    const optionRows = [difficultyRow, estimateRow, repeatedRow];

    const add = () => {
        const title = entry.text.trim();
        if (!title)
            return;

        onAdd(title, {
            difficulty: difficultyRow.value,
            pomodorosEstimated: estimateRow.value,
            repeated: repeatedRow.active,
        });
        entry.text = '';
        difficultyRow.value = TaskDefaults.DEFAULT_DIFFICULTY;
        estimateRow.value = TaskDefaults.DEFAULT_ESTIMATED_POMODOROS;
        repeatedRow.active = false;
    };
    entry.connect('entry-activated', add);

    const addButton = new Gtk.Button({
        icon_name: 'list-add-symbolic',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat', 'circular'],
        tooltip_text: 'Add Task',
    });
    addButton.connect('clicked', add);
    entry.add_prefix(addButton);

    const optionsButton = new Gtk.ToggleButton({
        icon_name: 'pan-down-symbolic',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat', 'circular'],
        tooltip_text: 'Task Options',
    });
    entry.add_suffix(optionsButton);

    for (const row of optionRows)
        optionsButton.bind_property('active', row, 'visible', GObject.BindingFlags.SYNC_CREATE);

    return [entry, ...optionRows];
}

/**
 *
 * @param {any} task
 * @param {() => void} onComplete
 */
function createCurrentCard(task, onComplete) {
    const box = new Gtk.Box({
        spacing: 18,
        margin_top: 18,
        margin_bottom: 18,
        margin_start: 18,
        margin_end: 18,
    });

    const ring = new Gtk.DrawingArea({
        content_width: RING_SIZE,
        content_height: RING_SIZE,
        valign: Gtk.Align.CENTER,
        css_classes: ['accent'],
    });
    ring.set_draw_func((_area, cr, width, height) => {
        drawRing(cr, width, height, task.pomodorosCompleted / task.pomodorosEstimated, ring.get_color());
    });
    const countLabel = new Gtk.Label({css_classes: ['heading', 'numeric']});
    const overlay = new Gtk.Overlay({child: ring});
    overlay.add_overlay(countLabel);
    box.append(overlay);

    const column = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 2,
        hexpand: true,
        valign: Gtk.Align.CENTER,
    });
    box.append(column);

    const titleLabel = new Gtk.Label({
        xalign: 0,
        wrap: true,
        wrap_mode: Pango.WrapMode.WORD_CHAR,
        css_classes: ['title-4'],
    });
    column.append(titleLabel);
    const detailsLabel = new Gtk.Label({xalign: 0, css_classes: ['dim-label', 'caption']});
    column.append(detailsLabel);

    const buttons = new Gtk.Box({spacing: 8, margin_top: 8});
    column.append(buttons);
    const completeButton = new Gtk.Button({
        label: 'Complete',
        css_classes: ['suggested-action', 'task-action'],
    });
    completeButton.connect('clicked', onComplete);
    buttons.append(completeButton);
    const editButton = new Gtk.ToggleButton({label: 'Edit', css_classes: ['task-action']});
    buttons.append(editButton);

    const update = () => {
        titleLabel.label = task.title;
        detailsLabel.label = `Difficulty ${task.difficulty}${task.repeated ? ', repeats' : ''}`;
        countLabel.label = `${task.pomodorosCompleted}/${task.pomodorosEstimated}`;
        ring.queue_draw();
    };
    update();

    const card = new Adw.PreferencesRow({activatable: false, child: box});
    return {card, editButton, update};
}

/**
 *
 * @param {any} cr
 * @param {number} width
 * @param {number} height
 * @param {number} progress
 * @param {Gdk.RGBA} color
 */
function drawRing(cr, width, height, progress, color) {
    const radius = (Math.min(width, height) - RING_WIDTH) / 2;
    cr.translate(width / 2, height / 2);
    cr.rotate(-Math.PI / 2);
    cr.setLineWidth(RING_WIDTH);
    cr.setLineCap(Cairo.LineCap.ROUND);

    cr.setSourceRGBA(color.red, color.green, color.blue, 0.2);
    cr.arc(0, 0, radius, 0, 2 * Math.PI);
    cr.stroke();

    if (progress > 0) {
        cr.setSourceRGBA(color.red, color.green, color.blue, 1);
        cr.arc(0, 0, radius, 0, Math.min(progress, 1) * 2 * Math.PI);
        cr.stroke();
    }
    cr.$dispose();
}

/**
 *
 * @param {any} task
 * @param {(fields: object) => void} onChange
 * @param {() => void} onDelete
 */
function createDetailRows(task, onChange, onDelete) {
    const nameRow = new Adw.EntryRow({
        title: 'Name',
        text: task.title,
        show_apply_button: true,
    });
    nameRow.connect('apply', () => {
        const title = nameRow.text.trim();
        if (title)
            onChange({title});
        else
            nameRow.text = task.title;
    });

    const difficultyRow = createDifficultyRow(task.difficulty);
    difficultyRow.connect('notify::value', () => onChange({difficulty: difficultyRow.value}));

    const deleteRow = new Adw.ActionRow({
        title: 'Delete Task',
        activatable: true,
        css_classes: ['error'],
    });
    deleteRow.connect('activated', onDelete);

    if (task.completedAt)
        return [nameRow, difficultyRow, deleteRow];

    const estimateRow = createEstimateRow(task.pomodorosEstimated);
    estimateRow.connect('notify::value', () => onChange({pomodorosEstimated: estimateRow.value}));

    const repeatedRow = createRepeatedRow(task.repeated);
    repeatedRow.connect('notify::active', () => onChange({repeated: repeatedRow.active}));

    return [nameRow, difficultyRow, estimateRow, repeatedRow, deleteRow];
}

/**
 *
 * @param {number} value
 */
function createDifficultyRow(value) {
    return new Adw.SpinRow({
        title: 'Difficulty',
        subtitle: '1 (easy) to 10 (hard)',
        adjustment: new Gtk.Adjustment({
            lower: TaskDefaults.MIN_DIFFICULTY,
            upper: TaskDefaults.MAX_DIFFICULTY,
            step_increment: 1,
            value,
        }),
    });
}

/**
 *
 * @param {number} value
 */
function createEstimateRow(value) {
    return new Adw.SpinRow({
        title: 'Pomodoros',
        subtitle: 'How many sessions you expect it to take',
        adjustment: new Gtk.Adjustment({
            lower: TaskDefaults.MIN_ESTIMATED_POMODOROS,
            upper: TaskDefaults.MAX_ESTIMATED_POMODOROS,
            step_increment: 1,
            value,
        }),
    });
}

/**
 *
 * @param {boolean} active
 */
function createRepeatedRow(active) {
    return new Adw.SwitchRow({
        title: 'Repeat',
        subtitle: 'Stays on the list and starts over when completed',
        active,
    });
}

/**
 *
 * @param {any} task
 */
function describeProgress(task) {
    const unit = task.pomodorosEstimated === 1 ? 'pomodoro' : 'pomodoros';
    return `${task.pomodorosCompleted} of ${task.pomodorosEstimated} ${unit}${task.repeated ? ', repeats' : ''}`;
}

/**
 *
 * @param {any} task
 */
function describeCompleted(task) {
    const unit = task.pomodorosCompleted === 1 ? 'pomodoro' : 'pomodoros';
    return `${task.pomodorosCompleted} ${unit}, ${new Date(task.completedAt).toLocaleDateString()}`;
}

/**
 *
 */
function loadStyles() {
    const cssProvider = new Gtk.CssProvider();
    cssProvider.load_from_string(`
        button.task-check {
            min-width: 20px;
            min-height: 20px;
            padding: 0;
            border: 2px solid alpha(currentColor, 0.4);
            border-radius: 999px;
            background: none;
        }
        button.task-check image {
            -gtk-icon-size: 12px;
            opacity: 0;
        }
        button.task-check:hover,
        button.task-check:focus-visible {
            border-color: @accent_color;
            color: @accent_color;
        }
        button.task-check:hover image,
        button.task-check:focus-visible image {
            opacity: 1;
        }
        button.task-action {
            border-radius: 999px;
            padding: 4px 18px;
        }
    `);
    Gtk.StyleContext.add_provider_for_display(
        Gdk.Display.get_default(),
        cssProvider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
    );
}
