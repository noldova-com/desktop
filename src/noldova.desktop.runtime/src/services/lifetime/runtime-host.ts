/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";
import {
  type BuildIdentity, CommandRun, Failure, FailureCode, NotificationAction, NotificationBroadcast, NotificationPost, NotificationSeverity, PreShellData,
  QualifiedName, RuntimeHandover, SettingKey, ShellClients, ShellEvents, ShellMethods, ShellNotifications
} from "@noldova/desktop.protocol";

import { DataDirectoryState } from "../../enums/data-directory-state.js";
import { UpdateBarrierStatus } from "../../enums/update-barrier-status.js";
import { WindowStateKind } from "../../enums/window-state-kind.js";
import { DataDirectoryOwnedException } from "../../exceptions/data-directory-owned.exception.js";
import { DatabaseDamagedException } from "../../exceptions/database-damaged.exception.js";
import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import { RestoreUnsettledException } from "../../exceptions/restore-unsettled.exception.js";
import { UpdateInProgressException } from "../../exceptions/update-in-progress.exception.js";
import type { IIdleParticipant } from "../../interfaces/i-idle-participant.js";
import { AppImageSource } from "../../models/app-image-source.js";
import { CapabilityToken } from "../../models/capability-token.js";
import { CaughtFailure } from "../../models/caught-failure.js";
import { ClientSettings } from "../../models/client-settings.js";
import type { Endpoint } from "../../models/endpoint.js";
import type { EventChannel } from "../../models/event-channel.js";
import type { Migration } from "../../models/migration.js";
import type { ModuleDeclaration } from "../../models/module-declaration.js";
import type { PermissionRevocation } from "../../models/permission-revocation.js";
import { ProcessSettings } from "../../models/process-settings.js";
import { ProductInfo } from "../../models/product-info.js";
import { Refusal } from "../../models/refusal.js";
import { RuntimeBuild } from "../../models/runtime-build.js";
import { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { RestoreOutcome } from "../../models/restore-outcome.js";
import type { RunningProgram } from "../../models/running-program.js";
import type { RuntimeOptions } from "../../models/runtime-options.js";
import type { ServerSettings } from "../../models/server-settings.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { AppShortcutsChangedMethod } from "../app-surface/app-shortcuts-changed-method.js";
import { AppSurface } from "../app-surface/app-surface.js";
import { AppWindowsChangedMethod } from "../app-surface/app-windows-changed-method.js";
import { MainWindowChangedMethod } from "../app-surface/main-window-changed-method.js";
import { MainWindowMethod } from "../app-surface/main-window-method.js";
import { SystemCommand } from "../commands/system-command.js";
import { DataDirectoryInspector } from "../data-directory/data-directory-inspector.js";
import { OpenedDataDirectory } from "../data-directory/opened-data-directory.js";
import { DiagnosticRedactor } from "../diagnostics/diagnostic-redactor.js";
import { StandardErrorCap } from "../diagnostics/standard-error-cap.js";
import { StartupTimeline } from "../diagnostics/startup-timeline.js";
import { BackupChecks } from "../database/backup-checks.js";
import { BackupDays } from "../database/backup-days.js";
import { BackupRetention } from "../database/backup-retention.js";
import { DailyBackups } from "../database/daily-backups.js";
import { DatabaseRestore } from "../database/database-restore.js";
import { RestoreDatabaseMethod } from "../database/restore-database-method.js";
import { RestoreFailureText } from "../database/restore-failure-text.js";
import { RestoreRequest } from "../database/restore-request.js";
import { RestoreSource } from "../database/restore-source.js";
import { RestoreSources } from "../database/restore-sources.js";
import { ShellDatabase } from "../database/shell-database.js";
import { ShellMigrations } from "../database/shell-migrations.js";
import type { UncheckedBackup } from "../database/unchecked-backup.js";
import { DiscoveryPublisher } from "../discovery/discovery-publisher.js";
import { FolderProtectorFactory } from "../discovery/folder-protector-factory.js";
import { KeyFolder } from "../discovery/key-folder.js";
import { DiscardFileGrantsMethod } from "../files/discard-file-grants-method.js";
import { EndFileGrantsMethod } from "../files/end-file-grants-method.js";
import { FileFlush } from "../files/file-flush.js";
import { FileGrantTable } from "../files/file-grant-table.js";
import { FilePresence } from "../files/file-presence.js";
import { GrantFileMethod } from "../files/grant-file-method.js";
import { ResolveFileShareMethod } from "../files/resolve-file-share-method.js";
import { Installation } from "../installation/installation.js";
import { ProcessPresence } from "../installation/process-presence.js";
import { MainProcessCheck } from "../endpoint/main-process-check.js";
import { PeerAccountCheck } from "../endpoint/peer-account-check.js";
import { RuntimeServer } from "../endpoint/runtime-server.js";
import { WindowClosedMethod } from "../endpoint/window-closed-method.js";
import { WindowKeysMethod } from "../endpoint/window-keys-method.js";
import { LauncherEntries } from "../launcher/launcher-entries.js";
import { LauncherEntriesMethod } from "../launcher/launcher-entries-method.js";
import { ModuleDeclarationReader } from "../modules/module-declaration.reader.js";
import { CommandsMethod } from "../modules/commands-method.js";
import { ModuleHost } from "../modules/module-host.js";
import { ModulesMethod } from "../modules/modules-method.js";
import { SwitchesHandledMethod } from "../modules/switches-handled-method.js";
import { RunCommandMethod } from "../modules/run-command-method.js";
import { MicrophoneCenter } from "../microphone/microphone-center.js";
import { MicrophoneMethod } from "../microphone/microphone-method.js";
import { ClearNotificationsMethod } from "../notifications/clear-notifications-method.js";
import { DismissNotificationMethod } from "../notifications/dismiss-notification-method.js";
import { MarkNotificationsReadMethod } from "../notifications/mark-notifications-read-method.js";
import { NotificationCenter } from "../notifications/notification-center.js";
import { PermissionCenter } from "../permissions/permission-center.js";
import { RememberedPermissionStore } from "../permissions/remembered-permission-store.js";
import { NotificationSettings } from "../notifications/notification-settings.js";
import { NotificationsMethod } from "../notifications/notifications-method.js";
import { PostNotificationMethod } from "../notifications/post-notification-method.js";
import { PackageRuntimePartLoader } from "../modules/package-runtime-part-loader.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { OwnershipRecorder } from "../ownership/ownership-recorder.js";
import { ChildProcessStarter } from "../process/child-process-starter.js";
import { ProcessClock } from "../process/process-clock.js";
import { ProcessSupervisor } from "../process/process-supervisor.js";
import { ProgramsMethod } from "../process/programs-method.js";
import { RecentCommandsMethod } from "../recent-commands/recent-commands-method.js";
import { RecentCommandsStore } from "../recent-commands/recent-commands-store.js";
import { RecordCommandMethod } from "../recent-commands/record-command-method.js";
import { CommandRegistry } from "../registry/command-registry.js";
import { EventRegistry } from "../registry/event-registry.js";
import { MethodRegistry } from "../registry/method-registry.js";
import { MachineSecretBackend } from "../secrets/machine-secret-backend.js";
import { RemoveSecretMethod } from "../secrets/remove-secret-method.js";
import { SaveSecretMethod } from "../secrets/save-secret-method.js";
import { SecretAnsweredMethod } from "../secrets/secret-answered-method.js";
import { SecretStatusMethod } from "../secrets/secret-status-method.js";
import { SecretTable } from "../secrets/secret-table.js";
import { TrashAnsweredMethod } from "../trash/trash-answered-method.js";
import { TrashCenter } from "../trash/trash-center.js";
import { KeyBindingMoves } from "../settings/key-binding-moves.js";
import { SettingReadMethod } from "../settings/setting-read-method.js";
import { SettingResetMethod } from "../settings/setting-reset-method.js";
import { SettingWriteMethod } from "../settings/setting-write-method.js";
import { SettingsCopy } from "../settings/settings-copy.js";
import { SettingsReadMethod } from "../settings/settings-read-method.js";
import { SettingsService } from "../settings/settings.service.js";
import { ShellSettings } from "../settings/shell-settings.js";
import { UnsavedSettings } from "../settings/unsaved-settings.js";
import { UnsavedSettingsRecord } from "../settings/unsaved-settings-record.js";
import { AgentControl } from "../tools/agent-control.js";
import { ReadWebViewBlockedPortsMethod } from "../web-views/read-web-view-blocked-ports-method.js";
import { WebViewAnsweredMethod } from "../web-views/web-view-answered-method.js";
import { TerminalHostConnector } from "../terminal-host/terminal-host-connector.js";
import type { TerminalHostNotices } from "../terminal-host/terminal-host-notices.js";
import { WebViewCenter } from "../web-views/web-view-center.js";
import { WebViewEventsMethod } from "../web-views/web-view-events-method.js";
import { WebViewFilterAnswerMethod } from "../web-views/web-view-filter-answer-method.js";
import { WebViewFilterRequestsMethod } from "../web-views/web-view-filter-requests-method.js";
import { WebViewInjectRequestMethod } from "../web-views/web-view-inject-request-method.js";
import { WebViewVerdicts } from "../web-views/web-view-verdicts.js";
import { WebViewPortsBlockedMethod } from "../web-views/web-view-ports-blocked-method.js";
import { WindowStateForgetMethod } from "../window-state/window-state-forget-method.js";
import { WindowStateReadMethod } from "../window-state/window-state-read-method.js";
import { WindowStateStore } from "../window-state/window-state-store.js";
import { WindowStateWriteMethod } from "../window-state/window-state-write-method.js";
import { WindowStateWriteTogetherMethod } from "../window-state/window-state-write-together-method.js";
import { WorkMethod } from "../work/work-method.js";
import { WorkTracker } from "../work/work-tracker.js";
import { AppImageCopyCleanup } from "./app-image-copy-cleanup.js";
import { AppUpdates } from "./app-updates.js";
import { CleanupSteps } from "./cleanup-steps.js";
import { IdleMonitor } from "./idle-monitor.js";
import { LauncherWatch } from "./launcher-watch.js";
import { MoveAsideMethod } from "./move-aside-method.js";
import { QuitAnsweredMethod } from "./quit-answered-method.js";
import { QuitMethod } from "./quit-method.js";
import { QuitRelay } from "./quit-relay.js";
import { RuntimeLog } from "./runtime-log.js";
import { StartProgress } from "./start-progress.js";
import { StopMethod } from "./stop-method.js";
import { UnreachedStop } from "./unreached-stop.js";
import { UpdateMethod } from "./update-method.js";
import { UpdatePreparation } from "./update-preparation.js";
import { UpdateSavedMethod } from "./update-saved-method.js";

export class RuntimeHost implements IIdleParticipant {
  private readonly lock: OwnershipLock;
  private readonly recorder: OwnershipRecorder;
  private readonly timeline: StartupTimeline;
  private readonly progress: StartProgress;
  private readonly token: CapabilityToken = CapabilityToken.generate();
  private readonly server: RuntimeServer;
  private readonly publisher: DiscoveryPublisher;
  private readonly idle: IdleMonitor;
  private readonly unreached: IdleMonitor;
  private readonly launcher: LauncherWatch | null;
  private isReached: boolean = false;
  private isLeft: boolean = false;
  private isOverdue: boolean = false;
  private clientCount: number = 0;
  private readonly stopped: PromiseWithResolvers<string> = Promise.withResolvers<string>();
  private readonly declarations: readonly ModuleDeclaration[];
  private readonly platform: string;
  private readonly presence: ProcessPresence;
  private readonly environment: NodeJS.ProcessEnv;
  private database: ShellDatabase | null;
  private settings: SettingsService | null = null;
  private unsaved: UnsavedSettingsRecord | null = null;
  private terminalNotices: TerminalHostNotices | null = null;
  private windowStates: WindowStateStore | null = null;
  private recentCommands: RecentCommandsStore | null = null;
  private processes: ProcessSupervisor | null = null;
  private checks: BackupChecks | null = null;
  private readonly damagedOwners: Set<string> = new Set();
  private readonly days: BackupDays;
  private readonly daily: DailyBackups;
  private backupWork: Promise<void> = Promise.resolve();
  private owedNotice: string = String.empty;
  private owedCount: number = 0;
  private discovery: RuntimeDiscovery | null = null;
  private movingAside: Promise<void> | null = null;
  private isStopping: boolean = false;
  private notificationSettings: NotificationSettings = new NotificationSettings(null);
  private readonly workEvent: EventChannel;
  private readonly awakeEvent: EventChannel;
  private readonly programsEvent: EventChannel;
  private readonly serverSettings: ServerSettings;
  private readonly installationFolder: string | null;
  private readonly copyRecord: string | null;
  private readonly errorsCap: StandardErrorCap | null;
  private readonly updating: EventChannel;
  private readonly updateEnded: EventChannel;
  private readonly updates: AppUpdates;
  private preparation: UpdatePreparation | null = null;
  private readonly quit: QuitRelay;
  private readonly webViews: WebViewCenter;
  private readonly grants: FileGrantTable;
  private readonly secrets: MachineSecretBackend;
  private readonly trash: TrashCenter;
  private isAskingDevice: boolean = false;

  public readonly identity: BuildIdentity;
  public readonly work: WorkTracker;
  public readonly awake: WorkTracker;
  public readonly launcherEntries: LauncherEntries;
  public readonly methods: MethodRegistry = new MethodRegistry();
  public readonly commands: CommandRegistry;
  public readonly events: EventRegistry;
  public readonly notifications: NotificationCenter;
  public readonly modules: ModuleHost;
  public readonly log: RuntimeLog;

  private constructor(
    options: RuntimeOptions,
    platform: string,
    environment: NodeJS.ProcessEnv,
    presence: ProcessPresence,
    lock: OwnershipLock,
    recorder: OwnershipRecorder,
    log: RuntimeLog,
    database: ShellDatabase | null,
    days: BackupDays,
    declarations: readonly ModuleDeclaration[],
    noldovaDesktop: string | null,
    timeline: StartupTimeline,
    progress: StartProgress) {
    this.timeline = timeline;
    this.progress = progress;
    this.lock = lock;
    this.recorder = recorder;
    this.declarations = declarations;
    this.platform = platform;
    this.presence = presence;
    this.environment = environment;
    this.log = log;
    this.database = database;
    this.days = days;
    this.identity = RuntimeBuild.identity;
    this.work = new WorkTracker(() => this.workChanged());
    this.awake = new WorkTracker(() => this.awakeEvent.publish(this.awake.report.toJson()));
    this.server = new RuntimeServer(
      this.identity,
      this.token,
      new RuntimeHandover(this.identity, AppImageSource.locateProgram(environment, process.execPath)),
      this.methods,
      options.serverSettings,
      () => this.clientsChanged(),
      log.diagnostics,
      MainProcessCheck.create(platform, process.execPath, environment),
      PeerAccountCheck.create(platform));
    this.events = new EventRegistry(this.server);
    this.publisher = new DiscoveryPublisher(lock, FolderProtectorFactory.create(platform, new SystemCommand(), environment));
    this.idle = new IdleMonitor(options.idleGraceMilliseconds, this);
    this.unreached = new IdleMonitor(options.launchTimeoutMilliseconds, new UnreachedStop(() => this.stopUnreached()));
    this.launcher = Object.isNull(options.startLogName)
      ? null
      : new LauncherWatch(path.join(lock.dataDirectory.logsFolder, `${options.startLogName}${Resources.waitingSuffix}`), presence, Resources.launcherCheckInterval,
        () => this.stopWithoutLauncher(), log.diagnostics);
    this.workEvent = this.events.declare(ShellEvents.work);
    this.awakeEvent = this.events.declare(ShellEvents.awake);
    const commandsChanged = this.events.declare(ShellEvents.commandsChanged);
    this.programsEvent = this.events.declare(ShellEvents.programsChanged);
    const launcherEntriesChanged = this.events.declare(ShellEvents.launcherEntries);
    this.launcherEntries = new LauncherEntries(declarations.map(t => t.id), () => launcherEntriesChanged.publish(this.launcherEntries.report.toJson()));
    this.commands = new CommandRegistry(t => commandsChanged.publish(t.toJson()));
    this.webViews = new WebViewCenter(log.diagnostics, this.events.declare(ShellEvents.webViewCommand), this.events.declare(ShellEvents.webViewBlockedPorts));
    this.grants = new FileGrantTable(lock.dataDirectory, this.server.closures);
    this.secrets = new MachineSecretBackend(this.events.declare(ShellEvents.secretCommand));
    this.trash = new TrashCenter(this.events.declare(ShellEvents.trashCommand));
    this.updates = new AppUpdates(log.diagnostics);
    const appSurface = new AppSurface(this.server.closures, process.platform, log.diagnostics);
    const notificationsChanged = this.events.declare(ShellEvents.notifications);
    this.notifications = new NotificationCenter(
      t => notificationsChanged.publish(new NotificationBroadcast(t.notifications, this.notificationSettings.quietDevices, this.notificationSettings.mutedModules, this.notifications.sequence).toJson()), () => new Date(), randomUUID);
    this.daily = new DailyBackups(lock.dataDirectory, log.diagnostics,
      (t, u, v) => this.meetDamage(t, new DatabaseDamagedException(this.nameOf(t), u, Resources.sqliteCorruptCode, v)),
      () => new Date(), () => this.work.isEmpty);
    const microphone = new MicrophoneCenter(options.microphoneModule, this.server.closures, log.diagnostics, this.events.declare(ShellEvents.microphoneReceiverLost));
    this.modules = new ModuleHost(
      declarations, lock.dataDirectory, this.methods, this.events, this.commands, this.notifications, new PackageRuntimePartLoader(), log.diagnostics,
      this.work, new DiagnosticRedactor(homedir(), [ProductInfo.current.name]), this.server.closures, this.webViews, new PermissionCenter(options.permissionsModule),
      this.grants, this.secrets, appSurface, platform, noldovaDesktop, this.server.windowKeys, this.awake, progress, this.trash,
      (t, u) => this.meetDamage(t, u), this.updates, t => this.daily.open(t), Resources.moduleStopNoticeLimit, this.launcherEntries, microphone);
    this.quit = new QuitRelay(this.server, this.events.declare(ShellEvents.quitting));
    this.methods.register(ShellMethods.stop, new StopMethod(this.work, () => this.server.handshakesEndedAsync(), t => this.server.countOtherClients(t) + this.server.connectingCount - this.quit.countWaiting(t),
      (t, u) => this.quit.recordStop(t.connection, u.quitsAll), t => this.stopAnswered(t)));
    this.methods.register(ShellMethods.quit, new QuitMethod(this.quit));
    this.methods.register(ShellMethods.quitAnswered, new QuitAnsweredMethod(this.quit));
    this.methods.register(ShellMethods.modules, new ModulesMethod(this.modules));
    this.methods.register(ShellMethods.switchesHandled, new SwitchesHandledMethod(this.modules));
    this.methods.register(ShellMethods.work, new WorkMethod(this.work));
    this.methods.register(ShellMethods.awake, new WorkMethod(this.awake));
    this.methods.register(ShellMethods.launcherEntries, new LauncherEntriesMethod(this.launcherEntries));
    this.methods.register(ShellMethods.windowClosed, new WindowClosedMethod(this.server));
    this.methods.register(ShellMethods.windowKeys, new WindowKeysMethod(this.server.windowKeys));
    this.methods.register(ShellMethods.appWindowsChanged, new AppWindowsChangedMethod(appSurface));
    this.methods.register(ShellMethods.appShortcutsChanged, new AppShortcutsChangedMethod(appSurface));
    this.methods.register(ShellMethods.mainWindowChanged, new MainWindowChangedMethod(appSurface));
    this.methods.register(ShellMethods.mainWindow, new MainWindowMethod(appSurface));
    this.methods.register(ShellMethods.microphone, new MicrophoneMethod(microphone));
    this.methods.register(ShellMethods.webViewAnswered, new WebViewAnsweredMethod(this.webViews));
    this.methods.register(ShellMethods.webViewEvents, new WebViewEventsMethod(this.webViews));
    this.methods.register(ShellMethods.readWebViewBlockedPorts, new ReadWebViewBlockedPortsMethod(this.webViews));
    this.methods.register(ShellMethods.webViewPortsBlocked, new WebViewPortsBlockedMethod(this.webViews));
    const verdicts = new WebViewVerdicts(this.webViews);
    this.methods.register(ShellMethods.webViewFilterRequests, new WebViewFilterRequestsMethod(verdicts));
    this.methods.register(ShellMethods.webViewFilterAnswer, new WebViewFilterAnswerMethod(verdicts));
    this.methods.register(ShellMethods.webViewInjectRequest, new WebViewInjectRequestMethod(this.webViews));
    this.methods.register(ShellMethods.grantFile, new GrantFileMethod(this.grants));
    this.methods.register(ShellMethods.discardFileGrants, new DiscardFileGrantsMethod(this.grants));
    this.methods.register(ShellMethods.endFileGrants, new EndFileGrantsMethod(this.grants));
    this.methods.register(ShellMethods.resolveFileShare, new ResolveFileShareMethod(this.grants));
    this.methods.register(ShellMethods.secretAnswered, new SecretAnsweredMethod(this.secrets));
    this.methods.register(ShellMethods.trashAnswered, new TrashAnsweredMethod(this.trash));
    this.serverSettings = options.serverSettings;
    this.installationFolder = options.installationFolder;
    this.copyRecord = RuntimeHost.locateCopyRecord(options, lock);
    this.errorsCap = Object.isNull(options.startLogName)
      ? null
      : StandardErrorCap.start(process.stderr.fd, [path.join(lock.dataDirectory.logsFolder, options.startLogName), lock.dataDirectory.runtimeErrorsLog],
        lock.dataDirectory.previousRuntimeErrorsLog, new DiagnosticRedactor(homedir(), [ProductInfo.current.name]), log.diagnostics);
    this.updating = this.events.declare(ShellEvents.updating);
    this.updateEnded = this.events.declare(ShellEvents.updateEnded);
    this.methods.register(ShellMethods.commands, new CommandsMethod(this.commands));
    this.methods.register(ShellMethods.runCommand, new RunCommandMethod(this.commands));
    this.methods.register(ShellMethods.agentControl, new AgentControl(this.modules.tools, this.commands, this.events, !Object.isNull(options.permissionsModule)));
    if (!Object.isNull(database))
      this.registerShellFacilities(database);
    else {
      this.server.refuse(new Refusal(
        new Failure(FailureCode.PreShellData, Resources.formatPreShellDataFailure(ProductInfo.current.name), new PreShellData(lock.dataDirectory.root).toJson()),
        ShellMethods.moveAside));
      this.methods.register(ShellMethods.moveAside, new MoveAsideMethod(() => this.moveAsideAsync()));
    }
  }

  public get programs(): readonly RunningProgram[] {
    return this.processes?.programs ?? [];
  }

  public get backupChecks(): Promise<void> {
    return this.checks?.running ?? Promise.resolve();
  }

  public get isIdle(): boolean {
    return this.server.sessionCount === 0 && this.work.isEmpty;
  }

  public static async startAsync(options: RuntimeOptions, platform: string, environment: NodeJS.ProcessEnv, presence: ProcessPresence,
    timeline: StartupTimeline = StartupTimeline.off): Promise<RuntimeHost> {
    const declarations = await ModuleDeclarationReader.readAsync(options.declarationsFile);
    const noldovaDesktop = await ModuleDeclarationReader.readNoldovaDesktopAsync(options.declarationsFile);
    timeline.mark(Resources.startupDeclarationsRead);
    const { place, unclosed } = await OpenedDataDirectory.openAsync(options.dataDirectory, platform);
    const lock = await RuntimeHost.acquireAsync(options);
    const recorder = new OwnershipRecorder(lock, place, platform);
    timeline.mark(Resources.startupOwnershipTaken);
    let log: RuntimeLog | null = null;
    let database: ShellDatabase | null = null;
    let days: BackupDays;
    let progress = StartProgress.none;
    try {
      const unrecorded = await recorder.recordAsync(ProcessPresence.create(platform), Object.isNull(unclosed));
      if (!Object.isNull(options.startLogName) && !await FilePresence.existsAsync(path.join(lock.dataDirectory.logsFolder, options.startLogName)))
        throw new DataDirectoryOwnedException(lock.dataDirectory.root);
      const opened = await RuntimeLog.openAsync(lock, options.startLogName);
      log = opened;
      for (const line of [unclosed, unrecorded].filter(t => !Object.isNull(t)))
        opened.writeLine(line);
      await KeyFolder.requirePrivateAsync(lock.dataDirectory, true, platform);
      progress = new StartProgress(lock.dataDirectory.startProgressFile, opened.diagnostics);
      await progress.clearAsync();
      timeline.attach(t => opened.writeLine(t));
      timeline.mark(Resources.startupLogOpened);
      await RuntimeHost.joinInstallationAsync(options, lock, presence);
      timeline.mark(Resources.startupInstallationJoined);
      await AppImageCopyCleanup.removeAsync(lock.dataDirectory, log.diagnostics, presence);
      timeline.mark(Resources.startupAppImageCopiesRemoved);
      const inspection = await DataDirectoryInspector.inspectAsync(options.dataDirectory);
      timeline.mark(Resources.startupDataDirectoryInspected);
      days = await BackupDays.takeAsync(lock.dataDirectory.backupsFolder, log.diagnostics);
      if (inspection.state !== DataDirectoryState.PreShell) {
        database = await ShellDatabase.openAsync(lock, ShellMigrations.all, new Date(), log.diagnostics, progress);
        timeline.mark(Resources.startupDatabaseOpened);
        if (inspection.state === DataDirectoryState.Empty && !Object.isNull(options.settingsSource))
          await SettingsCopy.copyAsync(database, options.settingsSource, lock.dataDirectory, log.diagnostics);
      }
    }
    catch (error) {
      const steps = new CleanupSteps(log);
      await steps.runAsync(() => progress.endAsync());
      await steps.runAsync(() => database?.close());
      await steps.runAsync(() => RuntimeHost.closeAsync(log, RuntimeHost.locateCopyRecord(options, lock)));
      await steps.runAsync(() => recorder.releaseAsync());
      throw error;
    }

    const host = new RuntimeHost(options, platform, environment, presence, lock, recorder, log, database, days, declarations, noldovaDesktop, timeline, progress);
    try {
      await host.openAsync(platform);
    }
    catch (error) {
      await host.stopAsync();
      throw error;
    }
    return host;
  }

  public handleIdle(): void {
    this.requestStop(Resources.stoppedByIdle);
  }

  public requestStop(reason: string): void {
    if (!this.isStopping)
      this.stopAsync().then(() => this.stopped.resolve(reason), (error: unknown) => this.stopped.reject(error));
  }

  public waitForStopAsync(): Promise<string> {
    return this.stopped.promise;
  }

  private stopAnswered(reason: string): void {
    this.server.stopAdmitting();
    setImmediate(() => this.requestStop(reason));
  }

  private stopUnreached(): void {
    this.isOverdue = true;
    if (this.work.isEmpty)
      this.requestStop(Resources.stoppedByUnreached);
  }

  private stopWithoutLauncher(): void {
    this.isLeft = !this.isIdle;
    if (this.isLeft) {
      this.log.writeLine(Resources.launcherGoneWhileUsed);
      this.unreached[Symbol.dispose]();
      return;
    }
    this.log.writeLine(this.isReached ? Resources.launcherGoneWhileConnecting : Resources.launcherGone);
    this.requestStop(Resources.stoppedByLauncher);
  }

  private clientsChanged(): void {
    const count = this.server.sessionCount;
    if (count > this.clientCount)
      this.isLeft = false;
    this.clientCount = count;
    if (count > 0 && !this.isReached) {
      this.isReached = true;
      this.unreached[Symbol.dispose]();
      this.launcher?.reach();
    }
    this.checkIdle();
    this.quit.check();
    const mainProcess = this.server.clients.find(t => t.client === ShellClients.mainProcess)?.connection ?? null;
    this.webViews.check(mainProcess);
    this.secrets.check(mainProcess);
    this.trash.check(mainProcess);
    this.learnDevice();
  }

  private openWindow(): void {
    if (!this.isStopping) {
      void this.unsaved?.tellAsync();
      this.terminalNotices?.openWindow();
    }
  }

  private get keepsTerminalsOnQuit(): boolean {
    const settings = this.settings;
    return !Object.isNull(settings) && settings.read(new SettingKey(ShellSettings.keepTerminalsOnQuit, null, settings.device)) === true;
  }

  private learnDevice(): void {
    const settings = this.settings;
    if (!this.server.clients.some(t => t.client === ShellClients.mainProcess) || Object.isNull(settings) || !Object.isNull(settings.device) || this.isAskingDevice)
      return;
    this.isAskingDevice = true;
    void this.secrets.readDeviceAsync().then(t => settings.useDevice(t),
      (error: unknown) => this.log.writeLine(Resources.formatDeviceUnknown(CaughtFailure.expect(error, MethodFailureException).message)))
      .finally(() => {
        this.isAskingDevice = false;
      });
  }

  private workChanged(): void {
    this.workEvent.publish(this.work.report.toJson());
    this.checkIdle();
  }

  private checkIdle(): void {
    if (this.isLeft && this.isIdle)
      this.stopWithoutLauncher();
    else if (this.isReached)
      this.idle.check();
    else if (this.isOverdue)
      this.stopUnreached();
    else
      this.unreached.check();
  }

  private static locateCopyRecord(options: RuntimeOptions, lock: OwnershipLock): string | null {
    return Object.isNull(options.startLogName)
      ? null
      : path.join(lock.dataDirectory.logsFolder, `${Resources.copyRecordPrefix}${options.startLogName.slice(Resources.startLogPrefix.length)}`);
  }

  private static async closeAsync(log: RuntimeLog | null, copyRecord: string | null): Promise<void> {
    if (!Object.isNull(log) && !Object.isNull(copyRecord))
      await AppImageCopyCleanup.removeOwnAsync(copyRecord, log.diagnostics);
    await log?.closeAsync();
  }

  private static async joinInstallationAsync(options: RuntimeOptions, lock: OwnershipLock, presence: ProcessPresence): Promise<void> {
    if (Object.isNull(options.installationFolder))
      return;
    const installation = new Installation(options.installationFolder, t => presence.isRunningAsync(t));
    await installation.recordAsync(lock.dataDirectory.root);
    const status = await installation.checkAsync(RuntimeBuild.identity.productVersion);
    if (status !== UpdateBarrierStatus.None)
      throw new UpdateInProgressException(status);
  }

  private static async acquireAsync(options: RuntimeOptions): Promise<OwnershipLock> {
    const deadline = Date.now() + options.takeoverMilliseconds;
    for (;;) {
      try {
        return OwnershipLock.acquire(options.dataDirectory);
      }
      catch (error) {
        if (!(error instanceof DataDirectoryOwnedException) || await FilePresence.existsAsync(options.dataDirectory.discoveryFile) || Date.now() >= deadline)
          throw error;
      }
      await delay(Resources.takeoverInterval);
    }
  }

  private async openAsync(platform: string): Promise<void> {
    await this.publisher.withdrawEarlierAsync();
    this.timeline.mark(Resources.startupEarlierDiscoveryWithdrawn);
    await this.grants.clearStagedAsync();
    this.timeline.mark(Resources.startupStagedGrantsCleared);
    if (!Object.isNull(this.database) && !Object.isNull(this.settings)) {
      await this.activateModulesAsync(this.database, this.settings);
      this.timeline.mark(Resources.startupModulesActivated);
    }
    const endpoint = await this.listenAsync(platform);
    this.timeline.mark(Resources.startupListening);
    if (!Object.isNull(endpoint.port))
      this.webViews.blockPort(endpoint.port);
    const discovery = new RuntimeDiscovery(
      endpoint.toString(),
      this.token.value,
      process.pid,
      AppImageSource.locateProgram(this.environment, process.execPath),
      this.identity.productVersion,
      this.identity.protocolVersion,
      this.identity.fingerprint);
    this.discovery = discovery;
    await this.publisher.publishAsync(discovery);
    this.timeline.mark(Resources.startupDiscoveryPublished);
    await this.progress.endAsync();
    if (!Object.isNull(this.database) && !Object.isNull(this.checks))
      await this.startBackupsAsync(this.database, this.checks);
    this.checkIdle();
    void this.launcher?.checkAsync();
  }

  private async startBackupsAsync(database: ShellDatabase, checks: BackupChecks): Promise<void> {
    for (const stepAsync of [() => this.trimBackupsAsync(database), () => this.countDayAsync(checks)])
      if (!this.isStopping)
        await stepAsync();
    if (this.isStopping)
      return;
    checks.start();
    this.daily.start(checks);
  }

  private trimBackupsAsync(database: ShellDatabase): Promise<void> {
    const kept = [database.backup, ...this.modules.backups].filter(t => !Object.isNull(t));
    return BackupRetention.trimAsync(this.lock.dataDirectory.backupsFolder, kept, new Date(), this.log.diagnostics, this.modules.activeModuleIds);
  }

  private countDayAsync(checks: BackupChecks): Promise<void> {
    this.backupWork = this.backupWork.then(async () => {
      const complete = await this.days.countAsync(
        new Set([Resources.reservedModuleId, ...this.modules.openedDatabaseIds]), new Set([...this.damagedOwners, ...this.modules.failedModuleIds]), new Date());
      for (const backup of complete) {
        const directory = this.lock.dataDirectory;
        const file = backup.owner === Resources.reservedModuleId ? directory.shellDatabase : directory.locateModuleDatabase(backup.owner);
        checks.checkDatabase(file, t => this.finishDaysAsync(backup, file, t));
      }
    });
    return this.backupWork;
  }

  private finishDaysAsync(backup: UncheckedBackup, file: string, problem: string | null): Promise<void> {
    if (Object.isNull(problem))
      this.backupWork = this.backupWork.then(() => this.modules.runBetweenSwitchesAsync(
        () => this.days.removeAsync(backup, (t, u) => this.daily.isAwaitedAsync(t, u))));
    else
      this.meetDamage(backup.owner, new DatabaseDamagedException(this.nameOf(backup.owner), file, Resources.sqliteCorruptCode, problem));
    return this.backupWork;
  }

  private forgetDays(owners: ReadonlySet<string>): void {
    this.backupWork = this.backupWork.then(() => this.days.forgetAsync(owners));
  }

  private meetDamage(owner: string, damage: DatabaseDamagedException): void {
    if (this.damagedOwners.has(owner))
      return;
    this.damagedOwners.add(owner);
    this.forgetDays(new Set([owner]));
    this.backupWork = this.backupWork.then(() => this.reportDamageAsync(owner, damage));
  }

  private async reportDamageAsync(owner: string, damage: DatabaseDamagedException): Promise<void> {
    const folder = this.lock.dataDirectory.backupsFolder;
    let checkedFile: string | null = null;
    let checked: string | null = null;
    let text: string;
    try {
      await BackupRetention.tellUnreadableAsync(folder, owner, this.log.diagnostics);
      checkedFile = await BackupRetention.findNewestAsync(folder, owner);
      checked = Resources.formatCheckedBackup(checkedFile);
      text = Resources.formatDatabaseDamagedText(checkedFile);
    }
    catch (error) {
      text = Resources.damagedDatabaseWithoutFolderText;
      this.log.diagnostics.write(Resources.formatBackupsNotListed(folder, String(error)));
    }
    this.log.diagnostics.write(Resources.formatDatabaseDamageMet(damage.file, damage.errstr, damage.errcode, checked));
    await this.postDamageAsync(owner, text, !Object.isNull(checkedFile));
  }

  private async postDamageAsync(owner: string, text: string, hasBackup: boolean): Promise<void> {
    const madeAt = this.modules.restorableModuleIds.has(owner) ? await this.findRestorableAsync(owner) : null;
    const actions: NotificationAction[] = [];
    if (!Object.isNull(madeAt))
      actions.push(new NotificationAction(Resources.restoreBackupLabel, new CommandRun(ShellMethods.restoreDatabase, { module: owner, backupMadeAt: madeAt })));
    if (hasBackup)
      actions.push(new NotificationAction(
        Resources.openBackupsFolderLabel, new CommandRun(new QualifiedName(Resources.reservedModuleId, Resources.openBackupsFolderMember), null)));
    this.notifications.post(new NotificationPost(ShellNotifications.databaseDamaged, owner, Resources.formatDatabaseDamagedTitle(this.nameOf(owner)),
      text, NotificationSeverity.Error, null, actions, null));
  }

  private tellPermissionsOwed(owed: readonly PermissionRevocation[]): void {
    const isMore = owed.length > this.owedCount;
    this.owedCount = owed.length;
    if (owed.length === 0) {
      this.notifications.dismiss(this.owedNotice);
      return;
    }
    const names = new Set(owed.map(t => Resources.formatOwedPermission(this.nameOf(t.action.slice(0, t.action.indexOf(Resources.permissionActionSeparator))), t.action, t.subject)));
    const post = new NotificationPost(ShellNotifications.permissionNotSaved, Resources.permissionsOwedKey, Resources.permissionsOwedTitle,
      Resources.formatPermissionsOwedText([...names]), NotificationSeverity.Error, null, [], null);
    if (isMore)
      this.owedNotice = this.notifications.post(post);
    else
      this.notifications.update(this.owedNotice, post);
  }

  private nameOf(owner: string): string {
    return owner === Resources.reservedModuleId ? ProductInfo.current.name : this.declarations.find(t => t.id === owner)?.displayName ?? owner;
  }

  private moveAsideAsync(): Promise<void> {
    this.movingAside ??= this.performMoveAsideAsync().catch((error: unknown) => {
      if (Object.isNull(this.database))
        this.movingAside = null;
      throw error;
    });
    return this.movingAside;
  }

  private async performMoveAsideAsync(): Promise<void> {
    if (this.isStopping)
      throw new MethodFailureException(new Failure(FailureCode.Unavailable, Resources.moveAsideWhileStopping));
    await DataDirectoryInspector.moveAsideAsync(this.lock, new Date(), t => this.log.writeLine(t));
    if (this.isStopping)
      return;
    this.database = await ShellDatabase.openAsync(this.lock, ShellMigrations.all, new Date(), this.log.diagnostics);
    if (this.isStopping)
      return;
    const checks = await this.activateModulesAsync(this.database, this.registerShellFacilities(this.database));
    if (this.isStopping)
      return;
    this.daily.start(checks);
    setImmediate(() => this.server.admit());
  }

  private async activateModulesAsync(database: ShellDatabase, settings: SettingsService): Promise<BackupChecks> {
    const diagnostics = this.log.diagnostics;
    const terminalHost = new TerminalHostConnector(this.lock.dataDirectory, this.platform, this.environment, ChildProcessStarter.create(this.platform), this.identity,
      new ClientSettings(), diagnostics.write.bind(diagnostics));
    terminalHost.notices.center = this.notifications;
    this.terminalNotices = terminalHost.notices;
    const processes = ProcessSupervisor.create(database, this.platform, this.environment, diagnostics, new ProcessSettings(),
      ProcessClock.create(process.platform), terminalHost);
    this.processes = processes;
    processes.onChanged(() => this.programsEvent.publish(processes.status.toJson()));
    this.methods.register(ShellMethods.programs, new ProgramsMethod(() => processes.status));
    const preparation = new UpdatePreparation(
      this.server, this.presence, processes, this.updating, this.updateEnded, this.updates,
      this.serverSettings.updateSaveWait, this.serverSettings.updateBarrierHolderCheckInterval, this.installationFolder, this.platform);
    this.preparation = preparation;
    this.methods.register(ShellMethods.update, new UpdateMethod(preparation));
    this.methods.register(ShellMethods.updateSaved, new UpdateSavedMethod(preparation));
    const checks = new BackupChecks(this.lock.dataDirectory.backupsFolder, processes, diagnostics,
      t => {
        this.forgetDays(new Set([t.owner]));
        const posting = this.postDamageAsync(t.owner, Resources.formatDatabaseDamagedText(t.checkedFile), !Object.isNull(t.checkedFile));
        this.backupWork = this.backupWork.then(() => posting);
      }, () => this.trimBackupsAsync(database), t => this.modules.runBetweenSwitchesAsync(t));
    this.checks = checks;
    this.modules.onSwitched(() => {
      this.forgetDays(this.modules.failedModuleIds);
      checks.start();
    });
    this.notifications.onSeen(t => {
      if (t.post.kind.text === ShellNotifications.databaseDamaged.text)
        checks.settle(t.post.key);
    });
    this.modules.restoreDatabasesWith((t, u, v) => this.restoreDatabaseAsync(t, u, v, checks), t => this.findRestorableAsync(t));
    this.methods.register(ShellMethods.restoreDatabase, new RestoreDatabaseMethod(
      this.work, (t, u, v, w) => this.askRestoreAsync(t, u, v, w), t => this.requestStop(t)));
    await processes.cleanUpAsync();
    await this.modules.activateAsync(settings, processes, this.timeline, () => !this.isStopping);
    if (!this.isStopping)
      await processes.endLastingExceptAsync(this.modules.activeModuleIds);
    return checks;
  }

  private async restoreDatabaseAsync(moduleId: string, migrations: readonly Migration[], settles: boolean, checks: BackupChecks): Promise<void> {
    const directory = this.lock.dataDirectory;
    const file = directory.locateModuleDatabase(moduleId);
    if (!await RestoreRequest.isWaitingAsync(file))
      return;
    if (!settles)
      throw new RestoreUnsettledException(file);
    const source = new RestoreSource(moduleId, directory.backupsFolder, path.dirname(file), migrations, t => checks.checkCopyAsync(t, checks.signal));
    const restore = new DatabaseRestore(file, source, checks.signal, this.log.diagnostics);
    let outcome = new RestoreOutcome(null, []);
    await this.progress.reportWhileAsync(Resources.restoreActivity, async () => {
      outcome = await restore.runAsync();
    });
    this.tellRestoreOutcome(moduleId, outcome);
    await restore.finishAsync();
  }

  private tellRestoreOutcome(moduleId: string, outcome: RestoreOutcome): void {
    const isFailed = !Object.isNull(outcome.failure);
    const texts = [
      ...isFailed ? [RestoreFailureText.of(outcome.failure)] : [],
      ...outcome.foundFolders.length > 0 ? [Resources.formatRestoreFoundText(outcome.foundFolders)] : []
    ];
    if (texts.length === 0)
      return;
    const name = this.nameOf(moduleId);
    this.notifications.post(new NotificationPost(
      ShellNotifications.databaseNotRestored, moduleId, isFailed ? Resources.formatDatabaseNotRestoredTitle(name) : Resources.formatRestoreFoundTitle(name),
      texts.join(Resources.textSeparator), isFailed ? NotificationSeverity.Error : NotificationSeverity.Warning, null, [], null));
  }

  private async findRestorableAsync(moduleId: string): Promise<string | null> {
    const folder = this.lock.dataDirectory.backupsFolder;
    try {
      return (await BackupRetention.listOwnCheckedAsync(folder, moduleId)).at(0)?.moment.toISOString() ?? null;
    }
    catch (error) {
      this.log.diagnostics.write(Resources.formatBackupsNotListed(folder, String(error)));
      return null;
    }
  }

  private async askRestoreAsync(moduleId: string, madeAt: Date, confirm: () => void, accept: () => void): Promise<boolean> {
    let isAsked = false;
    await this.modules.runBetweenSwitchesAsync(async () => {
      if (!this.modules.restorableModuleIds.has(moduleId))
        return;
      const directory = this.lock.dataDirectory;
      const database = directory.locateModuleDatabase(moduleId);
      const backup = (await BackupRetention.listOwnCheckedAsync(directory.backupsFolder, moduleId)).find(t => t.moment.getTime() === madeAt.getTime());
      if (Object.isUndefined(backup))
        return;
      const request = new RestoreRequest(backup.name, Resources.formatTimestamp(new Date()));
      const protectAsync = (): Promise<void> => RestoreSources.protectAsync(path.join(directory.backupsFolder, backup.name), request.stamp);
      isAsked = await request.askAsync(database, protectAsync, confirm, accept, this.log.diagnostics);
      if (!isAsked)
        return;
      await FileFlush.flushFolderAsync(path.dirname(database)).catch((error: unknown) => {
        this.log.diagnostics.write(Resources.formatRestoreRequestNotFlushed(database, String(error)));
      });
    });
    return isAsked;
  }

  private registerShellFacilities(database: ShellDatabase): SettingsService {
    database.shellSaves.start();
    const store = new WindowStateStore(database, this.log.diagnostics);
    this.windowStates = store;
    const product = ProductInfo.current;
    const definitions = [
      ...ShellSettings.definitionsFor(this.platform, product, this.modules.hasToolUpdates),
      ...this.modules.settingDefinitions.map(t => product.withHiddenOptions(product.withAppDefault(t)))
    ];
    const settings = new SettingsService(database, definitions, this.log.diagnostics, product.hiddenSettings(definitions, this.platform),
      definitions.map(t => t.name).filter(t => product.isFixed(t)));
    KeyBindingMoves.move(settings, this.declarations);
    const changed = this.events.declare(ShellEvents.settingsChanged);
    this.notificationSettings = new NotificationSettings(settings);
    settings.onChanged(t => {
      changed.publish(t.toJson());
      if (this.notificationSettings.isNotificationSetting(t.key.name.text))
        this.notifications.republish();
    });
    this.methods.register(ShellMethods.settings, new SettingsReadMethod(settings));
    this.methods.register(ShellMethods.readSetting, new SettingReadMethod(settings));
    const unsaved = new UnsavedSettings(this.notifications, this.platform);
    this.unsaved = new UnsavedSettingsRecord(path.join(this.lock.dataDirectory.logsFolder, Resources.unsavedSettingsFileName), settings, unsaved, this.log.diagnostics);
    this.methods.register(ShellMethods.setSetting, new SettingWriteMethod(settings, unsaved));
    this.methods.register(ShellMethods.resetSetting, new SettingResetMethod(settings, unsaved));
    this.settings = settings;
    this.learnDevice();
    this.methods.register(ShellMethods.readWindowBounds, new WindowStateReadMethod(store, WindowStateKind.Bounds));
    this.methods.register(ShellMethods.writeWindowBounds, new WindowStateWriteMethod(store, WindowStateKind.Bounds));
    this.methods.register(ShellMethods.readWindowLayout, new WindowStateReadMethod(store, WindowStateKind.Layout));
    this.methods.register(ShellMethods.writeWindowLayout, new WindowStateWriteMethod(store, WindowStateKind.Layout));
    this.methods.register(ShellMethods.writeWindowLayouts, new WindowStateWriteTogetherMethod(store, WindowStateKind.Layout));
    this.methods.register(ShellMethods.forgetWindowState, new WindowStateForgetMethod(store));
    this.methods.register(ShellMethods.notifications, new NotificationsMethod(this.notifications, this.notificationSettings, () => this.openWindow()));
    this.methods.register(ShellMethods.postNotification, new PostNotificationMethod(this.notifications, this.modules.notificationPolicy));
    this.methods.register(ShellMethods.dismissNotification, new DismissNotificationMethod(this.notifications));
    this.methods.register(ShellMethods.markNotificationsRead, new MarkNotificationsReadMethod(this.notifications));
    this.methods.register(ShellMethods.clearNotifications, new ClearNotificationsMethod(this.notifications));
    this.modules.tools.permissions.open(new RememberedPermissionStore(database, randomUUID, () => new Date(), this.log.diagnostics, t => this.tellPermissionsOwed(t)));
    this.secrets.open(new SecretTable(database, this.log.diagnostics));
    this.methods.register(ShellMethods.saveSecret, new SaveSecretMethod(this.secrets));
    this.methods.register(ShellMethods.removeSecret, new RemoveSecretMethod(this.secrets));
    this.methods.register(ShellMethods.secretStatus, new SecretStatusMethod(this.secrets));
    const recent = new RecentCommandsStore(database, this.log.diagnostics);
    this.recentCommands = recent;
    this.methods.register(ShellMethods.recentCommands, new RecentCommandsMethod(recent));
    this.methods.register(ShellMethods.recordCommand, new RecordCommandMethod(recent, this.events.declare(ShellEvents.recentCommandsChanged)));
    return settings;
  }

  private async listenAsync(platform: string): Promise<Endpoint> {
    if (platform === Resources.windowsPlatform)
      return this.server.listenTcpAsync();

    const folder = this.lock.dataDirectory.discoveryFolder;
    await FolderCreation.createAsync(folder, Resources.privateFolderMode);
    return this.server.listenSocketAsync(this.lock.dataDirectory.runtimeSocket);
  }

  private async answerSettingsAsync(): Promise<void> {
    if (!this.server.isChangingSettings)
      return;
    this.modules.tools.permissions.end();
    void this.database?.shellSaves.finishAsync();
    await this.server.settingsAnsweredAsync();
  }

  private async stopAsync(): Promise<void> {
    this.isStopping = true;
    this.server.stopAdmitting();
    this.idle[Symbol.dispose]();
    this.unreached[Symbol.dispose]();
    this.launcher?.[Symbol.dispose]();
    const steps = new CleanupSteps(this.log);
    if (this.server.sessionCount === 0)
      await steps.runAsync(() => this.server.closeAsync());
    await steps.runAsync(() => this.progress.endAsync());
    await steps.runAsync(() => this.errorsCap?.[Symbol.asyncDispose]());
    await steps.runAsync(() => this.preparation?.[Symbol.dispose]());
    await steps.runAsync(() => this.grants.dispose());
    await steps.runAsync(() => this.work.cancelAll());
    await steps.runAsync(() => this.quit.endAsync());
    let endsLasting = false;
    await steps.runAsync(() => {
      endsLasting = this.preparation?.isUpdating === true || (this.quit.hasQuit && !this.keepsTerminalsOnQuit);
    });
    await steps.runAsync(() => this.answerSettingsAsync());
    await steps.runAsync(() => this.server.closeAsync());
    await Promise.allSettled([this.movingAside]);
    await steps.runAsync(() => this.daily.end());
    await steps.runAsync(() => this.modules.deactivateAsync());
    await steps.runAsync(() => this.checks?.endAsync());
    await steps.runAsync(() => this.backupWork);
    await steps.runAsync(() => this.processes?.stopAllAsync(endsLasting));
    await steps.runAsync(() => Object.isNull(this.discovery) ? null : this.publisher.withdrawAsync(this.discovery));
    await steps.runAsync(() => this.modules.tools.permissions.end());
    await steps.runAsync(() => this.recentCommands?.end());
    await steps.runAsync(() => this.windowStates?.[Symbol.asyncDispose]());
    await steps.runAsync(() => this.processes?.saveRecordsAsync());
    await steps.runAsync(() => this.database?.shellSaves.endAsync());
    await steps.runAsync(() => this.database?.close());
    await steps.runAsync(() => this.unsaved?.saveAsync());
    await steps.runAsync(() => RuntimeHost.closeAsync(this.log, this.copyRecord));
    await steps.runAsync(() => this.recorder.releaseAsync());
    steps.complete();
  }
}
