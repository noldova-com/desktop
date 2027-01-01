/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, Injector, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import type { SettingDefinition } from "@noldova/desktop.protocol";

import { Confirmation } from "../models/confirmation.js";
import { ModuleSwitchTokens } from "../models/module-switch-tokens.js";
import { QueuedSettingChange } from "../models/queued-setting-change.js";
import { Resources } from "../../resources.js";
import { ConfirmationService } from "./confirmation.service.js";
import { ModuleStatusService } from "./module-status.service.js";
import { SettingsService } from "./settings.service.js";

@Injectable({ providedIn: "root" })
export class ModuleSwitchService {
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly confirmations: ConfirmationService = inject(ConfirmationService);
  private readonly injector: Injector = inject(Injector);
  private readonly questions: Map<string, AbortController> = new Map<string, AbortController>();
  private readonly changes: Map<string, QueuedSettingChange[]> = new Map<string, QueuedSettingChange[]>();
  private readonly ends: Map<string, Promise<void>> = new Map<string, Promise<void>>();
  private readonly pendingValues: WritableSignal<ReadonlyMap<string, JsonValue>> = signal(new Map());

  public readonly pending: Signal<ReadonlyMap<string, JsonValue>> = this.pendingValues.asReadonly();

  public setAsync(name: string, value: JsonValue): Promise<void> {
    return this.queueAsync(name, value, new QueuedSettingChange(() => this.maySetAsync(name, value), () => this.settings.setAsync(name, value)));
  }

  public resetAsync(definition: SettingDefinition): Promise<void> {
    return this.resetValueAsync(definition.name.text, definition.defaultValue);
  }

  public resetValueAsync(name: string, value: JsonValue): Promise<void> {
    return this.queueAsync(name, value, new QueuedSettingChange(() => this.maySetAsync(name, value), () => this.settings.resetAsync(name)));
  }

  public sendQueued(): void {
    for (const [name, changes] of this.changes) {
      this.questions.get(name)?.abort();
      for (const change of changes.slice(0, -1))
        change.drop();
      if (changes.length > 1 || !this.questions.has(name))
        changes.at(-1)?.sendAsync().catch(() => undefined);
    }
  }

  private queueAsync(name: string, value: JsonValue, change: QueuedSettingChange): Promise<void> {
    const changes = this.changes.get(name) ?? [];
    this.changes.set(name, changes);
    changes.push(change);
    this.pendingValues.update(t => new Map([...t, [name, value]]));
    const run = (): Promise<void> => change.runAsync().finally(() => {
      changes.shift();
      if (changes.length === 0)
        this.pendingValues.update(t => new Map([...t].filter(([key]) => key !== name)));
    });
    const queued = (this.ends.get(name) ?? Promise.resolve()).then(run, run);
    this.ends.set(name, queued);
    return queued;
  }

  private async maySetAsync(name: string, value: JsonValue): Promise<boolean> {
    const modules = this.statuses.modules();
    const module = modules.find(t => t.switchSetting === name);
    if (value !== false || Object.isUndefined(module))
      return true;
    const reached = new Set([module.id]);
    for (const other of modules)
      if (other.dependencies.some(t => reached.has(t)))
        reached.add(other.id);
    const saver = this.injector.get(ModuleSwitchTokens.saver);
    const problems = await saver.saveToTurnOffAsync(reached, module.displayName);
    if (problems.length === 0)
      return true;
    if (Object.isNull(this.confirmations.question()))
      return await this.confirmAsync(name, module.displayName, problems);
    saver.reportSaveFailed(new Set([module.id]), t => Resources.formatPartSaveFailedStayedOn(t), problems.join(" "));
    return false;
  }

  private async confirmAsync(name: string, moduleName: string, problems: readonly string[]): Promise<boolean> {
    const ending = new AbortController();
    this.questions.set(name, ending);
    try {
      return await this.confirmations.confirmAsync(
        new Confirmation(Resources.formatTurnOffTitle(moduleName), Resources.formatTurnOffText(problems), Resources.turnOffAnyway, true), ending.signal);
    }
    finally {
      this.questions.delete(name);
    }
  }
}
