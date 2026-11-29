import { Component, Input, OnDestroy, signal } from '@angular/core';
import { YokoIconComponent } from '../icons/yoko-icon.component';

/**
 * Icon-only button that copies the given raw text to the clipboard.
 * Shows a check icon briefly after a successful copy.
 */
@Component({
  selector: 'app-copy-button',
  standalone: true,
  imports: [YokoIconComponent],
  template: `
    <button
      type="button"
      (click)="copy($event)"
      [attr.aria-label]="label"
      [attr.title]="copied() ? 'Copied!' : label"
      [attr.data-copied]="copied() ? 'true' : null"
      class="inline-flex items-center justify-center w-6 h-6 rounded-[4px] bg-white border border-[#D1D5DB] text-[#4B5563] hover:text-[#2B4EC7] hover:bg-[#F9FAFB] transition-colors"
    >
      @if (copied()) {
        <app-yoko-icon name="check" [size]="16" svgClass="text-[#2B8A3E]"></app-yoko-icon>
      } @else {
        <app-yoko-icon name="copy" [size]="16"></app-yoko-icon>
      }
    </button>
  `,
})
export class CopyButtonComponent implements OnDestroy {
  @Input() text: string | null | undefined = '';
  @Input() label = 'Copy to clipboard';

  readonly copied = signal(false);
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  async copy(event: Event): Promise<void> {
    event.stopPropagation();
    const value = this.text ?? '';
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        this.fallbackCopy(value);
      }
    } catch {
      this.fallbackCopy(value);
    }
    this.copied.set(true);
    if (this.resetTimer) clearTimeout(this.resetTimer);
    this.resetTimer = setTimeout(() => this.copied.set(false), 1500);
  }

  ngOnDestroy(): void {
    if (this.resetTimer) clearTimeout(this.resetTimer);
  }

  private fallbackCopy(value: string): void {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
  }
}
