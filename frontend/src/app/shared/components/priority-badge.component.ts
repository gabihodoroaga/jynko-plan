import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { WorkItemPriority } from '../../core/models/project.model';

@Component({
  selector: 'app-priority-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span
      class="inline-flex items-center px-2 py-0.5 rounded-sm border text-[12px] font-medium leading-4"
      [ngClass]="badgeClasses"
    >
      <span>{{ label }}</span>
    </span>
  `,
})
export class PriorityBadgeComponent {
  @Input({ required: true }) priority: WorkItemPriority = 'MEDIUM';

  get label(): string {
    switch (this.priority) {
      case 'URGENT':
        return 'Urgent';
      case 'HIGH':
        return 'High';
      case 'MEDIUM':
        return 'Medium';
      case 'LOW':
        return 'Low';
      case 'NONE':
        return 'None';
      default:
        return this.priority;
    }
  }

  get badgeClasses(): string {
    switch (this.priority) {
      case 'URGENT':
        return 'bg-[#FFF5F5] text-[#C92A2A] border-[#FAD1D1]';
      case 'HIGH':
        return 'bg-[#FFF9DB] text-[#8C5A00] border-[#F3DF99]';
      case 'MEDIUM':
        return 'bg-[#F3F4F6] text-[#4B5563] border-[#ECEEF2]';
      case 'LOW':
        return 'bg-transparent text-[#6B7280] border-transparent';
      case 'NONE':
      default:
        return 'bg-transparent text-[#6B7280] border-transparent';
    }
  }
}
