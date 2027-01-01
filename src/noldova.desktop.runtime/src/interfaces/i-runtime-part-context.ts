/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LauncherEntry, NotificationPost, WaitingItem, WorkKind } from "@noldova/desktop.protocol";

import type { AttachedPseudoTerminal } from "../models/attached-pseudo-terminal.js";
import type { ClientClosure } from "../models/client-closure.js";
import type { EventChannel } from "../models/event-channel.js";
import type { LastingPseudoTerminalHost } from "../models/lasting-pseudo-terminal-host.js";
import type { LastingPseudoTerminals } from "../models/lasting-pseudo-terminals.js";
import type { LastingPseudoTerminalRecord } from "../models/lasting-pseudo-terminal-record.js";
import type { NotificationHandle } from "../models/notification-handle.js";
import type { OwnedProcess } from "../models/owned-process.js";
import type { ProcessRequest } from "../models/process-request.js";
import type { PseudoTerminal } from "../models/pseudo-terminal.js";
import type { PseudoTerminalRequest } from "../models/pseudo-terminal-request.js";
import type { RuntimeCommand } from "../models/runtime-command.js";
import type { WaitingHandle } from "../models/waiting-handle.js";
import type { WorkItem } from "../models/work-item.js";
import type { IAppShortcuts } from "./i-app-shortcuts.js";
import type { IAppUpdates } from "./i-app-updates.js";
import type { IAppWindows } from "./i-app-windows.js";
import type { IMethodHandler } from "./i-method-handler.js";
import type { IModuleDailyBackup } from "./i-module-daily-backup.js";
import type { IModuleDatabase } from "./i-module-database.js";
import type { IModuleLog } from "./i-module-log.js";
import type { IModuleSecrets } from "./i-module-secrets.js";
import type { IModuleSettings } from "./i-module-settings.js";
import type { IModuleTrash } from "./i-module-trash.js";
import type { IPermissionsContext } from "./i-permissions-context.js";
import type { IRuntimeFiles } from "./i-runtime-files.js";
import type { IRuntimeMicrophone } from "./i-runtime-microphone.js";
import type { IRuntimeWebViews } from "./i-runtime-web-views.js";
import type { IToolsContext } from "./i-tools-context.js";

export interface IRuntimePartContext {
  readonly moduleId: string;
  readonly moduleFolder: string;
  readonly database: IModuleDatabase;

  readonly dailyBackup: IModuleDailyBackup;

  readonly settings: IModuleSettings;

  readonly log: IModuleLog;

  readonly tools: IToolsContext;

  readonly permissions: IPermissionsContext;

  readonly webViews: IRuntimeWebViews;

  readonly files: IRuntimeFiles;

  readonly secrets: IModuleSecrets;

  readonly trash: IModuleTrash;

  readonly appWindows: IAppWindows;

  readonly shortcuts: IAppShortcuts;

  readonly updates: IAppUpdates;

  readonly microphone: IRuntimeMicrophone;

  getWorkFolderAsync(): Promise<string>;

  beginWork(description: string, kind?: WorkKind | null): WorkItem;

  reportWaiting(item: WaitingItem): WaitingHandle;

  keepAwake(reason: string): WorkItem;

  setLauncherEntries(entries: readonly LauncherEntry[]): void;

  readEnvironmentAsync(): Promise<Readonly<Record<string, string>>>;

  startProcessAsync(request: ProcessRequest): Promise<OwnedProcess>;

  startPseudoTerminalAsync(request: PseudoTerminalRequest): Promise<PseudoTerminal>;

  listLastingPseudoTerminalsAsync(): Promise<LastingPseudoTerminalRecord[]>;

  readLastingPseudoTerminalsAsync(): Promise<LastingPseudoTerminals>;

  readLastingPseudoTerminalHostAsync(): Promise<LastingPseudoTerminalHost | null>;

  attachPseudoTerminalAsync(key: string, hostId?: string | null): Promise<AttachedPseudoTerminal>;

  forgetPseudoTerminalAsync(key: string, hostId?: string | null): Promise<void>;

  registerMethod(name: string, handler: IMethodHandler): void;

  declareEvent(name: string): EventChannel;

  registerCommand(command: RuntimeCommand): void;

  onClientClosed(listener: (closure: ClientClosure) => void | Promise<void>): void;

  onWindowKeys(listener: (keys: ReadonlySet<string>) => void | Promise<void>): void;

  postNotification(post: NotificationPost): NotificationHandle;

  publishService(name: string, service: object): void;

  getService<T extends object>(name: string, type: abstract new (...args: never[]) => T): T;

  findService<T extends object>(name: string, guard: (service: object) => service is T): T | null;

  onDependencyChanged(listener: (moduleId: string, isActive: boolean) => void): () => void;
}
