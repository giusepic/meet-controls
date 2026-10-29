import { test } from 'node:test';
import assert from 'node:assert';

import { REQUEST_EVENT, STATUS_EVENT, isStatusRequest, statusMessage } from './inspector.ts';
import { statusLine } from './settings.ts';
import type { RouterStatus } from './router.ts';

const noExt: RouterStatus = { kind: 'no-extension' };
const busy: RouterStatus = { kind: 'port-busy', port: 2395 };

test('statusMessage carries the event name and the settings.ts status line', () => {
    assert.deepEqual(statusMessage(noExt), { event: STATUS_EVENT, text: statusLine(noExt) });
    assert.deepEqual(statusMessage(busy), { event: 'status', text: statusLine(busy) });
});

test('the message shape is what ui/status.js reads: event and text strings only', () => {
    const m = statusMessage(noExt);
    assert.deepEqual(Object.keys(m).sort(), ['event', 'text']);
    assert.equal(typeof m.text, 'string');
});

test('isStatusRequest accepts exactly the inspector request', () => {
    assert.equal(isStatusRequest({ event: REQUEST_EVENT }), true);
    assert.equal(isStatusRequest({ event: 'getStatus', extra: 1 }), true);
    for (const bad of [null, undefined, 'getStatus', 42, [], {}, { event: 'status' }, { event: 'other' }, { Event: 'getStatus' }]) {
        assert.equal(isStatusRequest(bad), false, JSON.stringify(bad));
    }
});

test('the request and status event names are stable strings shared with ui/status.js', () => {
    assert.equal(REQUEST_EVENT, 'getStatus');
    assert.equal(STATUS_EVENT, 'status');
});
