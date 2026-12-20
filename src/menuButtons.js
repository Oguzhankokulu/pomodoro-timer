// Buttons of the panel menu, styled for the chosen theme
import Clutter from 'gi://Clutter';
import St from 'gi://St';

// Furthest the text moves toward the pointer, in pixels
const MAGNETIC_OFFSET = 3;

export class MenuButtons {
    constructor(settings) {
        this._settings = settings;
        this.reload();
    }

    reload() {
        this.useSystemTheme = this._settings.get_boolean('use-system-theme');
        this.useCustomColors = this._settings.get_boolean('custom-colors-enabled');
        this._textFollowsPointer = this._settings.get_boolean('text-follows-pointer');
    }

    create(kind, params) {
        const btn = new St.Button(params);
        this.style(btn, kind);
        this._addPressFeedback(btn);
        this._addMagneticLabel(btn);
        return btn;
    }

    style(btn, kind) {
        btn.style_class = this._btnClass(kind);
        if (kind === 'primary' && this.useCustomColors) {
            const background = this._settings.get_string('custom-button-background');
            const text = this._settings.get_string('custom-button-text');
            btn.add_style_class_name('pomodoro-primary-btn-custom');
            btn.set_style(`background-color: ${background}; color: ${text};`);
        } else {
            btn.set_style(null);
        }
    }

    _btnClass(kind) {
        const themed = this.useSystemTheme && !this.useCustomColors;
        switch (kind) {
        case 'primary':
            return themed ? 'button default pomodoro-primary-btn-themed' : 'pomodoro-primary-btn';
        case 'icon':
            return `pomodoro-icon-btn ${themed ? 'button' : 'pomodoro-neutral-btn'}`;
        case 'check':
            return 'pomodoro-check-btn';
        default:
            return 'pomodoro-flat-btn';
        }
    }

    _addPressFeedback(btn) {
        btn.set_pivot_point(0.5, 0.5);
        btn.connect('notify::pressed', () => {
            const scale = btn.pressed ? 0.97 : 1;
            btn.ease({
                scale_x: scale,
                scale_y: scale,
                duration: 120,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        });
    }

    _addMagneticLabel(btn) {
        btn.connect('motion-event', (actor, event) => {
            if (!this._textFollowsPointer || !btn.hover || !St.Settings.get().enable_animations)
                return Clutter.EVENT_PROPAGATE;

            const [, x, y] = btn.transform_stage_point(...event.get_coords());
            btn.child.translation_x = (x / btn.width - 0.5) * 2 * MAGNETIC_OFFSET;
            btn.child.translation_y = (y / btn.height - 0.5) * 2 * MAGNETIC_OFFSET;
            return Clutter.EVENT_PROPAGATE;
        });
        btn.connect('notify::hover', () => {
            if (btn.hover) {
                btn.child.remove_transition('translation-x');
                btn.child.remove_transition('translation-y');
                return;
            }

            btn.child.ease({
                translation_x: 0,
                translation_y: 0,
                duration: 150,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        });
    }
}
