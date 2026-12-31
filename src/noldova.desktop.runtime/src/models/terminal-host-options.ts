/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { DataDirectory } from "../services/data-directory/data-directory.js";
import { ServerSettings } from "./server-settings.js";

export class TerminalHostOptions {
  public readonly dataDirectory: DataDirectory;
  public readonly idleGraceMilliseconds: number;
  public readonly serverSettings: ServerSettings;
  public readonly instance: string | null;

  public constructor(dataDirectory: DataDirectory, idleGraceMilliseconds: number = Resources.idleGrace, serverSettings: ServerSettings = new ServerSettings(),
    instance: string | null = null) {
    this.instance = instance;
    this.dataDirectory = dataDirectory;
    this.idleGraceMilliseconds = idleGraceMilliseconds;
    this.serverSettings = serverSettings;
  }

  public get discoveryFile(): string {
    return Object.isNull(this.instance) ? this.dataDirectory.terminalHostFile : path.join(this.dataDirectory.discoveryFolder, this.instance + Resources.jsonExtension);
  }

  public get socket(): string {
    return Object.isNull(this.instance) ? this.dataDirectory.terminalHostSocket : path.join(this.dataDirectory.discoveryFolder, this.instance);
  }

  public get lockDirectory(): DataDirectory {
    const folder = this.dataDirectory.terminalHostFolder;
    return new DataDirectory(Object.isNull(this.instance) ? folder : path.join(folder, this.instance));
  }

  public get copiesFolder(): string {
    return path.join(this.dataDirectory.terminalHostFolder, Resources.libraryCopiesFolderName);
  }

  public static parse(entryArguments: readonly string[]): TerminalHostOptions {
    let dataDirectory: string | undefined;
    let instance: string | null = null;
    let idleGrace = Resources.idleGrace;
    for (let index = 0; index < entryArguments.length; index += 2) {
      const name = entryArguments[index];
      const value = entryArguments[index + 1];
      if (Object.isUndefined(value))
        throw new ArgumentException(Resources.formatArgumentWithoutValue(String(name)), Resources.argumentsParameterName);
      if (name === Resources.dataDirectoryArgument)
        dataDirectory = value;
      else if (name === Resources.terminalInstanceArgument && Resources.terminalInstancePattern.test(value))
        instance = value;
      else if (name === Resources.idleGraceArgument && Resources.positiveIntegerPattern.test(value))
        idleGrace = Number(value);
      else
        throw new ArgumentException(Resources.formatArgumentInvalid(String(name), value), Resources.argumentsParameterName);
    }
    if (Object.isUndefined(dataDirectory))
      throw new ArgumentException(Resources.dataDirectoryRequired, Resources.argumentsParameterName);
    return new TerminalHostOptions(new DataDirectory(dataDirectory), idleGrace, undefined, instance);
  }

  public toArguments(): readonly string[] {
    return [Resources.dataDirectoryArgument, this.dataDirectory.root, Resources.idleGraceArgument, String(this.idleGraceMilliseconds),
      ...Object.isNull(this.instance) ? [] : [Resources.terminalInstanceArgument, this.instance]];
  }
}
