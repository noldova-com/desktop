/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type CommandRun, type LauncherEntry, LauncherReport, ShellMethods } from "@noldova/desktop.protocol";

import type { IMainProcessOptions } from "../interfaces/i-main-process-options.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import type { TrayController } from "./tray-controller.js";
import { TrayMenuTemplate } from "./tray-menu-template.js";

export class LauncherEntries {
  private readonly options: IMainProcessOptions;
  private readonly tray: TrayController;
  private readonly runtime: RuntimeCaller;
  private readonly openNew: () => void;
  private readonly run: (command: CommandRun) => void;
  private latest: LauncherReport | null = null;
  private epoch: number = 0;

  public constructor(options: IMainProcessOptions, tray: TrayController, runtime: RuntimeCaller, openNew: () => void, run: (command: CommandRun) => void) {
    this.options = options;
    this.tray = tray;
    this.runtime = runtime;
    this.openNew = openNew;
    this.run = run;
  }

  public install(): void {
    const { electron, settings, taskbar } = this.options;
    if (settings.platform === Resources.windowsPlatform)
      electron.app.setUserTasks(settings.isManyWindows ? [taskbar.toNewWindowTask()] : []);
    else if (settings.isManyWindows)
      this.setDockMenu([]);
  }

  public async refreshAsync(): Promise<void> {
    const epoch = this.epoch;
    const response = await this.runtime.callAsync(ShellMethods.launcherEntries, null);
    if (epoch !== this.epoch)
      return;
    const failure = response.failure;
    if (Object.isUndefined(failure))
      this.receive(response.payload);
    else
      this.options.log.write(Resources.formatLauncherEntriesNotRead(failure.message));
  }

  public receive(payload: unknown): void {
    try {
      const report = LauncherReport.fromJson(payload);
      if (!report.isNewerThan(this.latest))
        return;
      const hadEntries = this.hasEntries;
      this.latest = report;
      if (hadEntries || this.hasEntries)
        this.show(report.entries);
    }
    catch (error) {
      this.options.log.write(Resources.formatLauncherEntriesNotRead(String(error)));
    }
  }

  public disconnect(): void {
    this.epoch++;
    const hadEntries = this.hasEntries;
    this.latest = null;
    if (hadEntries)
      this.show([]);
  }

  private get hasEntries(): boolean {
    return !Object.isNull(this.latest) && this.latest.entries.length > 0;
  }

  private show(entries: readonly LauncherEntry[]): void {
    this.tray.setLauncherEntries(entries);
    this.setDockMenu(entries);
  }

  private setDockMenu(entries: readonly LauncherEntry[]): void {
    const { electron, settings } = this.options;
    if (settings.platform !== Resources.macPlatform)
      return;
    const newWindow = settings.isManyWindows ? [{ label: Resources.newWindowDockLabel, click: () => this.openNew() }] : [];
    const rows = entries.map(t => ({ label: TrayMenuTemplate.labelOf(t.title), click: () => this.run(t.open) }));
    electron.app.dock?.setMenu(electron.menu.buildFromTemplate([...newWindow, ...rows]));
  }
}
