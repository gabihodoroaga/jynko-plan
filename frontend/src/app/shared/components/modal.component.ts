import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { YokoIconComponent } from '../icons/yoko-icon.component';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [CommonModule, YokoIconComponent],
  template: `
    <dialog
      #dialogEl
      [attr.closedby]="'any'"
      [attr.aria-labelledby]="titleId"
      (close)="onNativeClose()"
      class="w-[calc(100vw-1.5rem)] sm:w-full max-h-[90dvh] overflow-y-auto rounded-[6px] bg-white border border-[#D1D5DB] p-0 text-[#111827]"
      [ngClass]="maxWidth"
    >
      <div class="flex items-center justify-between px-4 py-3 bg-[#F9FAFB] border-b border-[#ECEEF2]">
        <h2 [id]="titleId" class="text-[15px] font-semibold tracking-[-0.025em] text-[#111827]">{{ title }}</h2>
        <button
          type="button"
          (click)="close()"
          class="inline-flex items-center justify-center p-1 rounded-[4px] text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors"
          aria-label="Close modal"
        >
          <app-yoko-icon name="cross" [size]="16"></app-yoko-icon>
        </button>
      </div>
      <div class="p-4">
        <ng-content></ng-content>
      </div>
    </dialog>
  `,
})
export class ModalComponent implements AfterViewInit, OnChanges {
  @Input() isOpen = false;
  @Input() title = 'Dialog';
  @Input() maxWidth = 'max-w-lg';
  @Output() closed = new EventEmitter<void>();

  @ViewChild('dialogEl') dialogRef?: ElementRef<HTMLDialogElement>;

  readonly titleId = `dialog-title-${Math.random().toString(36).slice(2, 9)}`;

  ngAfterViewInit(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;

    // Fallback for browsers without native <dialog closedby="any"> support
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', (event: MouseEvent) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      });
    }

    this.syncOpenState();
  }

  ngOnChanges(_changes: SimpleChanges): void {
    this.syncOpenState();
  }

  close(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      this.closed.emit();
    }
  }

  onNativeClose(): void {
    this.closed.emit();
  }

  private syncOpenState(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    if (this.isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!this.isOpen && dialog.open) {
      dialog.close();
    }
  }
}
