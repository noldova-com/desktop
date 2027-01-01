/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { BuildIdentity } from "@noldova/desktop.protocol";

import { TerminalHostPlaceState } from "../enums/terminal-host-place-state.js";
import { Resources } from "../resources.js";
import type { DataDirectory } from "../services/data-directory/data-directory.js";
import { KeyFolder } from "../services/discovery/key-folder.js";
import { TerminalHostPlaces } from "../services/terminal-host/terminal-host-places.js";
import { AppImageSource } from "./app-image-source.js";
import { RuntimeBuild } from "./runtime-build.js";

export class RunningTerminalHost {
  public readonly program: string | null;
  public readonly processId: number | null;
  public readonly isOfThisBuild: boolean;

  public constructor(program: string | null, processId: number | null, isOfThisBuild: boolean) {
    this.program = program;
    this.processId = processId;
    this.isOfThisBuild = isOfThisBuild;
  }

  public static async listAsync(dataDirectory: DataDirectory, log: (text: string) => void, identity: BuildIdentity = RuntimeBuild.identity,
    platform: string = process.platform): Promise<readonly RunningTerminalHost[]> {
    for (const folder of [dataDirectory.discoveryFolder, dataDirectory.terminalHostFolder])
      await KeyFolder.requirePrivateAsync(dataDirectory, false, platform, folder);
    const places = new TerminalHostPlaces(dataDirectory, AppImageSource.locateProgram(process.env, process.execPath), platform, identity, Resources.idleGrace, log);
    return (await places.listHeldAsync()).map(t => new RunningTerminalHost(t.record?.executablePath ?? null, t.record?.processId ?? null, t.state === TerminalHostPlaceState.Own));
  }
}
