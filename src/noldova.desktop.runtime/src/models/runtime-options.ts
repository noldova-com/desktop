/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { DataDirectory } from "../services/data-directory/data-directory.js";
import { ModuleDeclarationReader } from "../services/modules/module-declaration.reader.js";
import { ProductInfo } from "./product-info.js";
import { ServerSettings } from "./server-settings.js";

export class RuntimeOptions {
  public readonly dataDirectory: DataDirectory;
  public readonly idleGraceMilliseconds: number;
  public readonly serverSettings: ServerSettings;
  public readonly declarationsFile: string;
  public readonly startLogName: string | null;
  public readonly takeoverMilliseconds: number;
  public readonly installationFolder: string | null;
  public readonly launchTimeoutMilliseconds: number;
  public readonly settingsSource: DataDirectory | null;
  public readonly permissionsModule: string | null;
  public readonly microphoneModule: string | null;

  public constructor(
    dataDirectory: DataDirectory,
    idleGraceMilliseconds: number = Resources.idleGrace,
    serverSettings: ServerSettings = new ServerSettings(),
    declarationsFile: string = RuntimeOptions.locateDeclarations(),
    startLogName: string | null = null,
    takeoverMilliseconds: number = Resources.takeover,
    installationFolder: string | null = null,
    launchTimeoutMilliseconds: number = Resources.launchTimeout,
    settingsSource: DataDirectory | null = null,
    permissionsModule: string | null = ProductInfo.current.permissionsModule,
    microphoneModule: string | null = ProductInfo.current.microphoneModule) {
    if (!Object.isNull(startLogName) && !Resources.startLogNamePattern.test(startLogName))
      throw new ArgumentException(Resources.formatStartLogNameInvalid(startLogName), Resources.startLogNameParameterName);

    this.dataDirectory = dataDirectory;
    this.idleGraceMilliseconds = idleGraceMilliseconds;
    this.serverSettings = serverSettings;
    this.declarationsFile = declarationsFile;
    this.startLogName = startLogName;
    this.takeoverMilliseconds = takeoverMilliseconds;
    this.installationFolder = installationFolder;
    this.launchTimeoutMilliseconds = launchTimeoutMilliseconds;
    this.settingsSource = settingsSource;
    this.permissionsModule = permissionsModule;
    this.microphoneModule = microphoneModule;
  }

  public static parse(entryArguments: readonly string[]): RuntimeOptions {
    let dataDirectory: string | undefined;
    let idleGrace = Resources.idleGrace;
    let launchTimeout = Resources.launchTimeout;
    let startLogName: string | null = null;
    let installationFolder: string | null = null;
    let settingsSource: DataDirectory | null = null;
    for (let index = 0; index < entryArguments.length; index += 2) {
      const name = entryArguments[index];
      const value = entryArguments[index + 1];
      if (Object.isUndefined(value))
        throw new ArgumentException(Resources.formatArgumentWithoutValue(String(name)), Resources.argumentsParameterName);
      if (name === Resources.dataDirectoryArgument)
        dataDirectory = value;
      else if (name === Resources.idleGraceArgument && Resources.positiveIntegerPattern.test(value))
        idleGrace = Number(value);
      else if (name === Resources.launchTimeoutArgument && Resources.positiveIntegerPattern.test(value))
        launchTimeout = Number(value);
      else if (name === Resources.startLogArgument)
        startLogName = value;
      else if (name === Resources.installationArgument)
        installationFolder = value;
      else if (name === Resources.settingsFromArgument)
        settingsSource = new DataDirectory(value);
      else
        throw new ArgumentException(Resources.formatArgumentInvalid(String(name), value), Resources.argumentsParameterName);
    }
    if (Object.isUndefined(dataDirectory))
      throw new ArgumentException(Resources.dataDirectoryRequired, Resources.argumentsParameterName);
    return new RuntimeOptions(new DataDirectory(dataDirectory), idleGrace, new ServerSettings(), RuntimeOptions.locateDeclarations(), startLogName, Resources.takeover, installationFolder, launchTimeout,
      settingsSource);
  }

  private static locateDeclarations(): string {
    return ModuleDeclarationReader.locate(fileURLToPath(import.meta.url));
  }
}
