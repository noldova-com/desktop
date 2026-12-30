/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import type { StartExplanation } from "@noldova/desktop.runtime";

import { StartupStateKind } from "../enums/startup-state-kind.js";
import { Resources } from "../resources.js";

export class StartupState {
  public readonly kind: StartupStateKind;
  public readonly details: readonly string[];

  private constructor(kind: StartupStateKind, details: readonly string[]) {
    this.kind = kind;
    this.details = [...details];
  }

  public static connecting(description: string = String.empty, elapsed: string = String.empty, explanation?: StartExplanation): StartupState {
    if (description !== String.empty && !Object.isUndefined(explanation))
      return new StartupState(StartupStateKind.Connecting, explanation.visible ? [description, elapsed, explanation.text] : [description, elapsed, String.empty, explanation.text]);
    return new StartupState(StartupStateKind.Connecting, description === String.empty ? [] : [description, elapsed]);
  }

  public static preShellData(location: string): StartupState {
    return new StartupState(StartupStateKind.PreShellData, [location]);
  }

  public static workInProgress(descriptions: readonly string[]): StartupState {
    return new StartupState(StartupStateKind.WorkInProgress, descriptions);
  }

  public static waitingForWork(descriptions: readonly string[]): StartupState {
    return new StartupState(StartupStateKind.WaitingForWork, descriptions);
  }

  public static newerBuild(version: string): StartupState {
    return new StartupState(StartupStateKind.NewerBuild, [version]);
  }

  public static failed(message: string): StartupState {
    return new StartupState(StartupStateKind.Failed, [message]);
  }

  public static updating(version: string): StartupState {
    return new StartupState(StartupStateKind.Updating, [version]);
  }

  public static ready(): StartupState {
    return new StartupState(StartupStateKind.Ready, []);
  }

  public toJson(): JsonObject {
    return { [Resources.kindField]: this.kind, [Resources.detailsField]: [...this.details] };
  }
}
