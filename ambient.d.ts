import '@girs/gjs';
import '@girs/gjs/dom';
import '@girs/gnome-shell/ambient';
import '@girs/gnome-shell/extensions/global';
import '@girs/gst-1.0/ambient';

// Signals the type packages don't know: the timer's own, and the dialog's
declare module '@girs/gobject-2.0/gobject-2.0' {
    export namespace GObject {
        export namespace Object {
            interface SignalSignatures {
                tick: (remaining: number) => void;
                'state-changed': (oldState: string, newState: string) => void;
                'interval-changed': (intervalType: string) => void;
                'interval-completed': (intervalType: string) => void;
                'set-completed': () => void;
                closed: () => void;
            }
        }
    }
}
