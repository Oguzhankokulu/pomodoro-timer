import {TaskDefaults} from './constants.js';

export class TaskManager {
    constructor(dataStore, settings) {
        this._dataStore = dataStore;
        this._settings = settings;
    }

    addTask(title, difficulty, pomodorosEstimated, repeated = false) {
        const task = {
            id: String(Date.now()),
            title,
            difficulty: clampDifficulty(difficulty || TaskDefaults.DEFAULT_DIFFICULTY),
            createdAt: new Date().toISOString(),
            completedAt: null,
            pomodorosCompleted: 0,
            pomodorosEstimated: pomodorosEstimated || TaskDefaults.DEFAULT_ESTIMATED_POMODOROS,
            repeated,
        };
        return this._dataStore.update(({tasks}) => {
            tasks.push(task);
            return task;
        });
    }

    async completeTask(id) {
        const task = await this._updateTask(id, completeTask);
        this._deselectCompleted(task);
    }

    async deleteTask(id) {
        await this._dataStore.update(data => {
            data.tasks = data.tasks.filter(t => t.id !== id);
        });
        this._deselectTask(id);
    }

    // Resolves to the saved task, which can be ahead of the caller's copy
    updateTask(id, fields) {
        return this._updateTask(id, task => {
            Object.assign(task, fields);
            if (fields.difficulty !== undefined)
                task.difficulty = clampDifficulty(fields.difficulty);
        });
    }

    async countPomodoro(id, autoComplete) {
        const task = await this._updateTask(id, t => {
            t.pomodorosCompleted++;
            if (autoComplete && !t.repeated && t.pomodorosCompleted >= t.pomodorosEstimated)
                completeTask(t);
        });
        this._deselectCompleted(task);
        return task;
    }

    getActiveTasks() {
        return this._dataStore.getData().tasks.filter(t => !t.completedAt);
    }

    getCompletedTasks() {
        return this._dataStore.getData().tasks
            .filter(t => t.completedAt)
            .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    }

    setCurrentTask(id) {
        this._settings.set_string('current-task-id', id);
    }

    getCurrentTask() {
        const id = this._settings.get_string('current-task-id');
        return this._dataStore.getData().tasks.find(t => t.id === id);
    }

    _updateTask(id, change) {
        return this._dataStore.update(({tasks}) => {
            const task = tasks.find(t => t.id === id);
            if (task)
                change(task);
            return task;
        });
    }

    _deselectCompleted(task) {
        if (task?.completedAt)
            this._deselectTask(task.id);
    }

    _deselectTask(id) {
        if (this._settings.get_string('current-task-id') === id)
            this._settings.set_string('current-task-id', '');
    }
}

function completeTask(task) {
    if (task.repeated)
        task.pomodorosCompleted = 0;
    else
        task.completedAt = new Date().toISOString();
}

function clampDifficulty(difficulty) {
    return Math.max(
        TaskDefaults.MIN_DIFFICULTY,
        Math.min(TaskDefaults.MAX_DIFFICULTY, difficulty)
    );
}
