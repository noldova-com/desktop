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
import type { SecretInput } from "./secret-input.js";

export class ProcessRequest {
  public readonly program: string;
  public readonly arguments: readonly string[];
  public readonly workingFolder: string;
  public readonly environment: Readonly<Record<string, string>>;
  public readonly inherit: readonly string[];
  public readonly signal: AbortSignal | undefined;
  public readonly isVerbatim: boolean;
  public readonly secretInput?: SecretInput | null;
  public readonly expectedFolder?: string | null;

  public constructor(
    program: string,
    launchArguments: readonly string[],
    workingFolder: string,
    environment: Readonly<Record<string, string>> = {},
    inherit: readonly string[] = [],
    signal?: AbortSignal,
    isVerbatim: boolean = false,
    secretInput: SecretInput | null = null,
    expectedFolder: string | null = null) {
    ArgumentException.throwIfNullOrWhitespace(program, Resources.programParameterName);
    if (!path.isAbsolute(workingFolder))
      throw new ArgumentException(Resources.workingFolderNotAbsolute, Resources.workingFolderParameterName);
    if (!Object.isNull(expectedFolder) && !path.isAbsolute(expectedFolder))
      throw new ArgumentException(Resources.expectedFolderNotAbsolute, Resources.expectedFolderParameterName);
    ProcessRequest.requireNames(Object.keys(environment), Resources.environmentParameterName);
    ProcessRequest.requireNames(inherit, Resources.inheritParameterName);

    this.program = program;
    this.arguments = [...launchArguments];
    this.workingFolder = workingFolder;
    this.environment = { ...environment };
    this.inherit = [...inherit];
    this.signal = signal;
    this.isVerbatim = isVerbatim;
    this.secretInput = secretInput;
    this.expectedFolder = expectedFolder;
  }

  private static requireNames(names: readonly string[], parameterName: string): void {
    const invalid = names.find(t => !Resources.environmentNamePattern.test(t));
    if (!Object.isUndefined(invalid))
      throw new ArgumentException(Resources.formatEnvironmentNameInvalid(invalid), parameterName);
  }
}
