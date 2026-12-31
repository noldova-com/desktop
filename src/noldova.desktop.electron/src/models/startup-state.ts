/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import type { LeftoverRuntime, StartExplanation } from "@noldova/desktop.runtime";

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

  public static closing(): StartupState {
    return new StartupState(StartupStateKind.Closing, []);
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

  public static leftoverRuntime(leftover: LeftoverRuntime | null): StartupState {
    return new StartupState(StartupStateKind.LeftoverRuntime, Object.isNull(leftover)
      ? []
      : [Resources.formatLeftoverProcess(leftover.process.processId, StartupState.findOtherName(leftover.program)), leftover.program]);
  }

  public static keyFolderNotPrivate(folder: string, isOfAnotherAccount: boolean): StartupState {
    return new StartupState(isOfAnotherAccount ? StartupStateKind.KeyFolderOfAnotherAccount : StartupStateKind.KeyFolderNotPrivate, [folder]);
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

  private static findOtherName(program: string): string {
    const name = program.replace(Resources.programFolderPattern, String.empty);
    return StartupState.simplify(name.replace(Resources.programSuffixPattern, String.empty)) === StartupState.simplify(Resources.applicationName) ? String.empty : name;
  }

  private static simplify(name: string): string {
    return name.replace(Resources.nameSeparatorsPattern, String.empty).toLowerCase();
  }
}
