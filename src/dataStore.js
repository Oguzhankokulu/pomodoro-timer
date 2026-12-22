import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

// Shared by every store, so that a change still being saved when the extension
// is turned off is not overwritten when it is turned on again
let queue = Promise.resolve();

// Tasks and sessions, stored in one JSON file. The shell and the preferences
// window both write it, so every change starts from what is on disk.
export class DataStore {
    constructor(extensionUuid) {
        const dataDir = GLib.build_filenamev([
            GLib.get_user_data_dir(), extensionUuid,
        ]);
        GLib.mkdir_with_parents(dataDir, 0o755);
        this._file = Gio.File.new_for_path(
            GLib.build_filenamev([dataDir, 'data.json'])
        );
        this._data = {sessions: [], tasks: []};
        this.onLoaded = null;
    }

    load() {
        return this._enqueue(() => this._read());
    }

    // Resolves to what change returns, or to undefined if the file can't be used
    update(change) {
        return this._enqueue(async () => {
            await this._read();
            const result = change(this._data);
            await this._write();
            return result;
        });
    }

    getData() {
        return this._data;
    }

    _enqueue(step) {
        queue = queue.then(step).then(result => {
            this.onLoaded?.();
            return result;
        }).catch(e => {
            console.error(`Pomodoro: failed to access data.json: ${e.message}`);
        });
        return queue;
    }

    async _read() {
        let contents;
        try {
            [contents] = await this._file.load_contents_async(null);
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                throw e;
            this._data = {sessions: [], tasks: []};
            return;
        }

        let data = null;
        try {
            data = JSON.parse(new TextDecoder().decode(contents));
        } catch (e) {
            console.warn(`Pomodoro: corrupted data.json, resetting: ${e.message}`);
        }
        this._data = {
            ...data,
            sessions: Array.isArray(data?.sessions) ? data.sessions : [],
            tasks: Array.isArray(data?.tasks) ? data.tasks : [],
        };
    }

    async _write() {
        const json = JSON.stringify(this._data, null, 2);
        await this._file.replace_contents_bytes_async(
            new GLib.Bytes(new TextEncoder().encode(json)),
            null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION,
            null
        );
    }
}
