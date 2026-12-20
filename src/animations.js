// One-shot animations for the panel icon and menu
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const HOP_OFFSET = 4;
const SHAKE_OFFSET = 6;

export class Animations {
    constructor(settings) {
        this._settings = settings;
    }

    get enabled() {
        return St.Settings.get().enable_animations &&
            this._settings.get_boolean('icon-number-animations');
    }

    hop(actor, direction) {
        if (!this.enabled)
            return;

        actor.translation_y = direction * HOP_OFFSET;
        actor.ease({
            translation_y: 0,
            duration: 220,
            mode: Clutter.AnimationMode.EASE_OUT_BACK,
        });
    }

    shake(actor) {
        if (!this.enabled)
            return;

        actor.translation_x = SHAKE_OFFSET;
        actor.ease({
            translation_x: 0,
            duration: 400,
            mode: Clutter.AnimationMode.EASE_OUT_ELASTIC,
        });
    }

    spin(actor) {
        if (!this.enabled)
            return;

        actor.set_pivot_point(0.5, 0.5);
        actor.rotation_angle_z = 360;
        actor.ease({
            rotation_angle_z: 0,
            duration: 400,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    slideIn(actor) {
        if (!this.enabled)
            return;

        actor.opacity = 0;
        actor.translation_y = HOP_OFFSET;
        actor.ease({
            opacity: 255,
            translation_y: 0,
            duration: 180,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    sweep(ring, progress) {
        if (!this.enabled) {
            ring.remove_transition('progress');
            ring.progress = progress;
            return;
        }

        ring.ease_property('progress', progress, {
            duration: 400,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    // Keeps the ring moving until the next tick
    glide(ring, progress, nextProgress) {
        if (!this.enabled) {
            ring.remove_transition('progress');
            ring.progress = progress;
            return;
        }

        ring.ease_property('progress', nextProgress, {
            duration: 1000,
            mode: Clutter.AnimationMode.LINEAR,
        });
    }

    pop(actor) {
        this._settle(actor, 0.9, 0.9);
    }

    squish(actor) {
        this._settle(actor, 1.25, 0.75);
    }

    _settle(actor, scaleX, scaleY) {
        if (!this.enabled)
            return;

        actor.set_pivot_point(0.5, 0.5);
        actor.set_scale(scaleX, scaleY);
        actor.ease({
            scale_x: 1,
            scale_y: 1,
            duration: 300,
            mode: Clutter.AnimationMode.EASE_OUT_BACK,
        });
    }

    // Turns the actor like a coin and calls swap while it is edge-on
    flip(actor, swap) {
        if (!this.enabled) {
            swap();
            return;
        }

        actor.set_pivot_point(0.5, 0.5);
        actor.ease({
            rotation_angle_y: 90,
            translation_y: -HOP_OFFSET,
            duration: 140,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                swap();
                actor.rotation_angle_y = -90;
                actor.ease({
                    rotation_angle_y: 0,
                    translation_y: 0,
                    duration: 260,
                    mode: Clutter.AnimationMode.EASE_OUT_BACK,
                });
            },
        });
    }

    destroy() {
        this._settings = null;
    }
}
