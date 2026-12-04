/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NpmStall {
  private static readonly ERROR_CODE_PATTERN: RegExp = /^\d+ error code (ETIMEDOUT|ECONNRESET)\r?$/m;
  private static readonly READ_PATTERN: RegExp = /^\d+ error (syscall read|network aborted)\r?$/m;
  private static readonly IDLE_PATTERN: RegExp = /^\d+ error code EIDLETIMEOUT\r?$/m;
  private static readonly NOT_FOUND_PATTERN: RegExp = /^\d+ error code ENOTFOUND\r?$/m;
  private static readonly LOOKUP_PATTERN: RegExp = /^\d+ error syscall getaddrinfo\r?$/m;

  public static isRetriable(log: string): boolean {
    return NpmStall.IDLE_PATTERN.test(log) || (NpmStall.ERROR_CODE_PATTERN.test(log) && NpmStall.READ_PATTERN.test(log))
      || (NpmStall.NOT_FOUND_PATTERN.test(log) && NpmStall.LOOKUP_PATTERN.test(log));
  }
}
