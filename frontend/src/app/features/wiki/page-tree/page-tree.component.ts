import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PageService } from '../../../core/services/page.service';
import { ProjectService } from '../../../core/services/project.service';
import { PageTreeNode } from '../../../core/models/page.model';
import { YokoIconComponent } from '../../../shared/icons/yoko-icon.component';

@Component({
  selector: 'app-page-tree',
  standalone: true,
  imports: [CommonModule, YokoIconComponent],
  template: `
    <div class="w-64 border-r border-[#D1D5DB] bg-[#F9FAFB] h-full flex flex-col">
      <div class="flex items-center justify-between px-3.5 py-2.5 border-b border-[#ECEEF2]">
        <span class="text-xs font-semibold text-[#111827]">Pages hierarchy</span>
        @if (projectService.canEdit()) {
          <button
            type="button"
            (click)="createRootPage()"
            class="jynko-btn-primary jynko-btn-compact"
          >
            <app-yoko-icon name="plus" [size]="14" />
            <span>New page</span>
          </button>
        }
      </div>

      <div class="flex-1 overflow-y-auto p-2 space-y-1">
        @for (node of pageService.pageTree(); track node.page.id) {
          <div class="space-y-0.5">
            <!-- Root Node -->
            <div
              (click)="pageService.selectPage(node.page.id)"
              class="group flex items-center justify-between px-2.5 py-1.5 rounded-[4px] text-xs cursor-pointer transition-colors"
              [ngClass]="
                pageService.activePageId() === node.page.id
                  ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              "
            >
              <div class="flex items-center gap-2 min-w-0">
                <app-yoko-icon name="document" [size]="16" />
                <span class="truncate">{{ node.page.title }}</span>
                @if (node.page.is_locked) {
                  <app-yoko-icon name="warning" [size]="14" class="text-[#8C5A00]" title="Page is locked" />
                }
              </div>

              @if (projectService.canEdit()) {
                <button
                  type="button"
                  (click)="createChildPage($event, node)"
                  class="opacity-0 group-hover:opacity-100 text-[#4B5563] hover:text-[#2B4EC7] p-0.5 rounded-[3px]"
                  title="Add nested child page"
                >
                  <app-yoko-icon name="plus" [size]="14" />
                </button>
              }
            </div>

            <!-- Nested Child Nodes -->
            @if (node.children.length > 0) {
              <div class="pl-4 border-l border-[#ECEEF2] ml-3 space-y-0.5">
                @for (child of node.children; track child.page.id) {
                  <div
                    (click)="pageService.selectPage(child.page.id)"
                    class="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] text-xs cursor-pointer transition-colors"
                    [ngClass]="
                      pageService.activePageId() === child.page.id
                        ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                        : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                    "
                  >
                    <div class="flex items-center gap-2 min-w-0">
                      <app-yoko-icon name="document" [size]="16" />
                      <span class="truncate">{{ child.page.title }}</span>
                      @if (child.page.is_locked) {
                        <app-yoko-icon name="warning" [size]="14" class="text-[#8C5A00]" />
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        } @empty {
          <div class="px-3 py-4 text-xs text-[#6B7280] text-center">
            No pages in this collection yet.
          </div>
        }
      </div>
    </div>
  `,
})
export class PageTreeComponent {
  readonly pageService = inject(PageService);
  readonly projectService = inject(ProjectService);

  createRootPage(): void {
    this.pageService.createPage('Untitled Page');
  }

  createChildPage(event: MouseEvent, parent: PageTreeNode): void {
    event.stopPropagation();
    this.pageService.createPage('Nested Sub-Page', parent.page.id, parent.page.collection_id);
  }
}
