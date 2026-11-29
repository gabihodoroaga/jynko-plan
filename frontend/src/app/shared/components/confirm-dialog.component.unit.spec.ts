// Unit tests for ConfirmDialogComponent and ModalComponent dismiss guards (PLAN-17), run with `npm run test:unit`.
// Partially compiled Angular libraries (e.g. @angular/common) need the JIT compiler outside the CLI build.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { ModalComponent } from './modal.component';

function track(dialog: ConfirmDialogComponent) {
  const events: string[] = [];
  dialog.confirmed.subscribe(() => events.push('confirmed'));
  dialog.cancelled.subscribe(() => events.push('cancelled'));
  return events;
}

test('confirm dialog emits confirmed / cancelled when idle', () => {
  const dialog = new ConfirmDialogComponent();
  const events = track(dialog);
  dialog.onConfirm();
  dialog.onClosed();
  assert.deepEqual(events, ['confirmed', 'cancelled']);
});

test('confirm dialog ignores confirm and dismiss while busy', () => {
  const dialog = new ConfirmDialogComponent();
  const events = track(dialog);
  dialog.busy = true;
  dialog.onConfirm();
  dialog.onClosed();
  assert.deepEqual(events, []);
});

test('non-dismissible modal prevents Escape (cancel) and ignores the close button', () => {
  const modal = new ModalComponent();
  let closed = 0;
  modal.closed.subscribe(() => closed++);
  modal.dismissible = false;

  let prevented = false;
  modal.onNativeCancel({ preventDefault: () => (prevented = true) } as unknown as Event);
  modal.close();

  assert.equal(prevented, true);
  assert.equal(closed, 0);
});

test('dismissible modal lets Escape through and emits closed from the close button', () => {
  const modal = new ModalComponent();
  let closed = 0;
  modal.closed.subscribe(() => closed++);

  let prevented = false;
  modal.onNativeCancel({ preventDefault: () => (prevented = true) } as unknown as Event);
  modal.close();

  assert.equal(prevented, false);
  assert.equal(closed, 1);
});

test('non-dismissible open modal re-opens instead of emitting closed if the browser closes it anyway', () => {
  const modal = new ModalComponent();
  let closed = 0;
  let reopened = 0;
  modal.closed.subscribe(() => closed++);
  modal.dismissible = false;
  modal.isOpen = true;
  modal.dialogRef = { nativeElement: { open: false, showModal: () => reopened++ } } as never;

  modal.onNativeClose();

  assert.equal(reopened, 1);
  assert.equal(closed, 0);
});
