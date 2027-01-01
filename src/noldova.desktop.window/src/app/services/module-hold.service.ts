/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, effect, inject, untracked } from "@angular/core";

import "@noldova/context.core";
import { ModuleState } from "@noldova/desktop.protocol";

import { LiveViewService } from "./live-view.service.js";
import { ModuleStatusService } from "./module-status.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { SettingsService } from "./settings.service.js";
import { WindowPartHostService } from "./window-part-host.service.js";

@Injectable({ providedIn: "root" })
export class ModuleHoldService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly liveViews: LiveViewService = inject(LiveViewService);
  private readonly parts: WindowPartHostService = inject(WindowPartHostService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly here: Map<string, ReadonlySet<string>> = new Map();
  private elsewhere: readonly string[] | null = null;

  public constructor() {
    effect(() => {
      this.statuses.modules();
      this.settings.values();
      untracked(() => this.apply());
    });
  }

  public listen(): () => void {
    const receive = (moduleIds: readonly string[]): void => {
      this.elsewhere = moduleIds;
      this.apply();
    };
    const stop = this.bridge.onHeldModules(receive);
    this.bridge.readHeldModulesAsync().then(t => receive(this.elsewhere ?? t), (error: unknown) => this.errors.handleError(error));
    return stop;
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

  private apply(): void {
    const held = new Set([...this.elsewhere ?? [], ...[...this.here.values()].flatMap(t => [...t]), ...this.listTurningOff()]);
    this.liveViews.holdModules(held);
    this.parts.holdModules(held);
  }

  private listTurningOff(): readonly string[] {
    const modules = this.statuses.modules().filter(t => t.state === ModuleState.Active);
    return modules.filter(t => !Object.isNull(t.switchSetting) && this.settings.read(t.switchSetting) === false).flatMap(t => [...this.statuses.reach(t.id)]);
  }
}
