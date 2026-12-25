/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { FileShareResolve, ShellMethods } from "@noldova/desktop.protocol";
import { SystemCommand, WindowsFolderProtector } from "@noldova/desktop.runtime";

import type { IMainProcessOptions } from "../interfaces/i-main-process-options.js";
import type { KnownDevice } from "../models/known-device.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import { ClipboardCopier } from "./clipboard-copier.js";
import { CommandInstaller } from "./command-installer.js";
import { FileDialogs } from "./file-dialogs.js";
import { FileGrantIssuer } from "./file-grant-issuer.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import { ProtectedStorage } from "./protected-storage.js";
import { RecycleBin } from "./recycle-bin.js";
import { SecretAnswerer } from "./secret-answerer.js";
import { SecretKeyFile } from "./secret-key-file.js";
import { SharedFileServer } from "./shared-file-server.js";
import { ShellOpener } from "./shell-opener.js";
import { TrashAnswerer } from "./trash-answerer.js";
import { WebViewEngineFolder } from "./web-view-engine-folder.js";

export class MainProcessServices {
  public readonly sharedFiles: SharedFileServer;
  public readonly clipboard: ClipboardCopier;
  public readonly shellOpener: ShellOpener;
  public readonly engineFolder: WebViewEngineFolder;
  public readonly fileDialogs: FileDialogs;
  public readonly commandInstaller: CommandInstaller;
  public readonly protectedStorage: ProtectedStorage;
  public readonly secrets: SecretAnswerer;
  public readonly trash: TrashAnswerer;

  public constructor(options: IMainProcessOptions, windows: WindowRegistry, runtime: RuntimeCaller, device: KnownDevice) {
    const { electron, process, dataDirectory, log } = options;
    this.sharedFiles = new SharedFileServer(t => runtime.callAsync(ShellMethods.resolveFileShare, new FileShareResolve(t).toJson()),
      (window, page) => windows.findPage(window)?.serial === page, t => log.write(t));
    this.clipboard = new ClipboardCopier(electron.clipboard, process.homeFolder, dataDirectory.root, t => log.write(t));
    this.shellOpener = new ShellOpener(electron.shell, process.platform, process.files, dataDirectory.logsFolder, dataDirectory.backupsFolder,
      path.join(process.resourcesFolder, Resources.licensesFolder), t => log.write(t));
    this.engineFolder = new WebViewEngineFolder(electron.app,
      process.platform === Resources.windowsPlatform ? new WindowsFolderProtector(new SystemCommand(), process.env) : null, t => log.write(t));
    this.fileDialogs = new FileDialogs(electron.dialog, windows,
      new FileGrantIssuer(dataDirectory.stagedFolder, process.platform, process.files, t => runtime.callAsync(ShellMethods.grantFile, t.toJson())), runtime,
      () => this.engineFolder.readPersonFolder(), t => log.write(t));
    this.commandInstaller = new CommandInstaller(electron.dialog, process.platform, process.execPath, t => options.createPathCommand(t), t => log.write(t));
    this.protectedStorage = new ProtectedStorage(electron.safeStorage, process.platform);
    this.secrets = new SecretAnswerer(this.protectedStorage, new SecretKeyFile(electron.app, process.platform, t => delay(t, undefined, { ref: false })),
      () => device.readAsync(), runtime, t => log.write(t));
    this.trash = new TrashAnswerer(electron.shell, process.platform, process.diskFiles, new RecycleBin(process.programs, process.env, process.diskFiles), runtime,
      t => log.write(t));
  }
}
