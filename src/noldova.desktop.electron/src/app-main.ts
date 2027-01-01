/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { lstat, readdir, readlink, realpath, rename } from "node:fs/promises";
import { promises as diskFiles } from "node:original-fs";
import { devNull, homedir, release, tmpdir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { isatty } from "node:tty";
import { promisify } from "node:util";

import engine, {
  BrowserWindow, Menu, Notification, Tray, app, autoUpdater, clipboard, ClipboardItem, dialog, globalShortcut, ipcMain, nativeImage, nativeTheme, protocol, safeStorage, screen, session, shell,
  powerMonitor, powerSaveBlocker, systemPreferences, utilityProcess
} from "electron";
import { AppImageUpdater, DebUpdater, MacUpdater, NsisUpdater } from "electron-updater";

import "@noldova/context.core";
import {
  AppImageSource, ChildProcessStarter, FolderProtectorFactory, type Installation, ModuleDeclarationReader, OutputGuard, ProcessPresence, ProductInfo, RuntimeBuild, RuntimeEntry, RuntimeLauncher,
  SystemCommand, WindowsElevation, WindowsProcessApi
} from "@noldova/desktop.runtime";

import type { IPreventableEvent } from "./interfaces/i-preventable-event.js";
import type { IUpdateHandoff } from "./interfaces/i-update-handoff.js";
import type { IUpdater } from "./interfaces/i-updater.js";
import { FeedSource } from "./models/feed-source.js";
import { ProductStart } from "./models/product-start.js";
import type { UpdateReadyRecord } from "./models/update-ready-record.js";
import { Resources } from "./resources.js";
import { AppImageHandoff } from "./services/app-image-handoff.js";
import { AppImageReplacement } from "./services/app-image-replacement.js";
import { BrowserDefaults } from "./services/browser-defaults.js";
import { ChildProgramHost } from "./services/child-program-host.js";
import { DebianHandoff } from "./services/debian-handoff.js";
import { DebianPackage } from "./services/debian-package.js";
import { DailyCheckMark } from "./services/daily-check-mark.js";
import { DeviceFileStore } from "./services/device-file-store.js";
import { DeviceIdentity } from "./services/device-identity.js";
import { ElectronMicrophone } from "./services/electron-microphone.js";
import { ElectronWebViewEngine } from "./services/electron-web-view-engine.js";
import { ElectronWindowCover } from "./services/electron-window-cover.js";
import { ElectronWindowLayer } from "./services/electron-window-layer.js";
import { EngineComponents } from "./services/engine-components.js";
import { FeedRequestGuard } from "./services/feed-request-guard.js";
import { FeedSession } from "./services/feed-session.js";
import { FeedUpdater } from "./services/feed-updater.js";
import { InstallerHandoff } from "./services/installer-handoff.js";
import { InstallerStart } from "./services/installer-start.js";
import { MacNotificationStatus } from "./services/mac-notification-status.js";
import { MainProcessRecord } from "./services/main-process-record.js";
import { MainProcess } from "./services/main-process.js";
import { MessageBoxButtons } from "./services/message-box-buttons.js";
import { PathCommand } from "./services/path-command.js";
import { ProductAppAdapter } from "./services/product-app-adapter.js";
import { ProfileFolderHost } from "./services/profile-folder-host.js";
import { PublisherCheck } from "./services/publisher-check.js";
import { UpdateSignatureCheck } from "./services/update-signature-check.js";
import { ReadyProcessStarter } from "./services/ready-process-starter.js";
import { ShipItProcess } from "./services/ship-it-process.js";
import { SquirrelHandoff } from "./services/squirrel-handoff.js";
import { TerminalRelaunch } from "./services/terminal-relaunch.js";
import { UpdateCheckLock } from "./services/update-check-lock.js";
import { UtilityProcessStarter } from "./services/utility-process-starter.js";
import { WebViewLogins } from "./services/web-view-logins.js";

OutputGuard.protect(process.stdout);
OutputGuard.protect(process.stderr);
process.prependListener(Resources.warningEvent, WebViewLogins.hideInWarning);

if (process.platform === Resources.macPlatform)
  systemPreferences.registerDefaults(Resources.macWindowRestorationDefaults);

const starter = process.platform === Resources.windowsPlatform ? new ReadyProcessStarter(new UtilityProcessStarter(utilityProcess, process.env), () => app.whenReady()) : new ChildProcessStarter();
const programs = new ChildProgramHost(process.platform, Resources.programTimeout);
const presence = ProcessPresence.create(process.platform);
const notificationStatus = new MacNotificationStatus();
const isDebianPackage = DebianPackage.isInstalled(process.platform, process.execPath);

function createHandoff(installation: Installation, updater: IUpdater, verifyAsync: (installer: string) => Promise<string | null>,
  verifyReadyAsync: (record: UpdateReadyRecord) => Promise<string | null>, logsFolder: string, log: (text: string) => void): IUpdateHandoff {
  if (process.platform === Resources.windowsPlatform) {
    const start = new InstallerStart(starter, verifyAsync, process.env, join(logsFolder, Resources.installerErrorFile));
    const protector = FolderProtectorFactory.create(process.platform, new SystemCommand(), process.env);
    return new InstallerHandoff(installation.folder, t => protector.protectAsync(t), WindowsProcessApi.create(), t => start.startAsync(t), log);
  }
  if (process.platform === Resources.macPlatform)
    return new SquirrelHandoff(updater, autoUpdater, new ShipItProcess(ProductInfo.current.applicationId, new SystemCommand()), (wait, run) => {
      const timer = setTimeout(run, wait);
      return () => clearTimeout(timer);
    }, log, dirname(dirname(dirname(process.execPath))), ProductInfo.current.website);
  if (isDebianPackage)
    return new DebianHandoff(() => existsSync(Resources.debianInstallerProgram) ? Resources.debianInstallerProgram : null,
      DebianHandoff.findUpdateInstaller(join(process.resourcesPath, Resources.debianUpdateInstallerFile)), async (program, args) => {
      await promisify(execFile)(program, [...args]);
    }, verifyReadyAsync);
  const image = AppImageSource.find(process.env, process.execPath);
  const replacement = Object.isNull(image) ? null : new AppImageReplacement(image.file, log);
  return new AppImageHandoff(replacement, verifyReadyAsync, replacement?.refusal ?? null);
}

await MainProcess.startAsync(
  {
    app,
    ...Object.isNull(ProductInfo.current.browserModule) ? {} : {
      browser: {
        moduleId: ProductInfo.current.browserModule,
        defaultsAsync: (ask, log) => new BrowserDefaults(process.platform, ProductInfo.current.applicationId, process.execPath, existsSync,
          args => programs.runAsync(Resources.browserMime, args, process.env), async url => (await app.getApplicationInfoForProtocol(url)).path,
          url => shell.openExternal(url), scheme => app.isDefaultProtocolClient(scheme), scheme => app.setAsDefaultProtocolClient(scheme)).readAsync(ask, log),
        listen: receive => {
          const take = (event: IPreventableEvent, address: string): void => {
            event.preventDefault();
            receive(address);
          };
          app.on(Resources.openUrlEvent, take);
          app.on(Resources.openFileEvent, take);
        }
      }
    },
    ...Object.isNull(ProductInfo.current.microphoneModule) ? {} : { microphone: new ElectronMicrophone(ProductInfo.current.microphoneModule) },
    ipcMain,
    session,
    protocol,
    screen,
    menu: Menu,
    clipboard: {
      writeText: t => clipboard.writeText(t),
      writeImageAsync: async t => {
        if (nativeImage.createFromBuffer(Buffer.from(t.buffer, t.byteOffset, t.byteLength)).isEmpty())
          return false;
        await clipboard.write([new ClipboardItem({ [Resources.pngMimeType]: new Blob([new Uint8Array(t)], { type: Resources.pngMimeType }) })]);
        return true;
      }
    },
    shell,
    dialog: {
      showMessageBox: (windowId, options) => {
        const window = Object.isNull(windowId) ? null : BrowserWindow.fromId(windowId);
        const shown = MessageBoxButtons.adapt(options, process.platform);
        return Object.isNull(window) ? dialog.showMessageBox(shown) : dialog.showMessageBox(window, shown);
      },
      showOpenDialog: (windowId, options) => {
        const window = BrowserWindow.fromId(windowId);
        return Object.isNull(window) ? Promise.resolve({ canceled: true, filePaths: [] }) : dialog.showOpenDialog(window, options);
      },
      showSaveDialog: (windowId, options) => {
        const window = BrowserWindow.fromId(windowId);
        return Object.isNull(window) ? Promise.resolve({ canceled: true, filePath: String.empty }) : dialog.showSaveDialog(window, options);
      }
    },
    notifications: {
      isSupported: () => Notification.isSupported(),
      create: t => new Notification(t),
      ...process.platform === Resources.macPlatform ? {
        readStatusAsync: () => notificationStatus.readAsync(),
        openSettingsAsync: () => shell.openExternal(Resources.formatMacNotificationSettings(ProductInfo.current.applicationId))
      } : {}
    },
    theme: nativeTheme,
    tray: {
      create: t => new Tray(t),
      createMenuIcon: (dataUrl, isTemplate) => {
        const image = nativeImage.createFromDataURL(dataUrl);
        image.setTemplateImage(isTemplate);
        return image;
      }
    },
    shortcuts: globalShortcut,
    nativeUpdater: autoUpdater,
    webViews: new ElectronWebViewEngine(ProductInfo.current.webCacheSize, Object.isNull(ProductInfo.current.permissionsModule)),
    safeStorage,
    powerSaveBlocker,
    powerMonitor,
    engineVersion: process.versions.electron,
    components: EngineComponents.find(engine),
    createWindow: t => new BrowserWindow(t),
    createLayer: t => new ElectronWindowLayer(t.id),
    createCover: t => ElectronWindowCover.create(t.id)
  },
  {
    argv: process.argv,
    env: process.env,
    platform: process.platform,
    systemVersion: release(),
    execPath: process.execPath,
    homeFolder: homedir(),
    temporaryFolder: tmpdir(),
    resourcesFolder: process.resourcesPath,
    workingDirectory: process.cwd(),
    isDefaultApp: process.defaultApp === true,
    errorOutput: process.stderr,
    processId: process.pid,
    programs,
    files: { lstat, readlink, realpath, rename, readdir },
    diskFiles,
    profiles: new ProfileFolderHost(process.platform),
    presence,
    isTerminal: Resources.standardDescriptors.some(t => isatty(t)),
    startDetached: (path, args, onFailure) => programs.startDetached(path, args, process.env, onFailure),
    startDetachedAsync: (path, args, environment, folder) => programs.startDetachedAsync(path, args, environment, folder),
    startApartAsync: async (path, args, environment) => {
      await TerminalRelaunch.createWindowsStarter(utilityProcess, process.env, process.cwd()).startAsync(path, args, environment, devNull);
    },
    endProcess: t => process.kill(t, Resources.killSignal),
    probeProcess: t => process.kill(t, Resources.probeSignal),
    onUncaughtException: t => process.on(Resources.uncaughtExceptionEvent, t),
    onUnhandledRejection: t => process.on(Resources.unhandledRejectionEvent, t),
    readAccountHomeFolder: () => userInfo().homedir,
    isElevated: () => WindowsElevation.create()?.isElevated() ?? false,
    areWebConnectionsPartitioned: () => ModuleDeclarationReader.read(ModuleDeclarationReader.locate(RuntimeEntry.entryPath)).some(t => t.webViews?.privacy?.partitionConnections === true),
    hasAgents: () => !Object.isNull(ProductInfo.current.permissionsModule),
    readLocalAddressModule: () => ProductInfo.current.localAddressModule,
    readWebViewsAsync: async () => new Map((await ModuleDeclarationReader.readAsync(ModuleDeclarationReader.locate(RuntimeEntry.entryPath)))
      .flatMap(t => Object.isNull(t.webViews) ? [] : [[t.id, t.webViews] as const]))
  },
  import.meta.url,
  (settings, installation, log) => new RuntimeLauncher(settings, RuntimeBuild.identity, installation, log, starter),
  t => DeviceIdentity.readOrCreateAsync(t),
  (folder, fileName) => new DeviceFileStore(folder, fileName),
  t => PathCommand.forBundle(t, async (program, args) => {
    await promisify(execFile)(program, [...args]);
  }),
  t => MainProcessRecord.recordAsync(t, presence, process.pid),
  () => ProductInfo.current.updateFeed,
  (installation, address, logsFolder, log) => {
    const product = ProductInfo.current;
    const guard = new FeedRequestGuard(address, [product.slug, product.version, process.platform, process.arch],
      new DailyCheckMark(join(installation.folder, Resources.dailyCheckFile), () => new Date(), log), log);
    const feedSession = new FeedSession(() => {
      const created = ProductAppAdapter.readNetSession();
      return {
        webRequest: {
          onBeforeRequest: t => created.webRequest.onBeforeRequest((details, callback) => t(details, callback)),
          onBeforeSendHeaders: t => created.webRequest.onBeforeSendHeaders((details, callback) => t(details, callback)),
          onResponseStarted: t => created.webRequest.onResponseStarted(details => t(details)),
          onErrorOccurred: t => created.webRequest.onErrorOccurred(details => t(details))
        },
        fetch: (url, init) => created.fetch(url, init)
      };
    }, guard);
    const source = FeedSource.create(address, product.name, process.platform, process.arch, (url, signal) => feedSession.fetchAsync(url, signal), isDebianPackage);
    if (Object.isNull(source))
      return null;
    const updater = process.platform === Resources.windowsPlatform ? new NsisUpdater()
      : process.platform === Resources.macPlatform ? new MacUpdater() : isDebianPackage ? new DebUpdater() : new AppImageUpdater();
    const check = new PublisherCheck(product.windowsPublisher, WindowsProcessApi.create(), log, Date.now);
    const signature = new UpdateSignatureCheck(product.linuxUpdateKeys, process.platform, process.arch, log, Date.now);
    const feed = new FeedUpdater(updater, source, installation.folder, ProductAppAdapter.cacheFolder, product.slug,
      updater instanceof NsisUpdater ? t => check.checkAsync(t) : updater instanceof MacUpdater ? null : (t, u) => signature.checkAsync(t, u), log);
    return { updater: feed, handoff: createHandoff(installation, feed, t => check.checkAsync(t), t => signature.checkReadyAsync(t), logsFolder, log) };
  },
  (installation, log) => new UpdateCheckLock(installation.folder, async () => (await presence.stampAsync([[process.pid, Resources.clientName]]))[0] ?? null, t => presence.isRunningAsync(t), log),
  ...ProductStart.argumentsOf(ProductInfo.current, process.platform));
