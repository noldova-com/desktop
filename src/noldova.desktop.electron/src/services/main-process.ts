/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import type { JsonObject, JsonValue } from "@noldova/context.json";
import {
  CommandRun, type Event, FailureCode, FileGrantsEnded, type Notification, QualifiedName, type RuntimeHandover, ShellEvents, ShellMethods, type WebViewAction, WindowClosed, WindowKeyList
} from "@noldova/desktop.protocol";
import {
  AppImageSource,
  DataDirectory,
  DataDirectoryLocator,
  DataFolder,
  DeviceFolder,
  DiagnosticRedactor,
  Installation,
  LaunchSettings,
  type ProductTrayItem,
  RunningTerminalHost,
  RuntimeBuild,
  RuntimeEntry,
  ShellCommands,
  ShellSettings,
  StartupTimeline
} from "@noldova/desktop.runtime";

import { UnusableFolderException } from "../exceptions/unusable-folder.exception.js";
import type { IMainProcessEnvironment } from "../interfaces/i-main-process-environment.js";
import type { IMainProcessOptions } from "../interfaces/i-main-process-options.js";
import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import type { IApplicationHost } from "../interfaces/i-application-host.js";
import type { IElectron } from "../interfaces/i-electron.js";
import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";
import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";
import type { IRuntimeLauncher } from "../interfaces/i-runtime-launcher.js";
import type { IUpdateCheckLock } from "../interfaces/i-update-check-lock.js";
import type { ICreatedUpdater } from "../interfaces/i-created-updater.js";
import type { IUpdateSetup } from "../interfaces/i-update-setup.js";
import { UpdateFeedAddress } from "../models/update-feed-address.js";
import { UpdateStatus } from "../models/update-status.js";
import { MainProcessFailureKind } from "../enums/main-process-failure-kind.js";
import { MicrophoneEnd } from "../enums/microphone-end.js";
import { StartupStateKind } from "../enums/startup-state-kind.js";
import { UpdateStateKind } from "../enums/update-state-kind.js";
import { KnownDevice } from "../models/known-device.js";
import { LaunchFolder } from "../models/launch-folder.js";
import { MainProcessPhase } from "../models/main-process-phase.js";
import { MainProcessSettings } from "../models/main-process-settings.js";
import { ScreenArea } from "../models/screen-area.js";
import { TaskbarIdentity } from "../models/taskbar-identity.js";
import type { StartupState } from "../models/startup-state.js";
import { TranslucencySupport } from "../models/translucency-support.js";
import { WindowRegistry } from "../models/window-registry.js";
import { WindowState } from "../models/window-state.js";
import { Resources } from "../resources.js";
import { AgentController } from "./agent-controller.js";
import { AppIcons } from "./app-icons.js";
import { AppImageEnvironment } from "./app-image-environment.js";
import { AppSurfaceFeed } from "./app-surface-feed.js";
import { AppearanceKeeper } from "./appearance-keeper.js";
import { ApplicationMenu } from "./application-menu.js";
import { DesktopTheme } from "./desktop-theme.js";
import { DeviceSettingFollower } from "./device-setting-follower.js";
import { DeviceState } from "./device-state.js";
import { EngineComponents } from "./engine-components.js";
import { FileOriginStorage } from "./file-origin-storage.js";
import { GraphicsStarts } from "./graphics-starts.js";
import { InstallFolderMove } from "./install-folder-move.js";
import { IpcRouter } from "./ipc-router.js";
import { KeepAwakeController } from "./keep-awake-controller.js";
import { KeyringNotice } from "./keyring-notice.js";
import { BrowserLinks } from "./browser-links.js";
import { LaunchFile } from "./launch-file.js";
import { LaunchLink } from "./launch-link.js";
import { LaunchPath } from "./launch-path.js";
import { LauncherEntries } from "./launcher-entries.js";
import { KeptMainProcessLog } from "./kept-main-process-log.js";
import { KeptTexts } from "./kept-texts.js";
import { LayoutKeeper } from "./layout-keeper.js";
import { DeveloperToolsPlaceStore } from "./developer-tools-place-store.js";
import { LocalWindowStateStore } from "./local-window-state-store.js";
import { MainProcessLog } from "./main-process-log.js";
import { MainProcessRecovery } from "./main-process-recovery.js";
import { MainProcessServices } from "./main-process-services.js";
import { MainProcessTray } from "./main-process-tray.js";
import { MainProcessUpdateHost } from "./main-process-update-host.js";
import { MainProcessUpdates } from "./main-process-updates.js";
import { MicrophoneConsent } from "./microphone-consent.js";
import { MicrophoneControl } from "./microphone-control.js";
import { NotificationBlock } from "./notification-block.js";
import { OpenWindow } from "./open-window.js";
import type { PathCommand } from "./path-command.js";
import { PageLanguages } from "./page-languages.js";
import { QuitControl } from "./quit-control.js";
import { QuitQuestionBox } from "./quit-question-box.js";
import { RefusedStart } from "./refused-start.js";
import { RestartArguments } from "./restart-arguments.js";
import { RuntimeCaller } from "./runtime-caller.js";
import { RuntimeEvents } from "./runtime-events.js";
import { RuntimeRequests } from "./runtime-requests.js";
import { RuntimeStartup } from "./runtime-startup.js";
import { SenderPolicy } from "./sender-policy.js";
import { SentNotificationHost } from "./sent-notification-host.js";
import { SharedFileServer } from "./shared-file-server.js";
import { SiteGate } from "./site-gate.js";
import { SpellChecker } from "./spell-checker.js";
import { SpellingDictionaries } from "./spelling-dictionaries.js";
import { SystemNotifier } from "./system-notifier.js";
import { TabMoves } from "./tab-moves.js";
import { TerminalRelaunch } from "./terminal-relaunch.js";
import { UpdateTargetConnector } from "./update-target-connector.js";
import { WebViewBridge } from "./web-view-bridge.js";
import { WindowControls } from "./window-controls.js";
import { WindowFactory } from "./window-factory.js";
import { WindowList } from "./window-list.js";
import { WindowPageServer } from "./window-page-server.js";
import { WindowPlacement } from "./window-placement.js";
import { WindowRecovery } from "./window-recovery.js";
import { WindowStorageRecord } from "./window-storage-record.js";
import { WindowTextLog } from "./window-text-log.js";

export class MainProcess {
  private static readonly UNOWNED_STATES: readonly StartupStateKind[] = [StartupStateKind.Connecting, StartupStateKind.Closing, StartupStateKind.PreShellData, StartupStateKind.LeftoverRuntime, StartupStateKind.Failed];

  private readonly options: IMainProcessOptions;
  private readonly launchArguments: readonly string[];
  private readonly windows: WindowRegistry;
  private readonly phase: MainProcessPhase;
  private readonly device: KnownDevice;
  private readonly factory: WindowFactory;
  private readonly appearance: AppearanceKeeper;
  private readonly notifier: SystemNotifier;
  private readonly startup: RuntimeStartup;
  private readonly runtime: RuntimeCaller;
  private readonly placement: WindowPlacement;
  private readonly list: WindowList;
  private readonly tabMoves: TabMoves;
  private readonly layout: LayoutKeeper;
  private readonly quits: QuitControl;
  private readonly deviceState: DeviceState;
  private readonly notificationBlock: NotificationBlock;
  private readonly trays: MainProcessTray;
  private readonly surface: AppSurfaceFeed;
  private readonly agents: AgentController;
  private readonly awake: KeepAwakeController;
  private readonly launcher: LauncherEntries;
  private readonly updates: MainProcessUpdates;
  private readonly webViews: WebViewBridge;
  private readonly services: MainProcessServices;
  private readonly controls: WindowControls;
  private readonly router: IpcRouter;
  private readonly microphone: MicrophoneControl | null;
  private readonly microphoneConsent: MicrophoneConsent | null;
  private readonly events: RuntimeEvents;
  private readonly earlyEvents: Event[] = [];
  private readonly openPaths: string[] = [];
  private readonly laterPaths: string[] = [];
  private readonly entryStarts: (readonly string[])[] = [];
  private readonly policy: SenderPolicy;
  private isReleased: boolean = false;
  private isDockHidden: boolean = false;

  private constructor(options: IMainProcessOptions) {
    const { electron, process, settings, installation, log } = options;
    this.options = options;
    this.launchArguments = options.argv.filter(t => Resources.handoverArguments.some(u => t.startsWith(u)));
    const launchPath = settings.isManyWindows && settings.platform !== Resources.macPlatform
      ? LaunchPath.find(options.argv, options.isPackaged, AppImageEnvironment.locateStartFolder(process))
      : null;
    if (!Object.isNull(launchPath) && !this.isLinked(launchPath))
      this.openPaths.push(launchPath);
    const policy = new SenderPolicy(settings.windowUrl);
    this.policy = policy;
    this.windows = new WindowRegistry(policy);
    this.phase = new MainProcessPhase();
    this.device = new KnownDevice();
    this.factory = new WindowFactory(settings, policy, electron, options.taskbar, options.icons, new WindowPageServer(settings.windowFolder, t => log.writeKept(t)),
      () => this.webViews.host, t => log.writeKept(t), options.timeline.isOn, options.fixedSettings);
    this.appearance = new AppearanceKeeper(options.createDeviceFile(options.deviceFolder, Resources.appearanceFile), this.factory, options.theme, t => log.write(t));
    const notifications = new SentNotificationHost(electron.notifications, () => void this.notificationBlock.noteSentAsync());
    this.notifier = new SystemNotifier(notifications, log, () => options.icons.notification, () => this.windows.isAnyFocused, t => this.openNotification(t));
    const updateHost = new MainProcessUpdateHost(process.processId, installation, () => this.updates, () => this.saveForUpdateAsync(), () => this.exitNow());
    this.startup = new RuntimeStartup(options.launcher, t => this.publish(t), t => this.handOver(t), Resources.workWaitInterval, t => this.forward(t), t => log.write(t), Date.now, (t, signal) => delay(t, undefined, { signal }), updateHost,
      t => electron.shell.showItemInFolder(t));
    this.runtime = new RuntimeCaller(() => this.startup.connection);
    const createWindowState = (window: string): LocalWindowStateStore =>
      new LocalWindowStateStore(
        options.createDeviceFile(options.deviceFolder, Resources.formatInstanceFile(Resources.formatWindowStateFile(window), settings.isElevated)),
        t => log.write(t));
    this.placement = new WindowPlacement(createWindowState, this.startup, this.device, t => log.write(t));
    this.list = new WindowList(options.createDeviceFile(options.deviceFolder, Resources.formatInstanceFile(Resources.windowListFile, settings.isElevated)), t => log.write(t),
      settings.isManyWindows);
    this.quits = new QuitControl({
      startup: this.startup,
      runtime: this.runtime,
      phase: this.phase,
      windows: this.windows,
      dialog: electron.dialog,
      keepsRunningWithoutWindows: () => this.keepsRunningWithoutWindows(),
      findPromptAsync: () => this.findPromptAsync(),
      findPrompt: () => this.findOpenPrompt(),
      quit: () => electron.app.quit(),
      exit: () => this.exit(),
      exitNow: () => this.leaveNow(),
      whenRestartedAsync: () => this.updates.restart.whenRestartedAsync()
    }, t => log.write(t));
    this.deviceState = new DeviceState(options.createDeviceFile(options.deviceFolder, Resources.formatInstanceFile(Resources.deviceStateFile, settings.isElevated)), t => log.write(t));
    this.notificationBlock = new NotificationBlock(electron.notifications, this.deviceState, t => log.write(t),
      t => this.windows.sendToAll(Resources.notificationsBlockedChannel, t));
    this.trays = new MainProcessTray(options, {
      deviceState: this.deviceState,
      windows: this.windows,
      runtime: this.runtime,
      device: this.device,
      notifier: this.notifier,
      notifications,
      open: () => this.reopen(),
      openNewWindow: () => this.openPath(null),
      openNotification: t => this.openWaiting(t.post.open, this.findPoster(t)),
      openWaiting: t => this.openWaiting(t),
      stopAgents: () => void this.agents.stopAsync(Resources.stopSourceTray),
      stopAgentsByKeyAsync: t => this.agents.stopAsync(Resources.formatStopSourceKey(t.label(process.platform))),
      resumeAgents: () => void this.agents.runCommandAsync(ShellCommands.resumeAgentControl),
      restartToUpdate: () => void this.updates.bridge.act(Resources.updateRestartAction),
      quit: () => electron.app.quit(),
      runCommand: t => void this.agents.runCommandAsync(t),
      followTrayIcon: t => this.followTrayIcon(t),
      followHideDock: () => this.followDock()
    });
    this.surface = new AppSurfaceFeed(process.platform, process.processId, (method, payload) => this.runtime.callAsync(method, payload), t => log.write(t));
    this.surface.receiveStopKey(this.trays.offeredStopKey);
    const keyBindings = new DeviceSettingFollower(ShellSettings.keyBindings, {}, t => this.runtime.callAsync(ShellMethods.readSetting, t.toJson()),
      t => this.followKeyBindings(t), t => log.write(t));
    this.agents = new AgentController(this.runtime, this.trays.stopKey, this.trays.tray, keyBindings, t => log.write(t));
    this.awake = new KeepAwakeController(electron.powerSaveBlocker, this.runtime, t => log.write(t));
    this.launcher = new LauncherEntries(options, this.trays.tray, this.runtime,
      options.createDeviceFile(options.deviceFolder, Resources.launcherEntriesFile), () => this.openPath(null), t => this.openWaiting(t));
    this.updates = new MainProcessUpdates(options, {
      host: updateHost,
      startup: this.startup,
      windows: this.windows,
      phase: this.phase,
      deviceState: this.deviceState,
      tray: this.trays.tray,
      runtime: this.runtime,
      device: this.device,
      launchArguments: this.launchArguments,
      handoverFolders: MainProcess.readHandoverFolders(process, options.argv),
      findPromptAsync: () => this.findPromptAsync()
    });
    this.services = new MainProcessServices(options, this.windows, this.runtime, this.device);
    this.webViews = new WebViewBridge(options, this.windows, this.runtime, this.services.shellOpener,
      this.services.engineFolder, this.services.protectedStorage, () => this.phase.isReady && !Object.isNull(this.startup.connection), this.services.fileDialogs,
      new KeyringNotice(process.platform, this.services.protectedStorage, this.deviceState, electron.app.commandLine, process.programs, process.env),
      new DeveloperToolsPlaceStore(
        options.createDeviceFile(options.deviceFolder, Resources.formatInstanceFile(Resources.formatWindowStateFile(Resources.developerToolsPlace), settings.isElevated)),
        t => log.write(t)), (windowId, stroke) => this.surface.findCommand(windowId, stroke), t => this.controls.focusWindow(t));
    this.controls = new WindowControls(electron.menu, settings, this.windows, options.spelling, t => log.write(t), () => this.openAbout(),
      () => this.webViews.host.closeFocusedPopUp());
    this.layout = new LayoutKeeper(this.windows, this.runtime, this.device, t => log.write(t));
    const { microphone } = electron;
    this.microphoneConsent = Object.isUndefined(microphone) || settings.platform === Resources.linuxPlatform
      ? null
      : new MicrophoneConsent(options.createDeviceFile(options.deviceFolder, Resources.formatInstanceFile(Resources.microphoneConsentFile, settings.isElevated)), microphone.receiver, () => microphone.readOwnerAsync(options.deviceFolder), t => log.write(t));
    this.microphone = Object.isUndefined(microphone) || Object.isNull(this.microphoneConsent)
      ? null
      : new MicrophoneControl(microphone, this.windows, this.runtime, () => this.microphoneConsent?.isGiven === true && !this.quits.isQuitting && !this.phase.isExiting, t => log.write(t));
    this.tabMoves = new TabMoves({
      windows: this.windows,
      layout: this.layout,
      sessions: this.webViews.sessions,
      clears: this.webViews.host.clears,
      hold: (source, panes) => this.webViews.host.holdForMove(source.window.webContents.id, panes),
      openAt: (source, key, x, y) => this.openWithTabs(source, key, x, y),
      close: key => this.windows.all.find(t => t.key === key)?.window.destroy(),
      isListedAsync: key => this.list.isSavedAsync(key),
      knowsPlaces: () => !this.isWayland(),
      log: t => log.write(t)
    });
    this.router = new IpcRouter(electron.ipcMain, this.windows, {
      appearance: this.appearance,
      spelling: options.spelling,
      trayHosts: this.trays.hosts,
      notificationBlock: this.notificationBlock,
      controls: this.controls,
      textLog: new WindowTextLog(t => log.write(t), options.timeline),
      startup: this.startup,
      layout: this.layout,
      requests: new RuntimeRequests(this.windows, this.runtime, this.device, this.notifier, t => log.write(t)),
      runtime: this.runtime,
      clipboard: this.services.clipboard,
      shellOpener: this.services.shellOpener,
      fileDialogs: this.services.fileDialogs,
      fileOriginStorage: new FileOriginStorage(t => electron.createWindow(t), new URL(Resources.fileOriginStorageFile, import.meta.url).href, t => log.write(t)),
      windowStorage: new WindowStorageRecord(options.createDeviceFile(options.profileFolder, Resources.formatInstanceFile(Resources.windowStorageFile, settings.isElevated)), t => log.write(t)),
      keptTexts: new KeptTexts(options.createDeviceFile(options.deviceFolder, Resources.formatInstanceFile(Resources.keptTextsFile, settings.isElevated)), t => log.write(t),
        t => this.quits.flow.refresh(t), t => this.windows.all.some(u => u.key === t)),
      commandInstaller: this.services.commandInstaller,
      surface: this.surface,
      webViews: this.webViews.host,
      webViewDownloads: this.webViews.downloads,
      microphone: this.microphone,
      readUpdate: () => this.updates.bridge.status,
      actOnUpdate: t => this.updates.bridge.act(t),
      answerQuit: (open, choice, number) => this.answerQuit(open, choice, number),
      openWindowFrom: t => this.openFrom(t),
      tabMoves: this.tabMoves,
      placeLayer: (open, name, place) => this.factory.placeLayer(open.window, name, place),
      quit: () => electron.app.quit(),
      browserDefaults: (open, moduleId, ask) => {
        const browser = this.options.electron.browser;
        if (Object.isUndefined(browser) || browser.moduleId !== moduleId || this.quits.isQuitting || this.phase.isExiting)
          return null;
        return browser.defaultsAsync(ask && open.window.isFocused() && this.options.isPackaged && !this.options.settings.isElevated, message => this.options.log.write(message));
      },
      takeBrowserLinks: (open, moduleId) => {
        const { links, sites } = this.options;
        if (Object.isNull(links) || electron.browser?.moduleId !== moduleId || this.windows.last !== open || !sites.isOpen || this.quits.isQuitting)
          return [];
        return this.webViews.host.deliverLinks(open.window.webContents.id, links.take());
      },
      takeOpenPath: (open, hasOpener) => this.takeOpenPath(open, hasOpener)
    });
    this.events = new RuntimeEvents(this.windows, this.device, {
      notifier: this.notifier,
      tray: this.trays.tray,
      quit: this.quits.coordinator,
      agents: this.agents,
      awake: this.awake,
      launcher: this.launcher,
      secrets: this.services.secrets,
      trash: this.services.trash,
      trayIcon: this.trays.icon,
      hideDock: this.trays.hideDock,
      keyBindings,
      updateChecks: this.updates.checks,
      answerWebView: t => void this.webViews.answerAsync(t),
      blockWebViewPorts: t => void this.webViews.blockPortsAsync(t),
      loseMicrophoneReceiver: t => this.microphone?.loseReceiver(t),
      quitForRuntime: () => this.quits.quitForRuntime()
    }, t => log.write(t));
  }

  public static async startAsync(
    electron: IElectron,
    process: IMainProcessEnvironment,
    moduleUrl: string,
    createLauncher: (settings: LaunchSettings, installation: Installation, log: (text: string) => void) => IRuntimeLauncher,
    readDeviceAsync: (folder: string) => Promise<string>,
    createDeviceFile: (folder: string, fileName: string) => IDeviceFileStore,
    createPathCommand: (executablePath: string) => PathCommand,
    recordMainProcessAsync: (installation: Installation) => Promise<boolean>,
    readUpdateFeed: () => string | null,
    createUpdater: (installation: Installation, feed: string, logsFolder: string, log: (text: string) => void) => IUpdateSetup | null,
    createUpdateLock: (installation: Installation, log: (text: string) => void) => IUpdateCheckLock,
    tray: readonly ProductTrayItem[] | null = null,
    isManyWindows: boolean = false,
    offersAgentControl: boolean = true,
    isTrayIconOnByDefault: boolean = process.platform !== Resources.macPlatform,
    offersWindowOpacity: boolean = false,
    fixedSettings: JsonObject = {}): Promise<void> {
    const timeline = StartupTimeline.take(process.env);
    const recovery = new MainProcessRecovery(electron.app, electron.dialog, process.errorOutput, new DiagnosticRedactor(process.homeFolder));
    TerminalRelaunch.forgetConsole(process);
    PageLanguages.restore(process.env);
    process.onUncaughtException(t => recovery.receive(t, MainProcessFailureKind.UncaughtException));
    process.onUnhandledRejection(t => recovery.receive(t, MainProcessFailureKind.UnhandledRejection));
    electron.app.setName(Resources.applicationName);
    const moduleDirectory = dirname(fileURLToPath(moduleUrl));
    const isPackaged = MainProcess.isPackagedBuild(electron, process);
    const program = AppImageSource.locateProgram(process.env, process.execPath);
    const restartArguments = new RestartArguments(MainProcess.locateRestartFolder(process, isPackaged), program, process.platform);
    const unread: unknown[] = [];
    const kept = isPackaged ? restartArguments.read(RuntimeBuild.identity.productVersion, Date.now(), t => unread.push(t)) : [];
    const takesLogins = process.hasAgents?.() === false;
    const link = LaunchLink.read(process.argv, takesLogins);
    const options = link?.options ?? process.argv;
    const handedOver = options.some(t => Resources.handoverArguments.some(u => t.startsWith(u))) ? [] : kept;
    const argv = [...options, ...handedOver];
    const elevationFailures: string[] = [];
    const isElevated = MainProcess.readElevation(process, elevationFailures);
    const personal = DataDirectoryLocator.locate(
      isPackaged,
      process.env,
      process.homeFolder,
      join(moduleDirectory, ...Resources.repositoryRootSegments),
      MainProcess.readFolderArgument(process, argv, Resources.dataDirectoryArgument));
    const dataDirectory = isElevated ? new DataDirectory(Resources.formatElevatedFolder(personal.root)) : personal;
    DataFolder.close(dataDirectory.root, process.platform);
    const userData = MainProcess.readFolderArgument(process, argv, Resources.userDataArgument);
    const profile = isElevated && !Object.isUndefined(userData)
      ? Resources.formatElevatedFolder(userData)
      : MainProcess.readFolderArgument(process, handedOver, Resources.userDataArgument);
    if (Object.isUndefined(userData))
      MainProcess.keepProfileIn(electron, dataDirectory.root, dataDirectory.profileFolder);
    else if (!Object.isUndefined(profile))
      MainProcess.keepProfileIn(electron, profile, profile);
    const log = new MainProcessLog(dataDirectory, process.errorOutput, new DiagnosticRedactor(process.homeFolder, [Resources.applicationName]));
    timeline.attach(t => log.writeKept(t));
    timeline.mark(Resources.startupLogOpened);
    for (const failure of unread)
      log.write(Resources.formatRestartArgumentsUnread(String(failure)));
    for (const failure of elevationFailures)
      log.write(failure);
    if (isElevated)
      log.write(Resources.formatRunningElevated(dataDirectory.root));
    const sites = SiteGate.read(electron.app.commandLine, existsSync);
    const profileFolder = profile ?? userData ?? dataDirectory.profileFolder;
    const links = Object.isUndefined(electron.browser) ? null : new BrowserLinks(profileFolder, () => log.write(Resources.browserLinkFailure), takesLogins);
    let notify = (): void => undefined;
    if (!Object.isNull(links)) {
      if (process.platform === Resources.macPlatform) {
        let isStarting = true;
        void electron.app.whenReady().then(() => {
          isStarting = false;
        });
        electron.browser?.listen(address => {
          if (links.keep(address, isStarting))
            notify();
        });
      }
      const file = Object.isNull(link) && process.platform !== Resources.macPlatform
        ? LaunchPath.find(process.argv, isPackaged, AppImageEnvironment.locateStartFolder(process)) : null;
      for (const address of link?.addresses ?? (Object.isNull(file) ? [] : [file]))
        links.keep(address, true);
    }
    const refused = new RefusedStart(electron.app, electron.dialog, process, log, profileFolder);
    if (!MainProcess.prepareBeforeReady(electron, process, log, links?.files)) {
      await refused.endAsync();
      return;
    }
    timeline.mark(Resources.startupInstanceLockHeld);
    if (await new InstallFolderMove(electron.app, electron.shell, process, log).runAsync(isPackaged, Resources.applicationName, Resources.installFolder))
      return;
    timeline.mark(Resources.startupInstallFolderChecked);
    if (isPackaged)
      await restartArguments.removeAsync().catch((failure: unknown) => log.write(Resources.formatRestartArgumentsNotForgotten(String(failure))));
    const ownLaunchSettings = new LaunchSettings(
      dataDirectory,
      process.execPath,
      RuntimeEntry.entryPath,
      timeline.pass({ ...process.env, [Resources.runAsNodeVariable]: Resources.runAsNodeValue }),
      process.platform);
    const launchSettings = isElevated ? ownLaunchSettings.withSettingsFrom(personal) : ownLaunchSettings;
    const presence = process.presence;
    const deviceFolder = MainProcess.locateDeviceFolder(process, argv);
    const installation = new Installation(Installation.locate(deviceFolder, program, process.platform), t => presence.isRunningAsync(t));
    const theme = new DesktopTheme(electron.theme, process.platform, process.programs, process.env, t => delay(t, undefined, { ref: false }));
    const icons = await AppIcons.locateAsync(join(moduleDirectory, ...Resources.repositoryRootSegments, ...Resources.iconFolderSegments), process.platform, theme);
    const taskbar = await TaskbarIdentity.createAsync(isPackaged, process.execPath, icons.window, fileURLToPath(moduleUrl), argv, process.workingDirectory);
    if (handedOver.length > 0)
      log.writeKept(Resources.formatRestartArgumentsTaken(handedOver));
    const writeLog = (text: string): void => log.write(text);
    const connector = new UpdateTargetConnector(installation.folder, t => Installation.locate(deviceFolder, t, process.platform),
      root => createLauncher(new LaunchSettings(root, launchSettings.executablePath, launchSettings.entryPath, launchSettings.environment, process.platform), installation, writeLog),
      presence,
      Date.now, delay, t => RunningTerminalHost.listAsync(t, writeLog), process.platform);
    const languages = process.platform === Resources.macPlatform
      ? []
      : await SpellingDictionaries.installAsync(join(moduleDirectory, ...Resources.repositoryRootSegments, ...Resources.dictionaryFolderSegments), profileFolder, t => log.write(t));
    const spelling = new SpellChecker(
      () => electron.session.defaultSession, languages, SpellingDictionaries.addressOf(profileFolder), process.platform, () => electron.app.getPreferredSystemLanguages(), t => log.write(t));
    const updater = MainProcess.createUpdater(readUpdateFeed, createUpdater, installation, isPackaged, dataDirectory, log, isElevated);
    timeline.mark(Resources.startupServicesCreated);
    const application = new MainProcess({
      links,
      electron,
      process,
      argv,
      restartArguments,
      settings: MainProcessSettings.fromModule(moduleDirectory, process.platform, isManyWindows, TranslucencySupport.isAvailable(process.platform, process.systemVersion, process.env),
        isElevated, offersWindowOpacity),
      taskbar,
      dataDirectory,
      profileFolder,
      refused,
      deviceFolder,
      isPackaged,
      log,
      timeline,
      launcher: createLauncher(launchSettings, installation, t => log.write(t)),
      theme,
      icons,
      spelling,
      sites,
      installation,
      presence,
      connector,
      updater,
      updateLock: createUpdateLock(installation, t => log.write(t)),
      tray,
      offersAgentControl,
      isTrayIconOnByDefault,
      fixedSettings,
      readDeviceAsync,
      createDeviceFile,
      createPathCommand,
      recordMainProcessAsync: () => recordMainProcessAsync(installation)
    });
    notify = () => application.notifyLinks();
    recovery.attach(log, () => application.services.shellOpener.openLogFolderAsync(), () => {
      try {
        application.release();
      }
      finally {
        log.flush();
      }
    });
    application.run();
  }

  private static addFeature(app: IApplicationHost, name: string, feature: string): void {
    const features = app.commandLine.getSwitchValue(name);
    app.commandLine.appendSwitch(name, features.length === 0 ? feature : Resources.formatFeatureList(features, feature));
  }

  private static prepareBeforeReady(electron: IElectron, process: IMainProcessEnvironment, log: MainProcessLog, files?: string[]): boolean {
    const app = electron.app;
    MainProcess.addFeature(app, Resources.enableFeaturesSwitch, MainProcess.readPartitioned(process, log)
      ? Resources.formatFeatureList(Resources.splitCacheFeature, Resources.partitionConnectionsFeature) : Resources.splitCacheFeature);
    if (!app.commandLine.hasSwitch(Resources.cacheSizeSwitch))
      app.commandLine.appendSwitch(Resources.cacheSizeSwitch, String(electron.webViews.cacheSize * Resources.bytesPerMegabyte));
    if (process.platform === Resources.windowsPlatform && !app.commandLine.hasSwitch(Resources.touchControlsSwitch))
      app.commandLine.appendSwitch(Resources.touchControlsSwitch, Resources.noTouchControls);
    const disabled = [Resources.failureReportsFeature, Resources.localNameFeature, Resources.looseCacheMatchFeature, Resources.signInFeature]
      .reduce((t, u) => Resources.formatFeatureList(t, u));
    MainProcess.addFeature(app, Resources.disableFeaturesSwitch, process.platform === Resources.linuxPlatform
      ? Resources.formatFeatureList(disabled, Resources.secretPortalFeature) : disabled);
    MainProcess.refuseCallNames(app);
    MainProcess.addFeature(app, Resources.disableBlinkFeaturesSwitch, Resources.absentPageFeatures);
    MainProcess.refuseBluetooth(app);
    if (!app.requestSingleInstanceLock(new LaunchFolder(AppImageEnvironment.locateStartFolder(process)).toJson(files)))
      return false;
    app.enableSandbox();
    electron.protocol.registerSchemesAsPrivileged([SharedFileServer.scheme, WindowPageServer.scheme,
      ...Object.isUndefined(electron.browser) ? [] : [{ scheme: Resources.savedPageScheme, privileges: { standard: true } }],
      ...Object.isUndefined(electron.microphone) ? [] : [electron.microphone.scheme]]);
    return true;
  }

  private run(): void {
    const { electron, settings, taskbar } = this.options;
    const app = electron.app;
    app.setAppUserModelId(taskbar.appId);
    if (settings.platform === Resources.linuxPlatform)
      app.setDesktopName(`${taskbar.appId}${Resources.mainProcessFileSuffix}`);
    const relaunch = TerminalRelaunch.find(this.options.process, this.options.argv, this.options.isPackaged, this.options.timeline.pass(this.options.process.env));
    if (Object.isNull(relaunch)) {
      this.listen();
      return;
    }
    app.releaseSingleInstanceLock();
    void relaunch.startAsync(() => app.whenReady(), this.options.links?.files ?? []).then(async () => {
      this.options.log.flush();
      await this.options.log.closeAsync();
      app.exit(Resources.quitExitCode);
    }, (error: unknown) => this.stayInTerminalAsync(error));
  }

  private async stayInTerminalAsync(error: unknown): Promise<void> {
    this.options.log.write(Resources.formatRelaunchFailed(String(error)));
    if (this.options.electron.app.requestSingleInstanceLock(new LaunchFolder(AppImageEnvironment.locateStartFolder(this.options.process)).toJson()))
      this.listen();
    else
      await this.options.refused.endAsync();
  }

  private listen(): void {
    const app = this.options.electron.app;
    app.on(Resources.secondInstanceEvent, (_event, argv, workingDirectory, additionalData) => {
      const links = this.options.links;
      if (!Object.isNull(links)) {
        let received = false;
        for (const file of LaunchFolder.filesOf(additionalData)) {
          if (links.keepHanded(file))
            received = true;
        }
        if (received) {
          this.notifyLinks();
          return;
        }
      }
      this.startAgain(argv, LaunchFolder.read(additionalData) ?? workingDirectory);
    });
    if (this.options.settings.isManyWindows)
      app.on(Resources.openFileEvent, (event, path) => {
        event.preventDefault();
        if (!this.isLinked(path))
          this.openPath(path);
      });
    app.on(Resources.beforeQuitEvent, (event: IPreventableEvent) => this.beforeQuit(event));
    app.on(Resources.windowAllClosedEvent, () => {
      if (!this.phase.isExiting && !this.keepsRunningWithoutWindows())
        app.quit();
    });
    if (this.options.settings.platform === Resources.linuxPlatform) {
      const starts = new GraphicsStarts(app.commandLine, t => delay(t), () => void this.quitWithoutGraphicsAsync());
      app.on(Resources.childProcessGoneEvent, (_event, details) => starts.note(details));
    }
    app.on(Resources.willQuitEvent, () => {
      this.release();
      this.startup.close();
      this.options.log.flush();
    });
    const barrier = this.passBarrierAsync();
    void app.whenReady().then(() => this.ready(barrier));
  }

  private async passBarrierAsync(): Promise<boolean> {
    const [isClear] = await Promise.all([this.updates.passAsync(), this.recordSelfAsync()]);
    this.options.timeline.mark(Resources.startupBarrierPassed);
    if (isClear) {
      this.options.timeline.mark(Resources.startupRuntimeStartBegun);
      void this.startup.startAsync();
    }
    return isClear;
  }

  private ready(barrier: Promise<boolean>): void {
    const { electron, log } = this.options;
    this.options.timeline.mark(Resources.startupElectronReady);
    if (!Object.isUndefined(electron.engineVersion))
      log.writeKept(Resources.formatEngineStarted(electron.engineVersion));
    void EngineComponents.watchAsync(electron.components, t => log.writeKept(t));
    PageLanguages.name(electron.app, this.options.settings.platform, this.options.process.env);
    this.options.spelling.start();
    this.webViews.host.hearScrollPhases();
    const session = electron.session.defaultSession;
    ApplicationMenu.install(electron.menu, this.options.settings, () => this.openAbout());
    electron.app.dock?.setIcon(this.options.icons.dock);
    const launcherStarted = this.launcher.startAsync();
    this.device.begin(this.options.readDeviceAsync(this.options.deviceFolder), t => log.write(t));
    session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.setPermissionCheckHandler(() => false);
    session.on(Resources.willDownloadEvent, (_event, item) => this.webViews.downloads.watch(item));
    this.services.engineFolder.remove(this.services.engineFolder.list());
    this.router.listen();
    void this.microphoneConsent?.readAsync();
    if (!Object.isNull(this.microphone))
      this.endMicrophoneWithTheScreen(this.microphone);
    if (this.options.settings.platform === Resources.macPlatform)
      electron.powerMonitor.on(Resources.shutdownEvent, () => this.quits.flow.hurry());
    electron.app.on(Resources.activateEvent, () => {
      if (this.phase.hasPassedBarrier && !this.isReleased && this.windows.size === 0 && !this.quits.isQuitting)
        this.restore();
    });
    void Promise.all([barrier, this.appearance.readAsync(), this.deviceState.readAsync(),
      this.readWindowsAsync(), launcherStarted]).then(([isClear, , state, saved]) => {
      if (this.phase.isExiting || this.isReleased)
        return;
      if (!isClear) {
        this.exitNow();
        return;
      }
      this.phase.hasPassedBarrier = true;
      this.trays.start(state);
      const last = this.restore(saved);
      this.handOpenPaths(last);
      for (const argv of [this.options.argv, ...this.entryStarts.splice(0)])
        MainProcess.giveCommand(last, this.launcher.findCommand(argv));
      this.options.timeline.mark(Resources.startupWindowsOpened);
      this.updates.start(state);
      this.enter(this.startup.current);
      for (const event of this.earlyEvents.splice(0))
        this.events.forward(event);
    });
  }

  private async recordSelfAsync(): Promise<void> {
    try {
      if (!await this.options.recordMainProcessAsync())
        this.options.log.write(Resources.formatMainProcessUnrecorded(Resources.updateHolderNotFound));
    }
    catch (error) {
      this.options.log.write(Resources.formatMainProcessUnrecorded(String(error)));
    }
  }

  private isWayland(): boolean {
    return this.options.settings.platform === Resources.linuxPlatform &&
      this.options.electron.app.commandLine.getSwitchValue(Resources.ozonePlatformSwitch) === Resources.waylandPlatform;
  }

  private async readWindowsAsync(): Promise<Map<string, WindowState | null>> {
    const saved = new Map<string, WindowState | null>();
    for (const key of await this.list.readAsync())
      saved.set(key, await this.placement.readStateAsync(key));
    return saved;
  }

  private restore(saved: ReadonlyMap<string, WindowState | null> = new Map()): OpenWindow {
    const last = this.list.lastKey;
    for (const key of this.list.all)
      if (key !== last)
        this.open(key, MainProcess.stateOf(saved, key));
    return this.open(last, MainProcess.stateOf(saved, last));
  }

  private static stateOf(saved: ReadonlyMap<string, WindowState | null>, key: string): WindowState | null {
    return saved.get(key) ?? null;
  }

  private openFrom(source: OpenWindow): boolean {
    if (!this.options.settings.isManyWindows || this.quits.isQuitting)
      return false;
    this.open(WindowList.createKey(), this.cascadeFrom(source));
    return true;
  }

  private openWithTabs(source: OpenWindow, key: string, x: number, y: number): boolean {
    if (!this.options.settings.isManyWindows || this.quits.isQuitting)
      return false;
    const { screen } = this.options.electron;
    this.open(key, TabMoves.placeAt(x, y, ScreenArea.of(source.window.getNormalBounds()), screen.getAllDisplays().map(t => ScreenArea.of(t.workArea)), ScreenArea.of(screen.getPrimaryDisplay().workArea)));
    return true;
  }

  private cascadeFrom(source: OpenWindow): WindowState {
    const { screen } = this.options.electron;
    return WindowState.cascadeFrom(ScreenArea.of(source.window.getNormalBounds()), screen.getAllDisplays().map(t => ScreenArea.of(t.workArea)),
      ScreenArea.of(screen.getPrimaryDisplay().workArea));
  }

  private notifyLinks(): void {
    if (Object.isNull(this.options.links) || this.phase.isExiting || this.isReleased || !this.phase.hasPassedBarrier)
      return;
    if (this.quits.flow.isQuitting) {
      void this.quits.flow.quitAsync().then(() => this.notifyLinks());
      return;
    }
    this.reopen();
    this.windows.last?.window.webContents.send(Resources.browserLinksWaitingChannel);
  }

  private startAgain(argv: readonly string[], startFolder: string): void {
    if (!Object.isNull(this.options.links) && LaunchLink.hasPayload(argv)) {
      this.notifyLinks();
      return;
    }
    if (LauncherEntries.isNamedIn(argv) && !this.phase.hasPassedBarrier) {
      this.entryStarts.push(argv);
      return;
    }
    const command = this.launcher.findCommand(argv);
    if (!Object.isNull(command)) {
      this.openWaiting(command);
      return;
    }
    const path = this.options.settings.platform === Resources.macPlatform ? null : LaunchPath.find(argv, this.options.isPackaged, startFolder);
    if (!Object.isNull(path) && this.isLinked(path)) {
      this.notifyLinks();
      return;
    }
    if (!this.options.settings.isManyWindows || this.options.settings.platform === Resources.macPlatform) {
      this.reopen();
      return;
    }
    if (this.phase.hasPassedBarrier)
      this.openPath(path);
    else if (!Object.isNull(path))
      this.laterPaths.push(path);
  }

  private isLinked(path: string): boolean {
    return !Object.isNull(this.options.links) && !Object.isNull(LaunchFile.addressOf(path));
  }

  private openPath(path: string | null): void {
    if (!this.phase.hasPassedBarrier) {
      if (!Object.isNull(path))
        this.openPaths.push(path);
      return;
    }
    if (!this.phase.isExiting && !this.isReleased && !this.quits.isQuitting)
      this.openNew(path);
  }

  private handOpenPaths(last: OpenWindow): void {
    const [first, ...rest] = this.openPaths.splice(0);
    if (!Object.isUndefined(first))
      last.giveOpenPath(first);
    for (const path of [...rest, ...this.laterPaths.splice(0)])
      this.openNew(path);
  }

  private openNew(path: string | null): void {
    const source = this.windows.last;
    const closed = Object.isNull(source) ? this.list.all.filter(t => this.layout.hasNoDocuments(t)) : [];
    const open = this.open(WindowList.createKey(), Object.isNull(source) ? null : this.cascadeFrom(source));
    for (const key of closed) {
      this.forget(key);
      this.webViews.sessions.dropWindow(key);
    }
    if (!Object.isNull(path))
      open.giveOpenPath(path);
  }

  private takeOpenPath(open: OpenWindow, hasOpener: unknown): string | null {
    const path = open.takeOpenPath();
    if (Object.isNull(path) || hasOpener === true)
      return path;
    this.options.log.write(Resources.formatOpenPathRefused(path));
    return null;
  }

  private forget(window: string): void {
    this.list.remove(window);
    void this.placement.forgetAsync(window);
    void this.layout.forgetAsync(window);
  }

  private open(key: string, saved: WindowState | null): OpenWindow {
    const { electron, process, log } = this.options;
    const window = this.factory.create(saved ?? WindowState.createDefault(ScreenArea.of(electron.screen.getPrimaryDisplay().workArea)), this.appearance.current,
      key);
    const contentsId = window.webContents.id;
    this.services.sharedFiles.serveOn(window.webContents.session);
    const open = new OpenWindow(window, electron.screen, new KeptMainProcessLog(log), this.quits.flow, this.options.settings.platform, this.isWayland(), key,
      electron.createCover(window));
    this.list.add(key);
    if (!Object.isNull(saved))
      this.placement.begin(open, saved);
    window.webContents.on(Resources.didStartNavigationEvent, t => {
      if (!t.isMainFrame || t.isSameDocument || !this.policy.isWindowUrl(t.url))
        return;
      this.notifier.hold();
      this.tabMoves.endPage(open);
      this.webViews.host.closeWindow(contentsId);
    });
    window.webContents.on(Resources.didNavigateEvent, (_event, url) => {
      if (this.policy.isWindowUrl(url))
        this.webViews.host.closeWindow(contentsId);
    });
    window.webContents.on(Resources.beforeMouseEvent, (_event, input) =>
      this.webViews.host.noteWindowPress(contentsId, input, () => window.webContents.executeJavaScript(Resources.pressOrderScript)));
    window.webContents.on(Resources.beforeInputEvent, (_event, input) => this.webViews.host.noteWindowKey(contentsId, input));
    if (this.options.settings.platform === Resources.macPlatform)
      window.webContents.on(Resources.inputEvent, (_event, input) => this.webViews.host.noteWindowScroll(contentsId, input.type));
    window.on(Resources.appCommandEvent, (_event, command) => {
      if (this.options.settings.platform === Resources.windowsPlatform)
        this.tellHistoryPress(open, contentsId, Resources.historyCommands.get(command));
    });
    window.on(Resources.swipeEvent, (_event, direction) => this.tellHistoryPress(open, contentsId, Resources.historySwipes.get(direction)));
    window.webContents.on(Resources.renderProcessGoneEvent, () => {
      this.tabMoves.endPage(open);
      const ended = this.windows.endPage(contentsId);
      if (!Object.isNull(ended))
        void this.runtime.callAsync(ShellMethods.endFileGrants, new FileGrantsEnded(contentsId, ended.serial).toJson());
    });
    window.webContents.on(Resources.contextMenuEvent, (_event, params) => this.controls.forwardFieldMenu(open, params));
    new WindowRecovery(open, electron.dialog, log, process, () => electron.app.quit(), () => this.services.shellOpener.openLogFolderAsync(), Resources.reloadCrashLimit, Resources.rendererEndLimit);
    new QuitQuestionBox(open, electron.dialog, log, (t, u) => void this.answerQuit(open, t, u), Resources.quitShownTimeout,
      Resources.quitNoticeShownTimeout);
    this.windows.add(contentsId, open);
    this.microphone?.follow(open);
    this.followDock();
    this.surface.openWindow(contentsId, this.isWayland() ? null : window.getMediaSourceId());
    const describe = (title: string): void => this.surface.describeWindow(contentsId, title, window.isVisible(), open.isPagePainted);
    describe(window.getTitle());
    void open.whenPagePaintedAsync().then(() => {
      if (!window.isDestroyed())
        describe(window.getTitle());
    });
    window.on(Resources.showEvent, () => describe(window.getTitle()));
    window.on(Resources.hideEvent, () => describe(window.getTitle()));
    window.on(Resources.focusEvent, () => {
      this.windows.noteFocus(contentsId, open);
      void this.notificationBlock.checkAsync();
      if (!Object.isNull(this.options.links))
        open.window.webContents.send(Resources.browserLinksWaitingChannel);
      this.list.focus(key);
      this.controls.focusWindow(contentsId);
      this.webViews.host.forgetWindowKeys(contentsId);
    });
    window.on(Resources.pageTitleUpdatedEvent, (_event, title) => {
      describe(title);
      setImmediate(() => this.tabMoves.tellWindows());
    });
    window.on(Resources.closeEvent, () => this.webViews.host.saveSessions(contentsId));
    window.once(Resources.closedEvent, () => {
      this.updates.restart.dismiss(open);
      this.windows.remove(contentsId);
      this.tabMoves.endPage(open);
      this.tabMoves.tellWindows();
      const isForgotten = this.windows.size > 0 && !this.quits.isQuitting;
      if (isForgotten)
        this.forget(key);
      this.controls.closeWindow(contentsId);
      this.surface.closeWindow(contentsId);
      this.windows.endPage(contentsId);
      this.webViews.host.closeWindow(contentsId);
      this.webViews.downloads.closeWindow(contentsId);
      if (isForgotten)
        this.webViews.sessions.dropWindow(key);
      void this.runtime.callAsync(ShellMethods.windowClosed, new WindowClosed(contentsId, key, isForgotten).toJson());
      if (this.windows.size === 0 && !this.quits.isQuitting && this.phase.isReady && this.notifier.isWaiting) {
        this.notifier.hold();
        this.trays.readNotifications();
      }
      this.closeToBackground();
      this.followDock();
    });
    if (Object.isNull(saved))
      open.settleWithin(Resources.connectingShowLimit);
    else
      open.settle();
    open.showUnpaintedWithin(Resources.paintShowLimit);
    void this.placement.prepareAsync(open);
    return open;
  }

  private endMicrophoneWithTheScreen(microphone: MicrophoneControl): void {
    this.options.electron.powerMonitor.on(Resources.lockScreenEvent, () => microphone.end(MicrophoneEnd.ScreenLocked));
    this.options.electron.powerMonitor.on(Resources.suspendEvent, () => microphone.end(MicrophoneEnd.ScreenLocked));
  }

  private tellHistoryPress(open: OpenWindow, contentsId: number, action: WebViewAction | undefined): void {
    if (Object.isUndefined(action))
      return;
    const { x, y } = this.options.electron.screen.getCursorScreenPoint();
    const bounds = open.window.getContentBounds();
    this.windows.sendTo(contentsId, Resources.historyPressChannel, {
      [Resources.actionField]: action,
      [Resources.xField]: (x - bounds.x) / bounds.width,
      [Resources.yField]: (y - bounds.y) / bounds.height
    });
  }

  private forward(event: Event): void {
    if (this.phase.hasPassedBarrier)
      this.events.forward(event);
    else if (event.name.text !== ShellEvents.launcherEntries.text)
      this.earlyEvents.push(event);
  }

  private publish(state: StartupState): void {
    this.options.timeline.mark(Resources.formatStartupStatePhase(state.kind));
    if (!this.phase.hasPassedBarrier)
      return;
    this.enter(state);
    for (const open of this.windows.all)
      if (!open.window.isDestroyed()) {
        open.window.webContents.send(Resources.startupStateChannel, state.toJson());
        void this.placement.prepareAsync(open);
      }
  }

  private enter(state: StartupState): void {
    if (!MainProcess.UNOWNED_STATES.includes(state.kind))
      void this.options.log.openAsync();
    const isReady = state.kind === StartupStateKind.Ready;
    if (isReady !== this.phase.isReady)
      this.notifier.reset();
    if (!isReady)
      this.quits.coordinator.release();
    if (isReady && !this.phase.isReady) {
      this.trays.connect();
      this.updates.connect();
      void this.agents.refreshAsync();
      void this.awake.refreshAsync();
      void this.launcher.refreshAsync();
      this.surface.connect();
      void this.webViews.connectAsync();
      void this.sendWindowKeysAsync();
    }
    else if (!isReady) {
      this.microphone?.end(MicrophoneEnd.ReceiverLost);
      this.webViews.disconnect();
      this.surface.disconnect();
      this.agents.disconnect();
      this.awake.disconnect();
      this.launcher.disconnect();
      this.trays.disconnect();
      this.updates.disconnect();
    }
    this.phase.isReady = isReady;
    if (isReady)
      this.webViews.host.flush();
  }

  private async sendWindowKeysAsync(): Promise<void> {
    if (this.list.isUnread)
      return;
    this.webViews.sessions.keepWindows(this.list.all);
    const failure = (await this.runtime.callAsync(ShellMethods.windowKeys, new WindowKeyList(this.list.all).toJson())).failure;
    if (!Object.isUndefined(failure) && failure.code !== FailureCode.Disconnected)
      this.options.log.write(Resources.formatWindowKeysNotSent(failure.message));
  }

  private beforeQuit(event: IPreventableEvent): void {
    if (this.phase.isExiting)
      return;
    event.preventDefault();
    if (!this.updates.restart.holdQuit())
      void this.quits.flow.quitAsync();
  }

  private keepsRunningWithoutWindows(): boolean {
    return this.options.settings.platform === Resources.macPlatform || this.trays.tray.isShown;
  }

  private closeToBackground(): void {
    if (this.windows.size === 0 && !this.quits.isQuitting && this.options.settings.platform !== Resources.macPlatform && this.trays.tray.isShown)
      this.trays.showCloseHint();
  }

  private followTrayIcon(isShown: boolean): void {
    if (!isShown && !this.isReleased && this.windows.size === 0 && !this.quits.isQuitting && (this.isDockHidden || !this.keepsRunningWithoutWindows()))
      this.restore();
    this.followDock();
  }

  private followDock(): void {
    const dock = this.options.electron.app.dock;
    const isHidden = this.options.settings.platform === Resources.macPlatform && this.trays.hideDock.value === true && this.trays.tray.isShown && this.windows.size === 0
      && !this.quits.isQuitting;
    if (Object.isUndefined(dock) || this.isReleased || isHidden === this.isDockHidden)
      return;
    this.isDockHidden = isHidden;
    if (isHidden)
      dock.hide();
    else
      void dock.show();
  }

  private answerQuit(open: OpenWindow, choice: unknown, number: unknown): boolean {
    return this.updates.restart.answer(open, choice) || this.quits.coordinator.answer(open, choice)
      || this.quits.flow.answer(open, choice, number);
  }

  private async findPromptAsync(): Promise<IQuitPrompt | null> {
    if (this.isReleased)
      return null;
    const open = this.comeForward() ?? this.restore();
    return await open.whenPaintedAsync() ? open : null;
  }

  private findOpenPrompt(): IQuitPrompt | null {
    const open = this.comeForward();
    return open?.isPagePainted === true ? open : null;
  }

  private exit(): void {
    this.phase.isExiting = true;
    this.startup.close();
    this.webViews.downloads.cancelAll();
    this.webViews.host.saveSessions();
    this.webViews.sessions.settle(() => {
      for (const open of this.windows.all)
        open.closeNow();
      this.webViews.host.settleCaches(() => this.options.electron.app.quit());
    });
  }

  private openNotification(notification: Notification): void {
    const open = this.findPoster(notification) ?? this.windows.last;
    if (Object.isNull(open)) {
      this.openWaiting(notification.post.open);
      return;
    }
    this.unhide();
    open.focus();
    MainProcess.giveCommand(open, notification.post.open);
  }

  private findPoster(notification: Notification): OpenWindow | null {
    return this.windows.all.find(t => t.key === notification.windowKey) ?? null;
  }

  private openWaiting(command: CommandRun | null, wanted: OpenWindow | null = null): void {
    this.reopen(wanted);
    MainProcess.giveCommand(wanted ?? this.windows.last, command);
  }

  private static giveCommand(open: OpenWindow | null, command: CommandRun | null): void {
    if (!Object.isNull(command))
      open?.giveCommand(command);
  }

  private openAbout(): void {
    this.openWaiting(new CommandRun(new QualifiedName(Resources.shellOwner, Resources.openAboutMember), null));
  }

  private async quitWithoutGraphicsAsync(): Promise<void> {
    if (this.phase.isExiting)
      return;
    this.options.log.write(Resources.graphicsLostRecord);
    await Promise.race([Promise.allSettled([this.quits.stopIdleRuntimeAsync()]), delay(Resources.graphicsRuntimeStopTimeout)]);
    this.exitNow();
  }

  private leaveNow(): void {
    setTimeout(() => this.options.electron.app.exit(Resources.quitExitCode), Resources.quitExitLimit).unref();
    this.exitNow();
  }

  private exitNow(): void {
    this.phase.isExiting = true;
    this.startup.close();
    this.webViews.host.saveSessions();
    this.release();
    this.webViews.sessions.settle(() => this.webViews.host.settleCaches(() => {
      this.options.log.flush();
      void this.options.log.closeAsync().then(() => this.options.electron.app.exit(Resources.quitExitCode));
    }));
  }

  private release(): void {
    this.isReleased = true;
    this.webViews.downloads.release();
    this.updates.stop();
    this.trays.release();
    this.options.theme.release();
    this.awake.disconnect();
  }

  private followKeyBindings(value: JsonValue): void {
    this.trays.stopKey.receiveBindings(value);
    this.surface.receiveStopKey(this.trays.offeredStopKey);
  }

  private reopen(wanted: OpenWindow | null = null): void {
    if (this.phase.hasPassedBarrier && !this.phase.isExiting && !this.isReleased && Object.isNull(this.comeForward(wanted)) && !this.quits.flow.isQuitting)
      this.restore();
  }

  private handOver(handover: RuntimeHandover): boolean {
    if (!this.options.isPackaged)
      return false;
    this.options.process.startDetached(handover.executablePath, this.launchArguments, t => this.options.log.write(Resources.formatHandoverFailed(String(t))));
    this.exit();
    return true;
  }

  private async saveForUpdateAsync(): Promise<readonly string[]> {
    const problems = await Promise.all(this.windows.all.map(async (t, index) => {
      const saved = await t.updateSaves.requestAsync(index + 1);
      await this.placement.holdAsync(t);
      return saved;
    }));
    return [...problems.flat(), ...await this.layout.confirmAllAsync()];
  }

  private comeForward(wanted: OpenWindow | null = null): OpenWindow | null {
    const open = wanted ?? this.windows.last;
    this.unhide();
    open?.comeForward();
    return open;
  }

  private unhide(): void {
    if (this.options.settings.isMac)
      this.options.electron.app.show();
  }

  private static createUpdater(
    readFeed: () => string | null,
    create: (installation: Installation, feed: string, logsFolder: string, log: (text: string) => void) => IUpdateSetup | null,
    installation: Installation,
    isPackaged: boolean,
    dataDirectory: DataDirectory,
    log: MainProcessLog,
    isElevated: boolean): ICreatedUpdater {
    if (isElevated) {
      log.write(Resources.updaterOffElevated);
      return { setup: null, status: UpdateStatus.off };
    }
    try {
      const address = readFeed();
      if (Object.isNull(address))
        return { setup: null, status: UpdateStatus.off };
      const feed = new UpdateFeedAddress(address);
      if (!feed.isAllowed(isPackaged)) {
        log.write(feed.refusal);
        return { setup: null, status: UpdateStatus.off };
      }
      return { setup: create(installation, feed.address, dataDirectory.logsFolder, t => log.write(t)), status: UpdateStatus.off };
    }
    catch (error) {
      log.write(Resources.formatUpdaterNotCreated(String(error)));
      return { setup: null, status: new UpdateStatus(UpdateStateKind.Failed, null, null, null, Resources.updaterNotCreated, false) };
    }
  }

  private static refuseCallNames(app: IApplicationHost): void {
    const rules = app.commandLine.getSwitchValue(Resources.hostRulesSwitch);
    app.commandLine.appendSwitch(Resources.hostRulesSwitch, rules.length === 0 ? Resources.callNameRules : Resources.formatFeatureList(Resources.callNameRules, rules));
  }

  private static refuseBluetooth(app: IApplicationHost): void {
    app.on(Resources.webContentsCreatedEvent, (_event, contents) => contents.on(Resources.selectBluetoothDeviceEvent, (event, _devices, choose) => {
      event.preventDefault();
      choose(String.empty);
    }));
  }

  private static readPartitioned(process: IMainProcessEnvironment, log: MainProcessLog): boolean {
    try {
      return process.areWebConnectionsPartitioned();
    }
    catch (error) {
      log.write(Resources.formatPartitionUnread(String(error)));
      return false;
    }
  }

  private static readElevation(process: IMainProcessEnvironment, failures: string[]): boolean {
    if (process.platform !== Resources.windowsPlatform)
      return false;
    try {
      return process.isElevated();
    }
    catch (error) {
      failures.push(Resources.formatElevationUnread(String(error)));
      return false;
    }
  }

  private static isPackagedBuild(electron: IElectron, process: IMainProcessEnvironment): boolean {
    return electron.app.isPackaged && !process.isDefaultApp;
  }

  private static keepProfileIn(electron: IElectron, folder: string, profile: string): void {
    try {
      electron.app.setPath(Resources.userDataPath, profile);
    }
    catch (error) {
      throw new UnusableFolderException(folder, error);
    }
  }

  private static locateRestartFolder(process: IMainProcessEnvironment, isPackaged: boolean): string {
    return isPackaged && process.platform !== Resources.linuxPlatform ? DeviceFolder.locate(process.platform, {}, process.readAccountHomeFolder()) : process.temporaryFolder;
  }

  private static locateDeviceFolder(process: IMainProcessEnvironment, argv: readonly string[]): string {
    return MainProcess.readFolderArgument(process, argv, Resources.deviceDirectoryArgument) ?? DeviceFolder.locate(process.platform, process.env, process.homeFolder);
  }

  private static readHandoverFolders(process: IMainProcessEnvironment, argv: readonly string[]): readonly string[] {
    return Resources.handoverArguments.flatMap(t => {
      const folder = MainProcess.readFolderArgument(process, argv, t);
      return Object.isUndefined(folder) ? [] : [`${t}${folder}`];
    });
  }

  private static readFolderArgument(process: IMainProcessEnvironment, argv: readonly string[], prefix: string): string | undefined {
    const folder = argv.find(t => t.startsWith(prefix))?.slice(prefix.length);
    return Object.isUndefined(folder) || String.isNullOrWhitespace(folder) || isAbsolute(folder) ? folder : resolve(AppImageEnvironment.locateStartFolder(process), folder);
  }
}
