import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { YokoIconComponent } from '../icons/yoko-icon.component';

export interface DropdownOption {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
}

@Component({
  selector: 'app-dropdown',
  standalone: true,
  imports: [CommonModule, YokoIconComponent],
  template: `
    <div class="relative inline-block text-left" [ngClass]="fullWidth ? 'w-full' : ''">
      <!-- Styled Trigger Button -->
      <button
        type="button"
        [disabled]="disabled"
        (click)="toggleOpen($event)"
        [attr.aria-label]="ariaLabel || placeholder"
        [attr.aria-expanded]="isOpen()"
        class="flex items-center justify-between gap-2 bg-white border border-[#D1D5DB] hover:bg-[#F9FAFB] hover:border-[#9CA3AF] rounded-[4px] text-[#111827] transition-colors focus:outline-none focus:border-[#3B5BDB] disabled:opacity-50 disabled:pointer-events-none select-none"
        [ngClass]="[
          fullWidth ? 'w-full' : '',
          maxWidth ? maxWidth : '',
          size === 'sm' ? 'min-h-[30px] px-2 py-1 text-[12px]' : 'min-h-[36px] px-2.5 py-1.5 text-[13px]'
        ]"
      >
        <span class="flex items-center gap-1.5 truncate">
          @if (!isShowingEmptyLabel() && selectedOption()?.dotColor; as dot) {
            <span class="w-2 h-2 rounded-full shrink-0" [style.backgroundColor]="dot"></span>
          }
          <span
            class="truncate"
            [ngClass]="isShowingEmptyLabel() ? 'text-[#6B7280] font-normal' : 'font-medium text-[#111827]'"
          >
            {{ triggerDisplayLabel() }}
          </span>
        </span>

        <!-- Chevron Icon -->
        <app-yoko-icon
          name="chevron-down"
          [size]="14"
          [svgClass]="isOpen() ? 'rotate-180 text-[#111827] transition-transform duration-150' : 'text-[#4B5563] transition-transform duration-150'"
        ></app-yoko-icon>
      </button>

      <!-- Styled Floating Options Menu -->
      @if (isOpen()) {
        <div
          role="listbox"
          (click)="$event.stopPropagation()"
          class="absolute z-50 mt-1 min-w-[168px] max-w-[calc(100vw-1.5rem)] max-h-60 overflow-y-auto rounded-[4px] bg-white border border-[#D1D5DB] py-1 text-[13px]"
          [ngClass]="[
            fullWidth ? 'w-full' : '',
            align === 'right' ? 'right-0' : 'left-0',
            dropUp ? 'bottom-full mb-1 mt-0' : ''
          ]"
        >
          @for (opt of options; track opt.value) {
            <button
              type="button"
              role="option"
              [attr.aria-selected]="opt.value === value"
              (click)="selectOption(opt.value, $event)"
              class="w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 text-left transition-colors"
              [ngClass]="
                opt.value === value
                  ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                  : 'text-[#111827] hover:bg-[#F9FAFB]'
              "
            >
              <span class="flex items-center gap-2 min-w-0 truncate">
                @if (opt.dotColor) {
                  <span class="w-2 h-2 rounded-full shrink-0" [style.backgroundColor]="opt.dotColor"></span>
                }
                <span class="truncate text-[13px]">{{ opt.label }}</span>
                @if (opt.badge) {
                  <span class="px-1.5 py-0.5 rounded-[3px] bg-[#F3F4F6] border border-[#ECEEF2] font-mono text-[11px] text-[#6B7280]">
                    {{ opt.badge }}
                  </span>
                }
              </span>

              @if (opt.value === value) {
                <svg
                  class="w-3.5 h-3.5 text-sky-600 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class DropdownComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  @Input() options: DropdownOption[] = [];
  @Input() value = '';
  @Input() placeholder = 'Select...';
  @Input() emptyLabel = '';
  @Input() emptyValues: string[] = [''];
  @Input() ariaLabel = '';
  @Input() disabled = false;
  @Input() fullWidth = false;
  @Input() maxWidth = '';
  @Input() size: 'sm' | 'md' = 'md';
  @Input() align: 'left' | 'right' = 'left';
  @Input() dropUp = false;

  @Output() valueChange = new EventEmitter<string>();

  readonly isOpen = signal<boolean>(false);

  selectedOption(): DropdownOption | undefined {
    return this.options.find((o) => o.value === this.value);
  }

  isShowingEmptyLabel(): boolean {
    if (!this.emptyLabel) return false;
    return this.emptyValues.includes(this.value) || !this.selectedOption();
  }

  triggerDisplayLabel(): string {
    if (this.isShowingEmptyLabel()) {
      return this.emptyLabel;
    }
    return this.selectedOption()?.label ?? (this.emptyLabel || this.placeholder);
  }

  toggleOpen(event: MouseEvent): void {
    event.stopPropagation();
    if (this.disabled) return;
    this.isOpen.update((v) => !v);
  }

  selectOption(nextValue: string, event: MouseEvent): void {
    event.stopPropagation();
    this.value = nextValue;
    this.valueChange.emit(nextValue);
    this.isOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.isOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.isOpen.set(false);
    }
  }
}
