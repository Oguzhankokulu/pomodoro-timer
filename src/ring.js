// Progress ring around the remaining time in the menu
import Cairo from 'cairo';
import GObject from 'gi://GObject';
import St from 'gi://St';

// A quarter of a pixel along the ring
const REPAINT_STEP = 1 / 2600;

export const ProgressRing = GObject.registerClass(
    {
        GTypeName: 'PomodoroTimerProgressRing',
        Properties: {
            'progress': GObject.ParamSpec.double(
                'progress', 'progress', 'progress',
                GObject.ParamFlags.READWRITE,
                0, 1, 0
            ),
        },
    },
    class ProgressRing extends St.DrawingArea {
        constructor(params) {
            super({style_class: 'pomodoro-ring', ...params});
            this._progress = 0;
            this._paintedProgress = 0;
        }

        get progress() {
            return this._progress;
        }

        set progress(value) {
            if (this._progress === value)
                return;

            this._progress = value;
            this.notify('progress');
            if (value === 0 || Math.abs(value - this._paintedProgress) >= REPAINT_STEP)
                this.queue_repaint();
        }

        vfunc_repaint() {
            this._paintedProgress = this._progress;

            const node = this.get_theme_node();
            const lineWidth = node.get_length('-ring-width');
            const [width, height] = this.get_surface_size();
            const radius = (Math.min(width, height) - lineWidth) / 2;

            const cr = this.get_context();
            cr.translate(width / 2, height / 2);
            cr.rotate(-Math.PI / 2);
            cr.setLineWidth(lineWidth);
            cr.setLineCap(Cairo.LineCap.ROUND);

            this._drawArc(cr, radius, 1, node.get_color('-ring-track-color'));
            if (this._progress > 0)
                this._drawArc(cr, radius, this._progress, node.get_color('-ring-color'));

            cr.$dispose();
        }

        _drawArc(cr, radius, fraction, color) {
            cr.setSourceRGBA(
                color.red / 255,
                color.green / 255,
                color.blue / 255,
                color.alpha / 255
            );
            cr.arc(0, 0, radius, 0, fraction * 2 * Math.PI);
            cr.stroke();
        }
    }
);
