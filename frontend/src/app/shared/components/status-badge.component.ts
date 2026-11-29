import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { WorkItemStatus } from '../../core/models/project.model';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span
      class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border text-[12px] font-medium leading-4"
      [ngClass]="badgeClasses"
    >
      <span class="w-1.5 h-1.5 rounded-full shrink-0" [ngClass]="dotClasses"></span>
      <span>{{ label }}</span>
    </span>
  `,
})
export class StatusBadgeComponent {
  @Input({ required: true }) status: WorkItemStatus = 'TODO';

  get label(): string {
    switch (this.status) {
      case 'BACKLOG':
        return 'Backlog';
      case 'TODO':
        return 'Todo';
      case 'IN_PROGRESS':
        return 'In progress';
      case 'IN_REVIEW':
        return 'In review';
      case 'DONE':
        return 'Done';
      case 'CANCELLED':
        return 'Cancelled';
      default:
        return this.status;
    }
  }

  get badgeClasses(): string {
    switch (this.status) {
      case 'BACKLOG':
        return 'bg-[#F3F4F6] text-[#4B5563] border-[#ECEEF2]';
      case 'TODO':
        return 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]';
      case 'IN_PROGRESS':
        return 'bg-[#EDF2FF] text-[#2B4EC7] border-[#D0DCFF]';
      case 'IN_REVIEW':
        return 'bg-[#FFF9DB] text-[#8C5A00] border-[#F3DF99]';
      case 'DONE':
        return 'bg-[#EBFBEE] text-[#2B8A3E] border-[#C7EFCF]';
      case 'CANCELLED':
        return 'bg-[#FFF5F5] text-[#C92A2A] border-[#FAD1D1]';
      default:
        return 'bg-[#F3F4F6] text-[#4B5563] border-[#ECEEF2]';
    }
  }

  get dotClasses(): string {
    switch (this.status) {
      case 'BACKLOG':
        return 'border border-dashed border-[#6B7280] bg-transparent';
      case 'TODO':
        return 'border border-[#4B5563] bg-transparent';
      case 'IN_PROGRESS':
        return 'bg-[#3B5BDB]';
      case 'IN_REVIEW':
        return 'bg-[#8C5A00]';
      case 'DONE':
        return 'bg-[#2B8A3E]';
      case 'CANCELLED':
        return 'bg-[#C92A2A]';
      default:
        return 'bg-[#6B7280]';
    }
  }
}
