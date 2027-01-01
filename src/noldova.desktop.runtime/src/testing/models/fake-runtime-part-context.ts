/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { inspect } from "node:util";

import { Fake } from "@noldova/desktop.protocol/testing";

import type { IRuntimePartContext } from "../../interfaces/i-runtime-part-context.js";
import type { ClientClosure } from "../../models/client-closure.js";
import { Resources } from "../../resources.js";
import { FakeAppShortcuts } from "./fake-app-shortcuts.js";
import { FakeAppUpdates } from "./fake-app-updates.js";
import { FakeAppWindows } from "./fake-app-windows.js";
import { FakeModuleDailyBackup } from "./fake-module-daily-backup.js";
import { FakeModuleDatabase } from "./fake-module-database.js";
import { FakeModuleLog } from "./fake-module-log.js";
import { FakeModuleSecrets } from "./fake-module-secrets.js";
import { FakeModuleSettings } from "./fake-module-settings.js";
import { FakeModuleTrash } from "./fake-module-trash.js";
import { FakePermissionsContext } from "./fake-permissions-context.js";
import { FakeRuntimeFiles } from "./fake-runtime-files.js";
import { FakeRuntimeMicrophone } from "./fake-runtime-microphone.js";
import { FakeRuntimeWebViews } from "./fake-runtime-web-views.js";
import { FakeToolsContext } from "./fake-tools-context.js";

export class FakeRuntimePartContext extends Fake<IRuntimePartContext> implements IRuntimePartContext {
  private readonly clientClosed: Set<(closure: ClientClosure) => void | Promise<void>> = new Set<(closure: ClientClosure) => void | Promise<void>>();
  private readonly dependencyChanged: Set<(moduleId: string, isActive: boolean) => void> = new Set<(moduleId: string, isActive: boolean) => void>();
  private readonly windowKeys: Set<(keys: ReadonlySet<string>) => void | Promise<void>> = new Set<(keys: ReadonlySet<string>) => void | Promise<void>>();
  private liveKeys: ReadonlySet<string> | null = null;

  public readonly database: FakeModuleDatabase = new FakeModuleDatabase();
  public readonly dailyBackup: FakeModuleDailyBackup = new FakeModuleDailyBackup();
  public readonly settings: FakeModuleSettings = new FakeModuleSettings();
  public readonly log: FakeModuleLog = new FakeModuleLog();
  public readonly tools: FakeToolsContext = new FakeToolsContext(this.log);
  public readonly permissions: FakePermissionsContext = new FakePermissionsContext(this.log);
  public readonly webViews: FakeRuntimeWebViews = new FakeRuntimeWebViews();
  public readonly files: FakeRuntimeFiles = new FakeRuntimeFiles();
  public readonly secrets: FakeModuleSecrets = new FakeModuleSecrets();
  public readonly microphone: FakeRuntimeMicrophone = new FakeRuntimeMicrophone();
  public readonly trash: FakeModuleTrash = new FakeModuleTrash();
  public readonly appWindows: FakeAppWindows = new FakeAppWindows();
  public readonly shortcuts: FakeAppShortcuts = new FakeAppShortcuts();
  public readonly updates: FakeAppUpdates = new FakeAppUpdates();
  public readonly getWorkFolderAsync: IRuntimePartContext["getWorkFolderAsync"] = (...args) => this.respondAsync("getWorkFolderAsync", args, this.answers.getWorkFolderAsync);
  public readonly beginWork: IRuntimePartContext["beginWork"] = (...args) => this.ask("beginWork", args, this.answers.beginWork);
  public readonly reportWaiting: IRuntimePartContext["reportWaiting"] = (...args) => this.ask("reportWaiting", args, this.answers.reportWaiting);
  public readonly keepAwake: IRuntimePartContext["keepAwake"] = (...args) => this.ask("keepAwake", args, this.answers.keepAwake);
  public readonly setLauncherEntries: IRuntimePartContext["setLauncherEntries"] = (...args) => this.tell("setLauncherEntries", args, this.answers.setLauncherEntries);
  public readonly readEnvironmentAsync: IRuntimePartContext["readEnvironmentAsync"] = (...args) => this.respondAsync("readEnvironmentAsync", args, this.answers.readEnvironmentAsync);
  public readonly startProcessAsync: IRuntimePartContext["startProcessAsync"] = (...args) => this.respondAsync("startProcessAsync", args, this.answers.startProcessAsync);
  public readonly startPseudoTerminalAsync: IRuntimePartContext["startPseudoTerminalAsync"] = (...args) => this.respondAsync("startPseudoTerminalAsync", args, this.answers.startPseudoTerminalAsync);
  public readonly listLastingPseudoTerminalsAsync: IRuntimePartContext["listLastingPseudoTerminalsAsync"] = (...args) => this.respondAsync("listLastingPseudoTerminalsAsync", args, this.answers.listLastingPseudoTerminalsAsync);
  public readonly readLastingPseudoTerminalsAsync: IRuntimePartContext["readLastingPseudoTerminalsAsync"] = (...args) => this.respondAsync("readLastingPseudoTerminalsAsync", args, this.answers.readLastingPseudoTerminalsAsync);
  public readonly readLastingPseudoTerminalHostAsync: IRuntimePartContext["readLastingPseudoTerminalHostAsync"] = (...args) => this.respondAsync("readLastingPseudoTerminalHostAsync", args, this.answers.readLastingPseudoTerminalHostAsync);
  public readonly attachPseudoTerminalAsync: IRuntimePartContext["attachPseudoTerminalAsync"] = (...args) => this.respondAsync("attachPseudoTerminalAsync", args, this.answers.attachPseudoTerminalAsync);
  public readonly forgetPseudoTerminalAsync: IRuntimePartContext["forgetPseudoTerminalAsync"] = (...args) => this.respondAsync("forgetPseudoTerminalAsync", args, this.answers.forgetPseudoTerminalAsync);
  public readonly registerMethod: IRuntimePartContext["registerMethod"] = (...args) => this.tell("registerMethod", args, this.answers.registerMethod);
  public readonly declareEvent: IRuntimePartContext["declareEvent"] = (...args) => this.ask("declareEvent", args, this.answers.declareEvent);
  public readonly registerCommand: IRuntimePartContext["registerCommand"] = (...args) => this.tell("registerCommand", args, this.answers.registerCommand);
  public readonly onClientClosed: IRuntimePartContext["onClientClosed"] = listener => {
    this.listen("onClientClosed", [listener], this.clientClosed, listener);
  };
  public readonly onWindowKeys: IRuntimePartContext["onWindowKeys"] = listener => {
    this.listen("onWindowKeys", [listener], this.windowKeys, listener);
    const keys = this.liveKeys;
    if (!Object.isNull(keys))
      void this.raiseLiveAsync(new Set([listener]), t => t(keys));
  };
  public readonly postNotification: IRuntimePartContext["postNotification"] = (...args) => this.ask("postNotification", args, this.answers.postNotification);
  public readonly publishService: IRuntimePartContext["publishService"] = (...args) => this.tell("publishService", args, this.answers.publishService);
  public readonly onDependencyChanged: IRuntimePartContext["onDependencyChanged"] = listener => this.listen("onDependencyChanged", [listener], this.dependencyChanged, listener);

  public get moduleId(): string {
    return this.propertyOf("moduleId", this.answers.moduleId);
  }

  public get moduleFolder(): string {
    return this.propertyOf("moduleFolder", this.answers.moduleFolder);
  }

  public getService<T extends object>(name: string, type: abstract new (...args: never[]) => T): T {
    return this.answerOf("getService", [name, type], this.answers.getService)<T>(name, type);
  }

  public findService<T extends object>(name: string, guard: (service: object) => service is T): T | null {
    return this.answerOf("findService", [name, guard], this.answers.findService)<T>(name, guard);
  }

  public raiseClientClosedAsync(closure: ClientClosure): Promise<void> {
    return this.raiseLiveAsync(this.clientClosed, t => t(closure));
  }

  public raiseWindowKeysAsync(keys: Iterable<string>): Promise<void> {
    const live = new Set(keys);
    this.liveKeys = live;
    return this.raiseLiveAsync(this.windowKeys, t => t(live));
  }

  public raiseDependencyChanged(moduleId: string, isActive: boolean): void {
    this.raiseLive(this.dependencyChanged, t => t(moduleId, isActive), t => this.log.write(Resources.formatDependencyListenerFailed(moduleId, inspect(t))));
  }

  protected override parts(): readonly Pick<Fake<object>, "beStrict">[] {
    return [this.database, this.dailyBackup, this.settings, this.log, this.tools, this.permissions, this.webViews, this.files, this.secrets, this.microphone, this.trash,
      this.appWindows, this.shortcuts, this.updates];
  }
}
