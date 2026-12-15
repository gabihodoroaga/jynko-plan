import { Component, input, model, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { YokoIconComponent } from '../../../shared/icons/yoko-icon.component';
import { addPendingFiles, formatFileSize, isLeavingDropArea } from '../../../shared/utils/pending-attachments';

/**
 * Attachments section of the Create work item dialog (PLAN-28), shown just below the description
 * like the Attachments section of the work item page.
 * Files are only queued here; the dialog uploads them once the work item has been created.
 */
@Component({
  selector: 'app-pending-attachments',
  standalone: true,
  imports: [CommonModule, YokoIconComponent],
  template: `
    <div
      class="space-y-2"
      data-testid="create-item-attachments"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onDrop($event)"
    >
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-medium text-[#4B5563]">
          Attachments ({{ files().length }}) <span class="font-normal text-[#6B7280]">(optional)</span>
        </span>
        <input
          #fileInput
          type="file"
          multiple
          class="hidden"
          aria-label="Choose files to attach to the new work item"
          data-testid="create-item-attachment-input"
          (change)="onFileInputChange($event)"
        />
        <button
          type="button"
          (click)="fileInput.click()"
          [disabled]="disabled()"
          aria-label="Attach files to new work item"
          class="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] disabled:opacity-50 disabled:cursor-not-allowed text-[#4B5563] text-xs font-medium transition-colors"
        >
          <svg class="w-3.5 h-3.5 text-[#6B7280]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
          <span>Attach file</span>
        </button>
      </div>

      @if (rejected().length > 0) {
        <div role="alert" class="px-2.5 py-1.5 text-xs text-[#C92A2A] bg-[#FFF5F5] border border-[#FFC9C9] rounded-[4px]">
          Not added: {{ rejected().join('; ') }}
        </div>
      }

      @if (files().length > 0) {
        <ul class="grid grid-cols-1 sm:grid-cols-2 gap-2" data-testid="create-item-attachment-list">
          @for (file of files(); track $index) {
            <li
              class="flex items-center justify-between gap-2 p-2 rounded-[4px] border bg-white"
              [ngClass]="failed().includes(file.name) ? 'border-[#FFC9C9]' : 'border-[#ECEEF2]'"
              data-testid="create-item-attachment"
            >
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-8 h-8 rounded-[4px] border border-[#ECEEF2] bg-[#F9FAFB] text-[#4B5563] shrink-0 flex items-center justify-center font-mono text-[10px] font-medium">
                  {{ extension(file.name) }}
                </div>
                <div class="min-w-0">
                  <div class="text-xs font-medium text-[#111827] truncate" [title]="file.name">{{ file.name }}</div>
                  <div class="text-[11px] font-mono tabular-nums" [ngClass]="failed().includes(file.name) ? 'text-[#C92A2A]' : 'text-[#6B7280]'">
                    {{ formatSize(file.size) }}{{ failed().includes(file.name) ? ' · upload failed' : '' }}
                  </div>
                </div>
              </div>
              <button
                type="button"
                (click)="remove($index)"
                [disabled]="disabled()"
                [attr.aria-label]="'Remove attachment ' + file.name"
                class="p-1.5 rounded-[4px] text-[#4B5563] hover:text-[#C92A2A] hover:bg-[#FFF5F5] disabled:opacity-50 transition-colors"
              >
                <app-yoko-icon name="trash" [size]="16" />
              </button>
            </li>
          }
        </ul>
      } @else {
        <div
          [ngClass]="isDragOver() ? 'border-[#3B5BDB] bg-[#EDF2FF]' : 'border-[#D1D5DB] bg-[#F9FAFB]'"
          class="p-3 rounded-[4px] border border-dashed text-center transition-colors"
        >
          <p class="text-xs text-[#6B7280]">Drop files here or use Attach file. Max 25 MB per file.</p>
        </div>
      }
    </div>
  `,
})
export class PendingAttachmentsComponent {
  readonly files = model<File[]>([]);
  readonly disabled = input<boolean>(false);
  /** File names whose upload failed after the item was created. */
  readonly failed = input<string[]>([]);

  /** Emitted with a file the user removed from the queue (so the dialog can drop its reference). */
  readonly removed = output<File>();

  readonly rejected = signal<string[]>([]);
  readonly isDragOver = signal<boolean>(false);

  /** Queues `incoming` and returns the files that were actually added. */
  add(incoming: File[]): File[] {
    if (this.disabled() || incoming.length === 0) return [];
    const before = this.files();
    const result = addPendingFiles(before, incoming);
    this.rejected.set(result.rejected);
    this.files.set(result.files);
    return result.files.slice(before.length);
  }

  remove(index: number): void {
    if (this.disabled()) return;
    const file = this.files()[index];
    this.files.set(this.files().filter((_, i) => i !== index));
    this.rejected.set([]);
    if (file) this.removed.emit(file);
  }

  onFileInputChange(event: Event): void {
    const el = event.target as HTMLInputElement;
    if (el.files && el.files.length > 0) {
      this.add(Array.from(el.files));
    }
    el.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.disabled()) this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    // Moving between child elements fires dragleave on the container; only reset when the
    // pointer actually leaves the drop area.
    if (isLeavingDropArea(event.currentTarget, event.relatedTarget)) {
      this.isDragOver.set(false);
    }
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(false);
    if (event.dataTransfer?.files?.length) {
      this.add(Array.from(event.dataTransfer.files));
    }
  }

  extension(name: string): string {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1, dot + 5) : 'file';
  }

  formatSize(bytes: number): string {
    return formatFileSize(bytes);
  }
}
