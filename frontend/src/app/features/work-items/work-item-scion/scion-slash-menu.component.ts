import { Component, computed, effect, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface SlashCommandOption {
  command: string;
  usage: string;
  description: string;
}

export const SCION_SLASH_COMMANDS: SlashCommandOption[] = [
  {
    command: 'implement',
    usage: '/implement [--model=<tier|model>] [instructions]',
    description: 'Create or wake impl agent (tiers: small, medium, large, extra-large)',
  },
  {
    command: 'review',
    usage: '/review [--model=<tier|model>] [instructions]',
    description: 'Create or wake review agent (tiers: small, medium, large, extra-large)',
  },
  {
    command: 'fix',
    usage: '/fix [--model=<tier|model>] [instructions]',
    description: 'Ask the agent to fix review feedback or test failures',
  },
  {
    command: 'plan',
    usage: '/plan [--model=<tier|model>] [instructions]',
    description: 'Ask the agent to analyze and propose an implementation plan',
  },
  {
    command: 'ask',
    usage: '/ask [--model=<tier|model>] <question>',
    description: 'Ask an agent a question without editing code',
  },
  {
    command: 'stop',
    usage: '/stop [--all]',
    description: 'Stop the bound agent (--all stops both impl & review)',
  },
];

@Component({
  selector: 'app-scion-slash-menu',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (isVisible()) {
      <div
        role="menu"
        aria-label="Scion slash commands"
        data-testid="scion-slash-menu"
        class="mb-1.5 rounded-[6px] bg-white border border-[#D1D5DB] overflow-hidden divide-y divide-[#ECEEF2]"
      >
        <div class="px-2.5 py-1.5 bg-[#F9FAFB] text-[11px] font-medium text-[#6B7280]">
          Scion slash commands (↑/↓ to navigate, Enter/Tab to select)
        </div>
        <div class="max-h-48 overflow-y-auto py-1">
          @for (opt of filteredOptions(); track opt.command; let idx = $index) {
            <button
              type="button"
              role="menuitem"
              (click)="select.emit('/' + opt.command + ' ')"
              (mouseenter)="activeIndex.set(idx)"
              class="w-full px-3 py-1.5 text-left flex items-center justify-between gap-3 text-xs transition-colors"
              [ngClass]="
                idx === activeIndex() ? 'bg-[#EDF2FF] text-[#2B4EC7]' : 'text-[#4B5563] hover:bg-[#F9FAFB]'
              "
            >
              <span class="font-mono font-semibold text-[#2B4EC7]">{{ opt.usage }}</span>
              <span class="text-[11px] text-[#6B7280] truncate">{{ opt.description }}</span>
            </button>
          }
        </div>
      </div>
    }
  `,
})
export class ScionSlashMenuComponent {
  readonly enabled = input<boolean>(false);
  readonly queryText = input<string>('');
  readonly dismissed = input<boolean>(false);
  readonly select = output<string>();
  readonly dismiss = output<void>();

  readonly activeIndex = signal<number>(0);

  readonly filteredOptions = computed<SlashCommandOption[]>(() => {
    const text = this.queryText().trimStart();
    if (!text.startsWith('/')) return [];
    // Only show autocomplete while typing the first token (before first whitespace).
    if (/\s/.test(text)) return [];
    const token = text.slice(1).toLowerCase();
    return SCION_SLASH_COMMANDS.filter((o) => o.command.startsWith(token));
  });

  readonly isVisible = computed(
    () => this.enabled() && !this.dismissed() && this.filteredOptions().length > 0
  );

  constructor() {
    effect(() => {
      const len = this.filteredOptions().length;
      if (this.activeIndex() >= len) {
        this.activeIndex.set(0);
      }
    });
  }

  handleKey(event: KeyboardEvent): boolean {
    if (!this.isVisible()) return false;
    const opts = this.filteredOptions();
    if (opts.length === 0) return false;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.update((i) => (i + 1) % opts.length);
      return true;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.update((i) => (i - 1 + opts.length) % opts.length);
      return true;
    }
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const chosen = opts[this.activeIndex()] ?? opts[0];
      if (chosen) {
        this.select.emit('/' + chosen.command + ' ');
      }
      return true;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const chosen = opts[this.activeIndex()] ?? opts[0];
      if (chosen) {
        this.select.emit('/' + chosen.command + ' ');
      }
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.dismiss.emit();
      return true;
    }
    return false;
  }
}
