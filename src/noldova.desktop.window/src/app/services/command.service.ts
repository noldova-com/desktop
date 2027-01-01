/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, ErrorHandler, Injectable, type Signal, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { DialogService } from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";
import { EditAction, KeyChord } from "@noldova/desktop.protocol";

import { UnconfirmedAction } from "../enums/unconfirmed-action.js";
import { ActionNotConfirmedException } from "../exceptions/action-not-confirmed.exception.js";
import { CommandNotEnabledException } from "../exceptions/command-not-enabled.exception.js";
import { CommandNotFoundException } from "../exceptions/command-not-found.exception.js";
import type { ICommandKey } from "../interfaces/i-command-key.js";
import { BuildTokens } from "../models/build-tokens.js";
import type { CommandContribution } from "../models/command-contribution.js";
import { CommandKey } from "../models/command-key.js";
import { CompositionHold } from "../models/composition-hold.js";
import { DomType } from "../models/dom-type.js";
import { KeyBindings } from "../models/key-bindings.js";
import { ShellMenus } from "../models/shell-menus.js";
import { ShortcutEntry } from "../models/shortcut-entry.js";
import { ShortcutMap } from "../models/shortcut-map.js";
import { Resources } from "../../resources.js";
import { FullScreenExitService } from "./full-screen-exit.service.js";
import { InputHoldService } from "./input-hold.service.js";
import { PersonPressService } from "./person-press.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { ModuleStatusService } from "./module-status.service.js";
import { RunningCommandsService } from "./running-commands.service.js";
import { SettingsService } from "./settings.service.js";
import { ShellCommandsService } from "./shell-commands.service.js";
import { StartupService } from "./startup.service.js";
import { UndoService } from "./undo.service.js";
import { ViewDialogService } from "./view-dialog.service.js";
import { WindowDocumentsService } from "./window-documents.service.js";

@Injectable({ providedIn: "root" })
export class CommandService {
  private static readonly UNDO_KEY: KeyChord = KeyChord.parse(Resources.undoKey);

  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly fullScreen: FullScreenExitService = inject(FullScreenExitService);
  private readonly presses: PersonPressService = inject(PersonPressService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly viewDialogs: ViewDialogService = inject(ViewDialogService);
  private readonly shell: ShellCommandsService = inject(ShellCommandsService);
  private readonly startup: StartupService = inject(StartupService);
  private readonly undo: UndoService = inject(UndoService);
  private readonly hidden: ReadonlySet<string> = ShellMenus.commandsHiddenBy(inject(BuildTokens.hiddenMenuGroups), this.bridge.isMac);
  private readonly shellCommands: readonly CommandContribution[] = this.shell.commands;
  private readonly moduleCommands: WritableSignal<readonly CommandContribution[]> = signal([]);
  private readonly settingValues: Signal<ReadonlyMap<string, JsonValue>> = inject(SettingsService).values;
  private readonly bindingsValue: Signal<JsonValue | undefined> = computed(() => this.settingValues().get(Resources.keyBindingsSetting));
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly input: InputHoldService = inject(InputHoldService);
  private readonly running: RunningCommandsService = inject(RunningCommandsService);
  private readonly waiting: WritableSignal<readonly ShortcutEntry[]> = signal([]);
  private readonly announcement: WritableSignal<string> = signal(String.empty);

  public readonly shortcutAnnouncement: Signal<string> = this.announcement.asReadonly();
  public readonly shortcutHint: Signal<string | null> = computed(() => {
    const first = this.waiting()[0]?.key.first;
    return Object.isUndefined(first) ? null : first.label(this.bridge.platform) + Resources.keyListSeparator + Resources.recordingEllipsis;
  });
  public readonly commands: Signal<readonly CommandContribution[]> = computed(() => [...this.shellCommands, ...this.moduleCommands()]);
  public readonly bindings: Signal<KeyBindings> = computed(() => KeyBindings.fromJson(this.bindingsValue()));
  public readonly shortcutCommands: Signal<readonly CommandContribution[]> = computed(() => this.commands().filter(t => !t.needsArguments || this.bindings().hasKey(t.name)));
  public readonly shortcuts: Signal<ShortcutMap> = computed(() => new ShortcutMap(this.shell.keys(this.bridge.platform), this.commands(), this.bindings().list, this.bridge.platform,
    this.shell.pageFirstKeys(this.bridge.platform), this.shell.partFirstKeys(this.bridge.platform), this.hidden));

  public constructor() {
    this.input.passKeysTo(event => this.dispatch(event));
    inject(DestroyRef).onDestroy(inject(WindowDocumentsService).follow((document, signal) => {
      const swallowed = new Set<string>();
      let held: CompositionHold | null = null;
      const release = (): void => {
        if (!Object.isNull(held)) {
          held.release();
          held = null;
        }
      };
      signal.addEventListener(Resources.abortEvent, release, { once: true });
      document.addEventListener(Resources.keyDownEvent, event => {
        if (!event.isTrusted)
          return;
        if (!event.repeat) {
          release();
          swallowed.delete(event.code);
        }
        if (this.waiting().length > 0) {
          if (event.keyCode === Resources.compositionKeyCode || event.isComposing)
            held ??= CompositionHold.start(event);
          swallowed.add(event.code);
          this.dispatch(event);
        }
        else if (swallowed.has(event.code)) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, { capture: true, signal });
      document.addEventListener(Resources.keyUpEvent, event => {
        if (event.isTrusted && swallowed.delete(event.code)) {
          if (held?.code === event.code)
            release();
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, { capture: true, signal });
      document.addEventListener(Resources.keyDownEvent, event => void this.dispatch(event), { signal });
      document.addEventListener(Resources.pointerDownEvent, event => {
        if (event.isTrusted) {
          release();
          this.cancelShortcut();
        }
      }, { capture: true, signal });
      document.defaultView?.addEventListener(Resources.windowBlurEvent, () => {
        release();
        this.cancelShortcut();
      }, { signal });
    }));
    effect(() => {
      const pairs = this.shortcuts().pairs;
      untracked(() => this.bridge.setAppShortcuts(pairs));
    });
    effect(() => {
      const skipped = this.bindings().skipped;
      untracked(() => {
        for (const [command, reason] of skipped)
          this.bridge.logError(null, Resources.formatKeyBindingSkipped(command, reason));
      });
    });
  }

  public setCommands(commands: readonly CommandContribution[]): void {
    this.moduleCommands.set([...commands]);
  }

  public async runAsync(name: string, commandArguments: JsonValue = null): Promise<JsonValue> {
    const command = this.find(name);
    return this.isHeldByReconnect(command.name) || this.isHeldWithInput(command.name) ? null : this.runCommandAsync(command, commandArguments);
  }

  public async runEnabledAsync(callerId: string, name: string, commandArguments: JsonValue): Promise<JsonValue> {
    const command = this.find(name);
    if (this.input.isTurningOff(CommandService.ownerIdOf(name)) && !this.input.isTurningOff(callerId) || !this.isReady(command, commandArguments))
      throw new CommandNotEnabledException(command.name);
    return this.runCommandAsync(command, commandArguments);
  }

  public run(name: string, commandArguments: JsonValue = null): void {
    this.report(this.runAsync(name, commandArguments));
  }

  public isEnabled(name: string, commandArguments: JsonValue = null): boolean {
    return this.canRun(this.find(name), commandArguments);
  }

  public isAvailable(name: string, commandArguments: JsonValue = null): boolean {
    const command = this.commands().find(t => t.name === name);
    return !Object.isUndefined(command) && this.canRun(command, commandArguments);
  }

  public isChecked(name: string, commandArguments: JsonValue = null): boolean {
    return this.ask(() => this.find(name).isChecked?.(commandArguments) ?? false);
  }

  public pressedOf(name: string, commandArguments: JsonValue = null): boolean | undefined {
    const command = this.commands().find(t => t.name === name);
    return Object.isUndefined(command) || Object.isNull(command.isChecked) ? undefined : this.isChecked(name, commandArguments);
  }

  public isApplicable(name: string, commandArguments: JsonValue = null): boolean {
    return this.ask(() => this.find(name).isApplicable(commandArguments));
  }

  public isHidden(name: string): boolean {
    return this.hidden.has(name);
  }

  public titleOf(name: string): string {
    return this.find(name).title;
  }

  public ownerOf(name: string): string {
    return this.statuses.nameOf(CommandService.ownerIdOf(name));
  }

  public defaultKeysOf(name: string): readonly KeyChord[] {
    const command = this.find(name);
    if (this.isHidden(command.name))
      return [];
    return [...this.shell.keys(this.bridge.platform).filter(t => t[1] === command.name).map(t => t[0]), ...Object.isNull(command.defaultKey) ? [] : [command.defaultKey]];
  }

  public keyLabel(name: string): string | null {
    return this.shortcuts().keyOf(this.find(name).name)?.label(this.bridge.platform) ?? null;
  }

  public keyOf(name: string): ICommandKey | null {
    const key = this.shortcuts().keyOf(name);
    return Object.isNull(key) ? null : new CommandKey(key.label(this.bridge.platform), key.ariaKeyShortcuts(this.bridge.platform));
  }

  public isHeldByDialog(name: string): boolean {
    return this.dialogs.isOpen && !Resources.modalCommands.includes(name) && !this.viewDialogs.ownsCommand(name);
  }

  public dispatch(event: KeyboardEvent, isPersons: boolean = event.isTrusted): boolean {
    if (isPersons && this.waiting().length > 0)
      return this.completeShortcut(event, false) === true;
    if (event.defaultPrevented || event.repeat)
      return false;
    const command = this.commandOf(event);
    if (!Object.isNull(command)) {
      event.preventDefault();
      this.runShortcut(command, isPersons);
      return true;
    }
    if (!isPersons)
      return false;
    const pairs = this.startingWith(event);
    if (pairs.length === 0)
      return false;
    event.preventDefault();
    this.waiting.set(pairs);
    this.announcement.set(this.shortcutHint() + Resources.bindingSeparator + Resources.shortcutWaiting);
    return true;
  }

  public cancelShortcut(): void {
    if (this.waiting().length > 0) {
      this.waiting.set([]);
      this.announcement.set(Resources.shortcutCancelled);
    }
  }

  public findWindowCommands(event: KeyboardEvent): readonly string[] {
    return this.startingWith(event).map(t => t.command);
  }

  public findWindowCommand(event: KeyboardEvent): string | null {
    return this.commandOf(event)?.name ?? null;
  }

  private startingWith(event: KeyboardEvent): readonly ShortcutEntry[] {
    if (KeyBindings.isComposing(event) || event.repeat || event.defaultPrevented)
      return [];
    return this.shortcuts().pairs.filter(([key, name]) => !Object.isNull(key.second) && key.first.matches(event, this.bridge.platform)
      && !Object.isNull(this.enabledShortcut(name))).map(([key, name]) => new ShortcutEntry(key, name));
  }

  public completeShortcut(event: KeyboardEvent, isInPopUp: boolean): true | "closePopUp" {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || Resources.modifierKeys.includes(event.key))
      return true;
    const stop = this.commandOf(event);
    const match = KeyBindings.isComposing(event) ? undefined : this.waiting().find(t => t.key.second?.matches(event, this.bridge.platform)
      && this.shortcuts().keyOf(t.command)?.isSameOn(t.key, this.bridge.platform));
    this.waiting.set([]);
    const command = stop?.name === Resources.stopAgentControlCommand ? stop : this.enabledShortcut(match?.command);
    if (Object.isNull(command))
      this.announcement.set(event.key === Resources.escapeKey ? Resources.shortcutCancelled : Resources.shortcutMissed);
    else {
      this.announcement.set(Resources.shortcutCompleted);
      if (isInPopUp && command.name === Resources.closeTabCommand)
        return "closePopUp";
      if (command.name === Resources.stopAgentControlCommand)
        this.runShortcut(command, true);
      else
        this.fullScreen.runOutside(() => this.runCompleted(command));
    }
    return true;
  }

  private runCompleted(command: CommandContribution): void {
    if (this.enabledShortcut(command.name) === command)
      this.runShortcut(command, true);
    else
      this.announcement.set(Resources.shortcutMissed);
  }

  private runShortcut(command: CommandContribution, isPersons: boolean): void {
    if (isPersons)
      this.presses.noteCommand(command.name);
    this.report(this.runCommandAsync(command, null));
  }

  private commandOf(event: KeyboardEvent): CommandContribution | null {
    if (KeyBindings.isComposing(event))
      return null;
    return this.enabledShortcut(this.nameOf(event) ?? this.undoNameOf(event));
  }

  private enabledShortcut(name: string | undefined): CommandContribution | null {
    const command = this.commands().find(t => t.name === name);
    return Object.isUndefined(command) || this.isHeldByDialog(command.name) || !this.canRun(command, null) ? null : command;
  }

  private undoNameOf(event: KeyboardEvent): string | undefined {
    if (this.bridge.isMac || !this.undo.takesUndo() || event.composedPath().some(t => DomType.is(t, Element) && t.hasAttribute(Resources.keepsCtrlKeysAttribute)))
      return undefined;
    return KeyChord.fromStroke(event, this.bridge.platform)?.isSameOn(CommandService.UNDO_KEY, this.bridge.platform) === true ? Resources.editCommands[EditAction.Undo] : undefined;
  }

  private nameOf(event: KeyboardEvent): string | undefined {
    const shortcuts = this.shortcuts();
    const owner = event.composedPath().flatMap(t => DomType.is(t, Element) ? [t.getAttribute(Resources.partOwnerAttribute)] : []).find((t): t is string => !Object.isNull(t));
    const own = (Object.isUndefined(owner) ? undefined : shortcuts.findInPart(event, owner)) ?? shortcuts.find(event);
    if (this.bridge.isMac || !event.composedPath().some(t => DomType.is(t, Element) && t.hasAttribute(Resources.keepsCtrlKeysAttribute)))
      return own;
    const isCtrlShift = event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
    const name = Object.isUndefined(own) && isCtrlShift
      ? shortcuts.find({ key: event.key, code: event.code, ctrlKey: true, altKey: false, shiftKey: false, metaKey: false })
      : own;
    return Object.isUndefined(name) || Object.values(Resources.editCommands).includes(name) ? undefined : name;
  }

  private canRun(command: CommandContribution, commandArguments: JsonValue): boolean {
    return !this.isHeldWithInput(command.name) && this.isReady(command, commandArguments);
  }

  private isHeldWithInput(name: string): boolean {
    return this.input.isHeld() && !Resources.heldInputCommands.includes(name);
  }

  private isReady(command: CommandContribution, commandArguments: JsonValue): boolean {
    return !this.isHeldByReconnect(command.name) && this.ask(() => command.isEnabled(commandArguments));
  }

  private isHeldByReconnect(name: string): boolean {
    return this.startup.isReconnecting() && !Resources.modalCommands.includes(name);
  }

  private ask(question: () => boolean): boolean {
    try {
      return question();
    }
    catch (error) {
      this.errors.handleError(error);
      return false;
    }
  }

  private runCommandAsync(command: CommandContribution, commandArguments: JsonValue): Promise<JsonValue> {
    return this.running.track(CommandService.ownerIdOf(command.name), CommandService.confirmAsync(command, commandArguments));
  }

  private static ownerIdOf(name: string): string {
    return name.slice(0, name.indexOf(Resources.contributionSeparator));
  }

  private static async confirmAsync(command: CommandContribution, commandArguments: JsonValue): Promise<JsonValue> {
    try {
      return await command.runAsync(commandArguments);
    }
    catch (error) {
      throw ActionNotConfirmedException.from(error, UnconfirmedAction.Command, command.name);
    }
  }

  private report(running: Promise<JsonValue>): void {
    running.catch((error: unknown) => this.errors.handleError(error));
  }

  private find(name: string): CommandContribution {
    const command = this.commands().find(t => t.name === name);
    if (Object.isUndefined(command))
      throw new CommandNotFoundException(name);
    return command;
  }
}
