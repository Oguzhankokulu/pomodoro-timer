// Current task and task picker in the panel menu
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export class TaskSection extends PopupMenu.PopupMenuSection {
    constructor(taskManager, buttons) {
        super();
        this._taskManager = taskManager;
        this._buttons = buttons;
        this._build();
    }

    queueRebuild() {
        if (this._rebuildId)
            return;
        this._rebuildId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._rebuildId = null;
            this._build();
            return GLib.SOURCE_REMOVE;
        });
    }

    _build() {
        this.removeAll();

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

            const completeBtn = this._buttons.create('check', {
                child: new St.Icon({icon_name: 'object-select-symbolic', icon_size: 12}),
                accessible_name: 'Complete Task',
                y_align: Clutter.ActorAlign.CENTER,
            });
            completeBtn.connect('clicked', () => {
                this._taskManager.completeTask(currentTask.id);
                this.queueRebuild();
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

            this._buttons.addMagnetism(taskInfoBox);
            taskInfoItem.add_child(taskInfoBox);
            this.addMenuItem(taskInfoItem);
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
                    this.queueRebuild();
                });
                changeItem.menu.addMenuItem(taskItem);
            }

            if (currentTask) {
                changeItem.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
                const clearItem = new PopupMenu.PopupMenuItem('No Task');
                clearItem.connect('activate', () => {
                    this._taskManager.setCurrentTask('');
                    this.queueRebuild();
                });
                changeItem.menu.addMenuItem(clearItem);
            }

            this.addMenuItem(changeItem);
        } else if (!currentTask) {
            const emptyItem = new PopupMenu.PopupMenuItem('No tasks', {reactive: false});
            emptyItem.setSensitive(false);
            this.addMenuItem(emptyItem);
        }
    }

    destroy() {
        if (this._rebuildId) {
            GLib.source_remove(this._rebuildId);
            this._rebuildId = null;
        }
        super.destroy();
    }
}
