import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  CdkDragDrop,
  DragDropModule,
} from '@angular/cdk/drag-drop';
import { WorkItemService } from '../../../core/services/work-item.service';
import { ProjectService } from '../../../core/services/project.service';
import { SettingsService } from '../../../core/services/settings.service';
import {
  ALL_STATUSES,
  WorkItem,
  WorkItemStatus,
} from '../../../core/models/project.model';
import { StatusBadgeComponent } from '../../../shared/components/status-badge.component';
import { PriorityBadgeComponent } from '../../../shared/components/priority-badge.component';
import { YokoIconComponent } from '../../../shared/icons/yoko-icon.component';

@Component({
  selector: 'app-work-item-board',
  standalone: true,
  imports: [CommonModule, DragDropModule, StatusBadgeComponent, PriorityBadgeComponent, YokoIconComponent],
  host: {
    class: 'block h-full',
  },
  template: `
    <div
      cdkDropListGroup
      class="flex gap-3.5 overflow-x-auto pb-2 items-stretch h-full min-h-[calc(100vh-10rem)] snap-x snap-mandatory sm:snap-none"
    >
      @for (col of columns(); track col.status) {
        <div
          [attr.data-board-column]="col.status"
          class="board-column w-[82vw] max-w-[288px] sm:w-72 snap-center shrink-0 h-full bg-[#F9FAFB] border border-[#ECEEF2] rounded-[4px] flex flex-col"
        >
          <!-- Column Header -->
          <div class="flex items-center justify-between px-3 py-2.5 border-b border-[#ECEEF2] bg-[#F9FAFB] rounded-t-[4px] shrink-0">
            <div class="flex items-center gap-2">
              <app-status-badge [status]="col.status"></app-status-badge>
              <span class="text-xs font-mono tabular-nums text-[#6B7280]">{{ col.items.length }}</span>
            </div>
          </div>

          <!-- Cards Drop List -->
          <div
            cdkDropList
            [cdkDropListData]="col.status"
            (cdkDropListDropped)="onDrop($event, col.status)"
            class="p-2.5 space-y-2.5 overflow-y-auto flex-1 min-h-0"
          >
            @for (item of col.items; track item.id) {
              <div
                cdkDrag
                [cdkDragData]="item"
                [cdkDragStartDelay]="{ touch: 250, mouse: 0 }"
                [cdkDragDisabled]="!projectService.canEdit()"
                [attr.data-item-key]="item.key"
                (click)="workItemService.openItemDetail(item.id)"
                class="bg-white border border-[#D1D5DB] rounded-[4px] p-3 hover:border-[#9CA3AF] transition-colors cursor-pointer select-none"
              >
                <div class="flex items-center justify-between mb-1.5">
                  <span class="font-mono tabular-nums text-[11px] font-medium text-[#6B7280]">
                    {{ item.key }}
                  </span>
                  @if (item.estimate !== undefined && item.estimate !== null) {
                    <span class="px-1.5 py-0.5 rounded-[3px] bg-[#F3F4F6] border border-[#ECEEF2] text-[11px] font-mono tabular-nums text-[#4B5563]">
                      {{ item.estimate }}p
                    </span>
                  }
                </div>

                <h4 class="text-[13px] font-medium text-[#111827] leading-snug mb-2.5">
                  {{ item.title }}
                </h4>

                <div class="flex flex-wrap items-center gap-1.5">
                  <app-priority-badge [priority]="item.priority"></app-priority-badge>

                  @if (item.due_date) {
                    <span
                      class="px-1.5 py-0.5 rounded-[3px] bg-[#F9FAFB] border border-[#ECEEF2] text-[11px] font-mono tabular-nums text-[#6B7280]"
                    >
                      {{ item.due_date | date: 'MMM d' }}
                    </span>
                  }

                  @if (item.sub_item_count > 0 && settingsService.generalSettings().showSubItemProgressOnCards) {
                    <span
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[#F3F4F6] border border-[#ECEEF2] text-[11px] font-mono tabular-nums text-[#4B5563]"
                    >
                      <app-yoko-icon name="check" [size]="16" />
                      <span>{{ item.completed_sub_count }}/{{ item.sub_item_count }}</span>
                    </span>
                  }

                  @for (lblId of item.label_ids; track lblId) {
                    @if (getLabel(lblId); as lbl) {
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border border-[#ECEEF2] bg-[#F9FAFB] text-[11px] text-[#4B5563]"
                      >
                        <span
                          class="w-1.5 h-1.5 rounded-full"
                          [style.backgroundColor]="lbl.color"
                        ></span>
                        {{ lbl.name }}
                      </span>
                    }
                  }
                </div>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class WorkItemBoardComponent {
  readonly workItemService = inject(WorkItemService);
  readonly projectService = inject(ProjectService);
  readonly settingsService = inject(SettingsService);

  readonly columns = computed(() => {
    const list = this.workItemService.filteredItems();
    const visibleSet = new Set(this.settingsService.visibleBoardStatuses());
    return ALL_STATUSES.filter((st) => visibleSet.has(st.value)).map((st) => ({
      status: st.value,
      label: st.label,
      items: list.filter((i) => i.status === st.value),
    }));
  });

  onDrop(event: CdkDragDrop<WorkItemStatus>, targetStatus: WorkItemStatus): void {
    const item = event.item.data as WorkItem | undefined;
    if (!item || item.status === targetStatus) return;
    this.workItemService.updateItem(item.id, { status: targetStatus });
  }

  getLabel(labelId: string) {
    return this.projectService.labels().find((l) => l.id === labelId);
  }
}
