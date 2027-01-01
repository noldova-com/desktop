/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { DialogRef } from "@angular/cdk/dialog";
import { OverlayContainer } from "@angular/cdk/overlay";
import { NgTemplateOutlet } from "@angular/common";
import { Component, DestroyRef, ElementRef, ErrorHandler, Injector, PendingTasks, type Signal, type WritableSignal, afterNextRender, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild, viewChildren } from "@angular/core";

import { AppearanceService, DialogService, IconButtonComponent, type IconName, MenuBarComponent, MenuBarItemComponent, MenuComponent, MenuItemComponent, MenuTriggerDirective, OverlaySide, TooltipDirective } from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";

import { BuildTokens } from "../../models/build-tokens.js";
import { KnownIcon } from "../../models/known-icon.js";
import { PersonPress } from "../../models/person-press.js";
import type { TopBarActionState } from "../../models/top-bar-action-state.js";
import { ProductName } from "../../models/product-name.js";
import { Resources } from "../../../resources.js";
import { DockSide } from "../../enums/dock-side.js";
import { MenuBarStyle } from "../../enums/menu-bar-style.js";
import { WindowAppearance } from "../../models/window-appearance.js";
import type { DocumentHeading } from "../../models/document-heading.js";
import type { IProductTitleBar } from "../../interfaces/i-product-title-bar.js";
import { DocumentTab } from "../../models/layout/document-tab.js";
import { ViewTab } from "../../models/layout/view-tab.js";
import type { WindowRowSegment } from "../../models/window-row-segment.js";
import { BarItemsService } from "../../services/bar-items.service.js";
import type { ICommandKey } from "../../interfaces/i-command-key.js";
import { CommandService } from "../../services/command.service.js";
import { DialogCoverService } from "../../services/dialog-cover.service.js";
import { PreloadBridgeService } from "../../services/preload-bridge.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { LayoutMenuService } from "../../services/layout-menu.service.js";
import { MenuBarService } from "../../services/menu-bar.service.js";
import { MenuService } from "../../services/menu.service.js";
import { OpenPanesService } from "../../services/open-panes.service.js";
import { SearchPaletteService } from "../../services/search-palette.service.js";
import { SearchService } from "../../services/search.service.js";
import { SettingsService } from "../../services/settings.service.js";
import { TabLabelService } from "../../services/tab-label.service.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";
import { WindowTranslucencyService } from "../../services/window-translucency.service.js";
import { UpdateService } from "../../services/update.service.js";
import { ModuleFailuresComponent } from "../module-failures/module-failures.component.js";
import { NotificationsComponent } from "../notifications/notifications.component.js";
import { PlaceMenuComponent } from "../place-menu/place-menu.component.js";
import { UpdateItemComponent } from "../update-item/update-item.component.js";
import { WindowControlsComponent } from "../window-controls/window-controls.component.js";

@Component({
  selector: "nol-window-row",
  imports: [IconButtonComponent, MenuBarComponent, MenuBarItemComponent, MenuComponent, MenuItemComponent, MenuTriggerDirective, ModuleFailuresComponent, NgTemplateOutlet, NotificationsComponent, PlaceMenuComponent, TooltipDirective, UpdateItemComponent, WindowControlsComponent],
  templateUrl: "./window-row.component.html",
  styleUrl: "./window-row.component.css",
  host: {
    "data-nol-chrome": "top",
    "[class.nol-window-row-mac]": "isMac",
    "[class.nol-window-row-drawn-controls]": "isDrawingControls",
    "[class.nol-window-row-full-screen]": "isFullScreen()",
    "[class.nol-window-row-with-tabs]": "documentTabs.isEnabled",
    "[class.nol-window-row-browser-tabs]": "documentTabs.isBrowserStyle",
    "[class.nol-window-row-split-tabs]": "documentTabs.segments().length > 1",
    "[class.nol-window-row-holding-tabs]": "isHoldingTabs()",
    "[class.nol-window-row-over-list]": "documentTabs.isRowShared()",
    "[style.--nol-window-row-ground]": "ground()",
    "[class.nol-window-row-under-pane]": "panes.isOpen()",
    "(document:keydown)": "pressed($event)",
    "(document:keyup)": "released($event)",
    "(document:pointerdown)": "pointed()"
  }
})
export class WindowRowComponent {
  private readonly menus: MenuService = inject(MenuService);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly labels: TabLabelService = inject(TabLabelService);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly translucency: WindowTranslucencyService = inject(WindowTranslucencyService);
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector: Injector = inject(Injector);
  private readonly isLayoutButtonHidden: boolean = this.bridge.isMac && inject(BuildTokens.hideMacLayoutButton);
  private readonly foldedValue: WritableSignal<boolean> = signal(false);
  private readonly shiftValue: WritableSignal<number> = signal(0);
  private readonly iconShownValue: WritableSignal<boolean> = signal(true);
  private readonly nameShownValue: WritableSignal<boolean> = signal(true);
  private readonly nameRoom: WritableSignal<number | null> = signal(null);
  private readonly heldTabsWidth: WritableSignal<number | null> = signal(null);
  private readonly tabsStart: WritableSignal<number> = signal(0);
  private readonly rowHeight: WritableSignal<number> = signal(0);
  private readonly fontLoads: WritableSignal<number> = signal(0);
  private readonly fullScreenValue: WritableSignal<boolean> = signal(false);
  private readonly bar: Signal<ElementRef<HTMLElement> | undefined> = viewChild("bar", { read: ElementRef });
  private readonly menuButton: Signal<ElementRef<HTMLElement> | undefined> = viewChild("menuButton", { read: ElementRef });
  private readonly menuButtonTrigger: Signal<MenuTriggerDirective | undefined> = viewChild("menuButton", { read: MenuTriggerDirective });
  private readonly placeTriggers: Signal<readonly MenuTriggerDirective[]> = viewChildren("placeTrigger", { read: MenuTriggerDirective });
  private readonly placeRows: Signal<readonly MenuTriggerDirective[]> = viewChildren("placeRow", { read: MenuTriggerDirective });
  private readonly start: Signal<ElementRef<HTMLElement>> = viewChild.required("start", { read: ElementRef });
  private readonly end: Signal<ElementRef<HTMLElement>> = viewChild.required("end", { read: ElementRef });
  private readonly controls: Signal<ElementRef<HTMLElement> | undefined> = viewChild(WindowControlsComponent, { read: ElementRef });
  private readonly tabs: Signal<ElementRef<HTMLElement> | undefined> = viewChild("tabs", { read: ElementRef });
  private readonly middle: Signal<ElementRef<HTMLElement>> = viewChild.required("middle", { read: ElementRef });
  private readonly field: Signal<ElementRef<HTMLElement>> = viewChild.required("field", { read: ElementRef });
  private readonly identity: Signal<ElementRef<HTMLElement> | undefined> = viewChild("identity", { read: ElementRef });
  private readonly identityIcon: Signal<ElementRef<HTMLElement> | undefined> = viewChild("identityIcon", { read: ElementRef });
  private readonly covers: Signal<ReadonlySet<DialogRef<unknown, unknown>>> = inject(DialogCoverService).openDialogs;
  private readonly overlays: OverlayContainer = inject(OverlayContainer);
  private readonly coverChanges: WritableSignal<number> = signal(0);
  private readonly showing: MutationObserver = new MutationObserver(() => this.coverChanges.update(t => t + 1));
  private readonly leaving: MutationObserver = new MutationObserver(() => this.closingLeft());
  private readonly transitionEnded: (event: TransitionEvent) => void = event => this.coverTransitionEnded(event);
  private readonly fontsLoaded: () => void = () => this.fontLoads.update(t => t + 1);
  private opened: readonly HTMLElement[] = [];
  private closing: readonly HTMLElement[] = [];
  private returnFocus: HTMLElement | null = null;
  private isAltAlone: boolean = false;
  private isIconAskedAgain: boolean = false;
  private heldRowWidth: number = 0;
  private wasMenuOpen: boolean = false;
  private readonly keyArriving: () => void = () => {
    this.wasMenuOpen = [...this.placeTriggers(), this.menuButtonTrigger()].some(t => t?.isOpen() ?? false);
  };

  protected readonly resources: typeof Resources = Resources;
  protected readonly ground: Signal<string | null> = computed(() =>
    !this.documentTabs.isRowShared() ? null : this.documentTabs.documentsEnd() > 0 ? Resources.windowGround : Resources.panelGround);
  protected readonly titleBar: IProductTitleBar = inject(BuildTokens.titleBar);
  protected readonly hasLeftDock: boolean = this.titleBar.leftDock ?? true;
  protected readonly hasNavigation: boolean = this.titleBar.navigation ?? true;
  protected readonly hasStatusBar: boolean = inject(BuildTokens.statusBar);
  protected readonly updates: UpdateService = inject(UpdateService);
  protected readonly hasIdentity: boolean = !Object.isNull(this.titleBar.name) || !Object.isNull(this.titleBar.icon);
  protected readonly isIconShown: Signal<boolean> = this.iconShownValue.asReadonly();
  protected readonly isNameShown: Signal<boolean> = this.nameShownValue.asReadonly();
  protected readonly isIdentityShown: Signal<boolean> = computed(() => this.isIconShown() || (!Object.isNull(this.titleBar.name) && this.isNameShown()));
  protected readonly nameWidth: Signal<string | null> = computed(() => {
    const room = this.nameRoom();
    return Object.isNull(room) ? null : Resources.formatPixels(room);
  });
  protected readonly isMac: boolean = this.bridge.isMac;
  protected readonly isElevated: boolean = this.bridge.isElevated;
  protected readonly isDrawingControls: boolean = this.bridge.platform === Resources.linuxPlatform;
  protected readonly bars: BarItemsService = inject(BarItemsService);
  protected readonly menuBar: MenuBarService = inject(MenuBarService);
  protected readonly search: SearchService = inject(SearchService);
  protected readonly palette: SearchPaletteService = inject(SearchPaletteService);
  protected readonly panes: OpenPanesService = inject(OpenPanesService);
  protected readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);
  protected readonly isHoldingTabs: Signal<boolean> = computed(() => !Object.isNull(this.heldTabsWidth()));
  protected readonly tabsBasis: Signal<string | null> = computed(() => {
    const width = this.heldTabsWidth();
    return Object.isNull(width) ? null : Resources.formatPixels(width);
  });
  protected readonly tabsMinimum: Signal<string | null> = computed(() => {
    const count = this.documentTabs.segments().length;
    return count > 1 ? Resources.formatTabsMinimum(count) : null;
  });
  protected readonly searchKey: Signal<ICommandKey | null> = computed(() => this.commands.keyOf(Resources.searchCommand));
  protected readonly fieldShift: Signal<string> = computed(() => Resources.formatPixels(this.shiftValue()));
  protected readonly below: OverlaySide = OverlaySide.below;
  protected readonly leftDockCommand: string = Resources.toggleDockCommands[DockSide.Left];
  protected readonly leftDockGlyph: IconName = Resources.hideDockGlyphs[DockSide.Left];
  protected readonly isLeftDockShown: Signal<boolean> = computed(() => this.commands.isChecked(this.leftDockCommand));
  protected readonly heading: Signal<DocumentHeading | null> = computed(() => {
    const active = this.layout.layout().documents.active;
    return active instanceof DocumentTab || (active instanceof ViewTab && !Object.isUndefined(active.instance)) ? this.labels.headingOf(active) : null;
  });
  protected readonly isFolded: Signal<boolean> = this.foldedValue.asReadonly();
  protected readonly isFullScreen: Signal<boolean> = this.fullScreenValue.asReadonly();
  protected readonly style: Signal<MenuBarStyle> = computed(() => {
    const value = this.settings.values().get(Resources.menuBarSetting);
    return value === MenuBarStyle.Button || value === MenuBarStyle.Hidden ? value : MenuBarStyle.Inline;
  });
  protected readonly hasLayoutMenu: Signal<boolean> = computed(() => !this.isLayoutButtonHidden && this.menus.resolve(Resources.layoutMenu).length > 0);
  protected readonly isBarShown: Signal<boolean> = computed(() => !this.isMac && this.style() === MenuBarStyle.Inline && this.menuBar.shownPlaces().length > 0);
  protected readonly isButtonShown: Signal<boolean> = computed(() =>
    !this.isMac && this.menuBar.shownPlaces().length > 0 && (this.style() === MenuBarStyle.Button || (this.style() === MenuBarStyle.Inline && this.isFolded())));

  public constructor() {
    const host = this.host;
    const appearance = inject(AppearanceService);
    inject(LayoutMenuService);
    host.ownerDocument.addEventListener(Resources.transitionEndEvent, this.transitionEnded);
    inject(DestroyRef).onDestroy(() => {
      host.ownerDocument.removeEventListener(Resources.transitionEndEvent, this.transitionEnded);
      this.showing.disconnect();
      this.leaving.disconnect();
      host.ownerDocument.documentElement.classList.remove(Resources.translucentWindowClass, Resources.fadedWindowClass);
      host.ownerDocument.documentElement.style.removeProperty(Resources.windowOpacityProperty);
      host.ownerDocument.documentElement.style.removeProperty(Resources.fadedWindowColorProperty);
      host.ownerDocument.body.style.backgroundColor = String.empty;
    });
    let isReported = false;
    afterNextRender(() => {
      this.leaving.observe(this.overlays.getContainerElement(), Resources.overlayHostMutations);
      this.markPage();
      this.rowHeight.set(host.getBoundingClientRect().height);
      this.bridge.notifyReady(this.readAppearance(host, this.backdrops()));
    });
    afterRenderEffect(() => {
      appearance.theme();
      appearance.mode();
      this.translucency.isBlurred();
      this.ground();
      this.rowHeight();
      const shown = this.backdrops();
      this.markPage();
      if (isReported)
        this.bridge.notifyAppearance(this.readAppearance(host, shown));
      isReported = true;
    });
    effect(() => {
      const title = this.heading()?.windowTitle ?? ProductName.current;
      host.ownerDocument.title = this.isElevated ? Resources.formatElevatedTitle(title) : title;
    });
    host.ownerDocument.fonts.addEventListener(Resources.fontsLoadedEvent, this.fontsLoaded);
    host.ownerDocument.addEventListener(Resources.keyDownEvent, this.keyArriving, { capture: true });
    inject(DestroyRef).onDestroy(() => host.ownerDocument.removeEventListener(Resources.keyDownEvent, this.keyArriving, { capture: true }));
    inject(DestroyRef).onDestroy(() => host.ownerDocument.fonts.removeEventListener(Resources.fontsLoadedEvent, this.fontsLoaded));
    const observer = new ResizeObserver(() => {
      this.rowHeight.set(host.getBoundingClientRect().height);
      this.measure();
    });
    afterRenderEffect(() => {
      this.search.placeholder();
      this.documentTabs.firstEnd();
      this.tabsMinimum();
      this.documentTabs.isRowShared();
      this.documentTabs.documentsStart();
      this.documentTabs.documentsEnd();
      this.isFullScreen();
      appearance.typography();
      this.fontLoads();
      observer.disconnect();
      for (const element of [host, this.identity()?.nativeElement, this.bar()?.nativeElement, this.menuButton()?.nativeElement, this.start().nativeElement, this.end().nativeElement, this.controls()?.nativeElement, this.middle().nativeElement])
        if (!Object.isUndefined(element))
          observer.observe(element);
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    afterRenderEffect(() => {
      this.documentTabs.listEnd();
      if (this.documentTabs.isRowShared())
        untracked(() => this.measureOverList());
    });
    inject(DestroyRef).onDestroy(this.menuBar.setOpener(t => this.openMenuOf(t)));
    if (this.isMac) {
      effect(() => this.bridge.setMenuBar(this.menuBar.tree()));
      inject(DestroyRef).onDestroy(this.bridge.onMenuCommand(t => this.menuBar.run(t)));
    }
    if (this.isMac || this.isDrawingControls) {
      inject(DestroyRef).onDestroy(this.bridge.onFullScreen(t => this.fullScreenValue.set(t)));
      void inject(PendingTasks).run(() => this.bridge.readFullScreenAsync().then(t => this.fullScreenValue.set(t), (error: unknown) => this.errors.handleError(error)));
    }
  }

  protected pressed(event: KeyboardEvent): void {
    const isHandled = event.defaultPrevented || event.isComposing;
    this.isAltAlone = event.key === Resources.altKey && !event.repeat && !isHandled;
    if (event.key === Resources.functionKey && !isHandled && !event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey)
      this.focusMenu(event);
    else if (event.key === Resources.escapeKey && this.isReturnable(event.target) && !Object.isNull(this.returnFocus))
      this.giveFocusBack(event, this.returnFocus);
    else if (!isHandled)
      this.openMenuOf(event);
  }

  protected holdTabs(): void {
    const tabs = this.tabs()?.nativeElement;
    if (Object.isUndefined(tabs) || this.hasStatusBar || !this.documentTabs.isBrowserStyle)
      return;
    this.heldRowWidth = this.host.getBoundingClientRect().width;
    this.heldTabsWidth.set(tabs.getBoundingClientRect().width);
  }

  protected startOf(segment: WindowRowSegment, following: number, count: number): string {
    return Object.isNull(segment.start) ? Resources.formatShare(count - following - 1, count) : Resources.formatSegmentStart(segment.start, this.tabsStart(), following + 1);
  }

  protected endOf(segment: WindowRowSegment, following: number, count: number): string {
    return Object.isNull(segment.end) ? Resources.formatShare(following, count) : Resources.formatSegmentEnd(segment.end, this.tabsStart(), following);
  }

  protected releaseTabs(): void {
    this.heldTabsWidth.set(null);
  }

  protected pointed(): void {
    this.isAltAlone = false;
  }

  protected released(event: KeyboardEvent): void {
    const isAlone = this.isAltAlone && event.key === Resources.altKey && !event.defaultPrevented && !event.isComposing;
    this.isAltAlone = false;
    if (isAlone)
      this.focusMenu(event);
  }

  protected iconOf(state: TopBarActionState): IconName {
    return KnownIcon.of(state.icon) ?? Resources.topBarActionGlyph;
  }

  protected isAvailable(command: string, commandArguments: JsonValue): boolean {
    return this.commands.isAvailable(command, commandArguments);
  }

  protected pressedOf(command: string, commandArguments: JsonValue): boolean | undefined {
    return this.commands.pressedOf(command, commandArguments);
  }

  protected withKey(command: string, label: string): string {
    return Resources.formatWithKey(label, this.commands.keyLabel(command));
  }

  protected askForIconAgain(icon: HTMLImageElement): void {
    if (this.isIconAskedAgain)
      return;
    this.isIconAskedAgain = true;
    this.bridge.logError(null, Resources.formatLostFileAskedAgain(Resources.titleBarIconFile));
    const address = icon.src;
    icon.src = address;
  }

  protected openSearch(): void {
    this.run(Resources.searchCommand, null);
  }

  protected run(command: string, commandArguments: JsonValue): void {
    this.commands.runAsync(command, commandArguments).catch((error: unknown) => this.errors.handleError(error));
  }

  protected ownerOf(name: string): string | null {
    return PersonPress.ownerOf(name);
  }

  protected runAvailable(command: string, commandArguments: JsonValue): void {
    if (this.isAvailable(command, commandArguments))
      this.run(command, commandArguments);
  }

  private readAppearance(host: HTMLElement, covers: readonly HTMLElement[]): WindowAppearance {
    return WindowAppearance.read(host, covers, this.translucency.isTranslucent(), this.translucency.isFaded(), this.translucency.isBlurred());
  }

  private markPage(): void {
    const isTranslucent = this.translucency.isTranslucent();
    const root = this.host.ownerDocument.documentElement;
    root.classList.toggle(Resources.translucentWindowClass, isTranslucent);
    root.classList.toggle(Resources.fadedWindowClass, this.translucency.isFaded());
    root.style.setProperty(Resources.windowOpacityProperty, Resources.formatWindowOpacity(this.translucency.opacity()));
    root.style.setProperty(Resources.fadedWindowColorProperty, Resources.fadedWindowColor);
    this.host.ownerDocument.body.style.backgroundColor = isTranslucent ? Resources.clearColor : String.empty;
  }

  private backdrops(): HTMLElement[] {
    this.coverChanges();
    const open = [...this.covers()].flatMap(t => Object.isNull(t.overlayRef.backdropElement) ? [] : [t.overlayRef.backdropElement]);
    for (const backdrop of open)
      this.showing.observe(backdrop, Resources.backdropShownMutations);
    this.closing = [...this.closing, ...this.opened.filter(t => !open.includes(t))].filter(t => t.isConnected);
    this.opened = open;
    return [...this.closing, ...open];
  }

  private closingLeft(): void {
    if (this.closing.some(t => !t.isConnected))
      this.coverChanges.update(t => t + 1);
  }

  private coverTransitionEnded(event: TransitionEvent): void {
    if (event.propertyName === Resources.opacityTransition && [...this.closing, ...this.opened].some(t => t === event.target))
      this.coverChanges.update(t => t + 1);
  }

  private openMenuOf(event: KeyboardEvent): boolean {
    if (this.isMac || this.dialogs.isOpen || event.repeat || !event.altKey || event.ctrlKey || event.shiftKey || event.metaKey)
      return false;
    const keys = this.menuBar.accessKeys();
    const letter = Resources.latinKey.test(event.key) ? undefined : Resources.accessKeyCode.exec(event.code)?.[1]?.toLocaleLowerCase();
    const place = keys.get(event.key.toLocaleLowerCase()) ?? (Object.isUndefined(letter) ? undefined : keys.get(letter));
    const index = Object.isUndefined(place) ? -1 : this.menuBar.shownPlaces().findIndex(t => t.name === place);
    const inline = this.isFolded() ? undefined : this.placeTriggers()[index];
    const button = this.menuButtonTrigger();
    if (index < 0 || (Object.isUndefined(inline) && Object.isUndefined(button)))
      return false;

    event.preventDefault();
    this.noteReturnFocus();
    if (!Object.isUndefined(inline))
      inline.openFocusing(Resources.keyboardFocusOrigin);
    else {
      button?.openFocusing(Resources.keyboardFocusOrigin);
      afterNextRender(() => this.placeRows()[index]?.openFocusing(Resources.keyboardFocusOrigin), { injector: this.injector });
    }
    return true;
  }

  private noteReturnFocus(): void {
    const active = this.host.ownerDocument.activeElement;
    if (!this.host.contains(active))
      this.returnFocus = active instanceof HTMLElement ? active : null;
  }

  private focusMenu(event: Event): void {
    const target = this.isFolded() || this.style() !== MenuBarStyle.Inline
      ? this.menuButton()?.nativeElement
      : this.bar()?.nativeElement.querySelector<HTMLElement>(Resources.menuBarItemSelector);
    if (Object.isNullOrUndefined(target) || this.isMac || this.dialogs.isOpen)
      return;

    event.preventDefault();
    this.noteReturnFocus();
    target.focus();
  }

  private isReturnable(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && this.host.contains(target) && !this.wasMenuOpen;
  }

  private giveFocusBack(event: Event, target: HTMLElement): void {
    event.preventDefault();
    this.returnFocus = null;
    if (target.isConnected)
      target.focus();
  }

  private measureOverList(): void {
    const style = getComputedStyle(this.host);
    const rem = parseFloat(getComputedStyle(this.host.ownerDocument.documentElement).fontSize);
    const widthOf = (element: HTMLElement | undefined): number => Object.isUndefined(element) ? 0 : WindowRowComponent.outerWidth(element);
    const documentsStart = this.documentTabs.documentsStart() * rem;
    const listEnd = this.documentTabs.listEnd() * rem;
    const start = parseFloat(style.paddingLeft) + widthOf(this.start().nativeElement);
    const bar = this.bar()?.nativeElement;
    this.foldedValue.set(!Object.isUndefined(bar) && start + WindowRowComponent.outerWidth(bar) > listEnd);
    const menu = widthOf(this.isFolded() ? this.menuButton()?.nativeElement : bar ?? this.menuButton()?.nativeElement);
    this.placeIdentity(listEnd - start - menu, rem);
    const lead = start + menu + (this.hasIdentity && this.isIdentityShown() ? widthOf(this.identity()?.nativeElement) : 0);
    const tail = parseFloat(style.paddingRight) + WindowRowComponent.uncutWidth(this.end().nativeElement) + widthOf(this.controls()?.nativeElement);
    this.documentTabs.reserveRow(Math.max(0, lead - documentsStart), Math.max(0, tail - this.documentTabs.documentsEnd() * rem),
      lead / rem, tail / rem);
    this.shiftValue.set(0);
  }

  private measure(): void {
    if (this.documentTabs.isRowShared()) {
      this.measureOverList();
      return;
    }
    if (this.isHoldingTabs()) {
      if (this.host.getBoundingClientRect().width === this.heldRowWidth) {
        this.measureTabsStart();
        return;
      }
      this.releaseTabs();
    }
    const start = this.start().nativeElement;
    const end = this.end().nativeElement;
    const style = getComputedStyle(this.host);
    const rem = parseFloat(getComputedStyle(this.host.ownerDocument.documentElement).fontSize);
    const controls = this.controls()?.nativeElement;
    const controlsWidth = Object.isUndefined(controls) ? 0 : controls.getBoundingClientRect().width;
    const inner = this.host.getBoundingClientRect().width - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
    const tabs = this.documentTabs.isEnabled ? Resources.windowRowTabsMinimumRem * rem : 0;
    const before = parseFloat(style.paddingLeft) + start.getBoundingClientRect().width + tabs;
    const after = parseFloat(style.paddingRight) + WindowRowComponent.uncutWidth(end) + controlsWidth + Resources.windowRowMinimumDragRem * rem;
    const split = Math.max(0, Resources.splitTabsMinimumRem(this.documentTabs.segments().length) - Resources.windowRowTabsMinimumRem - Resources.windowRowMinimumDragRem) * rem;
    const whole = inner - before - after - split;
    const firstEnd = this.documentTabs.firstEnd();
    const room = Object.isNull(firstEnd) ? whole : Math.min(whole, firstEnd * rem - before);
    const bar = this.bar()?.nativeElement;
    const search = this.documentTabs.isBrowserStyle ? 0 : Resources.searchFieldMinimumRem * rem;
    const isFolded = !Object.isUndefined(bar) && WindowRowComponent.outerWidth(bar) > room - search;
    this.foldedValue.set(isFolded);
    const menuButton = this.menuButton()?.nativeElement;
    const menu = isFolded || Object.isUndefined(bar) ? (Object.isUndefined(menuButton) ? 0 : WindowRowComponent.outerWidth(menuButton)) : WindowRowComponent.outerWidth(bar);
    this.placeIdentity(room - menu - search, rem);
    this.measureTabsStart();
    this.shiftValue.set(this.documentTabs.isEnabled ? 0 : this.centringShift());
  }

  private measureTabsStart(): void {
    this.tabsStart.set((this.tabs()?.nativeElement.getBoundingClientRect().left ?? 0) - this.host.getBoundingClientRect().left);
  }

  private placeIdentity(room: number, rem: number): void {
    const identity = this.identity()?.nativeElement;
    if (Object.isUndefined(identity))
      return;
    const style = getComputedStyle(identity);
    const icon = this.identityIcon()?.nativeElement;
    const end = parseFloat(style.paddingRight);
    const iconWidth = Object.isUndefined(icon) ? 0 : parseFloat(getComputedStyle(icon).width) + parseFloat(style.columnGap);
    const host = this.host.getBoundingClientRect();
    const middle = this.middle().nativeElement;
    const lead = middle.getBoundingClientRect().left + parseFloat(getComputedStyle(middle).paddingLeft) - host.left - identity.getBoundingClientRect().width;
    const centred = host.width / 2 - parseFloat(getComputedStyle(this.host).getPropertyValue(Resources.searchFieldWidthProperty)) * rem / 2 - lead;
    const isIconShown = !Object.isUndefined(icon) && room >= iconWidth + end;
    this.iconShownValue.set(isIconShown);
    const nameRoom = Math.floor((this.documentTabs.isEnabled ? room : Math.min(room, centred)) - end - (isIconShown ? iconWidth : 0));
    this.nameShownValue.set(nameRoom >= Resources.titleBarNameMinimumRem * rem);
    this.nameRoom.set(nameRoom);
  }

  private centringShift(): number {
    const middle = this.middle().nativeElement;
    const box = middle.getBoundingClientRect();
    const host = this.host.getBoundingClientRect();
    const style = getComputedStyle(middle);
    const slack = Math.max((box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - this.field().nativeElement.offsetWidth) / 2, 0);
    const shift = host.left + host.width / 2 - (box.left + box.width / 2);
    return Math.round(Math.min(Math.max(shift, -slack), slack));
  }

  private static outerWidth(element: HTMLElement): number {
    const style = getComputedStyle(element);
    return element.getBoundingClientRect().width + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
  }

  private static uncutWidth(element: HTMLElement): number {
    return [...element.querySelectorAll(Resources.truncatingSelector)].reduce((total, text) => total + text.scrollWidth - text.clientWidth, element.getBoundingClientRect().width);
  }
}
