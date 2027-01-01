/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, effect, inject, untracked } from "@angular/core";

import "@noldova/context.core";
import { ModuleState, type ModuleStatus, ShellEvents, ShellMethods } from "@noldova/desktop.protocol";

import { RuntimeDisconnectedException } from "../exceptions/runtime-disconnected.exception.js";
import { LiveViewService } from "./live-view.service.js";
import { ModuleStatusService } from "./module-status.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { SettingsService } from "./settings.service.js";
import { UnsavedTextsService } from "./unsaved-texts.service.js";
import { WindowPartHostService } from "./window-part-host.service.js";

@Injectable({ providedIn: "root" })
export class ModuleHoldService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly liveViews: LiveViewService = inject(LiveViewService);
  private readonly parts: WindowPartHostService = inject(WindowPartHostService);
  private readonly unsaved: UnsavedTextsService = inject(UnsavedTextsService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly here: Map<string, ReadonlySet<string>> = new Map();
  private readonly named: Set<string> = new Set();
  private readonly turningOff: Map<string, ReadonlySet<string>> = new Map();
  private readonly ending: Set<readonly string[]> = new Set();
  private elsewhere: readonly string[] | null = null;

  public constructor() {
    effect(() => {
      this.statuses.modules();
      this.settings.values();
      this.parts.leaving();
      untracked(() => this.apply());
    });
    effect(() => {
      this.parts.generation();
      untracked(() => this.settle());
    });
  }

  public listen(): () => void {
    const stopHolds = this.bridge.onHeldModules(t => this.receive(t));
    const stopSettings = this.settings.onChanged(() => this.apply());
    const stopReports = this.bridge.onNamedEvent(ShellEvents.modulesChanged.text, () => this.settle());
    const stopTexts = this.unsaved.onRegistered(t => this.noteText(t));
    this.bridge.readHeldModulesAsync().then(t => this.receive(this.elsewhere ?? t), (error: unknown) => this.errors.handleError(error));
    return () => {
      stopHolds();
      stopSettings();
      stopReports();
      stopTexts();
    };
  }

  public hold(moduleId: string, moduleIds: ReadonlySet<string>): void {
    this.here.set(moduleId, moduleIds);
    this.apply();
  }

  public release(moduleId: string): void {
    if (!this.here.delete(moduleId))
      return;
    this.apply();
    this.bridge.releaseModulesAsync(moduleId).catch((error: unknown) => this.errors.handleError(error));
  }

  public name(moduleId: string): void {
    this.named.add(moduleId);
  }

  public unname(moduleId: string): void {
    this.named.delete(moduleId);
  }

  private noteText(moduleId: string): void {
    if (this.statuses.isHeld(moduleId) && !this.named.has(moduleId))
      this.bridge.noteHeldText(moduleId);
  }

  private receive(moduleIds: readonly string[]): void {
    const ended = (this.elsewhere ?? []).filter(t => !moduleIds.includes(t));
    this.elsewhere = moduleIds;
    if (ended.length > 0)
      void this.endAsync(ended);
    this.apply();
  }

  private async endAsync(moduleIds: readonly string[]): Promise<void> {
    this.ending.add(moduleIds);
    try {
      await this.bridge.requestAsync(ShellMethods.modules.text, null);
    }
    catch (error) {
      if (!RuntimeDisconnectedException.isIn(error))
        this.errors.handleError(error);
    }
    this.ending.delete(moduleIds);
    this.apply();
  }

  private settle(): void {
    for (const module of this.statuses.modules())
      if (!this.isSwitchedOff(module))
        this.turningOff.delete(module.id);
    this.apply();
  }

  private apply(): void {
    for (const module of this.statuses.modules())
      if (module.state !== ModuleState.Active)
        this.turningOff.delete(module.id);
      else if (this.isSwitchedOff(module))
        this.turningOff.set(module.id, this.statuses.reach(module.id));
    const held = new Set([...this.elsewhere ?? [], ...[...this.ending, ...this.here.values(), ...this.turningOff.values()].flatMap(t => [...t]), ...this.parts.leaving()]);
    this.statuses.hold(held);
    this.liveViews.holdModules(held);
    this.parts.holdModules(held);
  }

  private isSwitchedOff(module: ModuleStatus): boolean {
    return !Object.isNull(module.switchSetting) && this.settings.read(module.switchSetting) === false;
  }
}
