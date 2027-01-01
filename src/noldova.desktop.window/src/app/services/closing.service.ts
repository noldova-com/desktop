/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ApplicationRef, DOCUMENT, ErrorHandler, Injectable, inject } from "@angular/core";

import "@noldova/context.core";
import { NotificationPost, NotificationSeverity, type QualifiedName, ShellMethods, ShellNotifications } from "@noldova/desktop.protocol";

import { PartSaveOccasion } from "../enums/part-save-occasion.js";
import { PartSaveOutcome } from "../enums/part-save-outcome.js";
import { WindowPartSaveFailedForUpdateException } from "../exceptions/window-part-save-failed-for-update.exception.js";
import { WindowPartSaveFailedLateException } from "../exceptions/window-part-save-failed-late.exception.js";
import { WindowPartSaveFailedException } from "../exceptions/window-part-save-failed.exception.js";
import type { IModuleSaver } from "../interfaces/i-module-saver.js";
import { ProductName } from "../models/product-name.js";
import { SaveFailure } from "../models/save-failure.js";
import { TurnOffProblem } from "../models/turn-off-problem.js";
import { WindowSaveFailures } from "../models/window-save-failures.js";
import { Resources } from "../../resources.js";
import { InputHoldService } from "./input-hold.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { LayoutService } from "./layout.service.js";
import { ModuleStatusService } from "./module-status.service.js";
import { ModuleSwitchService } from "./module-switch.service.js";
import { RunningCommandsService } from "./running-commands.service.js";
import { ShortcutRecordingService } from "./shortcut-recording.service.js";
import { UnsavedTextsService } from "./unsaved-texts.service.js";
import { WindowPartHostService } from "./window-part-host.service.js";

@Injectable({ providedIn: "root" })
export class ClosingService implements IModuleSaver {
  private readonly parts: WindowPartHostService = inject(WindowPartHostService);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly input: InputHoldService = inject(InputHoldService);
  private readonly recording: ShortcutRecordingService = inject(ShortcutRecordingService);
  private readonly switches: ModuleSwitchService = inject(ModuleSwitchService);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly unsaved: UnsavedTextsService = inject(UnsavedTextsService);
  private readonly running: RunningCommandsService = inject(RunningCommandsService);
  private readonly application: ApplicationRef = inject(ApplicationRef);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly document: Document = inject(DOCUMENT);

  public async saveAsync(): Promise<readonly SaveFailure[]> {
    const failed: Map<string, string> = new Map();
    await this.saveAllAsync(PartSaveOccasion.Close, (moduleId, text) => failed.set(moduleId, text));
    return [...failed].map(([moduleId, text]) => new SaveFailure(Resources.formatPartSaveFailed(this.statuses.nameOf(moduleId)), text, this.unsaved.keepsAll(moduleId)));
  }

  public async saveModulesAsync(moduleIds: ReadonlySet<string>, formatFailed: (moduleName: string) => string): Promise<boolean> {
    const saves = [...this.parts.listSaves()].filter(([moduleId]) => moduleIds.has(moduleId));
    const outcomes = await Promise.all(saves.map(([moduleId, t]) => this.savePartAsync(moduleId, t, PartSaveOccasion.Close,
      (id, text) => this.post(ShellNotifications.saveFailed, id, formatFailed(this.statuses.nameOf(id)), text, NotificationSeverity.Error))));
    return outcomes.every(t => t !== PartSaveOutcome.Failed);
  }

  public takeTurnAsync(): Promise<boolean> {
    return this.bridge.takeSwitchTurnAsync();
  }

  public startTurnOffAsync(moduleIds: ReadonlySet<string>): Promise<boolean> {
    return this.input.startTurnOffAsync(moduleIds);
  }

  public async saveToTurnOffAsync(moduleId: string, moduleIds: ReadonlySet<string>): Promise<readonly TurnOffProblem[]> {
    const [here, others] = await Promise.all([this.saveHereToTurnOffAsync(moduleIds), this.bridge.saveModulesElsewhereAsync()]);
    const problems: Map<string, readonly [SaveFailure, readonly WindowSaveFailures[]]> = new Map();
    for (const window of [new WindowSaveFailures(this.document.title, here), ...others])
      for (const failure of window.failures) {
        const kind = JSON.stringify([failure.title, failure.isSaving]);
        const [first, windows] = problems.get(kind) ?? [failure, []];
        problems.set(kind, [first, [...windows, window]]);
      }
    return [...problems.values()].map(([first, windows]) => {
      const titles = others.length === 0 ? [] : windows.map(t => Resources.formatWindowName(ProductName.current, t.title));
      const isUnanswered = first.title.length === 0;
      const text = isUnanswered ? Resources.formatTurnOffUnanswered(this.statuses.nameOf(moduleId), titles)
        : first.isSaving ? Resources.formatTurnOffSaving(first.title, titles) : Resources.formatTurnOffProblem(first.title, titles, first.text);
      return new TurnOffProblem(text, !isUnanswered && !first.isSaving);
    });
  }

  public commitSwitchAsync(): Promise<boolean> {
    return this.bridge.commitSwitchAsync();
  }

  public async endTurnAsync(isWritten: boolean): Promise<void> {
    await this.bridge.endSwitchTurnAsync(isWritten);
  }

  public async saveHereToTurnOffAsync(moduleIds: ReadonlySet<string>): Promise<readonly SaveFailure[]> {
    const reasons: Map<string, string> = new Map();
    const saves = this.parts.listSaves();
    const ending = new AbortController();
    const outcomes = await Promise.all([...moduleIds].map(async (moduleId): Promise<readonly [string, PartSaveOutcome]> => {
      const steps = this.running.has(moduleId) ? [() => this.saveAfterCommandsAsync(moduleId, ending.signal)] : saves.get(moduleId) ?? [];
      return [moduleId, await this.savePartAsync(moduleId, steps, PartSaveOccasion.TurnOff, (id, text) => reasons.set(id, text))];
    }));
    ending.abort();
    this.application.tick();
    this.input.watchText();
    return outcomes.map(([moduleId, outcome]) => [moduleId, outcome === PartSaveOutcome.Saved && this.unsaved.holds(moduleId) ? PartSaveOutcome.Failed : outcome] as const)
      .filter(([, outcome]) => outcome !== PartSaveOutcome.Saved)
      .map(([moduleId, outcome]) => new SaveFailure(this.statuses.nameOf(moduleId), reasons.get(moduleId) ?? String.empty, false, outcome === PartSaveOutcome.Unfinished));
  }

  public reportSaveFailed(moduleIds: ReadonlySet<string>, formatFailed: (moduleName: string) => string, text: string): void {
    for (const moduleId of moduleIds)
      this.post(ShellNotifications.saveFailed, moduleId, formatFailed(this.statuses.nameOf(moduleId)), text, NotificationSeverity.Error);
  }

  public async saveForUpdateAsync(): Promise<readonly string[]> {
    const outcomes = await this.saveAllAsync(PartSaveOccasion.Update, () => undefined);
    return outcomes.flatMap(([moduleId, outcome]) => {
      const name = this.statuses.nameOf(moduleId);
      return outcome === PartSaveOutcome.Saved ? []
        : [outcome === PartSaveOutcome.Failed ? Resources.formatPartSaveFailed(name) : Resources.formatPartSaveUnfinished(name)];
    });
  }

  private async saveAfterCommandsAsync(moduleId: string, ended: AbortSignal): Promise<void> {
    await this.running.settleAsync(moduleId);
    if (ended.aborted)
      return;
    await Promise.all((this.parts.listSaves().get(moduleId) ?? []).map(t => ClosingService.runAsync(t)));
  }

  private async saveAllAsync(occasion: PartSaveOccasion, onFailed: (moduleId: string, text: string) => void): Promise<readonly (readonly [string, PartSaveOutcome])[]> {
    const stopKeeping = this.unsaved.startKeeping();
    const [outcomes] = await Promise.all([
      Promise.all([...this.parts.listSaves()].map(async ([moduleId, saves]): Promise<readonly [string, PartSaveOutcome]> => [moduleId, await this.savePartAsync(moduleId, saves, occasion, onFailed)])),
      this.recording.saveAsync(),
      this.saveLayoutAsync(occasion === PartSaveOccasion.Update)
    ]).finally(stopKeeping);
    await this.unsaved.settleAsync();
    this.switches.takeQuestionsBack();
    if (outcomes.every(([, outcome]) => outcome !== PartSaveOutcome.Failed))
      this.switches.sendQueued();
    return outcomes;
  }

  private async saveLayoutAsync(isUpdate: boolean): Promise<void> {
    try {
      await (isUpdate ? this.layout.saveAsync() : this.layout.saveToCloseAsync());
    }
    catch (error) {
      this.errors.handleError(error);
    }
  }

  private async savePartAsync(
    moduleId: string, saves: readonly (() => Promise<void>)[], occasion: PartSaveOccasion, onFailed: (moduleId: string, text: string) => void): Promise<PartSaveOutcome> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unfinished = new Promise<boolean>(resolve => {
      timer = setTimeout(() => resolve(false), Resources.partSaveTimeout);
    });
    const saving = Promise.all(saves.map(t => ClosingService.runAsync(t)));
    try {
      if (await Promise.race([saving.then(() => true), unfinished]))
        return PartSaveOutcome.Saved;
      saving.catch((error: unknown) => this.errors.handleError(new WindowPartSaveFailedLateException(moduleId, ProductName.current, error)));
      this.bridge.logError(moduleId, Resources.formatWindowPartSaveUnfinished(occasion, ProductName.current));
      if (occasion === PartSaveOccasion.Close)
        this.post(ShellNotifications.saveUnfinished, moduleId, Resources.formatPartSaveUnfinished(this.statuses.nameOf(moduleId)), Resources.formatPartSaveUnfinishedText(ProductName.current), NotificationSeverity.Warning);
      return PartSaveOutcome.Unfinished;
    }
    catch (error) {
      this.errors.handleError(occasion === PartSaveOccasion.Update ? new WindowPartSaveFailedForUpdateException(moduleId, ProductName.current, error) : new WindowPartSaveFailedException(moduleId, ProductName.current, error));
      onFailed(moduleId, error instanceof Error ? error.message : String(error));
      return PartSaveOutcome.Failed;
    }
    finally {
      clearTimeout(timer);
    }
  }

  private post(kind: QualifiedName, moduleId: string, title: string, text: string, severity: NotificationSeverity): void {
    this.bridge.requestAsync(ShellMethods.postNotification.text, new NotificationPost(kind, moduleId, title, text, severity, null, [], null).toJson())
      .catch((error: unknown) => this.errors.handleError(error));
  }

  private static async runAsync(save: () => Promise<void>): Promise<void> {
    await save();
  }
}
