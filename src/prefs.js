import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {DataStore} from './dataStore.js';
import {StatsTracker} from './statsTracker.js';
import {TaskManager} from './taskManager.js';
import {createAboutPage} from './prefs/aboutPage.js';
import {createAppearancePage} from './prefs/appearancePage.js';
import {createBehaviorPage} from './prefs/behaviorPage.js';
import {createFocusPage} from './prefs/focusPage.js';
import {createStatsPage} from './prefs/statsPage.js';
import {createTasksPage} from './prefs/tasksPage.js';

export default class PomodoroPreferences extends ExtensionPreferences {
    // @ts-expect-error GNOME 45 and 46 don't wait for a promise
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const dataStore = new DataStore(this.metadata.uuid);
        dataStore.load();
        const statsTracker = new StatsTracker(dataStore);
        const taskManager = new TaskManager(dataStore, settings);

        Gtk.IconTheme.get_for_display(window.get_display())
            .add_search_path(this.dir.get_child('assets').get_child('icons').get_path());

        window.set_default_size(600, 800);
        window.add(createBehaviorPage(window, settings));
        window.add(createFocusPage(window, settings));
        window.add(createStatsPage(statsTracker));
        window.add(createTasksPage(window, settings, dataStore, taskManager));
        window.add(createAppearancePage(settings));
        window.add(createAboutPage(window, this.metadata, this.dir));
    }
}
