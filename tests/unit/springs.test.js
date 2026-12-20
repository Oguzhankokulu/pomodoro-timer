import {SpringRow} from '../../src/springs.js';
import {assert, assertEqual, run, test} from './harness.js';

const FRAME = 16;

function settle(springs, onFrame = () => {}) {
    let frames = 0;
    while (springs.advance(FRAME)) {
        onFrame();
        assert(++frames < 200, 'never comes to rest');
    }
}

const near = (a, b, margin = 0.1) => Math.abs(a - b) <= margin;

test('a button moves alone until it touches its neighbor', () => {
    const springs = new SpringRow();
    springs.rooms = [8, 8];
    springs.pull(1, 6, 3);
    settle(springs, () => {
        assertEqual([springs.bodies[0].x, springs.bodies[0].y], [0, 0]);
        assertEqual([springs.bodies[2].x, springs.bodies[2].y], [0, 0]);
    });
    assert(near(springs.bodies[1].x, 6) && near(springs.bodies[1].y, 3), 'reaches the pointer');
});

test('a neighbor starts moving only when it is hit', () => {
    const springs = new SpringRow();
    springs.rooms = [8, 8];
    springs.pull(1, 12, 4);
    let hit = false;
    settle(springs, () => {
        hit ||= springs.bodies[1].x >= 8;
        if (!hit)
            assertEqual(springs.bodies[2].x, 0);
        assertEqual(springs.bodies[0].x, 0);
        assertEqual(springs.bodies[2].y, 0);
    });
    assert(near(springs.bodies[2].x, 4), `pushed by ${springs.bodies[2].x}`);
});

test('pushing works in both directions and passes on down the row', () => {
    const springs = new SpringRow();
    springs.rooms = [3, 8];
    springs.pull(2, -15, 0);
    settle(springs);
    assert(near(springs.bodies[1].x, -7), `middle at ${springs.bodies[1].x}`);
    assert(near(springs.bodies[0].x, -4), `first at ${springs.bodies[0].x}`);
});

test('buttons never overlap, even when the pointer jumps between them', () => {
    const springs = new SpringRow();
    springs.rooms = [8, 8];
    const pulls = [[1, 12], [2, -12], [1, 12], [0, 12], [1, -12], [2, 12], [1, 12], [2, -12]];
    for (let i = 0; i < 400; i++) {
        if (i % 7 === 0)
            springs.pull(...pulls[(i / 7) % pulls.length], 0);
        const before = springs.bodies.map(body => body.x);
        springs.advance(i % 3 === 0 ? 33 : 7);
        const [a, b, c] = springs.bodies.map(body => body.x);
        assert(a - b <= 8.001 && b - c <= 8.001, `overlap at ${i}: ${a}, ${b}, ${c}`);
        assert(springs.bodies.every((body, n) => Math.abs(body.x - before[n]) < 12), `jump at ${i}`);
    }
});

test('everything returns exactly home after the pointer leaves', () => {
    const springs = new SpringRow();
    springs.rooms = [8, 8];
    springs.pull(1, 12, 5);
    settle(springs);
    springs.release();
    settle(springs);
    assertEqual(springs.bodies.map(body => [body.x, body.y]), [[0, 0], [0, 0], [0, 0]]);
});

test('moving again after a rest works, even if the first frame takes no time', () => {
    const springs = new SpringRow();
    springs.rooms = [8, 8];
    springs.pull(1, 5, 0);
    settle(springs);
    springs.release();
    settle(springs);

    springs.pull(1, 12, 0);
    assert(springs.advance(0), 'stopped on the first frame');
    settle(springs);
    assert(near(springs.bodies[1].x, 12), `reached ${springs.bodies[1].x}`);
});

test('buttons that are not touched rest exactly at home', () => {
    const springs = new SpringRow();
    springs.rooms = [8, 8];
    springs.pull(1, -12, 5);
    settle(springs);
    springs.pull(2, 11, 0);
    settle(springs);
    const [first, middle] = springs.bodies;
    assertEqual([first.x, first.y, middle.x, middle.y], [0, 0, 0, 0]);
});

test('a single button without neighbors works', () => {
    const springs = new SpringRow();
    springs.rooms = [];
    springs.pull(0, 5, -3);
    settle(springs);
    assert(near(springs.bodies[0].x, 5) && near(springs.bodies[0].y, -3), 'reaches the pointer');
});

await run('springs');
