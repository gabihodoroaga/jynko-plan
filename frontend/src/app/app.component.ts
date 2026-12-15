import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService, DevAccountPreset } from './core/services/auth.service';
import { ProjectService } from './core/services/project.service';
import { WorkItemService } from './core/services/work-item.service';
import { PageService } from './core/services/page.service';
import { SettingsService } from './core/services/settings.service';
import { PwaService } from './core/services/pwa.service';
import { ModalComponent } from './shared/components/modal.component';
import { DropdownComponent, DropdownOption } from './shared/components/dropdown.component';
import { YokoIconComponent } from './shared/icons/yoko-icon.component';
import { PendingAttachmentsComponent } from './features/work-items/work-item-attachments/pending-attachments.component';
import { AttachmentService } from './core/services/attachment.service';
import {
  ALL_PRIORITIES,
  ALL_STATUSES,
  Project,
  WorkItem,
  WorkItemPriority,
  WorkItemStatus,
} from './core/models/project.model';
import { createPendingAttachmentRef, removePendingAttachmentRef } from './shared/utils/pending-attachments';
import { insertUploadPlaceholder } from './shared/utils/upload-placeholder';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ModalComponent,
    DropdownComponent,
    YokoIconComponent,
    PendingAttachmentsComponent,
  ],
  template: `
    @if (authService.isSignedOut() || isSignedOutRoute()) {
      <router-outlet />
    } @else {
    <div
      data-testid="app-shell"
      [class.select-none]="isPullDragging()"
      class="relative flex flex-col h-dvh w-full overflow-hidden bg-[#FCFCFD] text-[#111827]"
    >
      @if (showPullIndicator()) {
        <div
          data-testid="pull-to-refresh-indicator"
          [attr.data-pull-ready]="pullReady() || pwaService.refreshing()"
          role="status"
          aria-live="polite"
          class="pointer-events-none fixed left-1/2 z-50 inline-flex items-center gap-2 px-3 py-1.5 rounded-[4px] bg-white border border-[#D1D5DB] text-xs font-medium text-[#4B5563] transition-opacity duration-150"
          [style.top.px]="8"
          [style.transform]="'translate(-50%, ' + pullIndicatorOffset() + 'px)'"
        >
          <app-yoko-icon
            name="refresh"
            [size]="16"
            class="text-[#2B4EC7] shrink-0"
            [class.animate-spin]="pwaService.refreshing()"
            [style.transform]="pwaService.refreshing() ? null : 'rotate(' + pullIconRotation() + 'deg)'"
          />
          <span>
            {{
              pwaService.refreshing()
                ? 'Refreshing…'
                : pullReady()
                  ? 'Release to refresh'
                  : 'Pull down to refresh'
            }}
          </span>
        </div>
      }

      <!-- Global Top Application Bar (Jynko App Icon on left, Search in center, User on right) -->
      <header class="h-12 px-3 sm:px-4 bg-[#FCFCFD] border-b border-[#D1D5DB] flex items-center justify-between gap-2 sm:gap-4 shrink-0 select-none">
        <!-- Left: Mobile Hamburger + Simple Application Brand Icon (no dropdown caret) -->
        <div class="flex items-center gap-2 md:min-w-[180px] shrink-0">
          <button
            type="button"
            (click)="toggleMobileNavigation()"
            aria-label="Toggle mobile navigation"
            [attr.aria-expanded]="settingsService.isMobileMenuOpen()"
            class="md:hidden min-h-[30px] w-[30px] rounded-[4px] flex items-center justify-center text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors"
            title="Toggle navigation menu"
          >
            @if (settingsService.isMobileMenuOpen()) {
              <app-yoko-icon name="cross" [size]="16" />
            } @else {
              <app-yoko-icon name="bullet-list" [size]="16" />
            }
          </button>

          <a
            routerLink="/home"
            (click)="activeRailSection.set('WORK'); settingsService.closeMobileMenu()"
            class="inline-flex items-center gap-2 px-1.5 py-1 rounded-[4px] hover:bg-[#F3F4F6] transition-colors"
            title="Jynko Home"
          >
            <span
              class="w-7 h-7 rounded-[4px] bg-[#EDF2FF] border border-[#D0DCFF] text-[#2B4EC7] flex items-center justify-center shrink-0"
            >
              <app-yoko-icon name="presentation-board" [size]="18" />
            </span>
            <span class="text-[14px] font-semibold tracking-[-0.025em] text-[#111827]">Jynko</span>
          </a>

          @if (authService.appMeta().env === 'dev' || authService.appMeta().env === 'stg') {
            <span
              data-testid="env-badge"
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border text-[11px] font-medium shrink-0"
              [ngClass]="
                authService.appMeta().env === 'dev'
                  ? 'bg-[#FFF9DB] border-[#F3DF99] text-[#8C5A00]'
                  : 'bg-[#EDF2FF] border-[#D0DCFF] text-[#2B4EC7]'
              "
            >
              <span>{{ authService.appMeta().env === 'dev' ? 'Dev' : 'Staging' }}</span>
              @if (authService.appMeta().build_sha) {
                <span class="hidden lg:inline font-mono tabular-nums font-normal opacity-80">
                  · {{ authService.appMeta().build_sha | slice:0:7 }}
                </span>
              }
            </span>
          }
        </div>

        <!-- Center: Global Search Input -->
        <div class="flex-1 max-w-md">
          <div class="relative flex items-center">
            <app-yoko-icon
              name="search"
              [size]="16"
              class="text-[#4B5563] absolute left-2.5 pointer-events-none"
            />
            <input
              type="search"
              [ngModel]="workItemService.filter().search"
              (ngModelChange)="workItemService.updateFilter({ search: $event })"
              placeholder="Search work items"
              class="w-full min-h-[30px] pl-8 pr-3 py-1 rounded-[4px] bg-white border border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#3B5BDB] text-[13px] text-[#111827] placeholder-[#6B7280] focus:outline-none transition-colors"
            />
          </div>
        </div>

        <!-- Right: Offline Indicator + User Avatar & Account Popover Card -->
        <div class="relative flex items-center gap-1.5 sm:gap-2 shrink-0">
          @if (!pwaService.isOnline() && settingsService.generalSettings().pwaOfflineBanner) {
            <span
              data-testid="pwa-offline-badge"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[#FFF9DB] border border-[#F3DF99] text-[#8C5A00] text-[11px] font-medium shrink-0"
              title="Network connection lost — reading from cached data where available"
            >
              <span class="w-1.5 h-1.5 rounded-full bg-[#8C5A00]"></span>
              <span class="hidden sm:inline">Offline</span>
            </span>
          }

          <button
            type="button"
            (click)="toggleUserMenu($event)"
            aria-label="Open user menu"
            [title]="authService.currentUser().name"
            class="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center overflow-hidden border border-[#D1D5DB] focus:outline-none transition-colors"
            [style.backgroundColor]="authService.avatarColor()"
          >
            @if (authService.currentUser().avatar_url) {
              <img
                [src]="authService.currentUser().avatar_url"
                [alt]="authService.currentUser().name"
                class="w-full h-full object-cover"
              />
            } @else {
              <span>{{ authService.userInitial() }}</span>
            }
          </button>

          @if (isUserMenuOpen()) {
            <!-- Backdrop to dismiss on outside click -->
            <div
              class="fixed inset-0 z-40"
              (click)="isUserMenuOpen.set(false); isSwitchAccountOpen.set(false)"
            ></div>

            <!-- Account Card Dropdown -->
            <div
              data-testid="user-dropdown-card"
              (click)="$event.stopPropagation()"
              class="absolute right-0 top-9 z-50 w-[calc(100vw-1.5rem)] max-w-80 rounded-[6px] bg-white border border-[#D1D5DB] overflow-hidden"
            >
              <!-- Upper Account Identity & Profile Action -->
              <div class="p-4 flex items-start gap-3.5">
                <div
                  class="w-12 h-12 rounded-full text-white text-lg font-semibold flex items-center justify-center shrink-0 overflow-hidden"
                  [style.backgroundColor]="authService.avatarColor()"
                >
                  @if (authService.currentUser().avatar_url) {
                    <img
                      [src]="authService.currentUser().avatar_url"
                      [alt]="authService.currentUser().name"
                      class="w-full h-full object-cover"
                    />
                  } @else {
                    <span>{{ authService.userInitial() }}</span>
                  }
                </div>

                <div class="min-w-0 flex-1">
                  <div class="text-sm font-semibold text-[#111827] truncate">
                    {{ authService.currentUser().name }}
                  </div>
                  <div class="text-xs text-[#6B7280] truncate mt-0.5">
                    {{ authService.currentUser().email }}
                  </div>

                  <div class="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      (click)="openProfilePage()"
                      aria-label="Open user profile"
                      class="inline-flex items-center min-h-[30px] px-3 py-1 rounded-[4px] bg-[#3B5BDB] hover:bg-[#2B4EC7] text-white text-xs font-medium transition-colors"
                    >
                      Profile
                    </button>
                    <button
                      type="button"
                      (click)="onSwitchAccountClick()"
                      aria-label="Switch user account"
                      [attr.aria-expanded]="authService.isDevMode ? isSwitchAccountOpen() : null"
                      [attr.aria-controls]="authService.isDevMode ? 'user-dropdown-account-switcher' : null"
                      class="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] transition-colors"
                    >
                      <app-yoko-icon name="user" [size]="16" class="text-[#4B5563]" />
                      <span>Switch account</span>
                    </button>
                  </div>
                </div>
              </div>

              @if (authService.isDevMode && isSwitchAccountOpen()) {
                <div
                  id="user-dropdown-account-switcher"
                  data-testid="dev-account-switcher-list"
                  class="border-t border-[#ECEEF2] bg-[#F9FAFB] px-3 py-2.5 space-y-1.5 max-h-60 overflow-y-auto"
                >
                  <div class="px-2 flex items-center justify-between">
                    <span class="text-[11px] font-medium text-[#6B7280]">
                      Other accounts (dev)
                    </span>
                  </div>
                  @for (acc of otherSwitchableAccounts(); track acc.email) {
                    <button
                      type="button"
                      (click)="switchToDevAccount(acc)"
                      [attr.aria-label]="'Switch to account ' + acc.email"
                      class="w-full px-2.5 py-2 rounded-[4px] flex items-center gap-2.5 text-left hover:bg-white border border-transparent hover:border-[#ECEEF2] transition-colors"
                    >
                      <span
                        class="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                        [style.backgroundColor]="acc.avatar_color || '#3B5BDB'"
                      >
                        {{ (acc.name || acc.email).charAt(0).toUpperCase() }}
                      </span>
                      <span class="min-w-0 flex-1">
                        <span class="block text-xs font-medium text-[#111827] truncate">{{ acc.name }}</span>
                        <span class="block text-[11px] text-[#6B7280] truncate">{{ acc.email }}</span>
                      </span>
                      @if (acc.badge) {
                        <span class="text-[11px] px-1.5 py-0.5 rounded-[3px] bg-[#F3F4F6] text-[#4B5563] font-medium shrink-0">
                          {{ acc.badge }}
                        </span>
                      }
                    </button>
                  }
                  <button
                    type="button"
                    (click)="openSignedOutChooser()"
                    aria-label="Use another account"
                    class="w-full px-2.5 py-2 rounded-[4px] flex items-center gap-2.5 text-left text-xs font-medium text-[#2B4EC7] hover:bg-white border border-transparent hover:border-[#ECEEF2] transition-colors"
                  >
                    <span class="w-7 h-7 rounded-full bg-[#EDF2FF] text-[#2B4EC7] flex items-center justify-center shrink-0">
                      <app-yoko-icon name="plus" [size]="16" />
                    </span>
                    <span>Use another account…</span>
                  </button>
                </div>
              }

              <!-- Bottom Action Bar: Install App (when in browser tab) + Sign out -->
              <div class="px-4 py-2.5 border-t border-[#ECEEF2] bg-[#F9FAFB] flex items-center justify-between gap-2">
                @if (!pwaService.isStandalone() && settingsService.generalSettings().pwaShowInstallAction) {
                  <button
                    type="button"
                    (click)="installPwaFromMenu()"
                    aria-label="Install Jynko PWA"
                    class="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-[4px] border border-[#D0DCFF] bg-[#EDF2FF] hover:bg-[#D0DCFF]/60 text-xs font-medium text-[#2B4EC7] transition-colors"
                  >
                    <app-yoko-icon name="external-link" [size]="16" />
                    <span>Install app</span>
                  </button>
                } @else if (pwaService.isStandalone()) {
                  <button
                    type="button"
                    (click)="refreshFromMenu()"
                    aria-label="Refresh Jynko app"
                    [disabled]="pwaService.refreshing()"
                    class="inline-flex items-center gap-1.5 min-h-[30px] px-3 py-1 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] text-xs font-medium text-[#111827] disabled:opacity-60 transition-colors"
                  >
                    <app-yoko-icon name="refresh" [size]="16" [class.animate-spin]="pwaService.refreshing()" />
                    <span>Refresh app</span>
                  </button>
                } @else {
                  <span></span>
                }
                <button
                  type="button"
                  (click)="signOut()"
                  aria-label="Sign out"
                  class="min-h-[30px] px-3 py-1 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] text-xs font-medium text-[#111827] transition-colors"
                >
                  Sign out
                </button>
              </div>
            </div>
          }
        </div>
      </header>

      <!-- Main 3-Column Body: [1. Left Rail] + [2. Contextual Secondary Panel (Work | Wiki)] + [3. Right Workspace] -->
      <div class="relative flex flex-1 min-h-0 overflow-hidden">
        <!-- Mobile Backdrop Overlay when off-canvas navigation drawer is open -->
        @if (settingsService.isMobileMenuOpen()) {
          <div
            data-testid="mobile-nav-backdrop"
            class="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[1px] md:hidden"
            (click)="settingsService.closeMobileMenu()"
          ></div>
        }

        <!-- Single-DOM Off-Canvas Navigation Wrapper on < md; Static Flex Row on >= md -->
        <div
          data-testid="app-navigation-drawer"
          class="fixed inset-y-0 left-0 z-50 flex transition-transform duration-200 ease-out md:static md:z-auto md:translate-x-0 shrink-0"
          [ngClass]="
            settingsService.isMobileMenuOpen()
              ? 'translate-x-0'
              : '-translate-x-full md:translate-x-0'
          "
        >
        <!-- 1. Left Icon Navigation Rail (w-[68px]) with ONLY 3 buttons: Work, Wiki, Settings -->
        <nav
          aria-label="Primary rail"
          class="w-[68px] bg-[#FCFCFD] border-r border-[#D1D5DB] flex flex-col items-center pt-3 pb-4 shrink-0 select-none"
        >
          <div class="flex flex-col items-center gap-2.5 w-full px-1.5">
            <!-- Button 1: Work -->
            <a
              [routerLink]="['/projects', projectService.activeProjectId(), 'work-items']"
              (click)="activeRailSection.set('WORK'); sidebarCollapsed.set(false)"
              class="group w-full py-1.5 rounded-[4px] flex flex-col items-center gap-1 text-center cursor-pointer transition-colors"
              [ngClass]="
                activeRailSection() === 'WORK'
                  ? 'bg-[#EDF2FF] text-[#2B4EC7]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              "
            >
              <app-yoko-icon name="presentation-board" [size]="16" />
              <span class="text-[11px] font-medium leading-tight">Work</span>
            </a>

            <!-- Button 2: Wiki -->
            <a
              routerLink="/wiki"
              (click)="activeRailSection.set('WIKI'); sidebarCollapsed.set(false)"
              class="group w-full py-1.5 rounded-[4px] flex flex-col items-center gap-1 text-center cursor-pointer transition-colors"
              [ngClass]="
                activeRailSection() === 'WIKI'
                  ? 'bg-[#EDF2FF] text-[#2B4EC7]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              "
            >
              <app-yoko-icon name="book" [size]="16" />
              <span class="text-[11px] font-medium leading-tight">Wiki</span>
            </a>

            <!-- Subtle Horizontal Divider -->
            <div class="w-8 border-b border-[#ECEEF2] my-0.5"></div>

            <!-- Button 3: Settings -->
            <a
              routerLink="/settings"
              (click)="activeRailSection.set('SETTINGS'); sidebarCollapsed.set(false); settingsService.openGeneralSettings()"
              aria-label="Open Settings"
              class="group w-full py-1.5 rounded-[4px] flex flex-col items-center gap-1 text-center cursor-pointer transition-colors"
              [ngClass]="
                activeRailSection() === 'SETTINGS'
                  ? 'bg-[#EDF2FF] text-[#2B4EC7]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              "
            >
              <app-yoko-icon name="setting" [size]="16" />
              <span class="text-[11px] font-medium leading-tight">Settings</span>
            </a>
          </div>
        </nav>

        <!-- 2. Contextual Secondary Panel (w-64 / 256px): Switches between WORK panel and WIKI panel -->
        @if (!sidebarCollapsed()) {
          <aside
            class="w-64 bg-[#F9FAFB] border-r border-[#D1D5DB] flex flex-col justify-between shrink-0 select-none overflow-hidden"
          >
            @if (activeRailSection() === 'WIKI') {
              <!-- ==================== SECTION 2: WIKI SECONDARY PANEL ==================== -->
              <div class="flex-1 overflow-y-auto px-3 pt-3.5 pb-4 space-y-3.5">
                <!-- Panel Header: "Wiki" + collapse icon -->
                <div class="flex items-center justify-between px-1">
                  <span class="text-[14px] font-semibold text-[#111827] tracking-[-0.025em]">Wiki</span>
                  <button
                    type="button"
                    (click)="sidebarCollapsed.set(true)"
                    aria-label="Collapse secondary panel"
                    class="p-1 rounded-[4px] hover:bg-[#F3F4F6] text-[#4B5563] hover:text-[#111827] transition-colors"
                    title="Collapse Wiki panel"
                  >
                    <app-yoko-icon name="chevron-right" [size]="14" class="rotate-180" />
                  </button>
                </div>

                <!-- "+ New page" Outlined Action Button -->
                @if (projectService.canEdit()) {
                  <div>
                    <button
                      type="button"
                      (click)="isCreatePageOpen.set(true)"
                      class="w-full min-h-[32px] flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] text-[13px] font-medium text-[#111827] transition-colors"
                    >
                      <app-yoko-icon name="plus" [size]="16" class="text-[#4B5563]" />
                      <span>New page</span>
                    </button>
                  </div>
                }

                <!-- Wiki "Home" Link -->
                <div>
                  <button
                    type="button"
                    (click)="selectWikiHome()"
                    class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors text-left"
                  >
                    <app-yoko-icon name="inbox" [size]="16" />
                    <span>Home</span>
                  </button>
                </div>

                <!-- "Collections" Section with Nested Pages Tree per Collection -->
                <div class="pt-1 space-y-1">
                  <div class="flex items-center justify-between px-1.5 py-1">
                    <button
                      type="button"
                      (click)="wikiCollectionsExpanded.set(!wikiCollectionsExpanded())"
                      class="flex-1 flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111827] rounded-[3px] focus-visible:outline-offset-1"
                    >
                      <app-yoko-icon
                        name="chevron-right"
                        [size]="14"
                        class="transition-transform duration-150"
                        [class.rotate-90]="wikiCollectionsExpanded()"
                      />
                      <span>Collections</span>
                    </button>
                  </div>

                  @if (wikiCollectionsExpanded()) {
                    <div class="space-y-1">
                      @for (col of pageService.collections(); track col.id) {
                        <div class="space-y-0.5">
                          <!-- Collection Row -->
                          <div
                            class="group flex items-center justify-between px-1.5 py-1 rounded-[4px] transition-colors"
                            [ngClass]="
                              pageService.activeCollectionId() === col.id
                                ? 'bg-[#EDF2FF] text-[#2B4EC7]'
                                : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                            "
                          >
                            <button
                              type="button"
                              (click)="selectAndToggleCollection(col.id)"
                              [attr.aria-label]="'Collection ' + col.name"
                              class="flex-1 flex items-center gap-1.5 text-[13px] font-medium text-left min-w-0 rounded-[3px] focus-visible:outline-offset-1"
                            >
                              <app-yoko-icon
                                name="chevron-right"
                                [size]="14"
                                class="transition-transform duration-150 shrink-0"
                                [class.rotate-90]="isCollectionExpanded(col.id)"
                              />
                              <app-yoko-icon name="folder" [size]="16" class="shrink-0" />
                              <span class="truncate">{{ col.name }}</span>
                            </button>

                            @if (projectService.canEdit()) {
                              <button
                                type="button"
                                (click)="openNewPageInCollection(col.id)"
                                class="p-0.5 rounded-[3px] hover:bg-[#ECEEF2] text-[#4B5563] hover:text-[#111827]"
                                title="New page in {{ col.name }}"
                              >
                                <app-yoko-icon name="plus" [size]="14" />
                              </button>
                            }
                          </div>

                          <!-- Nested Pages Tree inside this Collection -->
                          @if (isCollectionExpanded(col.id)) {
                            <div class="ml-3.5 pl-2.5 border-l border-[#ECEEF2] space-y-0.5">
                              @for (node of pageService.getPagesTreeForCollection(col.id); track node.page.id) {
                                <!-- Root Page in Collection -->
                                <button
                                  type="button"
                                  (click)="selectWikiPage(node.page.id)"
                                  class="w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] transition-colors text-left"
                                  [ngClass]="
                                    pageService.activePage()?.id === node.page.id
                                      ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                                      : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                                  "
                                >
                                  <app-yoko-icon name="document" [size]="16" />
                                  <span class="truncate">{{ node.page.title }}</span>
                                </button>

                                <!-- Nested Child Sub-Pages -->
                                @if (node.children.length > 0) {
                                  <div class="ml-3.5 pl-2.5 border-l border-[#ECEEF2] space-y-0.5">
                                    @for (child of node.children; track child.page.id) {
                                      <button
                                        type="button"
                                        (click)="selectWikiPage(child.page.id)"
                                        class="w-full flex items-center gap-2 px-2 py-1 rounded-[4px] text-xs transition-colors text-left"
                                        [ngClass]="
                                          pageService.activePage()?.id === child.page.id
                                            ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                                            : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                                        "
                                      >
                                        <app-yoko-icon name="document" [size]="16" />
                                        <span class="truncate">{{ child.page.title }}</span>
                                      </button>
                                    }
                                  </div>
                                }
                              }
                            </div>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>

                <!-- Shared Section -->
                <div class="pt-1 space-y-1">
                  <button
                    type="button"
                    (click)="wikiSharedExpanded.set(!wikiSharedExpanded())"
                    class="w-full flex items-center gap-1.5 px-1.5 py-1 text-xs font-medium text-[#6B7280] hover:text-[#111827]"
                  >
                    <app-yoko-icon
                      name="chevron-right"
                      [size]="14"
                      class="transition-transform duration-150"
                      [class.rotate-90]="wikiSharedExpanded()"
                    />
                    <span>Shared</span>
                  </button>
                  @if (wikiSharedExpanded()) {
                    <div class="py-2 text-center text-xs text-[#6B7280]">No shared pages</div>
                  }
                </div>

                <!-- Private Section -->
                <div class="pt-1 space-y-1">
                  <button
                    type="button"
                    (click)="wikiPrivateExpanded.set(!wikiPrivateExpanded())"
                    class="w-full flex items-center gap-1.5 px-1.5 py-1 text-xs font-medium text-[#6B7280] hover:text-[#111827]"
                  >
                    <app-yoko-icon
                      name="chevron-right"
                      [size]="14"
                      class="transition-transform duration-150"
                      [class.rotate-90]="wikiPrivateExpanded()"
                    />
                    <span>Private</span>
                  </button>
                  @if (wikiPrivateExpanded()) {
                    <div class="py-2 text-center text-xs text-[#6B7280]">No private pages</div>
                  }
                </div>

                <!-- Archives Section -->
                <div class="pt-1">
                  <button
                    type="button"
                    class="w-full flex items-center gap-1.5 px-1.5 py-1 text-xs font-medium text-[#6B7280] hover:text-[#111827]"
                  >
                    <app-yoko-icon name="chevron-right" [size]="14" />
                    <span>Archives</span>
                  </button>
                </div>
              </div>
            } @else if (activeRailSection() === 'SETTINGS') {
              <!-- ==================== SECTION 3: SETTINGS SECONDARY PANEL ==================== -->
              <div class="flex-1 overflow-y-auto px-3 pt-3.5 pb-4 space-y-4">
                <!-- Panel Header: "Settings" + collapse icon -->
                <div class="flex items-center justify-between px-1">
                  <span class="text-[14px] font-semibold text-[#111827] tracking-[-0.025em]">Settings</span>
                  <button
                    type="button"
                    (click)="sidebarCollapsed.set(true)"
                    aria-label="Collapse secondary panel"
                    class="p-1 rounded-[4px] hover:bg-[#F3F4F6] text-[#4B5563] hover:text-[#111827] transition-colors"
                    title="Collapse Settings panel"
                  >
                    <app-yoko-icon name="chevron-right" [size]="14" class="rotate-180" />
                  </button>
                </div>

                <!-- General Application Settings Section -->
                <div class="space-y-1">
                  <div class="px-2 py-1 text-xs font-medium text-[#6B7280]">Application</div>
                  <button
                    type="button"
                    (click)="openGeneralSettingsFromSidebar()"
                    aria-label="Open General App Settings"
                    class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-[13px] transition-colors text-left"
                    [ngClass]="
                      settingsService.activeScope() === 'GENERAL'
                        ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                        : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                    "
                  >
                    <app-yoko-icon name="setting" [size]="16" />
                    <span>General settings</span>
                  </button>
                </div>

                <!-- Per-Project Settings List -->
                <div class="pt-1 space-y-1">
                  <div class="px-2 py-1 text-xs font-medium text-[#6B7280]">Project settings</div>
                  <div class="space-y-1">
                    @for (proj of projectService.projects(); track proj.id) {
                      <button
                        type="button"
                        (click)="openProjectSettingsFromSidebar(proj.id)"
                        [attr.aria-label]="'Open project settings for ' + proj.name"
                        class="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[4px] text-[13px] transition-colors text-left"
                        [ngClass]="
                          settingsService.activeScope() === 'PROJECT' &&
                          projectService.activeProjectId() === proj.id
                            ? 'bg-[#EDF2FF] text-[#2B4EC7] font-medium'
                            : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                        "
                      >
                        <span class="flex items-center gap-2 min-w-0">
                          <app-yoko-icon name="folder" [size]="16" />
                          <span class="truncate">{{ proj.name }}</span>
                        </span>
                        <span class="px-1.5 py-0.5 rounded-[3px] bg-[#F3F4F6] border border-[#ECEEF2] font-mono tabular-nums text-[11px] text-[#6B7280]">
                          {{ proj.key_prefix }}
                        </span>
                      </button>
                    }
                  </div>
                </div>
              </div>
            } @else {
              <!-- ==================== SECTION 1: WORK SECONDARY PANEL ==================== -->
              <div class="flex-1 overflow-y-auto px-3 pt-3.5 pb-4 space-y-3.5">
                <!-- Panel Header: "Work" + collapse icon -->
                <div class="flex items-center justify-between px-1">
                  <span class="text-[14px] font-semibold text-[#111827] tracking-[-0.025em]">Work</span>
                  <div class="flex items-center gap-1 text-[#4B5563]">
                    <button
                      type="button"
                      (click)="sidebarCollapsed.set(true)"
                      aria-label="Collapse secondary panel"
                      class="p-1 rounded-[4px] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                      title="Collapse Work panel"
                    >
                      <app-yoko-icon name="chevron-right" [size]="14" class="rotate-180" />
                    </button>
                  </div>
                </div>

                <!-- Top Personal Navigation Links: Home, My Work, Stickies -->
                <div class="space-y-0.5">
                  <a
                    routerLink="/home"
                    routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                    class="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                  >
                    <app-yoko-icon name="inbox" [size]="16" />
                    <span>Home</span>
                  </a>

                  <a
                    routerLink="/my-work"
                    routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                    class="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                  >
                    <app-yoko-icon name="user" [size]="16" />
                    <span>My Work</span>
                  </a>

                  <a
                    routerLink="/stickies"
                    routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                    class="flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                  >
                    <app-yoko-icon name="tag" [size]="16" />
                    <span>Stickies</span>
                  </a>
                </div>

                <!-- Projects Tree Section with "+" Button at the Root of the Projects List -->
                <div class="pt-1 space-y-1">
                  <div class="flex items-center justify-between px-1.5 py-1">
                    <button
                      type="button"
                      (click)="projectsTreeExpanded.set(!projectsTreeExpanded())"
                      class="flex-1 flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111827] text-left rounded-[3px] focus-visible:outline-offset-1"
                    >
                      <app-yoko-icon
                        name="chevron-right"
                        [size]="14"
                        class="transition-transform duration-150"
                        [class.rotate-90]="projectsTreeExpanded()"
                      />
                      <span>Projects</span>
                    </button>

                    <button
                      type="button"
                      (click)="projectService.openCreateProjectModal()"
                      class="p-1 rounded-[4px] hover:bg-[#F3F4F6] text-[#4B5563] hover:text-[#111827] transition-colors"
                      title="Create new project"
                      aria-label="Create new project"
                    >
                      <app-yoko-icon name="plus" [size]="14" />
                    </button>
                  </div>

                  @if (projectsTreeExpanded()) {
                    <div class="space-y-1.5">
                      @for (proj of projectService.projects(); track proj.id) {
                        <div class="space-y-0.5">
                          <!-- Project Node Header -->
                          <button
                            type="button"
                            (click)="selectAndToggleProject(proj.id)"
                            class="w-full flex items-center gap-1.5 px-1.5 py-1.5 rounded-[4px] text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] text-left transition-colors focus-visible:outline-offset-1"
                          >
                            <app-yoko-icon
                              name="chevron-right"
                              [size]="14"
                              class="text-[#4B5563] transition-transform duration-150 shrink-0"
                              [class.rotate-90]="isProjectExpanded(proj.id)"
                            />
                            <app-yoko-icon name="folder" [size]="16" class="text-[#4B5563] shrink-0" />
                            <span class="truncate">{{ proj.name }}</span>
                          </button>

                          <!-- Indented Project Child Links: Overview, Work items, Cycles, Epics, Modules, Pages -->
                          @if (isProjectExpanded(proj.id)) {
                            <div class="ml-3.5 pl-2.5 border-l border-[#ECEEF2] space-y-0.5">
                              <a
                                [routerLink]="['/projects', proj.id]"
                                routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                                [routerLinkActiveOptions]="{ exact: true }"
                                (click)="selectProjectOnly(proj.id)"
                                [attr.aria-label]="'Open ' + proj.name + ' overview'"
                                class="flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                              >
                                <app-yoko-icon name="inbox" [size]="16" />
                                <span>Overview</span>
                              </a>

                              <a
                                [routerLink]="['/projects', proj.id, 'work-items']"
                                routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                                (click)="selectProjectOnly(proj.id); workItemService.resetFilters()"
                                [attr.aria-label]="'Open ' + proj.name + ' work items'"
                                class="flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                              >
                                <app-yoko-icon name="bullet-list" [size]="16" />
                                <span>Work items</span>
                              </a>

                              <a
                                [routerLink]="['/projects', proj.id, 'cycles']"
                                routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                                (click)="selectProjectOnly(proj.id)"
                                class="flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                              >
                                <app-yoko-icon name="calendar" [size]="16" />
                                <span>Cycles</span>
                              </a>

                              <a
                                [routerLink]="['/projects', proj.id, 'epics']"
                                routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                                (click)="selectProjectOnly(proj.id)"
                                class="flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                              >
                                <app-yoko-icon name="path" [size]="16" />
                                <span>Epics</span>
                              </a>

                              <a
                                [routerLink]="['/projects', proj.id, 'modules']"
                                routerLinkActive="bg-[#EDF2FF] text-[#2B4EC7] font-medium"
                                (click)="selectProjectOnly(proj.id)"
                                class="flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                              >
                                <app-yoko-icon name="folder" [size]="16" />
                                <span>Modules</span>
                              </a>

                              <a
                                routerLink="/wiki"
                                (click)="openProjectPagesInWiki(proj)"
                                [attr.aria-label]="'Open ' + proj.name + ' pages in Wiki'"
                                class="flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-[13px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                              >
                                <app-yoko-icon name="document" [size]="16" />
                                <span>Pages</span>
                              </a>
                            </div>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              </div>
            }
          </aside>
        } @else {
          <!-- Collapsed Secondary Panel Strip with Expand Button -->
          <aside
            class="w-11 bg-[#F9FAFB] border-r border-[#D1D5DB] flex flex-col items-center pt-3.5 pb-4 shrink-0 select-none"
          >
            <button
              type="button"
              (click)="sidebarCollapsed.set(false)"
              aria-label="Expand secondary panel"
              title="Expand panel"
              class="p-1.5 rounded-[4px] hover:bg-[#F3F4F6] text-[#4B5563] hover:text-[#111827] transition-colors"
            >
              <app-yoko-icon name="chevron-right" [size]="14" />
            </button>
          </aside>
        }
        </div>

        <!-- 3. Right Main Workspace Column -->
        <div class="flex-1 flex flex-col min-w-0 overflow-hidden bg-white">
          <div class="flex-1 flex overflow-hidden">
            <main
              class="flex-1 w-full overflow-auto bg-white"
              [style.--project-bg]="settingsService.activeProjectBackground().canvas"
              [attr.data-project-bg]="settingsService.activeProjectBackground().key"
            >
              <router-outlet></router-outlet>
            </main>
          </div>
        </div>
      </div>

      <!-- Global Quick Create Work Item Modal -->
      <app-modal
        [isOpen]="workItemService.isQuickCreateOpen()"
        title="Create work item"
        maxWidth="max-w-2xl"
        [dismissible]="!quickCreateBusy()"
        (closed)="closeQuickCreate()"
      >
        <form (ngSubmit)="submitQuickCreate()" class="space-y-3.5">
          <fieldset class="space-y-3.5 min-w-0" [disabled]="quickCreateBusy() || !!quickCreatedItem()">
          <div>
            <label for="quick-create-title" class="block text-xs font-medium text-[#111827] mb-1">Title</label>
            <input
              id="quick-create-title"
              type="text"
              name="title"
              [(ngModel)]="newTitle"
              required
              placeholder="e.g., Implement Firestore atomic sequence counter"
              class="jynko-input"
            />
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label for="quick-create-description" class="block text-xs font-medium text-[#111827]">Description (Markdown)</label>
              <!-- PLAN-28: same "Attach file" link as the work item page description -->
              <input
                #quickCreateDescFileInput
                type="file"
                multiple
                class="hidden"
                data-testid="quick-create-description-file-input"
                (change)="onQuickCreateDescFileInputChange($event)"
              />
              <button
                type="button"
                (click)="quickCreateDescFileInput.click()"
                aria-label="Attach file to description"
                class="text-[11px] text-[#6B7280] hover:text-[#3B5BDB] disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
              >
                <svg class="w-3 h-3 text-[#9CA3AF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                </svg>
                <span>Attach file</span>
              </button>
            </div>
            <div
              class="growable-textarea text-xs font-mono leading-relaxed"
              [attr.data-replicated-value]="newDescription || ''"
            >
              <textarea
                id="quick-create-description"
                name="description"
                [(ngModel)]="newDescription"
                (input)="syncGrowableTextarea($event)"
                (paste)="onQuickCreateDescPaste($event)"
                (drop)="onQuickCreateDescDrop($event)"
                (dragover)="$event.preventDefault()"
                placeholder="Describe acceptance criteria and technical details... (Drop files or paste images here)"
                class="auto-grow-description w-full min-h-[160px] max-h-[200vh] px-3 py-2 text-xs font-mono leading-relaxed bg-white text-[#111827] border border-[#D1D5DB] rounded-[4px] focus:outline-none focus:border-[#3B5BDB] resize-y"
              ></textarea>
            </div>
          </div>
          </fieldset>

          <!-- PLAN-28: Attachments section just below the description (as on the work item page);
               files are uploaded to the work item right after it is created -->
          <app-pending-attachments
            #quickCreateAttachments
            [(files)]="newAttachments"
            [disabled]="quickCreateBusy()"
            [failed]="failedAttachmentNames()"
            (removed)="onQuickCreateAttachmentRemoved($event)"
          ></app-pending-attachments>

          <fieldset class="space-y-3.5 min-w-0" [disabled]="quickCreateBusy() || !!quickCreatedItem()">

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <span class="block text-[11px] font-medium text-[#4B5563] mb-1">Status</span>
              <app-dropdown
                [options]="statusOptions"
                [value]="newStatus"
                (valueChange)="onNewStatusChange($event)"
                ariaLabel="New work item status"
                [fullWidth]="true"
              ></app-dropdown>
            </div>

            <div>
              <span class="block text-[11px] font-medium text-[#4B5563] mb-1">Priority</span>
              <app-dropdown
                [options]="priorityOptions"
                [value]="newPriority"
                (valueChange)="onNewPriorityChange($event)"
                ariaLabel="New work item priority"
                [fullWidth]="true"
              ></app-dropdown>
            </div>

            <div>
              <span class="block text-[11px] font-medium text-[#4B5563] mb-1">Cycle</span>
              <app-dropdown
                [options]="cycleOptions()"
                [value]="newCycleId"
                emptyLabel="No cycle"
                (valueChange)="onNewCycleChange($event)"
                ariaLabel="New work item cycle"
                [fullWidth]="true"
              ></app-dropdown>
            </div>

            <div>
              <label for="quick-create-estimate" class="block text-[11px] font-medium text-[#4B5563] mb-1">Estimate (pts)</label>
              <input
                id="quick-create-estimate"
                type="number"
                name="estimate"
                [(ngModel)]="newEstimate"
                min="0"
                class="jynko-input font-mono tabular-nums"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div class="flex items-center justify-between mb-1">
                <label for="quick-create-start-date" class="block text-[11px] font-medium text-[#4B5563]">
                  Start date <span class="font-normal text-[#6B7280]">(optional)</span>
                </label>
                @if (newStartDate) {
                  <button
                    type="button"
                    (click)="newStartDate = ''"
                    class="text-[11px] text-[#6B7280] hover:text-[#111827]"
                  >
                    Clear
                  </button>
                }
              </div>
              <input
                id="quick-create-start-date"
                type="date"
                name="startDate"
                [(ngModel)]="newStartDate"
                class="jynko-input font-mono tabular-nums"
              />
            </div>
            <div>
              <div class="flex items-center justify-between mb-1">
                <label for="quick-create-due-date" class="block text-[11px] font-medium text-[#4B5563]">
                  Due date <span class="font-normal text-[#6B7280]">(optional)</span>
                </label>
                @if (newDueDate) {
                  <button
                    type="button"
                    (click)="newDueDate = ''"
                    class="text-[11px] text-[#6B7280] hover:text-[#111827]"
                  >
                    Clear
                  </button>
                }
              </div>
              <input
                id="quick-create-due-date"
                type="date"
                name="dueDate"
                [(ngModel)]="newDueDate"
                class="jynko-input font-mono tabular-nums"
              />
            </div>
          </div>
          </fieldset>

          @if (quickCreateError()) {
            <div
              role="alert"
              data-testid="quick-create-error"
              class="px-2.5 py-1.5 rounded-[4px] bg-[#FFF5F5] border border-[#FFC9C9] text-xs text-[#C92A2A]"
            >
              {{ quickCreateError() }}
            </div>
          }

          <div class="flex items-center justify-end gap-2 pt-3 border-t border-[#ECEEF2]">
            @if (quickCreateBusy() && quickCreateStatus()) {
              <span class="mr-auto text-[11px] text-[#4B5563] truncate" aria-live="polite" data-testid="quick-create-status">
                {{ quickCreateStatus() }}
              </span>
            }
            <button
              type="button"
              (click)="closeQuickCreate()"
              [disabled]="quickCreateBusy()"
              class="jynko-btn-outline jynko-btn-compact"
            >
              {{ quickCreatedItem() ? 'Close' : 'Cancel' }}
            </button>
            <button
              type="submit"
              [disabled]="quickCreateBusy() || (!!quickCreatedItem() && newAttachments().length === 0)"
              [attr.aria-busy]="quickCreateBusy()"
              data-testid="quick-create-submit"
              class="jynko-btn-primary jynko-btn-compact"
            >
              @if (quickCreateBusy()) {
                {{ quickCreatedItem() ? 'Uploading...' : 'Creating...' }}
              } @else if (quickCreatedItem()) {
                Retry failed uploads
              } @else {
                Create work item
              }
            </button>
          </div>
        </form>
      </app-modal>

      <!-- Global Quick Create Wiki Page Modal -->
      <app-modal
        [isOpen]="isCreatePageOpen()"
        title="Create wiki page"
        (closed)="isCreatePageOpen.set(false)"
      >
        <form (ngSubmit)="submitCreateWikiPage()" class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-[#111827] mb-1">Page title</label>
            <input
              type="text"
              name="pageTitle"
              [(ngModel)]="newPageTitle"
              required
              placeholder="e.g., Q4 Architecture RFC"
              class="jynko-input"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-[#111827] mb-1">Collection</label>
            <app-dropdown
              [options]="collectionOptions()"
              [value]="newPageCollectionId"
              (valueChange)="newPageCollectionId = $event"
              [fullWidth]="true"
            ></app-dropdown>
          </div>

          <div class="flex justify-end gap-2 pt-3 border-t border-[#ECEEF2]">
            <button
              type="button"
              (click)="isCreatePageOpen.set(false)"
              class="jynko-btn-outline jynko-btn-compact"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="jynko-btn-primary jynko-btn-compact"
            >
              Create page
            </button>
          </div>
        </form>
      </app-modal>

      <!-- Global Create / Edit Project Modal -->
      <app-modal
        [isOpen]="projectService.isProjectModalOpen()"
        [title]="projectService.editingProject() ? 'Edit project' : 'Create new project'"
        (closed)="projectService.closeProjectModal()"
      >
        <form (ngSubmit)="submitCreateProject()" class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-[#111827] mb-1">Project name</label>
            <input
              type="text"
              name="projName"
              [(ngModel)]="newProjectName"
              required
              aria-label="New project name"
              placeholder="e.g., mobile-sdk"
              class="jynko-input"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#111827] mb-1">
              Key prefix (2-10 uppercase chars)
            </label>
            <input
              type="text"
              name="projPrefix"
              [(ngModel)]="newProjectPrefix"
              required
              aria-label="New project key prefix"
              placeholder="e.g., MSDK"
              class="jynko-input font-mono uppercase"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#111827] mb-1">Description</label>
            <textarea
              rows="2"
              name="projDesc"
              [(ngModel)]="newProjectDesc"
              aria-label="New project description"
              class="jynko-input resize-y"
            ></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-[#ECEEF2]">
            <button
              type="button"
              (click)="projectService.closeProjectModal()"
              class="jynko-btn-outline jynko-btn-compact"
            >
              Cancel
            </button>
            <button
              type="submit"
              aria-label="Submit create project"
              class="jynko-btn-primary jynko-btn-compact"
            >
              {{ projectService.editingProject() ? 'Save changes' : 'Create project' }}
            </button>
          </div>
        </form>
      </app-modal>

      <!-- Non-Intrusive Top-Layer PWA Update Toast -->
      <div
        #pwaToastEl
        id="pwa-update-toast"
        [attr.popover]="'manual'"
        role="status"
        aria-live="polite"
        class="pwa-toast rounded-[6px] bg-white border border-[#D1D5DB] p-3.5 text-xs text-[#111827]"
        [class.pwa-toast-fallback-open]="pwaService.updateAvailable()"
      >
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="font-semibold text-[#111827]">Update available</div>
            <div class="text-[11px] text-[#6B7280] mt-0.5">A new version of Jynko is ready.</div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              (click)="pwaService.applyUpdateAndReload()"
              class="jynko-btn-primary jynko-btn-compact"
            >
              Reload
            </button>
            <button
              type="button"
              [attr.popovertarget]="'pwa-update-toast'"
              [attr.popovertargetaction]="'hide'"
              (click)="pwaService.dismissUpdateBanner()"
              aria-label="Close update notification"
              class="jynko-btn-outline jynko-btn-compact"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
    }
  `,
})
export class AppComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  readonly projectService = inject(ProjectService);
  readonly workItemService = inject(WorkItemService);
  readonly pageService = inject(PageService);
  readonly settingsService = inject(SettingsService);
  readonly pwaService = inject(PwaService);
  private readonly router = inject(Router);
  private readonly attachmentService = inject(AttachmentService);
  private readonly ngZone = inject(NgZone);

  @ViewChild('pwaToastEl') pwaToastRef?: ElementRef<HTMLElement>;

  readonly pullThreshold = 56;
  readonly pullDistance = signal<number>(0);
  readonly isPullDragging = signal<boolean>(false);
  readonly pullTriggeredRefresh = signal<boolean>(false);
  readonly pullReady = computed<boolean>(() => this.pullDistance() >= this.pullThreshold);
  readonly showPullIndicator = computed<boolean>(
    () => this.pullDistance() > 0 || this.pullTriggeredRefresh()
  );
  readonly pullIndicatorOffset = computed<number>(() => Math.min(this.pullDistance(), 72));
  readonly pullIconRotation = computed<number>(() =>
    Math.round((this.pullDistance() / this.pullThreshold) * 220)
  );
  private readonly pullCleanupFns: Array<() => void> = [];

  readonly activeRailSection = signal<'WORK' | 'WIKI' | 'SETTINGS'>('WORK');
  readonly sidebarCollapsed = signal<boolean>(false);

  // Work panel state
  readonly projectsTreeExpanded = signal<boolean>(true);
  readonly expandedProjects = signal<Record<string, boolean>>({
    'proj-jynko-core': true,
    'proj-cloud-infra': true,
  });

  // Wiki panel state
  readonly wikiCollectionsExpanded = signal<boolean>(true);
  readonly wikiSharedExpanded = signal<boolean>(true);
  readonly wikiPrivateExpanded = signal<boolean>(true);
  readonly expandedCollections = signal<Record<string, boolean>>({
    'col-general': true,
    'col-proj-jynko-core': true,
    'col-proj-cloud-infra': true,
  });
  readonly isCreatePageOpen = signal<boolean>(false);
  newPageTitle = '';
  newPageCollectionId = 'col-general';

  // Create / Edit Project modal state (triggered from "+" button at root of Projects list or "Edit" in Project Overview)
  newProjectName = '';
  newProjectPrefix = '';
  newProjectDesc = '';

  constructor() {
    effect(() => {
      if (this.projectService.isProjectModalOpen()) {
        const editing = this.projectService.editingProject();
        if (editing) {
          this.newProjectName = editing.name;
          this.newProjectPrefix = editing.key_prefix;
          this.newProjectDesc = editing.description || '';
        } else {
          this.newProjectName = '';
          this.newProjectPrefix = '';
          this.newProjectDesc = '';
        }
      }
    });

    effect(() => {
      if (this.workItemService.isQuickCreateOpen()) {
        untracked(() => {
          if (!this.quickCreateBusy()) {
            this.resetQuickCreateAttachments();
          }
          const pset = this.settingsService.activeProjectSettings();
          if (ALL_STATUSES.some((s) => s.value === pset.defaultNewItemStatus)) {
            this.newStatus = pset.defaultNewItemStatus as WorkItemStatus;
          }
          if (ALL_PRIORITIES.some((p) => p.value === pset.defaultNewItemPriority)) {
            this.newPriority = pset.defaultNewItemPriority as WorkItemPriority;
          }
          // PLAN-12: cycles are loaded by the page that shows them; make sure
          // the quick-create picker has its options.
          void this.projectService.ensurePlanningCollections();
          const activeFilterCycle = this.workItemService.filter().cycle_id;
          const cycles = this.projectService.cycles();
          this.newCycleId =
            activeFilterCycle && cycles.some((c) => c.id === activeFilterCycle)
              ? activeFilterCycle
              : '';
          this.newEstimate = 1;
        });
      }
    });

    effect(() => {
      const showToast = this.pwaService.updateAvailable();
      const el = this.pwaToastRef?.nativeElement as (HTMLElement & { showPopover?: () => void; hidePopover?: () => void }) | undefined;
      if (!el || typeof HTMLElement === 'undefined' || !('popover' in HTMLElement.prototype)) {
        return;
      }
      try {
        if (showToast) {
          el.showPopover?.();
        } else {
          el.hidePopover?.();
        }
      } catch {}
    });
  }

  readonly statuses = ALL_STATUSES;
  readonly priorities = ALL_PRIORITIES;

  readonly statusOptions: DropdownOption[] = ALL_STATUSES.map((s) => ({
    value: s.value,
    label: s.label,
  }));
  readonly priorityOptions: DropdownOption[] = ALL_PRIORITIES.map((p) => ({
    value: p.value,
    label: p.label,
  }));
  readonly cycleOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'No cycle' },
    ...this.projectService.cycles().map((c) => ({
      value: c.id,
      label: c.name,
      badge: c.is_active ? 'Active' : undefined,
    })),
  ]);
  readonly collectionOptions = computed<DropdownOption[]>(() =>
    this.pageService.collections().map((c) => ({ value: c.id, label: c.name }))
  );

  newTitle = '';
  newDescription = '';
  newStatus: WorkItemStatus = 'TODO';
  newPriority: WorkItemPriority = 'MEDIUM';
  newCycleId = '';
  newEstimate = 1;
  newStartDate = '';
  newDueDate = '';

  // PLAN-28: attachments queued in the Create work item dialog
  readonly newAttachments = signal<File[]>([]);
  readonly quickCreateBusy = signal<boolean>(false);
  readonly quickCreateStatus = signal<string>('');
  readonly quickCreateError = signal<string | null>(null);
  readonly failedAttachmentNames = signal<string[]>([]);
  /** Item created by the dialog whose attachment uploads partly failed; retries upload to it. */
  readonly quickCreatedItem = signal<WorkItem | null>(null);
  /** Description saved on `quickCreatedItem`; its pending references are replaced as files upload. */
  private quickCreatedDescription = '';
  /** Markdown reference inserted into the description for each file attached from it. */
  private readonly pendingAttachmentRefs = new Map<File, string>();
  @ViewChild('quickCreateAttachments') quickCreateAttachmentsRef?: PendingAttachmentsComponent;

  readonly isUserMenuOpen = signal<boolean>(false);
  readonly isSwitchAccountOpen = signal<boolean>(false);
  readonly isSignedOutRoute = signal<boolean>(false);

  readonly otherSwitchableAccounts = computed<DevAccountPreset[]>(() => {
    const curr = this.authService.currentUser();
    const currEmail = (curr.email || '').toLowerCase();
    const currId = (curr.user_id || '').toLowerCase();
    const base = [...this.authService.availableDevAccounts()];
    const seen = new Set(base.map((a) => a.email.toLowerCase()));

    for (const m of this.projectService.members()) {
      const mEmail = (m.email || '').trim().toLowerCase();
      if (mEmail && !seen.has(mEmail)) {
        seen.add(mEmail);
        base.push({
          user_id: m.user_id,
          email: m.email,
          name: m.name || m.email,
          avatar_color: '#0284c7',
          badge: m.role,
        });
      }
    }

    return base.filter(
      (a) =>
        a.email.toLowerCase() !== currEmail &&
        a.user_id.toLowerCase() !== currId
    );
  });

  ngOnInit(): void {
    if (
      typeof window !== 'undefined' &&
      (window.location.search.includes('ngsw-bypass') ||
        window.location.search.includes('gcp-iap-mode'))
    ) {
      try {
        const u = new URL(window.location.href);
        u.searchParams.delete('ngsw-bypass');
        u.searchParams.delete('gcp-iap-mode');
        window.history.replaceState({}, document.title, u.pathname + (u.search ? u.search : '') + u.hash);
      } catch {}
    }

    this.isSignedOutRoute.set(this.router.url.startsWith('/signed-out'));
    if (!this.authService.isSignedOut() && !this.isSignedOutRoute()) {
      this.authService.loadCurrentUser();
      this.projectService.loadProjects();
    }

    // Sync activeRailSection with the current route URL
    if (this.router.url.startsWith('/wiki')) {
      this.activeRailSection.set('WIKI');
    } else if (this.router.url.startsWith('/settings')) {
      this.activeRailSection.set('SETTINGS');
    }
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.settingsService.closeMobileMenu();
        this.isSignedOutRoute.set(e.urlAfterRedirects.startsWith('/signed-out'));
        if (e.urlAfterRedirects.startsWith('/wiki')) {
          this.activeRailSection.set('WIKI');
        } else if (e.urlAfterRedirects.startsWith('/settings')) {
          this.activeRailSection.set('SETTINGS');
        } else if (this.activeRailSection() !== 'WORK') {
          this.activeRailSection.set('WORK');
        }
      });

    this.setupPullToRefresh();
  }

  ngOnDestroy(): void {
    for (const cleanup of this.pullCleanupFns) {
      cleanup();
    }
    this.pullCleanupFns.length = 0;
  }

  triggerRefresh(): void {
    void this.pwaService.refreshApp();
  }

  refreshFromMenu(): void {
    this.isUserMenuOpen.set(false);
    this.isSwitchAccountOpen.set(false);
    this.triggerRefresh();
  }

  private setupPullToRefresh(): void {
    if (typeof window === 'undefined') {
      return;
    }

    let pullArmed = false;
    let pullEngaged = false;
    let isTouchGesture = false;
    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTarget: Element | null = null;

    const resetGestureState = () => {
      pullArmed = false;
      pullEngaged = false;
      isTouchGesture = false;
      activeTouchId = null;
      startTarget = null;
    };

    const cancelPull = () => {
      const hadUiState = pullEngaged || this.isPullDragging() || this.pullDistance() !== 0;
      resetGestureState();
      if (hadUiState && !this.pullTriggeredRefresh()) {
        this.ngZone.run(() => {
          this.isPullDragging.set(false);
          this.pullDistance.set(0);
        });
      }
    };

    const handleMove = (clientX: number, clientY: number, cancelableEvent?: Event) => {
      if (!pullArmed) {
        return;
      }
      if (document.querySelector('.cdk-drop-list-dragging, .cdk-drag-preview')) {
        cancelPull();
        return;
      }

      const dx = clientX - startX;
      const dy = clientY - startY;

      if (!pullEngaged) {
        if (dy < -6 || (Math.abs(dx) > 10 && Math.abs(dx) >= dy)) {
          resetGestureState();
          return;
        }
        if (dy >= 12 && dy > Math.abs(dx) * 1.25) {
          if (!startTarget || !this.isScrolledToTop(startTarget)) {
            resetGestureState();
            return;
          }
          pullEngaged = true;
          if (!isTouchGesture) {
            window.getSelection?.()?.removeAllRanges?.();
          }
          this.ngZone.run(() => {
            this.isPullDragging.set(true);
          });
        } else {
          return;
        }
      }

      if (isTouchGesture && cancelableEvent?.cancelable) {
        cancelableEvent.preventDefault();
      }

      const nextPull = Math.min(96, Math.round(Math.max(0, dy - 12) * 0.6));
      if (nextPull !== this.pullDistance()) {
        this.ngZone.run(() => {
          this.pullDistance.set(nextPull);
        });
      }
    };

    const finishPull = () => {
      if (!pullArmed && !pullEngaged) {
        return;
      }
      const wasEngaged = pullEngaged;
      const wasTouch = isTouchGesture;
      const wasReady = this.pullReady();
      resetGestureState();

      if (wasEngaged && !wasTouch) {
        const blockClick = (clickEvent: MouseEvent) => {
          clickEvent.preventDefault();
          clickEvent.stopPropagation();
        };
        window.addEventListener('click', blockClick, { capture: true, once: true });
        setTimeout(() => {
          window.removeEventListener('click', blockClick, { capture: true });
        }, 120);
      }

      this.ngZone.run(() => {
        this.isPullDragging.set(false);
        if (wasEngaged && wasReady) {
          this.pullTriggeredRefresh.set(true);
          this.pullDistance.set(48);
          this.triggerRefresh();
        } else if (this.pullDistance() !== 0) {
          this.pullDistance.set(0);
        }
      });
    };

    this.ngZone.runOutsideAngular(() => {
      const onMouseDown = (e: MouseEvent) => {
        if (
          e.button !== 0 ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.shiftKey ||
          !this.canStartPull(e.target, false)
        ) {
          return;
        }
        pullArmed = true;
        pullEngaged = false;
        isTouchGesture = false;
        activeTouchId = null;
        startX = e.clientX;
        startY = e.clientY;
        startTarget = e.target as Element;
      };

      const onMouseMove = (e: MouseEvent) => {
        if (!pullArmed || isTouchGesture) {
          return;
        }
        if ((e.buttons & 1) === 0) {
          finishPull();
          return;
        }
        handleMove(e.clientX, e.clientY);
      };

      const onMouseUp = () => {
        if (!pullArmed || isTouchGesture) {
          return;
        }
        finishPull();
      };

      const onTouchStart = (e: TouchEvent) => {
        if (e.touches.length !== 1 || !this.canStartPull(e.target, true)) {
          if (e.touches.length > 1) {
            cancelPull();
          }
          return;
        }
        const t = e.touches[0];
        pullArmed = true;
        pullEngaged = false;
        isTouchGesture = true;
        activeTouchId = t.identifier;
        startX = t.clientX;
        startY = t.clientY;
        startTarget = e.target as Element;
      };

      const onTouchMove = (e: TouchEvent) => {
        if (!pullArmed || !isTouchGesture) {
          return;
        }
        if (e.touches.length > 1) {
          cancelPull();
          return;
        }
        const touch =
          Array.from(e.touches).find((t) => t.identifier === activeTouchId) ?? e.touches[0];
        if (!touch) {
          return;
        }
        handleMove(touch.clientX, touch.clientY, e);
      };

      const onTouchEnd = (e: TouchEvent) => {
        if (!pullArmed || !isTouchGesture) {
          return;
        }
        const endedActive =
          activeTouchId === null ||
          e.touches.length === 0 ||
          Array.from(e.changedTouches).some((t) => t.identifier === activeTouchId);
        if (endedActive) {
          finishPull();
        }
      };

      const onTouchCancel = () => {
        if (isTouchGesture) {
          cancelPull();
        }
      };

      const onWindowBlur = () => {
        cancelPull();
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && (pullArmed || pullEngaged)) {
          cancelPull();
        }
      };

      window.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('touchstart', onTouchStart, { passive: true });
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onTouchEnd);
      window.addEventListener('touchcancel', onTouchCancel);
      window.addEventListener('blur', onWindowBlur);
      window.addEventListener('keydown', onKeyDown);

      this.pullCleanupFns.push(
        () => window.removeEventListener('mousedown', onMouseDown),
        () => window.removeEventListener('mousemove', onMouseMove),
        () => window.removeEventListener('mouseup', onMouseUp),
        () => window.removeEventListener('touchstart', onTouchStart),
        () => window.removeEventListener('touchmove', onTouchMove),
        () => window.removeEventListener('touchend', onTouchEnd),
        () => window.removeEventListener('touchcancel', onTouchCancel),
        () => window.removeEventListener('blur', onWindowBlur),
        () => window.removeEventListener('keydown', onKeyDown)
      );
    });
  }

  private canStartPull(target: EventTarget | null, isTouch: boolean): boolean {
    if (
      this.pwaService.refreshing() ||
      this.authService.isSignedOut() ||
      this.isSignedOutRoute() ||
      this.isUserMenuOpen() ||
      this.settingsService.isMobileMenuOpen() ||
      this.workItemService.isQuickCreateOpen() ||
      this.isCreatePageOpen() ||
      this.projectService.isProjectModalOpen()
    ) {
      return false;
    }
    if (!(target instanceof Element) || !target.closest('[data-testid="app-shell"]')) {
      return false;
    }
    const commonExclusions =
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], dialog, [role="dialog"], [role="listbox"], [data-testid="user-dropdown-card"], [data-testid="app-navigation-drawer"]';
    if (target.closest(commonExclusions)) {
      return false;
    }
    if (!isTouch && target.closest('button, a, label, summary, .cdk-drag, [draggable="true"]')) {
      return false;
    }
    return this.isScrolledToTop(target);
  }

  private isScrolledToTop(target: Element): boolean {
    if ((window.scrollY || document.documentElement.scrollTop || 0) > 1) {
      return false;
    }
    let el: Element | null = target;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el instanceof HTMLElement && el.scrollTop > 1) {
        return false;
      }
      el = el.parentElement;
    }
    return true;
  }

  toggleMobileNavigation(): void {
    const next = !this.settingsService.isMobileMenuOpen();
    if (next) {
      this.sidebarCollapsed.set(false);
    }
    this.settingsService.isMobileMenuOpen.set(next);
  }

  async installPwaFromMenu(): Promise<void> {
    this.isUserMenuOpen.set(false);
    const result = await this.pwaService.promptInstall();
    if (result === 'guide') {
      this.activeRailSection.set('SETTINGS');
      this.settingsService.openGeneralSettings();
      await this.router.navigate(['/settings']);
    }
  }

  openGeneralSettingsFromSidebar(): void {
    this.settingsService.openGeneralSettings();
    this.settingsService.closeMobileMenu();
    this.router.navigate(['/settings']);
  }

  openProjectSettingsFromSidebar(projectId: string): void {
    this.selectProjectOnly(projectId);
    this.settingsService.openProjectSettings(projectId);
    this.settingsService.closeMobileMenu();
    this.router.navigate(['/settings'], { queryParams: { project: projectId } });
  }

  isProjectExpanded(projectId: string): boolean {
    return this.expandedProjects()[projectId] ?? true;
  }

  selectProjectOnly(projectId: string): void {
    if (this.projectService.activeProjectId() !== projectId) {
      this.projectService.selectProject(projectId);
      this.workItemService.clearProjectScopedFilters();
      this.pageService.loadWiki(projectId);
    }
  }

  selectAndToggleProject(projectId: string): void {
    if (this.projectService.activeProjectId() !== projectId) {
      this.projectService.selectProject(projectId);
      this.workItemService.clearProjectScopedFilters();
      this.pageService.loadWiki(projectId);
      this.expandedProjects.update((m) => ({ ...m, [projectId]: true }));

      // Keep the browser URL in sync when switching projects while on a project-scoped route
      const urlPath = this.router.url.split('?')[0];
      const match = urlPath.match(/^\/projects\/[^/]+(?:\/(work-items|cycles|epics|modules)(?:\/.*)?)?$/);
      if (match) {
        const sub = match[1];
        if (sub) {
          this.router.navigate(['/projects', projectId, sub]);
        } else {
          this.router.navigate(['/projects', projectId]);
        }
      }
    } else {
      this.expandedProjects.update((m) => ({
        ...m,
        [projectId]: !(m[projectId] ?? true),
      }));
    }
  }

  isCollectionExpanded(colId: string): boolean {
    return this.expandedCollections()[colId] ?? true;
  }

  toggleCollectionExpanded(colId: string): void {
    this.expandedCollections.update((m) => ({
      ...m,
      [colId]: !(m[colId] ?? true),
    }));
  }

  selectAndToggleCollection(colId: string): void {
    if (this.pageService.activeCollectionId() !== colId) {
      this.pageService.selectCollection(colId);
      this.expandedCollections.update((m) => ({ ...m, [colId]: true }));
    } else {
      this.toggleCollectionExpanded(colId);
    }
  }

  openProjectPagesInWiki(proj: Project): void {
    this.selectProjectOnly(proj.id);
    const col = this.pageService.navigateToProjectCollection(proj);
    const colId = col?.id ?? `col-${proj.id}`;
    this.wikiCollectionsExpanded.set(true);
    this.expandedCollections.update((m) => ({ ...m, [colId]: true }));
    this.activeRailSection.set('WIKI');
    this.settingsService.closeMobileMenu();
    this.router.navigate(['/wiki']);
  }

  selectWikiHome(): void {
    const welcome =
      this.pageService.pages().find((p) => p.id === 'page-welcome') ??
      this.pageService.pages()[0];
    if (welcome) {
      this.selectWikiPage(welcome.id);
    } else if (!this.router.url.startsWith('/wiki')) {
      this.router.navigate(['/wiki']);
    }
  }

  selectWikiPage(pageId: string): void {
    this.pageService.selectPage(pageId);
    this.settingsService.closeMobileMenu();
    if (!this.router.url.startsWith('/wiki')) {
      this.router.navigate(['/wiki']);
    }
  }

  openNewPageInCollection(colId: string): void {
    this.newPageCollectionId = colId;
    this.isCreatePageOpen.set(true);
  }

  submitCreateWikiPage(): void {
    const title = this.newPageTitle.trim();
    if (!title) return;
    this.pageService.createPage(title, undefined, this.newPageCollectionId);
    this.newPageTitle = '';
    this.isCreatePageOpen.set(false);
    if (!this.router.url.startsWith('/wiki')) {
      this.router.navigate(['/wiki']);
    }
  }

  submitCreateProject(): void {
    const name = this.newProjectName.trim();
    if (!name) return;
    const prefix = this.newProjectPrefix.trim().toUpperCase() || name.slice(0, 4).toUpperCase();
    const desc = this.newProjectDesc.trim();
    const editing = this.projectService.editingProject();
    if (editing) {
      this.projectService.updateProject(editing.id, {
        name,
        key_prefix: prefix,
        description: desc,
      });
    } else {
      this.projectService.createProject(name, prefix, desc, (created) => {
        this.pageService.loadWiki(created.id);
        this.expandedProjects.update((m) => ({ ...m, [created.id]: true }));
        this.expandedCollections.update((m) => ({ ...m, [`col-${created.id}`]: true }));
        const urlPath = this.router.url.split('?')[0];
        const match = urlPath.match(/^\/projects\/[^/]+(?:\/(work-items|cycles|epics|modules))?$/);
        if (match) {
          const sub = match[1];
          this.router.navigate(sub ? ['/projects', created.id, sub] : ['/projects', created.id]);
        }
      });
    }
    this.newProjectName = '';
    this.newProjectPrefix = '';
    this.newProjectDesc = '';
    this.projectService.closeProjectModal();
  }

  onNewStatusChange(val: string): void {
    this.newStatus = val as WorkItemStatus;
  }

  onNewPriorityChange(val: string): void {
    this.newPriority = val as WorkItemPriority;
  }

  onNewCycleChange(val: string): void {
    this.newCycleId = val;
  }

  submitQuickCreate(): void {
    if (this.quickCreateBusy()) return;
    const created = this.quickCreatedItem();
    if (created) {
      // Retry the uploads that failed for the item created earlier.
      this.uploadQuickCreateAttachments(created);
      return;
    }
    const title = this.newTitle.trim();
    if (!title) return;
    const input = {
      title,
      description: this.newDescription.trim(),
      status: this.newStatus,
      priority: this.newPriority,
      cycle_id: this.newCycleId || undefined,
      estimate: this.newEstimate,
      start_date: this.newStartDate || undefined,
      due_date: this.newDueDate || undefined,
    };
    // Keep the dialog open until the item exists (and its files are uploaded) so a failed
    // create is reported in the dialog instead of being lost.
    this.quickCreateError.set(null);
    this.quickCreateBusy.set(true);
    this.quickCreateStatus.set('Creating work item...');
    this.workItemService.createItem(input, {
      onSuccess: (item) => {
        this.quickCreatedDescription = item.description ?? input.description;
        this.uploadQuickCreateAttachments(item);
      },
      onError: (message) => {
        this.quickCreateBusy.set(false);
        this.quickCreateStatus.set('');
        this.quickCreateError.set(message);
      },
    });
  }

  private uploadQuickCreateAttachments(item: WorkItem): void {
    const files = this.newAttachments();
    this.quickCreatedItem.set(item);
    this.quickCreateError.set(null);
    this.failedAttachmentNames.set([]);
    this.quickCreateBusy.set(true);
    this.attachmentService
      .uploadMany(item.project_id, files, item.id, (file, index) =>
        this.quickCreateStatus.set(`Uploading ${index + 1} of ${files.length}: ${file.name}`)
      )
      .subscribe((result) => {
        this.quickCreateBusy.set(false);
        this.quickCreateStatus.set('');
        // Swap the references to uploaded files for the attachments' real markdown.
        this.updateQuickCreatedDescription(item, (desc) => {
          for (const { file, attachment } of result.uploadedFiles) {
            const ref = this.pendingAttachmentRefs.get(file);
            this.pendingAttachmentRefs.delete(file);
            if (ref && desc.includes(ref)) desc = desc.replace(ref, () => attachment.markdown);
          }
          return desc;
        });
        if (result.failed.length === 0) {
          this.resetQuickCreateForm();
          this.workItemService.isQuickCreateOpen.set(false);
          return;
        }
        this.newAttachments.set(result.failed.map((f) => f.file));
        this.failedAttachmentNames.set(result.failed.map((f) => f.file.name));
        this.quickCreateError.set(
          `Created ${item.key}, but ${result.failed.length} attachment(s) failed to upload: ` +
            result.failed.map((f) => `${f.file.name} (${f.error})`).join('; ') +
            '. Retry, or close and attach them from the work item.'
        );
      });
  }

  closeQuickCreate(): void {
    // The dialog cannot be dismissed while the item is being created or its files uploaded,
    // so a late result never lands in a closed dialog.
    if (this.quickCreateBusy()) return;
    this.workItemService.isQuickCreateOpen.set(false);
    const created = this.quickCreatedItem();
    if (created) {
      // Files that never uploaded: mark their references in the item, as the work item page does.
      this.updateQuickCreatedDescription(created, (desc) => {
        for (const [file, ref] of this.pendingAttachmentRefs) {
          if (desc.includes(ref)) desc = desc.replace(ref, () => `[Upload failed: ${file.name}]`);
        }
        return desc;
      });
      // The item already exists; start the next dialog from a clean form.
      this.resetQuickCreateForm();
    }
  }

  private resetQuickCreateForm(): void {
    this.newTitle = '';
    this.newDescription = '';
    this.newCycleId = '';
    this.newEstimate = 1;
    this.newStartDate = '';
    this.newDueDate = '';
    this.resetQuickCreateAttachments();
  }

  private resetQuickCreateAttachments(): void {
    // Queued files are dropped, so drop their references from the description too.
    for (const ref of this.pendingAttachmentRefs.values()) {
      this.newDescription = removePendingAttachmentRef(this.newDescription, ref);
    }
    this.pendingAttachmentRefs.clear();
    this.quickCreatedDescription = '';
    this.newAttachments.set([]);
    this.quickCreatedItem.set(null);
    this.quickCreateError.set(null);
    this.quickCreateStatus.set('');
    this.failedAttachmentNames.set([]);
  }

  // PLAN-28: attaching from the description works like on the work item page: the file is listed in
  // the Attachments section below and a reference is added to the description. The reference is
  // replaced by the attachment's markdown once the file is uploaded to the created item.
  onQuickCreateDescFileInputChange(event: Event): void {
    const el = event.target as HTMLInputElement;
    if (el.files && el.files.length > 0) {
      this.attachFilesToQuickCreateDescription(Array.from(el.files));
    }
    el.value = '';
  }

  onQuickCreateDescPaste(event: ClipboardEvent): void {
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
      this.attachFilesToQuickCreateDescription(files);
    }
  }

  onQuickCreateDescDrop(event: DragEvent): void {
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      event.preventDefault();
      this.attachFilesToQuickCreateDescription(Array.from(event.dataTransfer.files));
    }
  }

  private attachFilesToQuickCreateDescription(files: File[]): void {
    if (this.quickCreateBusy() || this.quickCreatedItem()) return;
    const added = this.quickCreateAttachmentsRef?.add(files) ?? [];
    for (const file of added) {
      const ref = createPendingAttachmentRef(file.name);
      this.pendingAttachmentRefs.set(file, ref);
      this.newDescription = insertUploadPlaceholder(this.newDescription, ref);
    }
  }

  onQuickCreateAttachmentRemoved(file: File): void {
    const ref = this.pendingAttachmentRefs.get(file);
    if (!ref) return;
    this.pendingAttachmentRefs.delete(file);
    const created = this.quickCreatedItem();
    if (created) {
      this.updateQuickCreatedDescription(created, (desc) => removePendingAttachmentRef(desc, ref));
    } else {
      this.newDescription = removePendingAttachmentRef(this.newDescription, ref);
    }
  }

  /** Applies `change` to the created item's description and saves it when it changed. */
  private updateQuickCreatedDescription(item: WorkItem, change: (desc: string) => string): void {
    const before = this.quickCreatedDescription;
    const after = change(before);
    if (after === before) return;
    this.quickCreatedDescription = after;
    this.workItemService.updateItem(item.id, { description: after });
  }

  syncGrowableTextarea(event: Event): void {
    if (typeof CSS !== 'undefined' && !CSS.supports('field-sizing', 'content')) {
      const el = event.target as HTMLTextAreaElement;
      if (el?.parentElement) {
        el.parentElement.dataset['replicatedValue'] = el.value;
      }
    }
  }

  toggleUserMenu(event: Event): void {
    event.stopPropagation();
    const next = !this.isUserMenuOpen();
    this.isUserMenuOpen.set(next);
    if (!next) {
      this.isSwitchAccountOpen.set(false);
    }
  }

  openProfilePage(): void {
    this.isUserMenuOpen.set(false);
    this.isSwitchAccountOpen.set(false);
    this.router.navigate(['/profile']);
  }

  onSwitchAccountClick(): void {
    if (this.authService.isDevMode) {
      this.isSwitchAccountOpen.set(!this.isSwitchAccountOpen());
      return;
    }
    this.openSignedOutChooser();
  }

  switchToDevAccount(acc: DevAccountPreset): void {
    this.isUserMenuOpen.set(false);
    this.isSwitchAccountOpen.set(false);
    this.authService.switchDevUser(acc);
  }

  openSignedOutChooser(): void {
    this.isUserMenuOpen.set(false);
    this.isSwitchAccountOpen.set(false);
    this.authService.signOut();
    this.router.navigate(['/signed-out'], { queryParams: { mode: 'switch' } });
  }

  signOut(): void {
    this.isUserMenuOpen.set(false);
    this.isSwitchAccountOpen.set(false);
    this.authService.signOut();
    this.router.navigate(['/signed-out']);
  }
}
