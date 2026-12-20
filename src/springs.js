// Movement of the buttons in a row. Each one hangs on its own spring and only
// moves another by bumping into it.

const STIFFNESS = 700;
const DAMPING = 36;

// Share of the speed of a hit that the button being hit bounces off with
const BOUNCE = 0.8;

// Slower hits push without a bounce, in pixels per second
const SOFT_HIT = 60;

// Longest step of the simulation, in milliseconds
const STEP = 4;

// Everything has come to rest after being this slow for this long
const REST_SPEED = 1;
const REST_TIME = 50;

// Anything this close to home when it comes to rest is put exactly there
const HOME = 0.1;

export class SpringRow {
    constructor() {
        this.bodies = [];
        this._rooms = [];
        this._leader = 0;
        this._goalX = 0;
        this._goalY = 0;
        this._restTime = 0;
    }

    // How far each button can move before it touches the next one
    set rooms(rooms) {
        this._rooms = rooms;
        while (this.bodies.length <= rooms.length)
            this.bodies.push({x: 0, y: 0, speedX: 0, speedY: 0});
    }

    pull(index, x, y) {
        this._leader = index;
        this._goalX = x;
        this._goalY = y;
    }

    release() {
        this.pull(this._leader, 0, 0);
    }

    // Returns whether anything is still moving
    advance(milliseconds) {
        const steps = Math.ceil(milliseconds / STEP);
        for (let i = 0; i < steps; i++)
            this._step(milliseconds / steps / 1000);

        const resting = this.bodies.every(
            body => Math.abs(body.speedX) < REST_SPEED && Math.abs(body.speedY) < REST_SPEED
        );
        this._restTime = resting ? this._restTime + milliseconds : 0;
        if (this._restTime < REST_TIME)
            return true;

        this._restTime = 0;
        for (const body of this.bodies) {
            if (Math.abs(body.x) < HOME)
                body.x = 0;
            if (Math.abs(body.y) < HOME)
                body.y = 0;
        }
        return false;
    }

    reset() {
        this.release();
        for (const body of this.bodies)
            Object.assign(body, {x: 0, y: 0, speedX: 0, speedY: 0});
    }

    _step(seconds) {
        this.bodies.forEach((body, i) => {
            const goalX = i === this._leader ? this._goalX : 0;
            const goalY = i === this._leader ? this._goalY : 0;
            body.speedX += ((goalX - body.x) * STIFFNESS - body.speedX * DAMPING) * seconds;
            body.speedY += ((goalY - body.y) * STIFFNESS - body.speedY * DAMPING) * seconds;
            body.x += body.speedX * seconds;
            body.y += body.speedY * seconds;
        });

        for (let i = this._leader + 1; i < this.bodies.length; i++)
            this._push(this.bodies[i - 1], this.bodies[i], this._rooms[i - 1], 1);
        for (let i = this._leader - 1; i >= 0; i--)
            this._push(this.bodies[i + 1], this.bodies[i], this._rooms[i], -1);
    }

    _push(pusher, body, room, direction) {
        const overlap = (pusher.x - body.x) * direction - room;
        if (overlap <= 0)
            return;

        body.x += overlap * direction;
        const impact = (pusher.speedX - body.speedX) * direction;
        if (impact > 0) {
            const bounce = impact > SOFT_HIT ? impact * BOUNCE : 0;
            body.speedX = pusher.speedX + bounce * direction;
        }
    }
}
