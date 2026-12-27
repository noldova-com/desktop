/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type CommandRun, type LauncherEntry, LauncherReport, ShellMethods } from "@noldova/desktop.protocol";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import type { IMainProcessOptions } from "../interfaces/i-main-process-options.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import type { TrayController } from "./tray-controller.js";
import { TrayMenuTemplate } from "./tray-menu-template.js";

export class LauncherEntries {
  private readonly options: IMainProcessOptions;
  private readonly tray: TrayController;
  private readonly runtime: RuntimeCaller;
  private readonly store: IDeviceFileStore;
  private readonly openNew: () => void;
  private readonly run: (command: CommandRun) => void;
  private latest: LauncherReport | null = null;
  private kept: LauncherReport = new LauncherReport([]);
  private epoch: number = 0;

  public constructor(options: IMainProcessOptions, tray: TrayController, runtime: RuntimeCaller, store: IDeviceFileStore, openNew: () => void, run: (command: CommandRun) => void) {
    this.options = options;
    this.tray = tray;
    this.runtime = runtime;
    this.store = store;
    this.openNew = openNew;
    this.run = run;
  }

  public static isNamedIn(argv: readonly string[]): boolean {
    return argv.some(t => t.startsWith(Resources.launcherEntryArgument));
  }

  public async startAsync(): Promise<void> {
    if (this.options.settings.isManyWindows)
      this.setDockMenu([]);
    if (!this.hasJumpList)
      return;
    this.kept = await this.readKeptAsync();
    this.setJumpList();
  }

  public findCommand(argv: readonly string[]): CommandRun | null {
    const name = argv.find(t => t.startsWith(Resources.launcherEntryArgument))?.slice(Resources.launcherEntryArgument.length);
    return this.kept.entries.find(t => t.name.text === name)?.open ?? null;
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
      this.keep(report.entries);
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

  private get hasJumpList(): boolean {
    return this.options.settings.platform === Resources.windowsPlatform && !this.options.settings.isElevated;
  }

  private get hasEntries(): boolean {
    return !Object.isNull(this.latest) && this.latest.entries.length > 0;
  }

  private show(entries: readonly LauncherEntry[]): void {
    this.tray.setLauncherEntries(entries);
    this.setDockMenu(entries);
  }

  private keep(entries: readonly LauncherEntry[]): void {
    const report = new LauncherReport(entries);
    if (!this.hasJumpList || JSON.stringify(report.toJson()) === JSON.stringify(this.kept.toJson()))
      return;
    this.kept = report;
    this.setJumpList();
    this.store.writeAsync(report.toJson()).catch((error: unknown) => this.options.log.write(Resources.formatLauncherEntriesNotKept(String(error))));
  }

  private async readKeptAsync(): Promise<LauncherReport> {
    try {
      const saved = await this.store.readAsync();
      return Object.isNull(saved) ? this.kept : LauncherReport.fromJson(saved);
    }
    catch (error) {
      this.options.log.write(Resources.formatKeptLauncherEntriesNotRead(String(error)));
      return this.kept;
    }
  }

  private setJumpList(): void {
    const { electron, settings, taskbar } = this.options;
    electron.app.setUserTasks([...settings.isManyWindows ? [taskbar.toNewWindowTask()] : [], ...this.kept.entries.map(t => taskbar.toEntryTask(t))]);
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
