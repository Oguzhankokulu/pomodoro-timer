// Buttons of the panel menu, styled for the chosen theme
import Clutter from 'gi://Clutter';
import St from 'gi://St';

// Furthest a button leans toward the pointer, as a share of its height
const LEAN = 1 / 6;

// How much of that movement each next button in the row follows with
const FOLLOW = 0.5;

export class MenuButtons {
    constructor(settings) {
        this._settings = settings;
        this.reload();
    }

    reload() {
        this.useSystemTheme = this._settings.get_boolean('use-system-theme');
        this.useCustomColors = this._settings.get_boolean('custom-colors-enabled');
        this._magnetic = this._settings.get_boolean('magnetic-buttons');
    }

    create(kind, params) {
        const btn = new St.Button(params);
        this.style(btn, kind);
        this._addPressFeedback(btn);
        this._addMagnetism(btn);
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

    _addMagnetism(btn) {
        btn.connect('notify::hover', () => this._followPointer(btn));
        btn.connect('motion-event', () => {
            this._followPointer(btn);
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _followPointer(btn) {
        if (!btn.hover) {
            this._leanRow(btn, 0, 0, 300, Clutter.AnimationMode.EASE_OUT_BACK);
            return;
        }
        if (!this._magnetic || !St.Settings.get().enable_animations)
            return;

        // Measured from where the button rests, not from where it leans
        const [pointerX, pointerY] = global.get_pointer();
        const [, x, y] = btn.get_parent().transform_stage_point(pointerX, pointerY);
        const box = btn.allocation;
        const reach = btn.height * LEAN;
        this._leanRow(
            btn,
            reach * fromCenter(x, box.x1, box.x2),
            reach * fromCenter(y, box.y1, box.y2),
            120,
            Clutter.AnimationMode.EASE_OUT_QUAD
        );
    }

    _leanRow(btn, x, y, duration, mode) {
        const row = btn.get_parent().get_children().filter(child => child instanceof St.Button);
        const index = row.indexOf(btn);
        row.forEach((button, i) => {
            const share = FOLLOW ** Math.abs(i - index);
            button.ease({
                translation_x: x * share,
                translation_y: y * share,
                duration,
                mode,
            });
        });
    }
}

/**
 * Returns -1 at the start, 0 in the middle and 1 at the end.
 *
 * @param {number} position
 * @param {number} start
 * @param {number} end
 */
function fromCenter(position, start, end) {
    const offset = (position - start) / (end - start) * 2 - 1;
    return Math.max(-1, Math.min(1, offset));
}
