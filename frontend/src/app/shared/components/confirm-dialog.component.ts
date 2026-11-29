import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ModalComponent } from './modal.component';

/**
 * Reusable destructive-action confirmation dialog built on top of <app-modal>.
 * Emits `confirmed` when the user clicks the confirm button and `cancelled`
 * when the dialog is dismissed (Cancel button, close icon, Escape, backdrop).
 * While `busy` is true the dialog cannot be dismissed or confirmed again.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [ModalComponent],
  template: `
    <app-modal [isOpen]="isOpen" [title]="title" maxWidth="max-w-md" [dismissible]="!busy" (closed)="onClosed()">
      <div class="space-y-3" [attr.data-testid]="testId">
        <p class="text-xs text-[#4B5563]">{{ message }}</p>
        @if (error) {
          <div role="alert" class="px-2.5 py-1.5 rounded-[4px] bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {{ error }}
          </div>
        }
        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            (click)="onClosed()"
            [disabled]="busy"
            [attr.aria-label]="cancelAriaLabel"
            class="px-3 py-1.5 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] text-xs font-medium text-[#111827] transition-colors disabled:opacity-50"
          >
            {{ cancelLabel }}
          </button>
          <button
            type="button"
            (click)="onConfirm()"
            [disabled]="busy"
            [attr.aria-label]="confirmAriaLabel"
            class="px-3 py-1.5 rounded-[4px] bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors"
          >
            {{ busy ? busyLabel : confirmLabel }}
          </button>
        </div>
      </div>
    </app-modal>
  `,
})
export class ConfirmDialogComponent {
  @Input() isOpen = false;
  @Input() title = 'Are you sure?';
  @Input() message = '';
  @Input() confirmLabel = 'Delete';
  @Input() busyLabel = 'Deleting…';
  @Input() cancelLabel = 'Cancel';
  @Input() confirmAriaLabel = 'Confirm';
  @Input() cancelAriaLabel = 'Cancel';
  @Input() testId = 'confirm-dialog';
  @Input() busy = false;
  @Input() error: string | null = null;
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  onConfirm(): void {
    if (this.busy) return;
    this.confirmed.emit();
  }

  /** Ignored while busy so an in-flight request's outcome (or error) is never hidden. */
  onClosed(): void {
    if (this.busy) return;
    this.cancelled.emit();
  }
}
