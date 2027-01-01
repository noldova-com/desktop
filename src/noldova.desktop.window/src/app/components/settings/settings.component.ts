/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { InteractivityChecker } from "@angular/cdk/a11y";
import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import { Component, DestroyRef, ElementRef, ErrorHandler, Injector, PendingTasks, type Signal, type Type, type WritableSignal, afterNextRender, afterRenderEffect, computed, effect, inject,
  signal, untracked, viewChild } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, SelectComponent, SelectOption, TextFieldComponent, TreeComponent, TreeNode } from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";
import { DatePattern, type SettingDefinition, SettingKind } from "@noldova/desktop.protocol";

import { GalleryTokens } from "../../models/gallery-tokens.js";
import type { SettingNoteAction } from "../../models/setting-note-action.js";
import { SettingsPage } from "../../models/settings/settings-page.js";
import type { SettingsPageEntry } from "../../models/settings/settings-page-entry.js";
import type { SettingsRow } from "../../models/settings/settings-row.js";
import { ShortcutRow } from "../../models/settings/shortcut-row.js";
import { TextMatch } from "../../models/settings/text-match.js";
import { TextEntry } from "../../models/text-entry.js";
import { Resources } from "../../../resources.js";
import { ClockSettingService } from "../../services/clock-setting.service.js";
import { CommandService } from "../../services/command.service.js";
import { PaneKeysService } from "../../services/pane-keys.service.js";
import { PreloadBridgeService } from "../../services/preload-bridge.service.js";
import { ModuleStatusService } from "../../services/module-status.service.js";
import { SettingsPageService } from "../../services/settings-page.service.js";
import { ModuleSwitchService } from "../../services/module-switch.service.js";
import { SettingCheckService } from "../../services/setting-check.service.js";
import { SettingNoteService } from "../../services/setting-note.service.js";
import { SettingOptionsService } from "../../services/setting-options.service.js";
import { OfferedSettingsService } from "../../services/offered-settings.service.js";
import { WindowPartHostService } from "../../services/window-part-host.service.js";
import { SettingsService } from "../../services/settings.service.js";
import { SpellingService } from "../../services/spelling.service.js";
import { StartupService } from "../../services/startup.service.js";
import { AboutComponent } from "../about/about.component.js";
import { HighlightedTextComponent } from "../highlighted-text/highlighted-text.component.js";
import { RuntimeStatusComponent } from "../runtime-status/runtime-status.component.js";
import { SettingRowComponent } from "../setting-row/setting-row.component.js";
import { SettingsPageHostComponent } from "../settings-page-host/settings-page-host.component.js";
import { ShortcutsComponent } from "../shortcuts/shortcuts.component.js";

@Component({
  selector: "nol-settings",
  imports: [AboutComponent, ButtonComponent, HighlightedTextComponent, NgComponentOutlet, NgTemplateOutlet, RuntimeStatusComponent, SelectComponent, SettingRowComponent, SettingsPageHostComponent, ShortcutsComponent, TextFieldComponent,
    TreeComponent],
  templateUrl: "./settings.component.html",
  styleUrl: "./settings.component.css",
  host: {
    "class": "nol-settings",
    "(focusin)": "noteFocus($event)",
    "(focusout)": "noteBlur()"
  }
})
export class SettingsComponent {
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly switches: ModuleSwitchService = inject(ModuleSwitchService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly clock: ClockSettingService = inject(ClockSettingService);
  private readonly checker: InteractivityChecker = inject(InteractivityChecker);
  private readonly selected: WritableSignal<string> = signal(Resources.generalPage);
  private readonly pageList: Signal<ElementRef<HTMLElement>> = viewChild.required<ElementRef<HTMLElement>>("pageList");
  private readonly column: Signal<ElementRef<HTMLElement>> = viewChild.required<ElementRef<HTMLElement>>("column");
  private readonly pageTree: Signal<TreeComponent> = viewChild.required(TreeComponent);
  private readonly pageSelect: Signal<ElementRef<HTMLElement>> = viewChild.required("pageSelect", { read: ElementRef<HTMLElement> });
  private readonly pageChooser: Signal<SelectComponent> = viewChild.required("pageSelect", { read: SelectComponent });
  private readonly pageHost: Signal<SettingsPageHostComponent | undefined> = viewChild(SettingsPageHostComponent);
  private readonly isOpening: WritableSignal<boolean> = signal(false);
  private readonly isTrayAvailable: WritableSignal<boolean> = signal(true);
  private readonly drafts: WritableSignal<ReadonlyMap<string, TextEntry>> = signal(new Map());
  private readonly now: Date = new Date();
  private focusedControl: HTMLElement | null = null;
  private readonly injector = inject(Injector);
  private marked: Element | null = null;
  private revealer: MutationObserver | null = null;
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly parts: WindowPartHostService = inject(WindowPartHostService);
  private readonly paneKeys: PaneKeysService = inject(PaneKeysService);
  private readonly offered: OfferedSettingsService = inject(OfferedSettingsService);
  private readonly startup: StartupService = inject(StartupService);
  private readonly currentTitle: Signal<string> = computed(() =>
    [this.selected(), Resources.generalPage].map(t => this.pages().find(u => u.title === t || u.entry?.name === t)).find(t => !Object.isUndefined(t))?.title ?? Resources.appearancePage);

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly text: ButtonVariant = ButtonVariant.Text;
  protected readonly query: WritableSignal<string> = signal(String.empty);
  protected readonly gallery: Type<unknown> | null = inject(GalleryTokens.component);
  protected readonly spelling: SpellingService = inject(SpellingService);
  protected readonly settingOptions: SettingOptionsService = inject(SettingOptionsService);
  protected readonly settingChecks: SettingCheckService = inject(SettingCheckService);
  protected readonly settingNotes: SettingNoteService = inject(SettingNoteService);
  protected readonly modules: Signal<readonly SelectOption[]> = computed(() => this.statuses.modules().map(t => new SelectOption(t.id, t.displayName)));
  protected readonly notifyingModules: Signal<readonly SelectOption[]> = computed(() =>
    this.statuses.notifying().map(t => new SelectOption(t.id, Resources.formatModuleNotifications(t.displayName))));
  protected readonly values: Signal<ReadonlyMap<string, JsonValue>> = computed(() => new Map([...this.settings.values(), [Resources.clockSetting, this.clock.value()]]));
  protected readonly setFlags: Signal<ReadonlyMap<string, Signal<boolean>>> = computed(() =>
    new Map([...this.settings.definitions().map(t => [t.name.text, this.settings.isSet(t.name.text)] as const), [Resources.clockSetting, this.clock.isSet]]));
  protected readonly latestValues: Signal<ReadonlyMap<string, Signal<JsonValue | undefined>>> = computed(() =>
    new Map(this.settings.definitions().map(t => [t.name.text, computed(() => {
      const pending = this.switches.pending().get(t.name.text);
      return Object.isUndefined(pending) ? this.values().get(t.name.text) : pending;
    })] as const)));
  protected readonly isRuntimeReady: Signal<boolean> = computed(() => this.startup.state().isReady);
  protected readonly isSearching: Signal<boolean> = computed(() => this.query().trim().length > 0);
  protected readonly pages: Signal<readonly SettingsPage[]> = computed(() =>
    SettingsPage.pagesOf(this.offered.definitions(), Object.isNull(this.gallery) ? [] : [SettingsPage.galleryOf(Resources.galleryPage)], this.parts.settingsPages()));
  protected readonly currentPage: Signal<SettingsPage | undefined> = computed(() => this.pages().find(t => t.title === this.currentTitle()));
  protected readonly pageNodes: Signal<readonly TreeNode[]> = computed(() => this.pages().map(t => new TreeNode(t.title, t.title)));
  protected readonly pageOptions: Signal<readonly SelectOption[]> = computed(() => this.pages().map(t => new SelectOption(t.title, t.title)));
  protected readonly pageChoice: Signal<string> = computed(() => this.isSearching() ? Resources.settingsSearchResults : this.currentTitle());
  protected readonly shortcuts: Signal<readonly ShortcutRow[]> = computed(() => {
    const map = this.commands.shortcuts();
    const bindings = this.commands.bindings();
    const paneKeys = this.paneKeys.keys();
    return this.commands.shortcutCommands().map(command => {
      const collision = map.collisions.find(t => t.refused === command.name);
      const chords = map.keysOf(command.name);
      const conflicts = map.collisions.filter(t => chords.some(key => Object.isNull(key.second) !== Object.isNull(t.key.second)
        && key.first.isSameOn(t.key.first, this.bridge.platform)))
        .map(t => Resources.formatKeyConflict(t.key.first.label(this.bridge.platform), this.commands.titleOf(t.refused)));
      const key = chords.length === 0 ? null : chords.map(t => t.label(this.bridge.platform)).join(Resources.keyListSeparator);
      const chord = map.keyOf(command.name);
      const paneNotes = Object.isNull(chord) ? [] : [...new Set(paneKeys.filter(t => t[1].isSameOn(chord.first, this.bridge.platform)).map(t => this.statuses.nameOf(t[0])))]
        .map(t => Resources.formatKeyTakenInPages(chord.first.label(this.bridge.platform), t));
      const partNotes = chords.filter(t => map.isPartFirst(t) && map.holderOf(t) === command.name).map(t => Resources.formatKeyTakenInPart(t.label(this.bridge.platform)));
      const notes = [...paneNotes, ...partNotes];
      return new ShortcutRow(command.name, command.title, this.commands.ownerOf(command.name), key ?? Resources.noKey, !Object.isNull(key), bindings.has(command.name),
        Object.isUndefined(collision) ? (conflicts.length === 0 ? null : conflicts.join(Resources.paneNoteSeparator))
          : Resources.formatKeyTaken(collision.key.label(this.bridge.platform), this.commands.titleOf(collision.keptBy)),
        notes.length === 0 ? null : notes.join(Resources.paneNoteSeparator));
    });
  });
  protected readonly results: Signal<readonly SettingsPage[]> = computed(() => {
    const query = this.query();
    return this.pages()
      .map(t => t.isShortcuts ? t : t.filter(u => SettingsComponent.matches(u, query)))
      .filter(t => t.isShortcuts ? this.matchingShortcuts().length > 0 : t.groups.length > 0 || (!Object.isNull(t.entry) && (TextMatch.contains(t.title, query) || this.matchingRows(t.entry).length > 0)));
  });
  protected readonly matchingShortcuts: Signal<readonly ShortcutRow[]> = computed(() => {
    const query = this.query();
    return this.isSearching() ? this.shortcuts().filter(t => [t.title, t.name, t.owner, t.key].some(u => TextMatch.contains(u, query))) : this.shortcuts();
  });

  public constructor() {
    const destroyRef = inject(DestroyRef);
    const requests = inject(SettingsPageService);
    effect(() => {
      const page = requests.requested();
      if (Object.isNull(page))
        return;
      untracked(() => {
        const setting = requests.take();
        this.select(page);
        if (!Object.isNull(setting))
          afterNextRender(() => this.reveal(setting), { injector: this.injector });
      });
    });
    destroyRef.onDestroy(this.bridge.onTrayAvailable(t => this.isTrayAvailable.set(t)));
    destroyRef.onDestroy(() => this.unmark());
    void inject(PendingTasks).run(() => this.bridge.readTrayAvailableAsync().then(t => this.isTrayAvailable.set(t), (error: unknown) => this.errors.handleError(error)));
    afterRenderEffect(() => {
      if (this.isOpening() && this.pageHost()?.isSettled() === true)
        untracked(() => {
          this.isOpening.set(false);
          if (document.activeElement === document.body)
            this.focusControl(this.firstControl(this.column().nativeElement, Resources.tabbableSelector));
        });
    });
    afterNextRender(() => {
      const switched = new ResizeObserver(() => this.keepFocus());
      switched.observe(this.pageList().nativeElement);
      switched.observe(this.pageSelect().nativeElement);
      destroyRef.onDestroy(() => switched.disconnect());
      effect(() => this.leaveShortcuts(this.matchingShortcuts()), { injector: this.injector });
    });
  }

  protected noteFocus(event: FocusEvent): void {
    const path = event.composedPath();
    this.focusedControl = [this.pageList().nativeElement, this.pageSelect().nativeElement].find(t => path.includes(t)) ?? null;
  }

  protected noteBlur(): void {
    if (this.focusedControl?.checkVisibility() && !this.pageChooser().isExpanded())
      this.focusedControl = null;
  }

  protected search(event: Event): void {
    if (!(event.target instanceof HTMLInputElement))
      return;
    this.unmark();
    this.isOpening.set(false);
    this.query.set(event.target.value);
  }

  protected select(title: string): void {
    this.unmark();
    this.isOpening.set(false);
    this.query.set(String.empty);
    this.selected.set(title);
  }

  protected matchingRows(entry: SettingsPageEntry): readonly SettingsRow[] {
    const query = this.query();
    return entry.rows.filter(t => [t.title, t.description].some(u => !Object.isNull(u) && TextMatch.contains(u, query)));
  }

  protected openPage(page: string): void {
    this.select(page);
    this.isOpening.set(true);
  }

  protected openRow(page: string, id: string): void {
    this.select(page);
    afterNextRender(() => this.reveal(id), { injector: this.injector });
  }

  protected isMutedModules(definition: SettingDefinition): boolean {
    return definition.name.text === Resources.mutedModulesSetting;
  }

  protected noteFor(definition: SettingDefinition): string | null {
    const name = definition.name.text;
    if (definition.type.kind === SettingKind.Languages)
      return this.spelling.noteFor(this.values().get(name));
    if (this.isFormat(definition))
      return Resources.formatPatternPreview(DatePattern.format(this.now, this.draftFor(definition)?.text ?? this.latestText(definition)));
    return name === Resources.trayIconSetting && !this.isTrayAvailable() ? Resources.noTrayHostNote : this.settingNotes.read(name);
  }

  protected isFormat(definition: SettingDefinition): boolean {
    return definition.name.text === Resources.timeFormatSetting || definition.name.text === Resources.dateTimeFormatSetting;
  }

  protected isPending(definition: SettingDefinition): boolean {
    return this.switches.pending().has(definition.name.text);
  }

  protected draft(definition: SettingDefinition, entry: TextEntry | undefined): void {
    if (Object.isUndefined(entry))
      this.dropDraft(definition);
    else
      this.drafts.update(t => new Map([...t, [definition.name.text, entry]]));
  }

  protected draftFor(definition: SettingDefinition): TextEntry | undefined {
    return this.drafts().get(definition.name.text);
  }

  protected change(definition: SettingDefinition, value: JsonValue): void {
    this.revealer?.disconnect();
    if (definition === this.clock.definition)
      this.dropDraft(definition);
    const name = definition.name.text;
    const kind = definition.type.kind;
    const isEdit = kind === SettingKind.List || kind === SettingKind.Modules || kind === SettingKind.Languages;
    const base = isEdit ? this.latestValues().get(definition.name.text)?.() ?? definition.defaultValue : undefined;
    const changing = definition === this.clock.definition ? this.clock.chooseAsync(value, this.trackSaveAsync)
      : this.trackSaveAsync(name, value, this.switches.setAsync(name, value, base));
    changing.catch((error: unknown) => this.errors.handleError(error));
  }

  protected reset(definition: SettingDefinition): void {
    this.revealer?.disconnect();
    this.dropDraft(definition);
    this.focusControl(this.firstControl(this.column().nativeElement, Resources.formatSettingRowControlSelector(definition.name.text)));
    const resetting = definition === this.clock.definition ? this.clock.resetAsync(this.trackSaveAsync)
      : this.trackSaveAsync(definition.name.text, definition.defaultValue, this.switches.resetAsync(definition));
    resetting.catch((error: unknown) => this.errors.handleError(error));
  }

  protected canRun(definition: SettingDefinition): boolean {
    return definition.type.kind === SettingKind.Action && this.commands.isAvailable(String(definition.type.command));
  }

  protected run(definition: SettingDefinition): void {
    this.commands.run(String(definition.type.command));
  }

  protected canRunNote(definition: SettingDefinition): boolean {
    const action = this.settingNotes.readAction(definition.name.text);
    return !Object.isNull(action) && this.commands.isAvailable(action.command);
  }

  protected runNote(action: SettingNoteAction): void {
    this.commands.run(action.command);
  }

  private reveal(id: string): void {
    const column = this.column().nativeElement;
    if (id === Resources.keyBindingsSetting) {
      this.focusControl(this.firstControl(column, Resources.shortcutKeySelector));
      return;
    }
    const find = (): boolean => {
      const row = column.querySelector(Resources.formatAttributeSelector(Resources.settingAttribute, CSS.escape(id)));
      if (Object.isNull(row))
        return false;
      row.scrollIntoView({ block: Resources.foundRowBlock });
      row.classList.add(Resources.foundRowClass);
      this.marked = row;
      this.focusControl(this.firstControl(row.querySelector(Resources.settingRowControlSelector) ?? row, Resources.tabbableSelector));
      return true;
    };
    if (find())
      return;
    const revealer = new MutationObserver(() => {
      if (find())
        revealer.disconnect();
    });
    revealer.observe(column, { childList: true, subtree: true });
    this.revealer = revealer;
  }

  private firstControl(root: Element, selector: string): HTMLElement | null {
    return [...root.querySelectorAll<HTMLElement>(selector)].find(t => this.checker.isFocusable(t) && this.checker.isTabbable(t)) ?? null;
  }

  private focusControl(control: HTMLElement | null): void {
    if (Object.isNull(control))
      this.focusPages();
    else
      control.focus();
  }

  private leaveShortcuts(shown: readonly ShortcutRow[]): void {
    const row = this.column().nativeElement.querySelector(Resources.focusedShortcutRowSelector);
    if (shown.length === 0 && !Object.isNull(row))
      afterNextRender(() => this.focusPages(), { injector: this.injector });
  }

  private focusPages(): void {
    if (this.pageList().nativeElement.checkVisibility())
      this.pageTree().focus();
    else
      this.pageChooser().focus();
  }

  private unmark(): void {
    this.revealer?.disconnect();
    this.marked?.classList.remove(Resources.foundRowClass);
    this.revealer = null;
    this.marked = null;
  }

  private storedText(definition: SettingDefinition): string {
    return String(this.values().get(definition.name.text) ?? definition.defaultValue);
  }

  private latestText(definition: SettingDefinition): string {
    return String(this.switches.pending().get(definition.name.text) ?? this.storedText(definition));
  }

  private readonly trackSaveAsync = async (name: string, value: JsonValue, saving: Promise<void>): Promise<void> => {
    try {
      await saving;
    } catch (error) {
      this.finishDraft(name, value, false);
      throw error;
    }
    this.finishDraft(name, value, true);
  };

  private finishDraft(name: string, value: JsonValue, succeeded: boolean): void {
    const entry = this.drafts().get(name);
    if (Object.isUndefined(entry) || this.switches.pending().has(name))
      return;
    const matches = Object.isNumber(value) ? entry.acceptedNumber === value || entry.text === String(value) : entry.text === value;
    if (!matches)
      return;
    const drafts = new Map(this.drafts());
    if (succeeded)
      drafts.delete(name);
    else
      drafts.set(name, new TextEntry(entry.text, Resources.settingSaveFailed));
    this.drafts.set(drafts);
  }

  private dropDraft(definition: SettingDefinition): void {
    const names = definition === this.clock.definition ? [Resources.timeFormatSetting, Resources.dateTimeFormatSetting] : [definition.name.text];
    this.drafts.update(t => new Map([...t].filter(([name]) => !names.includes(name))));
  }

  private keepFocus(): void {
    const list = this.pageList().nativeElement;
    const select = this.pageSelect().nativeElement;
    const hidden = list.checkVisibility() ? select : list;
    const active = document.activeElement;
    if (this.focusedControl !== hidden || !(active === document.body || hidden.contains(active) || this.pageChooser().isExpanded()))
      return;
    this.focusPages();
  }

  private static matches(definition: SettingDefinition, query: string): boolean {
    return [definition.title, definition.description, definition.name.text, definition.type.label].some(t => !Object.isNull(t) && TextMatch.contains(t, query));
  }
}
