// Unit tests for isBackdropMouseDown (PLAN-19), run with `npm run test:unit` (tsc + node:test, no browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBackdropMouseDown } from './backdrop';

const backdrop = { id: 'backdrop' } as unknown as EventTarget;
const panelChild = { id: 'title-input' } as unknown as EventTarget;

test('primary-button mousedown directly on the backdrop dismisses', () => {
  assert.equal(isBackdropMouseDown({ target: backdrop, currentTarget: backdrop, button: 0 }), true);
});

test('mousedown inside the panel (bubbled to the backdrop) does not dismiss', () => {
  assert.equal(isBackdropMouseDown({ target: panelChild, currentTarget: backdrop, button: 0 }), false);
});

test('secondary / middle button mousedown on the backdrop does not dismiss', () => {
  assert.equal(isBackdropMouseDown({ target: backdrop, currentTarget: backdrop, button: 1 }), false);
  assert.equal(isBackdropMouseDown({ target: backdrop, currentTarget: backdrop, button: 2 }), false);
});

test('missing target never dismisses', () => {
  assert.equal(isBackdropMouseDown({ target: null, currentTarget: null, button: 0 }), false);
});
