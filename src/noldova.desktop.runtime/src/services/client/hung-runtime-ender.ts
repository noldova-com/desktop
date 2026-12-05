/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";

import "@noldova/context.core";
import { ProcessIdentity, ProcessTree } from "@noldova/context.processes";

import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";

export class HungRuntimeEnder {
  private readonly dataDirectory: DataDirectory;
  private readonly platform: string;
  private readonly executables: ProcessExecutableReader;
  private readonly log: (text: string) => void;

  public constructor(dataDirectory: DataDirectory, platform: string, log: (text: string) => void) {
    this.dataDirectory = dataDirectory;
    this.platform = platform;
    this.executables = ProcessExecutableReader.create(platform);
    this.log = log;
  }

  public async endAsync(): Promise<boolean> {
    return await this.endFoundAsync(await this.findAsync());
  }

  public async findAsync(): Promise<ProcessIdentity | null> {
    const written = await stat(this.dataDirectory.discoveryFile).then(t => t.mtimeMs, () => null);
    const discovery = Object.isNull(written) ? null : await DiscoveryReader.readAsync(this.dataDirectory, this.platform).catch(() => null);
    if (Object.isNull(written) || Object.isNull(discovery) || discovery.processId === process.pid)
      return null;
    const identity = await ProcessIdentity.readAsync(discovery.processId);
    if (Object.isUndefined(identity) || identity.startTime > written + Resources.hungRuntimeStartMargin)
      return null;
    const executable = await this.executables.readAsync(discovery.processId);
    return Object.isNull(executable) || !this.executables.isSame(executable, discovery.executablePath) ? null : identity;
  }

  public async endFoundAsync(found: ProcessIdentity | null): Promise<boolean> {
    if (Object.isNull(found))
      return false;
    const current = await ProcessIdentity.readAsync(found.processId);
    if (Object.isUndefined(current) || current.startTime !== found.startTime)
      return false;
    await ProcessTree.endAsync(found);
    this.log(Resources.formatHungRuntimeEnded(found.processId));
    return true;
  }
}
