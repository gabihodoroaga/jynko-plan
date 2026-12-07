// Unit tests for CopyButtonComponent text resolution (PLAN-25), run with `npm run test:unit`.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CopyButtonComponent } from './copy-button.component';

test('copy button copies the static text input when no source is given', () => {
  const btn = new CopyButtonComponent();
  btn.text = 'hello';
  assert.equal(btn.resolveText(), 'hello');
  btn.text = null;
  assert.equal(btn.resolveText(), '');
});

test('copy button reads the live value of its source field at click time', () => {
  const btn = new CopyButtonComponent();
  const field = { value: 'initial' };
  btn.text = 'ignored';
  btn.source = field;
  assert.equal(btn.resolveText(), 'initial');
  field.value = 'edited, not yet saved';
  assert.equal(btn.resolveText(), 'edited, not yet saved');
});

test('copy button writes the resolved value to the clipboard and flags copied', async () => {
  const written: string[] = [];
  const nav = globalThis as unknown as { navigator?: unknown };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: { writeText: async (v: string) => void written.push(v) } },
  });
  try {
    const btn = new CopyButtonComponent();
    btn.source = { value: 'https://example.com/repo.git' };
    await btn.copy({ stopPropagation: () => {} } as unknown as Event);
    assert.deepEqual(written, ['https://example.com/repo.git']);
    assert.equal(btn.copied(), true);
    btn.ngOnDestroy();
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete nav.navigator;
  }
});
