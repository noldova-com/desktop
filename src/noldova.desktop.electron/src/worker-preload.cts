/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import electron = require("electron");

class WorkerPreload {
  private static readonly SCRIPT_CHANNEL: string = "desktop:workerScript";
  private static readonly FAILED_CHANNEL: string = "desktop:workerScriptFailed";
  private static readonly ABSENT: string = "Object.defineProperty(globalThis, \"WebTransport\", { value: undefined, writable: false, enumerable: false, configurable: false }); "
    + "delete globalThis.ServiceWorkerRegistration?.prototype.backgroundFetch; delete globalThis.BackgroundFetchManager;";

  public static removeAbsent(): void {
    WorkerPreload.run(WorkerPreload.ABSENT);
  }

  public static runScript(): void {
    let script = WorkerPreload.askForScript();
    while (script !== null && typeof script !== "string")
      script = WorkerPreload.askForScript();
    if (script === null)
      return;
    try {
      WorkerPreload.run(script);
    }
    catch {
      electron.ipcRenderer.send(WorkerPreload.FAILED_CHANNEL);
    }
  }

  private static askForScript(): unknown {
    return electron.ipcRenderer.sendSync(WorkerPreload.SCRIPT_CHANNEL);
  }

  private static run(script: string): void {
    const made: object = { func: Reflect.construct(Function, [script]) };
    electron.contextBridge.executeInMainWorld({ func: Reflect.get(made, "func") });
  }
}

WorkerPreload.removeAbsent();
WorkerPreload.runScript();
