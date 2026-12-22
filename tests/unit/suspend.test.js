import {test, assertEqual, freshSettings, run} from './harness.js';
import {SuspendInhibitor} from '../../src/suspendInhibitor.js';

// Stands in for the session manager and answers when told to
function createInhibitor() {
    const inhibitor = new SuspendInhibitor(freshSettings());
    const held = new Set();
    const replies = [];
    let nextCookie = 1;
    inhibitor._sessionManager = {
        InhibitRemote: (...args) => {
            const cookie = nextCookie++;
            held.add(cookie);
            replies.push(() => args.at(-1)([cookie], null));
        },
        UninhibitRemote: cookie => held.delete(cookie),
    };
    return {inhibitor, held, reply: () => replies.shift()()};
}

test('holds one inhibitor while running and releases it afterwards', () => {
    const {inhibitor, held, reply} = createInhibitor();
    inhibitor.inhibit();
    inhibitor.inhibit();
    reply();
    assertEqual(held.size, 1);
    inhibitor.uninhibit();
    assertEqual(held.size, 0);
});

test('releases an inhibitor whose reply arrives after the timer stopped', () => {
    const {inhibitor, held, reply} = createInhibitor();
    inhibitor.inhibit();
    inhibitor.uninhibit();
    reply();
    assertEqual(held.size, 0);
});

test('keeps only one inhibitor after a quick start, stop and start', () => {
    const {inhibitor, held, reply} = createInhibitor();
    inhibitor.inhibit();
    inhibitor.uninhibit();
    inhibitor.inhibit();
    reply();
    reply();
    assertEqual(held.size, 1);
    inhibitor.uninhibit();
    assertEqual(held.size, 0);
});

await run('suspend');
