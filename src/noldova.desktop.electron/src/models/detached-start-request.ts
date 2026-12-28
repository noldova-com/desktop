/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class DetachedStartRequest {
  public readonly executable: string;
  public readonly launchArguments: readonly string[];
  public readonly errorFile: string;
  public readonly environment: Readonly<Record<string, string>>;
  public readonly isHidden: boolean;

  public constructor(executable: string, launchArguments: readonly string[], errorFile: string, environment: NodeJS.ProcessEnv, isHidden: boolean = true) {
    ArgumentException.throwIfNullOrWhitespace(executable, Resources.executableField);
    ArgumentException.throwIfNullOrWhitespace(errorFile, Resources.errorFileField);

    this.isHidden = isHidden;
    this.executable = executable;
    this.launchArguments = [...launchArguments];
    this.errorFile = errorFile;
    this.environment = Object.fromEntries(Object.entries(environment).filter((t): t is [string, string] => Object.isString(t[1])));
  }

  public static fromJson(value: unknown): DetachedStartRequest {
    const json = JsonReader.fromValue(value);
    const environment = json.readObject(Resources.environmentField);
    const variables: Record<string, string> = {};
    for (const [name, variable] of Object.entries(environment.toJson())) {
      if (!Object.isString(variable))
        throw new JsonException(Resources.environmentNotText, Resources.formatJsonPath(environment.path, name));
      variables[name] = variable;
    }
    return new DetachedStartRequest(
      json.readNonBlankString(Resources.executableField),
      json.readStringArray(Resources.argumentsField),
      json.readNonBlankString(Resources.errorFileField),
      variables,
      !json.hasField(Resources.isHiddenField) || json.readBoolean(Resources.isHiddenField));
  }

  public toJson(): JsonObject {
    return {
      [Resources.isHiddenField]: this.isHidden,
      [Resources.executableField]: this.executable,
      [Resources.argumentsField]: [...this.launchArguments],
      [Resources.errorFileField]: this.errorFile,
      [Resources.environmentField]: { ...this.environment }
    };
  }
}
