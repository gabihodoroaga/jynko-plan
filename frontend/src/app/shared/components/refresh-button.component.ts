import { Component, EventEmitter, Input, Output } from '@angular/core';
import { YokoIconComponent } from '../icons/yoko-icon.component';

/**
 * Icon-only refresh button placed on the left of each project page's
 * "+ Add ..." primary action (PLAN-12). It re-fetches the current page's
 * items from the server without navigating away.
 */
@Component({
  selector: 'app-refresh-button',
  standalone: true,
  imports: [YokoIconComponent],
  template: `
    <button
      type="button"
      data-testid="page-refresh-btn"
      [attr.aria-label]="label"
      [attr.aria-busy]="refreshing"
      [title]="label"
      [disabled]="refreshing"
      (click)="refresh.emit()"
      class="min-h-[30px] w-[30px] rounded-[4px] flex items-center justify-center text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] border border-[#D1D5DB] bg-white transition-colors disabled:opacity-60 shrink-0"
    >
      <app-yoko-icon name="refresh" [size]="16" [class.animate-spin]="refreshing" />
    </button>
  `,
})
export class RefreshButtonComponent {
  @Input() label = 'Refresh';
  @Input() refreshing = false;
  @Output() readonly refresh = new EventEmitter<void>();
}
