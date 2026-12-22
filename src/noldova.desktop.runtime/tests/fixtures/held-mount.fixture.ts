/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { OwnerlessMountFixture } from "./ownerless-mount.fixture.js";

export class HeldMountFixture extends OwnerlessMountFixture {
  private readonly mountFailure: Error | null;
  private isMounted: boolean = false;

  public readonly unmountFailure: Error = new Error("umount: Resource busy");
  public isHeld: boolean = true;
  public device: string | null = null;

  public constructor(mountFailure: Error | null = null) {
    super();
    this.mountFailure = mountFailure;
  }

  public override async mountAsync(mountPoint: string): Promise<void> {
    this.device = path.join(mountPoint, "device");
    await writeFile(this.device, "kept");
    this.isMounted = true;
    if (!Object.isNull(this.mountFailure))
      throw this.mountFailure;
  }

  public override unmountAsync(): Promise<void> {
    if (this.isHeld)
      return Promise.reject(this.unmountFailure);
    this.isMounted = false;
    return Promise.resolve();
  }

  public override isMountedAsync(): Promise<boolean> {
    return Promise.resolve(this.isMounted);
  }
}
