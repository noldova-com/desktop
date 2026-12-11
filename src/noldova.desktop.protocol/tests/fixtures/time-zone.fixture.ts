/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

/// <reference types="node" />

import "@noldova/context.core";

export class TimeZoneFixture implements Disposable {
  private static readonly ZONE: string = "TZ";
  private readonly saved: string | undefined = process.env[TimeZoneFixture.ZONE];

  public set(zone: string): void {
    process.env[TimeZoneFixture.ZONE] = zone;
  }

  public [Symbol.dispose](): void {
    if (Object.isUndefined(this.saved))
      delete process.env[TimeZoneFixture.ZONE];
    else
      process.env[TimeZoneFixture.ZONE] = this.saved;
  }
}
