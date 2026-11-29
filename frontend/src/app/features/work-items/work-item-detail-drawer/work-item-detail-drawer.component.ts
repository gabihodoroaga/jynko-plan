import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpEvent, HttpEventType } from '@angular/common/http';
import { Router } from '@angular/router';
import { WorkItemService } from '../../../core/services/work-item.service';
import { ProjectService } from '../../../core/services/project.service';
import { AuthService } from '../../../core/services/auth.service';
import { AttachmentService } from '../../../core/services/attachment.service';
import {
  ALL_PRIORITIES,
  ALL_STATUSES,
  Attachment,
  Comment,
  Label,
  SubWorkItem,
  WorkItem,
  WorkItemPriority,
  WorkItemStatus,
} from '../../../core/models/project.model';
import { DropdownComponent, DropdownOption } from '../../../shared/components/dropdown.component';
import { MarkdownPipe } from '../../../shared/pipes/markdown.pipe';
import { CopyButtonComponent } from '../../../shared/components/copy-button.component';
import { WorkItemAttachmentsComponent } from '../work-item-attachments/work-item-attachments.component';
import { WorkItemScionBarComponent } from '../work-item-scion/work-item-scion-bar.component';
import { ScionSlashMenuComponent } from '../work-item-scion/scion-slash-menu.component';
import { YokoIconComponent } from '../../../shared/icons/yoko-icon.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog.component';
import { isBackdropMouseDown } from '../../../shared/utils/backdrop';

const STATUS_DOT_COLORS: Record<WorkItemStatus, string> = {
  BACKLOG: '#6B7280',
  TODO: '#4B5563',
  IN_PROGRESS: '#3B5BDB',
  IN_REVIEW: '#8C5A00',
  DONE: '#2B8A3E',
  CANCELLED: '#C92A2A',
};

const PRIORITY_DOT_COLORS: Record<WorkItemPriority, string> = {
  URGENT: '#C92A2A',
  HIGH: '#8C5A00',
  MEDIUM: '#3B5BDB',
  LOW: '#6B7280',
  NONE: '#D1D5DB',
};

import {
  createUploadPlaceholder,
  insertUploadPlaceholder,
  replaceUploadPlaceholder,
} from '../../../shared/utils/upload-placeholder';
@Component({
  selector: 'app-work-item-detail-drawer',
  standalone: true,
  imports: [
    CopyButtonComponent,
    CommonModule,
    FormsModule,
    DropdownComponent,
    MarkdownPipe,
    WorkItemAttachmentsComponent,
    WorkItemScionBarComponent,
    ScionSlashMenuComponent,
    YokoIconComponent,
    ConfirmDialogComponent,
  ],
  template: `
    @if (workItemService.selectedItem(); as item) {
      <div
        class="fixed inset-0 z-40 flex justify-end bg-[#111827]/20"
        data-testid="work-item-drawer-backdrop"
        (mousedown)="onBackdropMouseDown($event)"
      >
        <aside
          class="w-full max-w-2xl bg-white h-full border-l border-[#D1D5DB] flex flex-col overflow-hidden"
          (click)="onAsideClick($event)"
        >
          <!-- Drawer Top Bar -->
          <div class="flex items-start justify-between gap-2 px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-[#D1D5DB] bg-[#F9FAFB] shrink-0">
            <div class="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
              <!-- Item key: plain identifier text, not a button-like chip (PLAN-20) -->
              <span
                data-testid="work-item-key"
                class="font-mono tabular-nums text-xs font-semibold text-[#4B5563] mr-1 shrink-0 select-all"
              >
                {{ item.key }}
              </span>

              <!-- Status -->
              <app-dropdown
                [options]="statusOptions"
                [value]="item.status"
                (valueChange)="onStatusChange(item.id, $event)"
                [disabled]="!projectService.canEdit()"
                ariaLabel="Work item status"
                size="sm"
              ></app-dropdown>

              <!-- Priority -->
              <app-dropdown
                [options]="priorityOptions"
                [value]="item.priority"
                emptyLabel="Priority"
                [emptyValues]="['', 'NONE']"
                (valueChange)="onPriorityChange(item.id, $event)"
                [disabled]="!projectService.canEdit()"
                ariaLabel="Work item priority"
                size="sm"
              ></app-dropdown>
            </div>

            <!-- Icon-only actions: Delete first, then Refresh, Full view, Close (PLAN-20) -->
            <div class="flex items-center gap-1.5 shrink-0 ml-auto self-start" data-testid="work-item-drawer-actions">
              @if (projectService.canEdit()) {
                <button
                  type="button"
                  (click)="openDeleteDialog()"
                  aria-label="Delete work item"
                  data-testid="delete-work-item-btn"
                  title="Delete work item"
                  class="text-rose-700 hover:text-rose-800 rounded-[4px] border border-rose-200 bg-white hover:bg-rose-50 shrink-0 inline-flex items-center justify-center min-h-[30px] w-[30px] transition-colors"
                >
                  <app-yoko-icon name="trash" [size]="16" />
                </button>
              }
              <button
                type="button"
                (click)="refreshItem(item)"
                aria-label="Refresh work item"
                data-testid="refresh-work-item-btn"
                title="Refresh work item"
                [disabled]="isRefreshing()"
                [attr.aria-busy]="isRefreshing()"
                class="text-[#4B5563] hover:text-[#111827] rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] shrink-0 inline-flex items-center justify-center min-h-[30px] w-[30px] transition-colors disabled:opacity-60"
              >
                <app-yoko-icon name="refresh" [size]="16" [class.animate-spin]="isRefreshing()" />
              </button>
              <button
                type="button"
                (click)="openFullPage(item)"
                aria-label="Open work item full page"
                data-testid="full-view-work-item-btn"
                title="Open as full page"
                class="text-[#4B5563] hover:text-[#111827] rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] shrink-0 inline-flex items-center justify-center min-h-[30px] w-[30px] transition-colors"
              >
                <app-yoko-icon name="external-link" [size]="16" />
              </button>
              <button
                type="button"
                (click)="workItemService.closeItemDetail()"
                aria-label="Close work item drawer"
                data-testid="close-work-item-drawer-btn"
                title="Close"
                class="text-[#4B5563] hover:text-[#111827] rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] shrink-0 inline-flex items-center justify-center min-h-[30px] w-[30px] transition-colors"
              >
                <app-yoko-icon name="cross" [size]="16" />
              </button>
            </div>
          </div>

          <app-confirm-dialog
            [isOpen]="isDeleteDialogOpen()"
            title="Delete work item"
            [message]="'Delete ' + item.key + ' “' + item.title + '”? Its sub-items, comments and attachments will be permanently removed. This cannot be undone.'"
            confirmLabel="Delete work item"
            confirmAriaLabel="Confirm delete work item"
            cancelAriaLabel="Cancel delete work item"
            testId="delete-work-item-dialog"
            [busy]="isDeleting()"
            [error]="deleteError()"
            (confirmed)="confirmDelete(item)"
            (cancelled)="closeDeleteDialog()"
          ></app-confirm-dialog>

          <!-- Drawer Body -->
          <div class="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5">
            <!-- 1. Title -->
            <div class="group relative" data-testid="work-item-title-field">
              <input
                type="text"
                [ngModel]="item.title"
                [ngModelOptions]="{ updateOn: 'blur' }"
                (ngModelChange)="workItemService.updateItem(item.id, { title: $event })"
                (keydown.enter)="$any($event.target).blur()"
                [disabled]="!projectService.canEdit()"
                [title]="projectService.canEdit() ? 'Click to edit title' : ''"
                placeholder="Work item title"
                aria-label="Work item title"
                class="w-full text-base font-semibold text-[#111827] bg-transparent rounded-[4px] border border-transparent pl-2 pr-8 py-1 -ml-2 transition-colors focus:outline-none enabled:cursor-text enabled:hover:border-[#D1D5DB] enabled:hover:bg-[#F9FAFB] enabled:focus:border-[#3B5BDB] enabled:focus:bg-white"
              />
              @if (projectService.canEdit()) {
                <app-yoko-icon
                  name="edit"
                  [size]="14"
                  data-testid="work-item-title-edit-hint"
                  aria-hidden="true"
                  class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] opacity-0 group-hover:opacity-100 group-focus-within:opacity-0 transition-opacity"
                />
              }
            </div>

            <!-- 1b. Assignee & Cycle, directly below the title (PLAN-20) -->
            <div class="flex flex-wrap items-center gap-1.5 !mt-2" data-testid="work-item-assignment-properties">
              <!-- Assignee -->
              <app-dropdown
                [options]="assigneeOptions()"
                [value]="item.assignee_id || ''"
                emptyLabel="Assignee"
                (valueChange)="workItemService.updateItem(item.id, { assignee_id: $event })"
                [disabled]="!projectService.canEdit()"
                ariaLabel="Work item assignee"
                size="sm"
                maxWidth="max-w-[200px]"
              ></app-dropdown>

              <!-- Cycle -->
              <app-dropdown
                [options]="cycleOptions()"
                [value]="item.cycle_id || ''"
                emptyLabel="Cycle"
                (valueChange)="workItemService.updateItem(item.id, { cycle_id: $event })"
                [disabled]="!projectService.canEdit()"
                ariaLabel="Work item cycle"
                size="sm"
                maxWidth="max-w-[220px]"
              ></app-dropdown>
            </div>

            <!-- 2. Below-Title Compact Properties Strip (Module, Epic, Start Date, Due Date, Estimate) + Separate Labels Line -->
            <div class="space-y-2.5 pb-3 border-b border-slate-200/80" data-testid="work-item-top-properties">
              <!-- Line 1: Module, Epic, Start Date, Due Date, Estimate -->
              <div class="flex flex-wrap items-center gap-1.5">
                <!-- Module -->
                <app-dropdown
                  [options]="moduleOptions()"
                  [value]="item.module_id || ''"
                  emptyLabel="Module"
                  (valueChange)="workItemService.updateItem(item.id, { module_id: $event })"
                  [disabled]="!projectService.canEdit()"
                  ariaLabel="Work item module"
                  size="sm"
                ></app-dropdown>

                <!-- Epic -->
                <app-dropdown
                  [options]="epicOptions()"
                  [value]="item.epic_id || ''"
                  emptyLabel="Epic"
                  (valueChange)="workItemService.updateItem(item.id, { epic_id: $event })"
                  [disabled]="!projectService.canEdit()"
                  ariaLabel="Work item epic"
                  size="sm"
                ></app-dropdown>

                <!-- Start Date Pill + Dropdown -->
                <div class="relative inline-block">
                  <button
                    type="button"
                    [disabled]="!projectService.canEdit()"
                    (click)="togglePopover('start_date', $event)"
                    aria-label="Work item start date"
                    [attr.aria-expanded]="openPopover() === 'start_date'"
                    class="flex items-center justify-between gap-2 min-h-[30px] px-2 py-1 text-[12px] bg-white border border-[#D1D5DB] hover:bg-[#F9FAFB] hover:border-[#9CA3AF] rounded-[4px] text-[#111827] transition-colors focus:outline-none focus:border-[#3B5BDB] disabled:opacity-50 disabled:pointer-events-none select-none"
                  >
                    <span class="truncate" [ngClass]="item.start_date ? 'font-medium text-[#111827]' : 'text-[#6B7280] font-normal'">
                      {{ item.start_date ? (item.start_date | date: 'MMM d, y') : 'Start date' }}
                    </span>
                    <app-yoko-icon
                      name="chevron-down"
                      [size]="14"
                      [svgClass]="openPopover() === 'start_date' ? 'rotate-180 text-[#111827] transition-transform duration-150' : 'text-[#4B5563] transition-transform duration-150'"
                    ></app-yoko-icon>
                  </button>

                  @if (openPopover() === 'start_date') {
                    <div
                      role="listbox"
                      aria-label="Start date options"
                      (click)="$event.stopPropagation()"
                      class="fixed left-3 right-3 sm:absolute sm:left-0 sm:right-auto z-50 mt-1 sm:w-52 rounded-[6px] bg-white border border-[#D1D5DB] py-1.5 text-xs space-y-1"
                    >
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'start_date', 0)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>Today</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(0) }}</span>
                      </button>
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'start_date', 1)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>Tomorrow</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(1) }}</span>
                      </button>
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'start_date', 7)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>In 1 week</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(7) }}</span>
                      </button>
                      @if (item.start_date) {
                        <button
                          type="button"
                          (click)="onDateChange(item.id, 'start_date', ''); openPopover.set(null)"
                          class="w-full px-2.5 py-1.5 text-left text-rose-600 hover:bg-rose-50"
                        >
                          Clear start date
                        </button>
                      }
                      <div class="px-2.5 pt-1.5 border-t border-slate-100">
                        <label class="block text-[11px] font-medium text-[#6B7280] mb-1">Custom date</label>
                        <input
                          type="date"
                          [ngModel]="formatDateInput(item.start_date)"
                          (ngModelChange)="onDateChange(item.id, 'start_date', $event); openPopover.set(null)"
                          aria-label="Custom start date input"
                          class="w-full h-7 px-2 rounded border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:border-slate-300"
                        />
                      </div>
                    </div>
                  }
                </div>

                <!-- Due Date Pill + Dropdown -->
                <div class="relative inline-block">
                  <button
                    type="button"
                    [disabled]="!projectService.canEdit()"
                    (click)="togglePopover('due_date', $event)"
                    aria-label="Work item due date"
                    [attr.aria-expanded]="openPopover() === 'due_date'"
                    class="flex items-center justify-between gap-2 min-h-[30px] px-2 py-1 text-[12px] bg-white border border-[#D1D5DB] hover:bg-[#F9FAFB] hover:border-[#9CA3AF] rounded-[4px] text-[#111827] transition-colors focus:outline-none focus:border-[#3B5BDB] disabled:opacity-50 disabled:pointer-events-none select-none"
                  >
                    <span class="truncate" [ngClass]="item.due_date ? 'font-medium text-[#111827]' : 'text-[#6B7280] font-normal'">
                      {{ item.due_date ? (item.due_date | date: 'MMM d, y') : 'Due date' }}
                    </span>
                    <app-yoko-icon
                      name="chevron-down"
                      [size]="14"
                      [svgClass]="openPopover() === 'due_date' ? 'rotate-180 text-[#111827] transition-transform duration-150' : 'text-[#4B5563] transition-transform duration-150'"
                    ></app-yoko-icon>
                  </button>

                  @if (openPopover() === 'due_date') {
                    <div
                      role="listbox"
                      aria-label="Due date options"
                      (click)="$event.stopPropagation()"
                      class="fixed left-3 right-3 sm:absolute sm:left-0 sm:right-auto z-50 mt-1 sm:w-52 rounded-[6px] bg-white border border-[#D1D5DB] py-1.5 text-xs space-y-1"
                    >
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'due_date', 0)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>Today</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(0) }}</span>
                      </button>
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'due_date', 1)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>Tomorrow</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(1) }}</span>
                      </button>
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'due_date', 7)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>In 1 week</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(7) }}</span>
                      </button>
                      <button
                        type="button"
                        (click)="applyPresetDate(item.id, 'due_date', 14)"
                        class="w-full px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100/80 flex items-center justify-between"
                      >
                        <span>In 2 weeks</span>
                        <span class="font-mono text-[10px] text-slate-400">{{ getPresetDateLabel(14) }}</span>
                      </button>
                      @if (item.due_date) {
                        <button
                          type="button"
                          (click)="onDateChange(item.id, 'due_date', ''); openPopover.set(null)"
                          class="w-full px-2.5 py-1.5 text-left text-rose-600 hover:bg-rose-50"
                        >
                          Clear due date
                        </button>
                      }
                      <div class="px-2.5 pt-1.5 border-t border-slate-100">
                        <label class="block text-[11px] font-medium text-[#6B7280] mb-1">Custom date</label>
                        <input
                          type="date"
                          [ngModel]="formatDateInput(item.due_date)"
                          (ngModelChange)="onDateChange(item.id, 'due_date', $event); openPopover.set(null)"
                          aria-label="Custom due date input"
                          class="w-full h-7 px-2 rounded border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:border-slate-300"
                        />
                      </div>
                    </div>
                  }
                </div>

                <!-- Estimate -->
                <app-dropdown
                  [options]="getEstimateOptions(item)"
                  [value]="item.estimate !== undefined && item.estimate !== null ? '' + item.estimate : ''"
                  emptyLabel="Estimate"
                  (valueChange)="onEstimateChange(item.id, $event)"
                  [disabled]="!projectService.canEdit()"
                  ariaLabel="Work item estimate"
                  size="sm"
                ></app-dropdown>
              </div>

              <!-- Line 2: Separate Labels Line with 'Labels' in front and all labels kept together -->
              <div class="flex flex-wrap items-center gap-1.5" data-testid="work-item-labels">
                <span class="text-[11px] font-medium text-slate-400 mr-0.5">Labels:</span>

                @for (lbl of getAssignedLabels(item); track lbl.id) {
                  <span
                    (click)="togglePopover('labels', $event)"
                    class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer transition-colors"
                  >
                    <span class="w-2 h-2 rounded-full shrink-0" [style.backgroundColor]="lbl.color"></span>
                    <span>{{ lbl.name }}</span>
                    @if (projectService.canEdit()) {
                      <button
                        type="button"
                        (click)="removeLabelFromItem($event, item.id, lbl.id)"
                        [attr.aria-label]="'Remove work item label ' + lbl.name"
                        class="text-slate-400 hover:text-rose-600 ml-0.5 leading-none"
                        title="Remove label"
                      >
                        ×
                      </button>
                    }
                  </span>
                }

                @if (projectService.canEdit()) {
                  <div class="relative inline-block">
                    <button
                      type="button"
                      (click)="togglePopover('labels', $event)"
                      aria-label="Toggle work item label dropdown"
                      [attr.aria-expanded]="openPopover() === 'labels'"
                      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-dashed border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-[11px] font-medium text-slate-500 transition-colors"
                    >
                      <span>+</span>
                      <span>{{ getAssignedLabels(item).length === 0 ? 'Add label' : 'Add' }}</span>
                    </button>

                    @if (openPopover() === 'labels') {
                      <div
                        role="listbox"
                        aria-label="Work item labels options"
                        (click)="$event.stopPropagation()"
                        class="fixed left-3 right-3 sm:absolute sm:left-0 sm:right-auto z-50 mt-1 sm:w-52 max-h-60 overflow-y-auto rounded-[6px] bg-white border border-[#D1D5DB] py-1 text-xs"
                      >
                        @for (lbl of projectService.labels(); track lbl.id) {
                          <button
                            type="button"
                            role="option"
                            [attr.aria-label]="'Toggle work item label ' + lbl.name"
                            [attr.aria-selected]="hasLabel(item, lbl.id)"
                            (click)="workItemService.toggleItemLabel(item.id, lbl.id)"
                            class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors"
                            [ngClass]="
                              hasLabel(item, lbl.id)
                                ? 'bg-sky-50/80 text-sky-700 font-medium'
                                : 'text-slate-700 hover:bg-slate-100/80'
                            "
                          >
                            <span class="flex items-center gap-2 truncate">
                              <span class="w-2 h-2 rounded-full shrink-0" [style.backgroundColor]="lbl.color"></span>
                              <span class="truncate">{{ lbl.name }}</span>
                            </span>
                            @if (hasLabel(item, lbl.id)) {
                              <svg class="w-3.5 h-3.5 text-sky-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            }
                          </button>
                        } @empty {
                          <div class="px-2.5 py-2 text-[11px] text-slate-400">No project labels defined.</div>
                        }
                      </div>
                    }
                  </div>
                } @else if (getAssignedLabels(item).length === 0) {
                  <span class="text-[11px] text-slate-400">None</span>
                }
              </div>
            </div>

            <!-- 3. Description (Markdown) -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-[#6B7280]">
                  Description (Markdown)
                </span>
                <div class="flex items-center gap-3">
                  @if (projectService.canEdit()) {
                    <input
                      #descFileInputRef
                      type="file"
                      multiple
                      class="hidden"
                      (change)="onFileInputChange($event, item.id, 'description')"
                    />
                    <button
                      type="button"
                      (click)="descFileInputRef.click()"
                      aria-label="Attach file to description"
                      class="text-[11px] text-slate-500 hover:text-sky-600 flex items-center gap-1 transition-colors"
                    >
                      <svg class="w-3 h-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </svg>
                      <span>Attach file</span>
                    </button>
                  }
                  <button
                    type="button"
                    (click)="previewDesc.set(!previewDesc())"
                    class="text-[11px] text-sky-600 hover:underline"
                  >
                    {{ previewDesc() ? 'Edit Markdown' : 'Preview Rendered' }}
                  </button>
                </div>
              </div>

              <div class="relative" data-testid="work-item-description-container">
                <app-copy-button
                  class="absolute top-1.5 right-1.5 z-10"
                  label="Copy description"
                  [text]="item.description"
                ></app-copy-button>
                @if (previewDesc()) {
                  <div
                    class="p-3 rounded-md bg-slate-50 border border-slate-200 min-h-[120px] max-h-[200vh] overflow-y-auto pr-9"
                    [innerHTML]="item.description | markdown"
                  ></div>
                } @else {
                  <div
                    class="growable-textarea growable-textarea--with-action text-xs font-mono leading-relaxed"
                    [attr.data-replicated-value]="item.description || ''"
                  >
                    <textarea
                      #descTextareaRef
                      [ngModel]="item.description"
                      [ngModelOptions]="{ updateOn: 'blur' }"
                      (ngModelChange)="workItemService.updateItem(item.id, { description: $event })"
                      (input)="syncGrowableTextarea($event)"
                      (paste)="onPasteUpload($event, item.id, 'description')"
                      (drop)="onDropUpload($event, item.id, 'description')"
                      (dragover)="$event.preventDefault()"
                      [disabled]="!projectService.canEdit()"
                      aria-label="Work item description"
                      placeholder="Add a detailed Markdown description... (Drop files or paste images here)"
                      class="auto-grow-description w-full min-h-[140px] max-h-[200vh] p-2.5 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-slate-300 resize-y"
                    ></textarea>
                  </div>
                }
              </div>
            </div>

            <!-- Attachments Section -->
            <app-work-item-attachments
              #attachmentsComp
              [projectId]="item.project_id"
              [itemId]="item.id"
              [canEdit]="projectService.canEdit()"
              (copySnippet)="onCopySnippet($event, item.id)"
            ></app-work-item-attachments>

            <!-- 4. Sub-Work Items Section -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <h4 class="text-xs font-semibold text-slate-900">
                  Sub-Work Items ({{ item.completed_sub_count }}/{{ item.sub_item_count }})
                </h4>
              </div>

              <div class="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
                @for (sub of currentSubItems(); track sub.id) {
                  <div class="flex items-center justify-between px-3 py-2 text-xs">
                    <label class="flex items-center gap-2.5 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        [checked]="sub.is_completed"
                        (change)="toggleSub(item.id, sub)"
                        [disabled]="!projectService.canEdit()"
                        class="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span [ngClass]="sub.is_completed ? 'line-through text-slate-400' : 'text-slate-800'">
                        {{ sub.title }}
                      </span>
                    </label>
                    @if (projectService.canEdit()) {
                      <button
                        type="button"
                        (click)="workItemService.deleteSubItem(item.id, sub.id)"
                        class="text-slate-400 hover:text-rose-600 text-[11px]"
                      >
                        Remove
                      </button>
                    }
                  </div>
                } @empty {
                  <div class="px-3 py-2.5 text-xs text-slate-400">No sub-items yet.</div>
                }
              </div>

              @if (projectService.canEdit()) {
                <div class="flex gap-2">
                  <input
                    type="text"
                    [(ngModel)]="newSubTitle"
                    (keyup.enter)="addSubItem(item.id)"
                    placeholder="Add granular sub-task..."
                    class="flex-1 text-xs px-2.5 py-1.5 rounded-md border border-slate-200 focus:outline-none focus:border-slate-300"
                  />
                  <button
                    type="button"
                    (click)="addSubItem(item.id)"
                    class="px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-medium text-slate-700"
                  >
                    + Add Sub-item
                  </button>
                </div>
              }
            </div>

            <!-- 5. Scion AI Agents & Threaded Discussion Comments -->
            <app-work-item-scion-bar
              [item]="item"
              [canEdit]="projectService.canEdit()"
              [scionEnabled]="isScionEnabled()"
              (commandPrefill)="prefillSlashCommand($event)"
            ></app-work-item-scion-bar>

            <div class="space-y-3">
              <h4 class="text-xs font-semibold text-slate-900">
                Discussion Comments ({{ currentComments().length }})
              </h4>

              <div class="space-y-2.5">
                @for (cmt of currentComments(); track cmt.id) {
                  <div
                    class="p-3 rounded-md border space-y-2"
                    [ngClass]="cmt.is_system ? 'bg-sky-50/70 border-sky-200' : 'bg-slate-50 border-slate-200'"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-xs font-semibold text-slate-800">{{ cmt.author_name }}</span>
                        @if (cmt.is_system) {
                          <span class="px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 border border-sky-200 text-[10px] font-medium">
                            Scion Dispatch
                          </span>
                        }
                        @if (cmt.slash_command) {
                          <span class="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono">
                            /{{ cmt.slash_command }}
                          </span>
                        }
                        @if (cmt.agent_url) {
                          <a
                            [href]="cmt.agent_url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="text-[11px] text-sky-600 hover:underline font-medium"
                          >
                            Open Agent →
                          </a>
                        }
                      </div>
                      <div class="flex items-center gap-2">
                        <span class="text-[10px] font-mono text-slate-400">
                          {{ cmt.created_at | date: 'MMM d, HH:mm' }}
                        </span>
                        @if (canManageComment(cmt) && editingCommentId() !== cmt.id) {
                          <button
                            type="button"
                            (click)="startEditComment(cmt)"
                            aria-label="Edit comment"
                            class="text-[11px] text-slate-400 hover:text-sky-600 transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            (click)="deleteComment(item.id, cmt.id)"
                            aria-label="Delete comment"
                            class="text-[11px] text-slate-400 hover:text-rose-600 transition-colors"
                          >
                            Delete
                          </button>
                        }
                        <app-copy-button label="Copy comment" [text]="cmt.body"></app-copy-button>
                      </div>
                    </div>

                    @if (editingCommentId() === cmt.id) {
                      <!-- Inline Markdown Editor for Existing Comment -->
                      <div class="space-y-2 pt-1 border-t border-slate-200">
                        <div class="flex items-center justify-between">
                          <span class="text-xs font-medium text-[#6B7280]">
                            Edit comment (Markdown)
                          </span>
                          <button
                            type="button"
                            (click)="previewEditingComment.set(!previewEditingComment())"
                            aria-label="Toggle editing comment preview"
                            class="text-[11px] text-sky-600 hover:underline"
                          >
                            {{ previewEditingComment() ? 'Edit Markdown' : 'Preview Rendered' }}
                          </button>
                        </div>

                        @if (previewEditingComment()) {
                          <div
                            class="p-2.5 rounded-md bg-white border border-slate-200 min-h-[70px] max-h-[30vh] overflow-y-auto text-xs text-slate-800"
                            [innerHTML]="editingCommentBody | markdown"
                          ></div>
                        } @else {
                          <div
                            class="growable-textarea text-xs font-mono leading-relaxed"
                            [attr.data-replicated-value]="editingCommentBody || ''"
                          >
                            <textarea
                              rows="2"
                              [(ngModel)]="editingCommentBody"
                              (input)="syncGrowableTextarea($event)"
                              (keydown)="handleEditCommentKeydown($event, item.id, cmt.id)"
                              (paste)="onPasteUpload($event, item.id, 'editComment')"
                              (drop)="onDropUpload($event, item.id, 'editComment')"
                              (dragover)="$event.preventDefault()"
                              aria-label="Edit comment markdown"
                              placeholder="Edit your Markdown comment..."
                              class="auto-grow-comment w-full min-h-[70px] max-h-[30vh] p-2 text-xs font-mono leading-relaxed text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 resize-y"
                            ></textarea>
                          </div>
                        }

                        <div class="flex items-center justify-between pt-1">
                          <span class="text-[10px] text-slate-400">
                            Markdown supported • ⌘+Enter to save
                          </span>
                          <div class="flex gap-2">
                            <button
                              type="button"
                              (click)="cancelEditComment()"
                              class="px-2.5 py-1 rounded text-xs text-slate-600 hover:bg-slate-200 transition-colors"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              (click)="saveEditComment(item.id, cmt.id)"
                              [disabled]="!editingCommentBody.trim()"
                              class="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium transition-colors"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    } @else {
                      <div class="text-xs text-slate-700 leading-relaxed" [innerHTML]="cmt.body | markdown"></div>
                    }
                  </div>
                } @empty {
                  <div class="text-xs text-slate-400">No comments yet. Start the technical discussion below.</div>
                }
              </div>

              @if (projectService.canEdit()) {
                <div class="space-y-2 pt-2 border-t border-slate-200">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-medium text-[#6B7280]">
                      New comment (Markdown)
                    </span>
                    <div class="flex items-center gap-3">
                      <input
                        #commentFileInputRef
                        type="file"
                        multiple
                        class="hidden"
                        (change)="onFileInputChange($event, item.id, 'comment')"
                      />
                      <button
                        type="button"
                        (click)="commentFileInputRef.click()"
                        aria-label="Attach file to comment"
                        class="text-[11px] text-slate-500 hover:text-sky-600 flex items-center gap-1 transition-colors"
                      >
                        <svg class="w-3 h-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                        </svg>
                        <span>Attach file</span>
                      </button>
                      <button
                        type="button"
                        (click)="previewNewComment.set(!previewNewComment())"
                        aria-label="Toggle comment markdown preview"
                        class="text-[11px] text-sky-600 hover:underline"
                      >
                        {{ previewNewComment() ? 'Edit Markdown' : 'Preview Rendered' }}
                      </button>
                    </div>
                  </div>

                  <app-scion-slash-menu
                    #slashMenu
                    [enabled]="isScionEnabled()"
                    [queryText]="newCommentBody"
                    [dismissed]="slashMenuDismissed()"
                    (select)="onSelectSlashCommand($event)"
                    (dismiss)="slashMenuDismissed.set(true)"
                  ></app-scion-slash-menu>

                  @if (previewNewComment()) {
                    <div
                      class="p-3 rounded-md bg-slate-50 border border-slate-200 min-h-[90px] max-h-[30vh] overflow-y-auto text-xs text-slate-800"
                      [innerHTML]="newCommentBody | markdown"
                    ></div>
                  } @else {
                    <div
                      class="growable-textarea text-xs font-mono leading-relaxed"
                      [attr.data-replicated-value]="newCommentBody || ''"
                    >
                      <textarea
                        rows="3"
                        [(ngModel)]="newCommentBody"
                        (input)="onCommentInput($event)"
                        (keydown)="handleCommentKeydown($event, item.id)"
                        (paste)="onPasteUpload($event, item.id, 'comment')"
                        (drop)="onDropUpload($event, item.id, 'comment')"
                        (dragover)="$event.preventDefault()"
                        aria-label="Work item comment"
                        [readonly]="workItemService.isPostingComment(item.id)"
                        placeholder="Add a detailed Markdown comment or /implement, /review... (⌘+Enter to submit)"
                        class="auto-grow-comment w-full min-h-[90px] max-h-[30vh] p-2.5 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-slate-300 resize-y"
                      ></textarea>
                    </div>
                  }

                  @if (isScionEnabled() && newCommentBody.trimStart().startsWith('/')) {
                    <div class="flex flex-wrap items-center gap-2 pt-1">
                      <span class="text-[11px] font-medium text-slate-600">
                        Target Agent (optional):
                      </span>
                      <app-dropdown
                        [options]="targetAgentOptions(item)"
                        [value]="targetAgentId"
                        (valueChange)="targetAgentId = $event"
                        ariaLabel="Target Scion agent"
                      ></app-dropdown>
                    </div>
                  }

                  @if (commentError()) {
                    <div
                      role="alert"
                      class="px-2.5 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700"
                    >
                      {{ commentError() }}
                    </div>
                  }

                  <div class="flex items-center justify-between pt-1">
                    <span class="text-[11px] text-slate-400">
                      Markdown supported • ⌘+Enter to submit
                    </span>
                    <button
                      type="button"
                      (click)="postComment(item.id)"
                      [disabled]="!newCommentBody.trim() || workItemService.isPostingComment(item.id)"
                      [attr.aria-busy]="workItemService.isPostingComment(item.id)"
                      aria-label="Post comment"
                      data-testid="post-comment-btn"
                      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors"
                      [class.posting-btn]="workItemService.isPostingComment(item.id)"
                    >
                      @if (workItemService.isPostingComment(item.id)) {
                        <!-- PLAN-22: in-progress state until the server replies -->
                        <span class="jy-btn-spinner" data-testid="post-comment-spinner" aria-hidden="true"></span>
                        <span>Posting</span>
                        <span class="jy-loading-dots" aria-hidden="true"><span></span><span></span><span></span></span>
                        <span class="sr-only" role="status">Posting comment</span>
                      } @else {
                        Post Comment
                      }
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        </aside>
      </div>
    }
  `,
})
export class WorkItemDetailDrawerComponent {
  readonly workItemService = inject(WorkItemService);
  readonly projectService = inject(ProjectService);
  readonly authService = inject(AuthService);
  private readonly attachmentService = inject(AttachmentService);
  private readonly router = inject(Router);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly attachmentsComp = viewChild<WorkItemAttachmentsComponent>('attachmentsComp');
  readonly descTextareaRef = viewChild<ElementRef<HTMLTextAreaElement>>('descTextareaRef');

  readonly statuses = ALL_STATUSES;
  readonly priorities = ALL_PRIORITIES;
  readonly previewDesc = signal<boolean>(false);
  readonly isDeleteDialogOpen = signal<boolean>(false);
  readonly isDeleting = signal<boolean>(false);
  readonly isRefreshing = signal<boolean>(false);
  readonly deleteError = signal<string | null>(null);
  readonly openPopover = signal<'start_date' | 'due_date' | 'labels' | null>(null);

  readonly statusOptions: DropdownOption[] = ALL_STATUSES.map((s) => ({
    value: s.value,
    label: s.label,
    dotColor: STATUS_DOT_COLORS[s.value],
  }));
  readonly priorityOptions: DropdownOption[] = ALL_PRIORITIES.map((p) => ({
    value: p.value,
    label: p.value === 'NONE' ? 'No priority' : p.label,
    dotColor: PRIORITY_DOT_COLORS[p.value],
  }));
  readonly assigneeOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'Unassigned' },
    ...this.projectService.members().map((m) => ({ value: m.user_id, label: m.name })),
  ]);
  readonly moduleOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'No module' },
    ...this.projectService.modules().map((m) => ({ value: m.id, label: m.name })),
  ]);
  readonly epicOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'No epic' },
    ...this.projectService.epics().map((e) => ({ value: e.id, label: e.name })),
  ]);
  readonly cycleOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'No cycle' },
    ...this.projectService.cycles().map((c) => ({ value: c.id, label: c.name })),
  ]);

  private readonly baseEstimatePoints = [1, 2, 3, 5, 8, 13, 21];

  newSubTitle = '';
  newCommentBody = '';
  targetAgentId = '';
  readonly slashMenuRef = viewChild<ScionSlashMenuComponent>('slashMenu');
  readonly slashMenuDismissed = signal<boolean>(false);
  readonly commentError = signal<string | null>(null);
  readonly previewNewComment = signal<boolean>(false);
  readonly editingCommentId = signal<string | null>(null);
  editingCommentBody = '';
  readonly previewEditingComment = signal<boolean>(false);

  readonly isScionEnabled = computed<boolean>(() => {
    return !!this.projectService.activeProject()?.settings?.scion_enabled;
  });

  readonly currentSubItems = computed<SubWorkItem[]>(() => {
    const id = this.workItemService.selectedItemId();
    if (!id) return [];
    return this.workItemService.subItemsByItem()[id] ?? [];
  });

  readonly currentComments = computed(() => {
    const id = this.workItemService.selectedItemId();
    if (!id) return [];
    return this.workItemService.commentsByItem()[id] ?? [];
  });

  getEstimateOptions(item: WorkItem): DropdownOption[] {
    const pts = [...this.baseEstimatePoints];
    if (item.estimate !== undefined && item.estimate !== null && !pts.includes(item.estimate)) {
      pts.push(item.estimate);
      pts.sort((a, b) => a - b);
    }
    return [
      { value: '', label: 'No estimate' },
      ...pts.map((n) => ({
        value: String(n),
        label: n === 1 ? '1 pt' : `${n} pts`,
      })),
    ];
  }

  onEstimateChange(itemId: string, val: string): void {
    const parsed = val === '' ? null : Number(val);
    this.workItemService.updateItem(itemId, { estimate: parsed });
  }

  canManageComment(cmt: Comment): boolean {
    if (!this.projectService.canEdit()) return false;
    if (this.projectService.isAdmin()) return true;
    const user = this.authService.currentUser();
    const author = (cmt.author_id || '').trim().toLowerCase();
    return (
      cmt.author_id === user.user_id ||
      (!!user.email && author === user.email.trim().toLowerCase())
    );
  }

  onStatusChange(itemId: string, status: string): void {
    this.workItemService.updateItem(itemId, { status: status as WorkItemStatus });
  }

  onPriorityChange(itemId: string, priority: string): void {
    this.workItemService.updateItem(itemId, { priority: priority as WorkItemPriority });
  }

  hasLabel(item: WorkItem, labelId: string): boolean {
    return (item.label_ids ?? []).includes(labelId);
  }

  getAssignedLabels(item: WorkItem): Label[] {
    const ids = item.label_ids ?? [];
    if (ids.length === 0) return [];
    return this.projectService.labels().filter((l) => ids.includes(l.id));
  }

  removeLabelFromItem(event: MouseEvent, itemId: string, labelId: string): void {
    event.stopPropagation();
    this.workItemService.toggleItemLabel(itemId, labelId);
  }

  togglePopover(which: 'start_date' | 'due_date' | 'labels', event: MouseEvent): void {
    event.stopPropagation();
    if (!this.projectService.canEdit()) return;
    this.openPopover.update((curr) => (curr === which ? null : which));
  }

  /**
   * PLAN-19: close only on a mousedown that starts on the backdrop. A press inside the
   * drawer that is released outside it (e.g. selecting text) must keep the drawer open.
   */
  onBackdropMouseDown(event: MouseEvent): void {
    if (isBackdropMouseDown(event)) {
      this.workItemService.closeItemDetail();
    }
  }

  onAsideClick(event: MouseEvent): void {
    event.stopPropagation();
    this.openPopover.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.openPopover()) {
      this.openPopover.set(null);
    }
  }

  getPresetDateLabel(offsetDays: number): string {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(5, 10);
  }

  applyPresetDate(itemId: string, field: 'start_date' | 'due_date', offsetDays: number): void {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const yyyyMmDd = d.toISOString().slice(0, 10);
    this.onDateChange(itemId, field, yyyyMmDd);
    this.openPopover.set(null);
  }

  formatDateInput(iso?: string): string {
    if (!iso) return '';
    return iso.slice(0, 10);
  }

  onDateChange(itemId: string, field: 'start_date' | 'due_date', value: string): void {
    this.workItemService.updateItem(itemId, { [field]: value || '' });
  }

  openDeleteDialog(): void {
    if (!this.projectService.canEdit()) return;
    this.openPopover.set(null);
    this.deleteError.set(null);
    this.isDeleteDialogOpen.set(true);
  }

  closeDeleteDialog(): void {
    // Keep the dialog (and any error it will show) open while the request is in flight.
    if (this.isDeleting()) return;
    this.isDeleteDialogOpen.set(false);
    this.deleteError.set(null);
  }

  async confirmDelete(item: WorkItem): Promise<void> {
    if (this.isDeleting()) return;
    this.isDeleting.set(true);
    this.deleteError.set(null);
    try {
      // On success the service clears the selection, which closes the drawer.
      await this.workItemService.deleteItem(item.id);
      this.isDeleteDialogOpen.set(false);
    } catch {
      this.deleteError.set('Failed to delete work item. Please try again.');
    } finally {
      this.isDeleting.set(false);
    }
  }

  /** PLAN-20: re-fetch the open item, its sub-items, comments and agent status from the server. */
  async refreshItem(item: WorkItem): Promise<void> {
    if (this.isRefreshing()) return;
    this.isRefreshing.set(true);
    try {
      await this.workItemService.refreshItemDetail(item.id, item.project_id);
    } finally {
      this.isRefreshing.set(false);
    }
  }

  openFullPage(item: WorkItem): void {
    this.workItemService.closeItemDetail();
    this.router.navigate(['/projects', item.project_id, 'work-items', item.id]);
  }

  syncGrowableTextarea(event: Event): void {
    if (typeof CSS !== 'undefined' && !CSS.supports('field-sizing', 'content')) {
      const el = event.target as HTMLTextAreaElement;
      if (el?.parentElement) {
        el.parentElement.dataset['replicatedValue'] = el.value;
      }
    }
  }

  addSubItem(itemId: string): void {
    const t = this.newSubTitle.trim();
    if (!t) return;
    this.workItemService.addSubItem(itemId, t);
    this.newSubTitle = '';
  }

  toggleSub(itemId: string, sub: SubWorkItem): void {
    this.workItemService.toggleSubItem(itemId, sub);
  }

  targetAgentOptions(item: WorkItem): DropdownOption[] {
    const opts: DropdownOption[] = [
      { value: '', label: 'Auto (bound impl / review)' },
      { value: 'auto', label: 'First available (auto)' },
    ];
    if (item.impl_agent_id) {
      opts.push({ value: item.impl_agent_id, label: `Impl: ${item.impl_agent_name || item.impl_agent_id}` });
    }
    if (item.review_agent_id) {
      opts.push({ value: item.review_agent_id, label: `Review: ${item.review_agent_name || item.review_agent_id}` });
    }
    return opts;
  }

  prefillSlashCommand(prefix: string): void {
    this.newCommentBody = prefix;
    this.slashMenuDismissed.set(true);
    this.commentError.set(null);
  }

  onSelectSlashCommand(prefix: string): void {
    this.newCommentBody = prefix;
    this.slashMenuDismissed.set(false);
    this.commentError.set(null);
  }

  onCommentInput(event: Event): void {
    this.slashMenuDismissed.set(false);
    this.commentError.set(null);
    this.syncGrowableTextarea(event);
  }

  postComment(itemId: string): void {
    const b = this.newCommentBody.trim();
    if (!b) return;
    this.commentError.set(null);
    this.workItemService.addComment(itemId, b, {
      targetAgentId: this.targetAgentId,
      onSuccess: () => {
        this.newCommentBody = '';
        this.targetAgentId = '';
        this.previewNewComment.set(false);
      },
      onError: (msg) => {
        this.commentError.set(msg);
      },
    });
  }

  handleCommentKeydown(event: KeyboardEvent, itemId: string): void {
    if (this.slashMenuRef()?.handleKey(event)) {
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      this.postComment(itemId);
    }
  }

  startEditComment(cmt: Comment): void {
    this.editingCommentId.set(cmt.id);
    this.editingCommentBody = cmt.body;
    this.previewEditingComment.set(false);
  }

  cancelEditComment(): void {
    this.editingCommentId.set(null);
    this.editingCommentBody = '';
    this.previewEditingComment.set(false);
  }

  saveEditComment(itemId: string, commentId: string): void {
    const b = this.editingCommentBody.trim();
    if (!b) return;
    this.workItemService.updateComment(itemId, commentId, b);
    this.editingCommentId.set(null);
    this.editingCommentBody = '';
    this.previewEditingComment.set(false);
  }

  handleEditCommentKeydown(event: KeyboardEvent, itemId: string, commentId: string): void {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      this.saveEditComment(itemId, commentId);
    }
  }

  deleteComment(itemId: string, commentId: string): void {
    if (confirm('Delete this comment?')) {
      this.workItemService.deleteComment(itemId, commentId);
    }
  }

  onCopySnippet(markdown: string, itemId: string): void {
    // Snippet copied to clipboard
  }

  onFileInputChange(event: Event, itemId: string, target: 'description' | 'comment' | 'editComment'): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFilesUpload(Array.from(input.files), itemId, target);
      input.value = '';
    }
  }

  onPasteUpload(event: ClipboardEvent, itemId: string, target: 'description' | 'comment' | 'editComment'): void {
    if (!this.projectService.canEdit()) return;
    const items = event.clipboardData?.items;
    if (!items) return;

    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      this.handleFilesUpload(files, itemId, target);
    }
  }

  onDropUpload(event: DragEvent, itemId: string, target: 'description' | 'comment' | 'editComment'): void {
    if (!this.projectService.canEdit()) return;
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      event.preventDefault();
      this.handleFilesUpload(Array.from(event.dataTransfer.files), itemId, target);
    }
  }

  handleFilesUpload(files: File[], itemId: string, target: 'description' | 'comment' | 'editComment'): void {
    const projectId = this.workItemService.selectedItem()?.project_id || this.projectService.activeProjectId();
    if (!projectId) return;

    for (const file of files) {
      const placeholder = createUploadPlaceholder(file.name);
      this.insertSnippet(placeholder, itemId, target);

      this.attachmentService.upload(projectId, file, itemId).subscribe({
        next: (event: HttpEvent<Attachment>) => {
          if (event.type === HttpEventType.Response && event.body) {
            const att = event.body;
            this.replaceSnippet(placeholder, att.markdown, itemId, target);
            this.attachmentsComp()?.loadAttachments();
          }
        },
        error: () => {
          this.replaceSnippet(placeholder, `[Upload failed: ${file.name}]`, itemId, target);
        },
      });
    }
  }

  private insertSnippet(snippet: string, itemId: string, target: 'description' | 'comment' | 'editComment'): void {
    if (target === 'description') {
      const item = this.workItemService.selectedItem();
      if (!item) return;
      const textareaEl = this.descTextareaRef()?.nativeElement;
      const current = textareaEl ? textareaEl.value : item.description || '';
      const updated = insertUploadPlaceholder(current, snippet);
      if (textareaEl) {
        textareaEl.value = updated;
      }
      this.workItemService.updateItem(itemId, { description: updated });
    } else if (target === 'comment') {
      this.newCommentBody = insertUploadPlaceholder(this.newCommentBody, snippet);
    } else if (target === 'editComment') {
      this.editingCommentBody = insertUploadPlaceholder(this.editingCommentBody, snippet);
    }
  }

  private replaceSnippet(placeholder: string, replacement: string, itemId: string, target: 'description' | 'comment' | 'editComment'): void {
    if (target === 'description') {
      const item = this.workItemService.selectedItem();
      if (!item) return;
      const textareaEl = this.descTextareaRef()?.nativeElement;
      const current = textareaEl ? textareaEl.value : item.description || '';
      const updated = replaceUploadPlaceholder(current, placeholder, replacement);
      if (textareaEl) {
        textareaEl.value = updated;
      }
      this.workItemService.updateItem(itemId, { description: updated });
    } else if (target === 'comment') {
      this.newCommentBody = replaceUploadPlaceholder(this.newCommentBody, placeholder, replacement);
    } else if (target === 'editComment') {
      this.editingCommentBody = replaceUploadPlaceholder(this.editingCommentBody, placeholder, replacement);
    }
  }
}
