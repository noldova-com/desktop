/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, Injector, type Signal, type WritableSignal, effect, inject, signal } from "@angular/core";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { ModuleState, type ModuleStatus, type SettingDefinition } from "@noldova/desktop.protocol";

import { ActionNotConfirmedException } from "../exceptions/action-not-confirmed.exception.js";
import { Confirmation } from "../models/confirmation.js";
import { ModuleSwitchTokens } from "../models/module-switch-tokens.js";
import { QueuedSettingChange } from "../models/queued-setting-change.js";
import type { TurnOffProblem } from "../models/turn-off-problem.js";
import { Resources } from "../../resources.js";
import { ConfirmationService } from "./confirmation.service.js";
import { InputHoldService } from "./input-hold.service.js";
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
  private isCommitted: boolean = false;
  private readonly pendingValues: WritableSignal<ReadonlyMap<string, JsonValue>> = signal(new Map());

  public readonly pending: Signal<ReadonlyMap<string, JsonValue>> = this.pendingValues.asReadonly();

  public setAsync(name: string, value: JsonValue, base?: JsonValue): Promise<void> {
    return this.queueAsync(name, value, new QueuedSettingChange(() => this.maySetAsync(name, value), () => this.settings.setAsync(name, value, null, base), !Object.isUndefined(base)));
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
      if (changes.at(-1)?.isEdit) {
        for (const change of changes)
          change.sendAsync().catch(() => undefined);
        continue;
      }
      for (const change of changes.slice(0, -1))
        change.drop();
      const last = changes.at(-1);
      if (!Object.isUndefined(last) && (last.isSent || Object.isNull(this.findTurningOff(name, this.pending().get(name)))))
        last.sendAsync().catch(() => undefined);
    }
  }

  private queueAsync(name: string, value: JsonValue, change: QueuedSettingChange): Promise<void> {
    const changes = this.changes.get(name) ?? [];
    this.changes.set(name, changes);
    changes.push(change);
    this.pendingValues.update(t => new Map([...t, [name, value]]));
    const run = (): Promise<void> => this.runAsync(name, value, change).finally(() => {
      changes.shift();
      if (changes.length === 0)
        this.pendingValues.update(t => new Map([...t].filter(([key]) => key !== name)));
    });
    const queued = (this.ends.get(name) ?? Promise.resolve()).then(run, run);
    this.ends.set(name, queued);
    return queued;
  }

  private async runAsync(name: string, value: JsonValue, change: QueuedSettingChange): Promise<void> {
    if (!this.statuses.modules().some(t => t.switchSetting === name)) {
      await change.runAsync();
      return;
    }
    const saver = this.injector.get(ModuleSwitchTokens.saver);
    if (!await saver.takeTurnAsync())
      return;
    this.isCommitted = false;
    let isOff = false;
    try {
      await change.runAsync();
      isOff = this.isCommitted;
      if (value === true)
        await this.waitUntilOnAsync(name);
    }
    catch (error) {
      isOff = this.isCommitted && error instanceof ActionNotConfirmedException;
      throw error;
    }
    finally {
      await saver.endTurnAsync(isOff);
    }
  }

  private async waitUntilOnAsync(name: string): Promise<void> {
    let stop: () => void = () => undefined;
    await new Promise<void>(resolve => {
      const limit = setTimeout(resolve, Resources.turnOnLimit);
      const waiting = effect(() => {
        if (!this.statuses.modules().some(t => t.switchSetting === name && t.state === ModuleState.Off))
          resolve();
      }, { injector: this.injector });
      stop = () => {
        clearTimeout(limit);
        waiting.destroy();
      };
    });
    stop();
  }

  private async maySetAsync(name: string, value: JsonValue): Promise<boolean> {
    const module = this.findTurningOff(name, value);
    if (Object.isNull(module))
      return true;
    const saver = this.injector.get(ModuleSwitchTokens.saver);
    const moduleIds = this.statuses.reach(module.id);
    if (!await saver.startTurnOffAsync(moduleIds))
      return false;
    const problems = await saver.saveToTurnOffAsync(module.id, moduleIds);
    if (problems.length > 0 && !await this.acceptsAsync(name, module, problems))
      return false;
    this.isCommitted = await saver.commitTurnOffAsync();
    if (!this.isCommitted)
      this.reportStayedOn(module, Resources.formatTurnOffSaving(module.displayName, []));
    return this.isCommitted;
  }

  private async acceptsAsync(name: string, module: ModuleStatus, problems: readonly TurnOffProblem[]): Promise<boolean> {
    const texts = problems.map(t => t.text);
    if (Object.isNull(this.confirmations.question()))
      return await this.confirmAsync(name, module.displayName, Resources.formatTurnOffText(texts, problems.some(t => t.hasFailed)));
    this.reportStayedOn(module, texts.join(" "));
    return false;
  }

  private reportStayedOn(module: ModuleStatus, text: string): void {
    this.injector.get(ModuleSwitchTokens.saver).reportSaveFailed(new Set([module.id]), t => Resources.formatPartSaveFailedStayedOn(t), text);
  }

  private findTurningOff(name: string, value: JsonValue | undefined): ModuleStatus | null {
    return value === false ? this.statuses.modules().find(t => t.switchSetting === name) ?? null : null;
  }

  private async confirmAsync(name: string, moduleName: string, text: string): Promise<boolean> {
    const ending = new AbortController();
    this.questions.set(name, ending);
    const input = this.injector.get(InputHoldService);
    input.setAsking(this, true);
    try {
      return await this.confirmations.confirmAsync(
        new Confirmation(Resources.formatTurnOffTitle(moduleName), text, Resources.turnOffAnyway, true), ending.signal);
    }
    finally {
      this.questions.delete(name);
      input.setAsking(this, false);
    }
  }
}
