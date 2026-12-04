/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.ts";

export class FileErrors {
  public static isMissing(error: unknown): boolean {
    return FileErrors.hasCode(error, Resources.missingFileCodes);
  }

  public static isUnreachable(error: unknown): boolean {
    return FileErrors.hasCode(error, Resources.unreachableFileCodes);
  }

  public static isDenied(error: unknown): boolean {
    return FileErrors.hasCode(error, Resources.deniedFileCodes);
  }

  public static isHeld(error: unknown): boolean {
    return FileErrors.hasCode(error, Resources.heldFileCodes);
  }

  public static isUnsized(error: unknown): boolean {
    return FileErrors.hasCode(error, Resources.unsizedFileCodes) && FileErrors.callOf(error) === Resources.fileStatusCall;
  }

  public static codeOf(error: unknown): string {
    const code: unknown = error instanceof Error && Resources.errorCodeField in error ? error[Resources.errorCodeField] : undefined;
    return Object.isString(code) ? code : String.empty;
  }

  public static callOf(error: unknown): string {
    const call: unknown = error instanceof Error && Resources.errorCallField in error ? error[Resources.errorCallField] : undefined;
    return Object.isString(call) ? call : String.empty;
  }

  private static hasCode(error: unknown, codes: ReadonlySet<string>): boolean {
    return codes.has(FileErrors.codeOf(error));
  }
}
