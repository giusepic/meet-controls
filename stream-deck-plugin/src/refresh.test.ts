import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLookApplier } from './refresh.ts';
import type { LookTarget } from './refresh.ts';

function fake() {
    const calls: string[] = [];
    const target: LookTarget = {
        setImage: async (i) => void calls.push(`image:${i}`),
        setTitle: async (t) => void calls.push(`title:${t === undefined ? '<reset>' : t}`),
    };
    return { calls, target };
}

test('a title is set, then cleared when the look has none', () => {
    const { calls, target } = fake();
    const a = createLookApplier();
    a.apply('k', target, { image: 'i1', title: 'No ext' });
    a.apply('k', target, { image: 'i2', title: undefined });
    assert.deepEqual(calls.filter((c) => c.startsWith('title:')), ['title:No ext', 'title:<reset>']);
});

test('the first title-less look still resets the key', () => {
    const { calls, target } = fake();
    createLookApplier().apply('k', target, { image: 'i', title: undefined });
    assert.deepEqual(calls.filter((c) => c.startsWith('title:')), ['title:<reset>']);
});

test('an unchanged title is not re-sent, but the image always is', () => {
    const { calls, target } = fake();
    const a = createLookApplier();
    a.apply('k', target, { image: 'i1', title: 'No call' });
    a.apply('k', target, { image: 'i2', title: 'No call' });
    assert.deepEqual(calls.filter((c) => c.startsWith('title:')), ['title:No call']);
    assert.deepEqual(calls.filter((c) => c.startsWith('image:')), ['image:i1', 'image:i2']);
});

test('forget makes the next apply re-send the title; keys are tracked separately', () => {
    const { calls, target } = fake();
    const a = createLookApplier();
    a.apply('k', target, { image: 'i', title: 'Fix' });
    a.apply('other', target, { image: 'i', title: 'Fix' });
    a.forget('k');
    a.apply('k', target, { image: 'i', title: 'Fix' });
    assert.equal(calls.filter((c) => c === 'title:Fix').length, 3);
});

test('a rejecting target never throws', () => {
    const a = createLookApplier();
    const target: LookTarget = { setImage: () => Promise.reject(new Error('x')), setTitle: () => Promise.reject(new Error('y')) };
    assert.doesNotThrow(() => a.apply('k', target, { image: 'i', title: 't' }));
});
