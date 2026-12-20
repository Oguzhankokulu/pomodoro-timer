import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

const RealDate = Date;
const tests = [];

/**
 * Registers a test. It may be async.
 *
 * @param {string} name
 * @param {Function} body
 */
export function test(name, body) {
    tests.push({name, body});
}

/**
 *
 * @param {boolean} condition
 * @param {string} message
 */
export function assert(condition, message = 'assertion failed') {
    if (!condition)
        throw new Error(message);
}

/**
 * Compares values by their JSON form.
 *
 * @param {*} actual
 * @param {*} expected
 * @param {string} message
 */
export function assertEqual(actual, expected, message = '') {
    const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
    if (a !== e)
        throw new Error(`${message} expected ${e}, got ${a}`.trim());
}

/**
 * Makes `new Date()` and `Date.now()` start from the given time, moving
 * forward one millisecond per call.
 *
 * @param {string} iso
 */
export function setNow(iso) {
    let now = RealDate.parse(iso);
    globalThis.Date = class extends RealDate {
        constructor(...args) {
            if (args.length)
                super(...args);
            else
                super(now++);
        }

        static now() {
            return now++;
        }
    };
}

/**
 * Returns the extension settings with every key back at its default.
 */
export function freshSettings() {
    const settings = new Gio.Settings({
        schema_id: 'org.gnome.shell.extensions.pomodoro-timer',
    });
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);
    return settings;
}

/**
 * Returns a data directory name no other test uses.
 */
export function freshUuid() {
    return `test-${GLib.uuid_string_random()}`;
}

/**
 * Waits until the condition holds, or fails after the timeout.
 *
 * @param {Function} condition
 * @param {number} timeoutMs
 */
export function until(condition, timeoutMs = 5000) {
    const start = GLib.get_monotonic_time();
    return new Promise((resolve, reject) => {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            if (condition()) {
                resolve();
                return GLib.SOURCE_REMOVE;
            }
            if (GLib.get_monotonic_time() - start > timeoutMs * 1000) {
                reject(new Error('timed out'));
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    });
}

/**
 * Runs every registered test and exits with 1 if any failed.
 *
 * @param {string} suite
 */
export async function run(suite) {
    let failed = 0;
    for (const {name, body} of tests) {
        globalThis.Date = RealDate;
        try {
            // eslint-disable-next-line no-await-in-loop
            await body();
            print(`ok   ${suite}: ${name}`);
        } catch (e) {
            failed++;
            print(`FAIL ${suite}: ${name}\n     ${e.message}`);
        }
    }
    System.exit(failed ? 1 : 0);
}
