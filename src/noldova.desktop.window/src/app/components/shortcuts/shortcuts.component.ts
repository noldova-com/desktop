/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, DestroyRef, ElementRef, ErrorHandler, Injector, type Signal, type WritableSignal, afterNextRender, effect, inject, input, signal } from "@angular/core";

import "@noldova/context.core";
import {
  ButtonComponent, ButtonVariant, ConfigurationTableActionDirective, ConfigurationTableComponent, ConfigurationTableDirective, ConfigurationTableFillDirective, TooltipDirective
} from "@noldova/ui.components.angular";
import { KeyChord, QualifiedName } from "@noldova/desktop.protocol";

import { KeyBindings } from "../../models/key-bindings.js";
import { ShortcutNotice } from "../../models/settings/shortcut-notice.js";
import type { ShortcutRow } from "../../models/settings/shortcut-row.js";
import { Resources } from "../../../resources.js";
import { CommandService } from "../../services/command.service.js";
import { PreloadBridgeService } from "../../services/preload-bridge.service.js";
import { ShortcutRecordingService } from "../../services/shortcut-recording.service.js";
import { SettingsService } from "../../services/settings.service.js";
import { HighlightedTextComponent } from "../highlighted-text/highlighted-text.component.js";

@Component({
  selector: "nol-shortcuts",
  imports: [ButtonComponent, ConfigurationTableActionDirective, ConfigurationTableComponent, ConfigurationTableDirective, ConfigurationTableFillDirective, HighlightedTextComponent, TooltipDirective],
  templateUrl: "./shortcuts.component.html",
  styleUrl: "./shortcuts.component.css",
  host: {
    "class": "nol-shortcuts"
  }
})
export class ShortcutsComponent {
  private static count: number = 0;

  private readonly index: number = ShortcutsComponent.count++;
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector: Injector = inject(Injector);
  private readonly platform: string = inject(PreloadBridgeService).platform;
  private readonly recorder: ShortcutRecordingService = inject(ShortcutRecordingService);
  private first: KeyChord | null = null;
  private pending: KeyBindings | null = null;
  private beforeWrite: KeyBindings | null = null;

  protected readonly resources: typeof Resources = Resources;
  protected readonly isLinux: boolean = this.platform === Resources.linuxPlatform;
  protected readonly primary: ButtonVariant = ButtonVariant.Primary;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly recording: WritableSignal<string | null> = signal(null);
  protected readonly hint: WritableSignal<string> = signal(Resources.recordingHint);
  protected readonly notice: WritableSignal<ShortcutNotice | null> = signal(null);
  protected readonly isModified: Signal<boolean> = this.settings.isSet(Resources.keyBindingsSetting);

  public readonly rows = input.required<readonly ShortcutRow[]>();
  public readonly query = input<string>(String.empty);

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.finish());
    effect(() => this.settle(this.commands.bindings()));
    effect(() => this.keepFocus(this.rows()));
  }

  private get bindings(): KeyBindings {
    return this.pending ?? this.commands.bindings();
  }

  protected record(row: ShortcutRow): void {
    this.recorder.finish?.();
    this.recorder.finish = () => this.finish();
    this.notice.set(null);
    this.first = null;
    this.hint.set(Resources.recordingHint);
    this.recording.set(row.name);
  }

  protected press(row: ShortcutRow, event: KeyboardEvent): void {
    if (this.recording() !== row.name)
      return;
    const first = this.first;
    if (event.key === Resources.tabKey && (!Object.isNull(first) || (!event.ctrlKey && !event.altKey && !event.metaKey))) {
      if (!Object.isNull(first))
        this.finish();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || KeyBindings.isComposing(event))
      return;
    if (Resources.modifierKeys.includes(event.key)) {
      if (Object.isNull(first))
        this.hint.set(this.heldLabel(event));
      return;
    }
    if (!(event.ctrlKey || event.altKey || event.shiftKey || event.metaKey)
      && (event.key === Resources.escapeKey || (!Object.isNull(first) && event.key === Resources.enterKey))) {
      this.finish();
      return;
    }
    const stroke = KeyChord.fromStroke(event, this.platform);
    const key = Object.isNull(first) || Object.isNull(stroke) ? stroke : KeyChord.findBinding(first.text + Resources.bindingSeparator + stroke.text);
    this.first = null;
    this.finish();
    if (Object.isNull(key)) {
      this.notice.set(new ShortcutNotice(row.name, this.unnamedKeyRefusal(event)));
      return;
    }
    const refusal = this.refusalOf(row.name, key);
    if (!Object.isNull(refusal)) {
      this.notice.set(new ShortcutNotice(row.name, refusal));
      return;
    }
    if (Object.isNull(first) && row.name !== Resources.stopAgentControlCommand && (key.hasMod || key.hasCtrl || key.hasAlt)) {
      this.recorder.finish = () => this.finish();
      this.first = key;
      this.hint.set(key.label(this.platform) + Resources.keyListSeparator + Resources.recordingEllipsis);
      this.recording.set(row.name);
      this.choose(row.name, key);
      return;
    }
    this.choose(row.name, key);
  }

  protected release(row: ShortcutRow, event: KeyboardEvent): void {
    if (this.recording() === row.name && Object.isNull(this.first) && Resources.modifierKeys.includes(event.key))
      this.hint.set(this.heldLabel(event));
  }

  protected stopRecording(row: ShortcutRow): void {
    if (this.recording() === row.name)
      this.finish();
  }

  private finish(): void {
    const command = this.recording();
    if (Object.isNull(command))
      return;
    const first = this.first;
    this.first = null;
    this.recording.set(null);
    this.recorder.finish = null;
    if (!Object.isNull(first))
      this.choose(command, first);
  }

  protected remove(row: ShortcutRow): void {
    this.focusKey(row.name);
    this.write(this.bindings.with(row.name, null));
  }

  protected reset(row: ShortcutRow): void {
    this.focusKey(row.name);
    this.write(this.bindings.without(row.name));
  }

  protected resetAll(): void {
    this.notice.set(null);
    this.track(KeyBindings.fromJson({}), () => this.settings.resetAsync(Resources.keyBindingsSetting));
  }

  protected useHere(notice: ShortcutNotice, holder: string): void {
    const bindings = this.bindings.with(notice.command, notice.key);
    const keepsDefaults = !bindings.has(holder) && this.commands.defaultKeysOf(holder).length > 1;
    this.focusKey(notice.command);
    this.write(keepsDefaults ? bindings : bindings.with(holder, null));
  }

  protected dismiss(notice: ShortcutNotice): void {
    this.notice.set(null);
    this.focusKey(notice.command);
  }

  protected formatKeyLabel(row: ShortcutRow, isRecording: boolean): string {
    return isRecording ? Resources.formatRecordingLabel(row.title, this.hint()) : Resources.formatChangeKeyLabel(row.title, row.key);
  }

  protected collisionId(row: ShortcutRow): string {
    return `${Resources.shortcutCollisionIdPrefix}${this.index}${Resources.shortcutIdSeparator}${row.name}`;
  }

  protected paneNoteId(row: ShortcutRow): string {
    return `${Resources.shortcutPaneNoteIdPrefix}${this.index}${Resources.shortcutIdSeparator}${row.name}`;
  }

  protected noticeId(row: ShortcutRow): string {
    return `${Resources.shortcutNoticeIdPrefix}${this.index}${Resources.shortcutIdSeparator}${row.name}`;
  }

  protected describeKey(row: ShortcutRow, hasNotice: boolean): string | null {
    const ids = [Object.isNull(row.collision) ? null : this.collisionId(row), Object.isNull(row.paneNote) ? null : this.paneNoteId(row), hasNotice ? this.noticeId(row) : null]
      .filter(t => !Object.isNull(t));
    return ids.length === 0 ? null : ids.join(Resources.idListSeparator);
  }

  private choose(command: string, key: KeyChord): void {
    const shortcuts = this.commands.shortcuts();
    this.notice.set(null);
    if (shortcuts.keysOf(command).some(t => t.isSameOn(key, this.platform)))
      return;
    const holder = shortcuts.holderOf(key);
    if (Object.isUndefined(holder) || holder === command) {
      if (Object.isNull(this.first))
        this.write(this.bindings.with(command, key));
    }
    else
      this.notice.set(new ShortcutNotice(command, Resources.formatKeyUsed(key.label(this.platform), this.commands.titleOf(holder)), key, holder));
  }

  private unnamedKeyRefusal(event: KeyboardEvent): string {
    if (!event.metaKey || this.platform === Resources.macPlatform)
      return Resources.unknownKeyRefused;
    return this.platform === Resources.windowsPlatform ? Resources.windowsKeyRefused : Resources.superKeyRefused;
  }

  private refusalOf(command: string, key: KeyChord): string | null {
    if (key.isTypingKey)
      return this.platform === Resources.macPlatform ? Resources.macTypingKeyRefused : Resources.typingKeyRefused;
    const owner = key.findReservedOwner(QualifiedName.parse(command));
    return Object.isNull(owner) ? null : Resources.formatKeyReserved(key.label(this.platform), owner);
  }

  private heldLabel(event: KeyboardEvent): string {
    const isMac = this.platform === Resources.macPlatform;
    const held = isMac
      ? Resources.macModifierSymbols.filter((_, index) => [event.ctrlKey, event.altKey, event.shiftKey, event.metaKey][index]).join(String.empty)
      : Resources.modifierNames.filter((_, index) => [event.ctrlKey, event.altKey, event.shiftKey][index]).map(t => `${t}${Resources.modifierSeparator}`).join(String.empty);
    return String.isNullOrEmpty(held) ? Resources.recordingHint : `${held}${Resources.recordingEllipsis}`;
  }

  private write(bindings: KeyBindings): void {
    this.notice.set(null);
    const previous = this.bindings;
    this.track(bindings, () => this.settings.setAsync(Resources.keyBindingsSetting, bindings.toJson(), null, previous.toJson()));
  }

  private track(bindings: KeyBindings, write: () => Promise<void>): void {
    const before = this.commands.bindings();
    this.pending = bindings;
    this.beforeWrite = null;
    const request = write();
    this.recorder.track(request);
    request.then(() => {
      if (this.pending === bindings) {
        this.beforeWrite = before;
        this.settle(this.commands.bindings());
      }
    }, (error: unknown) => {
      if (this.pending === bindings)
        this.pending = null;
      this.errors.handleError(error);
    });
  }

  private settle(bindings: KeyBindings): void {
    if (!Object.isNull(this.beforeWrite) && (bindings !== this.beforeWrite || this.pending?.isSameAs(bindings) === true)) {
      this.pending = null;
      this.beforeWrite = null;
    }
  }

  private keepFocus(rows: readonly ShortcutRow[]): void {
    const shown = [...this.host.nativeElement.querySelectorAll<HTMLElement>(Resources.shortcutRowSelector)];
    const index = shown.findIndex(t => t.contains(document.activeElement));
    const names = shown.map(t => t.getAttribute(Resources.commandAttribute));
    const command = [...names.slice(index), ...names.slice(0, index).reverse()].find(t => rows.some(u => u.name === t));
    if (index >= 0 && Object.isString(command) && command !== names[index])
      afterNextRender(() => this.focusKey(command), { injector: this.injector });
  }

  private focusKey(command: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(Resources.formatShortcutKeySelector(command))?.focus();
  }
}
