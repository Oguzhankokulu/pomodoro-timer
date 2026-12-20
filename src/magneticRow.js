// Lets the buttons of a row lean toward the pointer
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {SpringRow} from './springs.js';

// Furthest a button leans, as a share of its height
const LEAN_X = 1 / 3;
const LEAN_Y = 1 / 6;

// Buttons touch once this share of the gap between them has closed
const ROOM = 2 / 3;

export class MagneticRow {
    constructor(row, isEnabled) {
        this._row = row;
        this._isEnabled = isEnabled;
        this._springs = new SpringRow();
        this._children = [];

        this._timeline = new Clutter.Timeline({actor: row, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._move());

        for (const button of row.get_children().filter(child => child instanceof St.Button)) {
            button.connect('notify::hover', () => this._start());
            button.connect('motion-event', () => {
                this._start();
                return Clutter.EVENT_PROPAGATE;
            });
        }
        row.connect('notify::mapped', () => {
            if (!row.mapped)
                this._reset();
        });
    }

    _start() {
        if (!this._row.mapped || this._timeline.is_playing())
            return;

        this._children = this._row.get_children()
            .filter(child => child.visible)
            .sort((a, b) => a.allocation.x1 - b.allocation.x1);
        this._springs.rooms = this._children.slice(1).map((child, i) => {
            const gap = child.allocation.x1 - this._children[i].allocation.x2;
            return Math.max(0, gap * ROOM);
        });
        this._timeline.start();
    }

    _move() {
        const index = this._children.findIndex(child => child instanceof St.Button && child.hover);
        if (index >= 0 && this._isEnabled()) {
            const button = this._children[index];
            const [pointerX, pointerY] = global.get_pointer();
            const [, x, y] = this._row.transform_stage_point(pointerX, pointerY);
            // Measured from where the button rests, not from where it leans
            const box = button.allocation;
            this._springs.pull(
                index,
                button.height * LEAN_X * fromCenter(x, box.x1, box.x2),
                button.height * LEAN_Y * fromCenter(y, box.y1, box.y2)
            );
        } else {
            this._springs.release();
        }

        if (!this._springs.advance(this._timeline.get_delta()))
            this._timeline.stop();
        this._place();
    }

    _reset() {
        this._timeline.stop();
        this._springs.reset();
        this._place();
    }

    _place() {
        this._children.forEach((child, i) => {
            child.translation_x = this._springs.bodies[i].x;
            child.translation_y = this._springs.bodies[i].y;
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
