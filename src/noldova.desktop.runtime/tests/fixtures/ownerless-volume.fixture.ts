/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";

import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { OwnerlessMountFixture } from "./ownerless-mount.fixture.js";

export class OwnerlessVolumeFixture implements AsyncDisposable {
  private static readonly MOUNT_POINT: string = "discovery";

  private readonly folder: TemporaryFolderFixture;
  private readonly mount: OwnerlessMountFixture;

  public readonly mountPoint: string;

  private constructor(folder: TemporaryFolderFixture, mount: OwnerlessMountFixture) {
    this.folder = folder;
    this.mount = mount;
    this.mountPoint = path.join(folder.path, OwnerlessVolumeFixture.MOUNT_POINT);
  }

  public static async createAsync(mount: OwnerlessMountFixture = new OwnerlessMountFixture()): Promise<OwnerlessVolumeFixture> {
    const volume = new OwnerlessVolumeFixture(await TemporaryFolderFixture.createAsync(), mount);
    await mkdir(volume.mountPoint);
    try {
      await mount.mountAsync(volume.mountPoint);
      return volume;
    }
    catch (error) {
      await volume[Symbol.asyncDispose]().catch((left: unknown) => {
        throw new AggregateError([error, left], String(left));
      });
      throw error;
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    if (await this.mount.isMountedAsync(this.mountPoint)) {
      const failure = await this.mount.unmountAsync(this.mountPoint).then(() => undefined, (error: unknown) => error);
      if (await this.mount.isMountedAsync(this.mountPoint))
        throw new Error(`The volume is still mounted at ${this.mountPoint}, so its folder is left in place.`, { cause: failure });
    }
    await this.folder[Symbol.asyncDispose]();
  }
}
