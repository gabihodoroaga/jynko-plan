// Unit tests for Create work item dialog pending attachments (PLAN-28), run with `npm run test:unit`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ATTACHMENT_BYTES,
  addPendingFiles,
  createPendingAttachmentRef,
  removePendingAttachmentRef,
  formatFileSize,
  isLeavingDropArea,
  totalFileSize,
} from './pending-attachments';

const f = (name: string, size: number, lastModified = 1) => ({ name, size, lastModified });

test('addPendingFiles appends new files and skips duplicates', () => {
  const a = f('spec.pdf', 1000);
  const b = f('mock.png', 2000);
  const r1 = addPendingFiles([], [a, b]);
  assert.deepEqual(r1.files.map((x) => x.name), ['spec.pdf', 'mock.png']);
  assert.deepEqual(r1.rejected, []);

  // Same file picked again (and duplicated within the same batch) is ignored.
  const r2 = addPendingFiles(r1.files, [f('spec.pdf', 1000), f('notes.txt', 10), f('notes.txt', 10)]);
  assert.deepEqual(r2.files.map((x) => x.name), ['spec.pdf', 'mock.png', 'notes.txt']);

  // Same name but different content (size) is a different file.
  const r3 = addPendingFiles(r2.files, [f('spec.pdf', 1001)]);
  assert.equal(r3.files.length, 4);
});

test('addPendingFiles rejects files over the 25 MB limit', () => {
  const big = f('video.mp4', MAX_ATTACHMENT_BYTES + 1);
  const ok = f('exact.bin', MAX_ATTACHMENT_BYTES);
  const r = addPendingFiles([], [big, ok]);
  assert.deepEqual(r.files.map((x) => x.name), ['exact.bin']);
  assert.deepEqual(r.rejected, ['video.mp4 is larger than 25 MB']);
});

test('formatFileSize and totalFileSize', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(25 * 1024 * 1024), '25 MB');
  assert.equal(totalFileSize([f('a', 1), f('b', 2)]), 3);
});

test('isLeavingDropArea ignores moves onto child elements', () => {
  const child = {};
  const outside = {};
  const container = { contains: (n: unknown) => n === child };
  assert.equal(isLeavingDropArea(container, child), false);
  assert.equal(isLeavingDropArea(container, outside), true);
  // Leaving the window reports no related target.
  assert.equal(isLeavingDropArea(container, null), true);
  assert.equal(isLeavingDropArea(null, child), true);
});

test('createPendingAttachmentRef is unique and escapes brackets', () => {
  const a = createPendingAttachmentRef('spec [v2].pdf');
  const b = createPendingAttachmentRef('spec [v2].pdf');
  assert.notEqual(a, b);
  assert.match(a, /^!\[Attachment spec {2}v2 \.pdf #\d+\]\(\)$/);
});

test('removePendingAttachmentRef removes the reference and its line', () => {
  const ref = '![Attachment a.png #1]()';
  assert.equal(removePendingAttachmentRef(`Intro\n${ref}`, ref), 'Intro');
  assert.equal(removePendingAttachmentRef(`Intro\n${ref}\nEnd`, ref), 'Intro\nEnd');
  assert.equal(removePendingAttachmentRef(`${ref}\nEnd`, ref), 'End');
  assert.equal(removePendingAttachmentRef(ref, ref), '');
  assert.equal(removePendingAttachmentRef('See inline ' + ref + ' here', ref), 'See inline  here');
  assert.equal(removePendingAttachmentRef('No ref', ref), 'No ref');
});
