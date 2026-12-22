import Gio from 'gi://Gio';

// Flags of org.gnome.SessionManager.Inhibit
const INHIBIT_SUSPEND = 4;
const INHIBIT_IDLE = 8;

export class SuspendInhibitor {
    constructor(settings) {
        this._settings = settings;
        this._active = false;
        this._cookie = null;

        const DBusSessionManagerIface = `<node>
            <interface name="org.gnome.SessionManager">
                <method name="Inhibit">
                    <arg type="s" direction="in" />
                    <arg type="u" direction="in" />
                    <arg type="s" direction="in" />
                    <arg type="u" direction="in" />
                    <arg type="u" direction="out" />
                </method>
                <method name="Uninhibit">
                    <arg type="u" direction="in" />
                </method>
            </interface>
        </node>`;

        const DBusSessionManagerProxy = /** @type {any} */ (
            Gio.DBusProxy.makeProxyWrapper(DBusSessionManagerIface)
        );

        this._sessionManager = new DBusSessionManagerProxy(
            Gio.DBus.session,
            'org.gnome.SessionManager',
            '/org/gnome/SessionManager'
        );
    }

    inhibit() {
        if (this._active || !this._settings.get_boolean('suspend-inhibitor-enabled'))
            return;

        this._active = true;
        this._sessionManager.InhibitRemote(
            'pomodoro-timer',
            0,
            'Pomodoro Timer is running',
            INHIBIT_IDLE | INHIBIT_SUSPEND,
            (result, error) => {
                if (error) {
                    console.error(`Pomodoro: Failed to add inhibitor: ${error.message}`);
                    this._active = false;
                    return;
                }
                // The timer may have stopped before this reply arrived
                const [cookie] = result;
                if (this._active && this._cookie === null)
                    this._cookie = cookie;
                else
                    this._sessionManager.UninhibitRemote(cookie);
            }
        );
    }

    uninhibit() {
        this._active = false;
        if (this._cookie === null)
            return;

        this._sessionManager.UninhibitRemote(this._cookie);
        this._cookie = null;
    }
}
