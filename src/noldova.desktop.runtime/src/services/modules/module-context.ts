/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { type LauncherEntry, type NotificationPost, QualifiedName, type WaitingItem, WorkKind } from "@noldova/desktop.protocol";

import { EventWithdrawnException } from "../../exceptions/event-withdrawn.exception.js";
import { ModuleDatabaseException } from "../../exceptions/module-database.exception.js";
import { ModuleDeactivatedException } from "../../exceptions/module-deactivated.exception.js";
import { NotContributedException } from "../../exceptions/not-contributed.exception.js";
import { PseudoTerminalsUndeclaredException } from "../../exceptions/pseudo-terminals-undeclared.exception.js";
import { ServiceMissingException } from "../../exceptions/service-missing.exception.js";
import { ServiceNotAllowedException } from "../../exceptions/service-not-allowed.exception.js";
import { ServiceNotOwnedException } from "../../exceptions/service-not-owned.exception.js";
import { ServiceTypeMismatchException } from "../../exceptions/service-type-mismatch.exception.js";
import { LauncherCommandNotAllowedException } from "../../exceptions/launcher-command-not-allowed.exception.js";
import { WaitingCommandNotAllowedException } from "../../exceptions/waiting-command-not-allowed.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { IModuleDailyBackup } from "../../interfaces/i-module-daily-backup.js";
import type { IModuleDatabase } from "../../interfaces/i-module-database.js";
import type { IModuleLog } from "../../interfaces/i-module-log.js";
import type { IModuleSecrets } from "../../interfaces/i-module-secrets.js";
import type { IModuleSettings } from "../../interfaces/i-module-settings.js";
import type { IModuleTrash } from "../../interfaces/i-module-trash.js";
import type { IPermissionsContext } from "../../interfaces/i-permissions-context.js";
import type { IRuntimePartContext } from "../../interfaces/i-runtime-part-context.js";
import type { IAppShortcuts } from "../../interfaces/i-app-shortcuts.js";
import type { IAppUpdates } from "../../interfaces/i-app-updates.js";
import type { IAppWindows } from "../../interfaces/i-app-windows.js";
import type { IRuntimeFiles } from "../../interfaces/i-runtime-files.js";
import type { IRuntimeMicrophone } from "../../interfaces/i-runtime-microphone.js";
import type { IRuntimeWebViews } from "../../interfaces/i-runtime-web-views.js";
import type { ISecretBackend } from "../../interfaces/i-secret-backend.js";
import type { IToolsContext } from "../../interfaces/i-tools-context.js";
import type { ClientClosure } from "../../models/client-closure.js";
import { EventChannel } from "../../models/event-channel.js";
import type { ModuleDeclaration } from "../../models/module-declaration.js";
import { NotificationHandle } from "../../models/notification-handle.js";
import { Registration } from "../../models/registration.js";
import { RequestContext } from "../../models/request-context.js";
import type { OwnedProcess } from "../../models/owned-process.js";
import type { ProcessRequest } from "../../models/process-request.js";
import type { AttachedPseudoTerminal } from "../../models/attached-pseudo-terminal.js";
import type { LastingPseudoTerminalHost } from "../../models/lasting-pseudo-terminal-host.js";
import type { LastingPseudoTerminals } from "../../models/lasting-pseudo-terminals.js";
import type { LastingPseudoTerminalRecord } from "../../models/lasting-pseudo-terminal-record.js";
import type { PseudoTerminal } from "../../models/pseudo-terminal.js";
import type { PseudoTerminalRequest } from "../../models/pseudo-terminal-request.js";
import type { RuntimeCommand } from "../../models/runtime-command.js";
import { WaitingHandle } from "../../models/waiting-handle.js";
import { WorkItem } from "../../models/work-item.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { AppSurface } from "../app-surface/app-surface.js";
import { ModuleAppShortcuts } from "../app-surface/module-app-shortcuts.js";
import { ModuleAppWindows } from "../app-surface/module-app-windows.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { ModuleDailyBackup } from "../database/module-daily-backup.js";
import type { DiagnosticRedactor } from "../diagnostics/diagnostic-redactor.js";
import { ClientClosures } from "../endpoint/client-closures.js";
import { WindowKeys } from "../endpoint/window-keys.js";
import { FileGrantTable } from "../files/file-grant-table.js";
import { ModuleFiles } from "../files/module-files.js";
import { LauncherEntries } from "../launcher/launcher-entries.js";
import { AppUpdates } from "../lifetime/app-updates.js";
import { ModuleAppUpdates } from "../lifetime/module-app-updates.js";
import { MicrophoneCenter } from "../microphone/microphone-center.js";
import { ModuleMicrophone } from "../microphone/module-microphone.js";
import type { NotificationCenter } from "../notifications/notification-center.js";
import type { NotificationPolicy } from "../notifications/notification-policy.js";
import { ModulePermissions } from "../permissions/module-permissions.js";
import type { ProcessSupervisor } from "../process/process-supervisor.js";
import type { CommandRegistry } from "../registry/command-registry.js";
import type { EventRegistry } from "../registry/event-registry.js";
import type { MethodRegistry } from "../registry/method-registry.js";
import type { ServiceRegistry } from "../registry/service-registry.js";
import { MachineSecretBackend } from "../secrets/machine-secret-backend.js";
import { ModuleSecrets } from "../secrets/module-secrets.js";
import { ModuleSettings } from "../settings/module-settings.js";
import type { SettingsService } from "../settings/settings.service.js";
import { ModuleTools } from "../tools/module-tools.js";
import type { ToolRegistry } from "../tools/tool-registry.js";
import { ModuleTrash } from "../trash/module-trash.js";
import { TrashCenter } from "../trash/trash-center.js";
import { ModuleWebViews } from "../web-views/module-web-views.js";
import { WebViewCenter } from "../web-views/web-view-center.js";
import { WorkTracker } from "../work/work-tracker.js";
import { DependencyStates } from "./dependency-states.js";
import { ModuleLog } from "./module-log.js";

export class ModuleContext implements IRuntimePartContext, Disposable {
  private readonly declaration: ModuleDeclaration;
  private readonly methods: MethodRegistry;
  private readonly events: EventRegistry;
  private readonly commands: CommandRegistry;
  private readonly notifications: NotificationCenter;
  private readonly notificationPolicy: NotificationPolicy;
  private readonly services: ServiceRegistry;
  private readonly work: WorkTracker;
  private readonly awake: WorkTracker;
  private readonly launcher: LauncherEntries;
  private readonly processes: ProcessSupervisor;
  private readonly workFolder: string;
  private readonly registrations: Disposable[] = [];
  private readonly stopping: AbortController = new AbortController();
  private readonly moduleDatabase: IModuleDatabase | undefined;
  private readonly moduleDailyBackup: IModuleDailyBackup;
  private readonly closures: ClientClosures;
  private readonly windowKeys: WindowKeys;
  private readonly dependencyStates: DependencyStates;
  private readonly refusedServices: Set<string> = new Set();

  public readonly moduleFolder: string;
  public readonly settings: IModuleSettings;
  public readonly log: IModuleLog;
  public readonly tools: IToolsContext;
  public readonly permissions: IPermissionsContext;
  public readonly webViews: IRuntimeWebViews;
  public readonly files: IRuntimeFiles;
  public readonly secrets: IModuleSecrets;
  public readonly trash: IModuleTrash;
  public readonly appWindows: IAppWindows;
  public readonly shortcuts: IAppShortcuts;
  public readonly updates: IAppUpdates;
  public readonly microphone: IRuntimeMicrophone;

  public constructor(
    declaration: ModuleDeclaration,
    dataDirectory: DataDirectory,
    methods: MethodRegistry,
    events: EventRegistry,
    commands: CommandRegistry,
    notifications: NotificationCenter,
    notificationPolicy: NotificationPolicy,
    services: ServiceRegistry,
    tools: ToolRegistry,
    settings: SettingsService,
    work: WorkTracker,
    processes: ProcessSupervisor,
    diagnostics: Writable,
    redactor: DiagnosticRedactor,
    database?: IModuleDatabase,
    closures: ClientClosures = new ClientClosures(diagnostics),
    webViews: WebViewCenter = new WebViewCenter(diagnostics),
    grants: FileGrantTable = new FileGrantTable(dataDirectory, closures),
    dependencyStates: DependencyStates = new DependencyStates(() => undefined),
    secrets: ISecretBackend = new MachineSecretBackend(),
    appSurface: AppSurface = new AppSurface(closures, process.platform, diagnostics),
    windowKeys: WindowKeys = new WindowKeys(closures, diagnostics),
    awake: WorkTracker = new WorkTracker(() => undefined),
    trash: IModuleTrash = new TrashCenter(),
    updates: AppUpdates = new AppUpdates(diagnostics),
    openDailyBackup: (moduleId: string) => IModuleDailyBackup & Disposable =
    t => new ModuleDailyBackup(t, dataDirectory.backupsFolder, diagnostics, () => undefined, () => null),
    launcher: LauncherEntries = new LauncherEntries([], () => undefined),
    microphone: MicrophoneCenter = new MicrophoneCenter(null, closures, diagnostics)) {
    this.declaration = declaration;
    this.dependencyStates = dependencyStates;
    this.moduleDatabase = database;
    this.methods = methods;
    this.events = events;
    this.commands = commands;
    this.notifications = notifications;
    this.notificationPolicy = notificationPolicy;
    this.services = services;
    this.work = work;
    this.awake = awake;
    this.launcher = launcher;
    this.processes = processes;
    this.closures = closures;
    this.windowKeys = windowKeys;
    const dailyBackup = openDailyBackup(declaration.id);
    this.moduleDailyBackup = dailyBackup;
    this.registrations.push(dailyBackup);
    this.moduleFolder = dataDirectory.locateModuleFolder(declaration.id);
    this.workFolder = dataDirectory.locateWorkFolder(declaration.id);
    this.settings = new ModuleSettings(declaration, settings, this.registrations, this.stopping.signal);
    this.log = new ModuleLog(declaration.id, diagnostics, redactor);
    this.tools = new ModuleTools(declaration, tools, this.log, this.registrations, this.stopping.signal, webViews);
    this.permissions = new ModulePermissions(declaration.id, tools.permissions, this.log, this.registrations, this.stopping.signal);
    this.webViews = new ModuleWebViews(declaration.id, webViews, this.stopping.signal, declaration.webViews);
    this.files = new ModuleFiles(declaration.id, grants, [this.moduleFolder, this.workFolder]);
    this.secrets = new ModuleSecrets(declaration.id, secrets);
    this.trash = new ModuleTrash(trash, [this.moduleFolder, this.workFolder]);
    this.appWindows = new ModuleAppWindows(appSurface, this.registrations, this.stopping.signal);
    this.shortcuts = new ModuleAppShortcuts(appSurface, this.registrations, this.stopping.signal);
    this.updates = new ModuleAppUpdates(updates, this.registrations, this.stopping.signal);
    this.microphone = new ModuleMicrophone(declaration.id, microphone, this.registrations, this.stopping.signal);
    if (!Object.isNull(declaration.webViews))
      this.registrations.push(webViews.attach(declaration.id));
  }

  public get moduleId(): string {
    return this.declaration.id;
  }

  public get database(): IModuleDatabase {
    if (Object.isUndefined(this.moduleDatabase))
      throw new ModuleDatabaseException(this.declaration.id);
    return this.moduleDatabase;
  }

  public get dailyBackup(): IModuleDailyBackup {
    if (Object.isUndefined(this.moduleDatabase))
      throw new ModuleDatabaseException(this.declaration.id);
    return this.moduleDailyBackup;
  }

  public async getWorkFolderAsync(): Promise<string> {
    await FolderCreation.createAsync(this.workFolder);
    return this.workFolder;
  }

  public beginWork(description: string, kind: WorkKind | null = WorkKind.task): WorkItem {
    if (this.stopping.signal.aborted)
      return ModuleContext.ended(description);
    return this.work.begin(description, this.declaration.id, kind);
  }

  public reportWaiting(item: WaitingItem): WaitingHandle {
    const command = item.open.name;
    if (command.owner !== this.declaration.id && !this.declaration.dependencies.includes(command.owner))
      throw new WaitingCommandNotAllowedException(this.declaration.id, command.text);
    if (this.stopping.signal.aborted)
      return new WaitingHandle(() => undefined);
    return this.work.wait(item, this.declaration.id);
  }

  public keepAwake(reason: string): WorkItem {
    if (this.stopping.signal.aborted)
      return ModuleContext.ended(reason);
    return this.awake.begin(reason, this.declaration.id);
  }

  public setLauncherEntries(entries: readonly LauncherEntry[]): void {
    const names = new Set<string>();
    for (const entry of entries) {
      const command = entry.open.name;
      if (entry.name.owner !== this.declaration.id)
        throw new ArgumentException(Resources.formatLauncherEntryOwnerInvalid(this.declaration.id, entry.name.text), Resources.entriesParameterName);
      if (names.has(entry.name.text))
        throw new ArgumentException(Resources.formatLauncherEntryRepeated(entry.name.text), Resources.entriesParameterName);
      if (command.owner !== this.declaration.id && !this.declaration.dependencies.includes(command.owner))
        throw new LauncherCommandNotAllowedException(this.declaration.id, command.text);
      names.add(entry.name.text);
    }
    if (!this.stopping.signal.aborted)
      this.launcher.set(this.declaration.id, entries);
  }

  public readEnvironmentAsync(): Promise<Readonly<Record<string, string>>> {
    return this.processes.readEnvironmentAsync();
  }

  public startProcessAsync(request: ProcessRequest): Promise<OwnedProcess> {
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.startAsync(this.declaration.id, request);
  }

  public startPseudoTerminalAsync(request: PseudoTerminalRequest): Promise<PseudoTerminal> {
    if (!this.declaration.usesPseudoTerminals)
      return Promise.reject(new PseudoTerminalsUndeclaredException(this.declaration.id, request.program));
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.startPseudoTerminalAsync(this.declaration.id, request);
  }

  public listLastingPseudoTerminalsAsync(): Promise<LastingPseudoTerminalRecord[]> {
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.listLastingPseudoTerminalsAsync(this.declaration.id);
  }

  public readLastingPseudoTerminalsAsync(): Promise<LastingPseudoTerminals> {
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.readLastingPseudoTerminalsAsync(this.declaration.id);
  }

  public readLastingPseudoTerminalHostAsync(): Promise<LastingPseudoTerminalHost | null> {
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.readLastingPseudoTerminalHostAsync();
  }

  public attachPseudoTerminalAsync(key: string, hostId: string | null = null): Promise<AttachedPseudoTerminal> {
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.attachPseudoTerminalAsync(this.declaration.id, key, hostId);
  }

  public forgetPseudoTerminalAsync(key: string, hostId: string | null = null): Promise<void> {
    if (this.stopping.signal.aborted)
      return Promise.reject(new ModuleDeactivatedException(this.declaration.id));
    return this.processes.forgetPseudoTerminalAsync(this.declaration.id, key, hostId);
  }

  public registerMethod(name: string, handler: IMethodHandler): void {
    const qualified = this.requireContributed(Resources.methodsKind, name);
    if (this.stopping.signal.aborted)
      return;
    this.registrations.push(this.methods.register(qualified, {
      handleAsync: t => handler.handleAsync(new RequestContext(t.client, t.payload, AbortSignal.any([t.signal, this.stopping.signal]), t.connection, t.window, t.page,
        t.windowKey))
    }));
  }

  public declareEvent(name: string): EventChannel {
    const qualified = this.requireContributed(Resources.eventsKind, name);
    if (this.stopping.signal.aborted)
      return ModuleContext.withdrawn(qualified);
    const channel = this.events.declare(qualified);
    this.registrations.push(channel);
    return channel;
  }

  public registerCommand(command: RuntimeCommand): void {
    this.requireContributed(Resources.commandsKind, command.info.name.text);
    if (this.stopping.signal.aborted)
      return;
    this.registrations.push(this.commands.register(command));
  }

  public onClientClosed(listener: (closure: ClientClosure) => void | Promise<void>): void {
    if (this.stopping.signal.aborted)
      return;
    this.registrations.push(this.closures.listen(listener));
  }

  public onWindowKeys(listener: (keys: ReadonlySet<string>) => void | Promise<void>): void {
    if (this.stopping.signal.aborted)
      return;
    this.registrations.push(this.windowKeys.listen(listener));
  }

  public postNotification(post: NotificationPost): NotificationHandle {
    this.notificationPolicy.requireDeclared(this.declaration, post);
    if (this.stopping.signal.aborted)
      return new NotificationHandle(String.empty, t => {
        this.notificationPolicy.requireDeclared(this.declaration, t);
        return false;
      }, () => undefined);
    const id = this.notifications.post(post);
    const sequence = this.notifications.sequence;
    return new NotificationHandle(id, t => this.updateNotification(id, t, sequence), () => this.notifications.dismiss(id, sequence));
  }

  public publishService(name: string, service: object): void {
    const qualified = QualifiedName.parse(name);
    if (qualified.owner !== this.declaration.id)
      throw new ServiceNotOwnedException(this.declaration.id, name);
    if (this.stopping.signal.aborted)
      return;

    this.registrations.push(this.services.publish(qualified, service));
  }

  public getService<T extends object>(name: string, type: abstract new (...args: never[]) => T): T {
    const qualified = QualifiedName.parse(name);
    if (!qualified.isShell && !this.declaration.dependencies.includes(qualified.owner))
      throw new ServiceNotAllowedException(this.declaration.id, name);

    const service = this.services.find(qualified);
    if (Object.isUndefined(service))
      throw new ServiceMissingException(name);
    if (!(service instanceof type))
      throw new ServiceTypeMismatchException(name, type.name);
    return service;
  }

  public findService<T extends object>(name: string, guard: (service: object) => service is T): T | null {
    const qualified = QualifiedName.parse(name);
    const isOptional = this.declaration.optionalDependencies.includes(qualified.owner);
    if (!qualified.isShell && !isOptional && !this.declaration.dependencies.includes(qualified.owner))
      throw new ServiceNotAllowedException(this.declaration.id, name);

    const service = isOptional && !this.dependencyStates.isAvailable(this.declaration, qualified.owner) ? undefined : this.services.find(qualified);
    if (Object.isUndefined(service))
      return null;
    if (guard(service))
      return service;
    if (!this.refusedServices.has(name)) {
      this.refusedServices.add(name);
      this.log.write(Resources.formatServiceRefused(name));
    }
    return null;
  }

  public onDependencyChanged(listener: (moduleId: string, isActive: boolean) => void): () => void {
    if (this.stopping.signal.aborted)
      return () => undefined;
    const registration = new Registration(this.dependencyStates.listen(this.declaration, (moduleId, isActive) => {
      try {
        listener(moduleId, isActive);
      }
      catch (error) {
        this.log.write(Resources.formatDependencyListenerFailed(moduleId, inspect(error)));
      }
    }));
    this.registrations.push(registration);
    return () => registration[Symbol.dispose]();
  }

  public [Symbol.dispose](): void {
    this.stopping.abort();
    for (const registration of this.registrations.splice(0).reverse()) {
      try {
        registration[Symbol.dispose]();
      }
      catch (error) {
        this.log.write(Resources.formatRegistrationNotReleased(inspect(error)));
      }
    }
    this.notifications.dismissOwnedBy(this.declaration.id);
    this.work.endOwnedBy(this.declaration.id);
    this.awake.endOwnedBy(this.declaration.id);
    this.launcher.clear(this.declaration.id);
  }

  private static ended(description: string): WorkItem {
    const item = new WorkItem(description, () => undefined);
    item.cancel();
    return item;
  }

  private static withdrawn(name: QualifiedName): EventChannel {
    return new EventChannel(() => {
      throw new EventWithdrawnException(name.text);
    }, () => undefined);
  }

  private updateNotification(id: string, post: NotificationPost, sequence: number): boolean {
    this.notificationPolicy.requireDeclared(this.declaration, post);
    return this.notifications.update(id, post, sequence);
  }

  private requireContributed(kind: string, name: string): QualifiedName {
    if (!this.declaration.listContributions(kind).includes(name))
      throw new NotContributedException(this.declaration.id, kind, name);
    return QualifiedName.parse(name);
  }
}
