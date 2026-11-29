import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { YOKO_ICONS, YokoIconName } from './yoko-icons';

/**
 * Renders a calibrated Yoko Stroke SVG icon (24x24 viewBox, optical stroke-width="2").
 * Standardized sizes: 16px default (inline/buttons/nav/tables), 18px logo tile, 14px chevrons.
 */
@Component({
  selector: 'app-yoko-icon',
  standalone: true,
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      [attr.width]="size()"
      [attr.height]="size()"
      [class]="svgClass()"
      [innerHTML]="svgContent()"
    ></svg>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        line-height: 1;
      }
    `,
  ],
})
export class YokoIconComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly name = input.required<YokoIconName>();
  readonly size = input<number>(16);
  readonly svgClass = input<string>('shrink-0');

  readonly svgContent = computed<SafeHtml>(() => {
    const raw = YOKO_ICONS[this.name()] ?? '';
    return this.sanitizer.bypassSecurityTrustHtml(raw);
  });
}
