// Unit tests for Scion prompt default resolution and diff (PLAN-26), run with `npm run test:unit`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffLines, promptsDiffer, resolveDefaultPrompt } from './scion-prompts';

const builtin = {
  implement_prompt_template: 'Built-in implement',
  review_prompt_template: 'Built-in review',
  followup_prompt_template: 'Built-in follow-up',
};

test('default prompt prefers the user default from General settings', () => {
  const user = { implement_prompt_template: 'My implement', review_prompt_template: '', followup_prompt_template: '  ' };
  assert.equal(resolveDefaultPrompt('implement', user, builtin), 'My implement');
  assert.equal(resolveDefaultPrompt('review', user, builtin), 'Built-in review');
  assert.equal(resolveDefaultPrompt('followup', user, builtin), 'Built-in follow-up');
  assert.equal(resolveDefaultPrompt('review', null, builtin), 'Built-in review');
  assert.equal(resolveDefaultPrompt('review', null, null), '');
});

test('promptsDiffer ignores line endings and trailing whitespace', () => {
  assert.equal(promptsDiffer('a\r\nb  \n', 'a\nb'), false);
  assert.equal(promptsDiffer('a\nb', 'a\nc'), true);
});

test('diffLines reports unchanged, removed and added lines in order', () => {
  const diff = diffLines('one\ntwo\nthree', 'one\nTWO\nthree\nfour');
  assert.deepEqual(diff, [
    { type: 'same', text: 'one' },
    { type: 'removed', text: 'two' },
    { type: 'added', text: 'TWO' },
    { type: 'same', text: 'three' },
    { type: 'added', text: 'four' },
  ]);
});

test('diffLines handles empty sides', () => {
  assert.deepEqual(diffLines('', ''), []);
  assert.deepEqual(diffLines('', 'x'), [{ type: 'added', text: 'x' }]);
  assert.deepEqual(diffLines('x\n', ''), [{ type: 'removed', text: 'x' }]);
});
