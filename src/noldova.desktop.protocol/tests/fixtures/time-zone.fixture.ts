/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class TimeZoneFixture implements Disposable {
  private static readonly PROCESS: string = "process";
  private static readonly ENVIRONMENT: string = "env";
  private static readonly ZONE: string = "TZ";
  private readonly environment: object;
  private readonly saved: unknown;

  public constructor() {
    const host: unknown = Reflect.get(globalThis, TimeZoneFixture.PROCESS);
    const environment: unknown = Object.isObject(host) ? Reflect.get(host, TimeZoneFixture.ENVIRONMENT) : undefined;
    if (!Object.isObject(environment))
      throw new TypeError("The tests run without a process environment to set the time zone in.");
    this.environment = environment;
    this.saved = Reflect.get(environment, TimeZoneFixture.ZONE);
  }

  public set(zone: string): void {
    Reflect.set(this.environment, TimeZoneFixture.ZONE, zone);
  }

  public [Symbol.dispose](): void {
    if (Object.isUndefined(this.saved))
      Reflect.deleteProperty(this.environment, TimeZoneFixture.ZONE);
    else
      Reflect.set(this.environment, TimeZoneFixture.ZONE, this.saved);
  }
}
