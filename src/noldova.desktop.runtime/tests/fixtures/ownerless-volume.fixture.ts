/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

export class OwnerlessVolumeFixture implements AsyncDisposable {
  private static readonly FILE_SYSTEM: string = "devfs";
  private static readonly MOUNT_COMMAND: string = "/sbin/mount_devfs";
  private static readonly UNMOUNT_COMMAND: string = "/sbin/umount";
  private static readonly PERL_COMMAND: string = "/usr/bin/perl";
  private static readonly MOUNT_CALL: number = 167;
  private static readonly UPDATE_FLAG: number = 0x1_0000;
  private static readonly IGNORE_OWNERSHIP_FLAG: number = 0x20_0000;
  private static readonly IGNORE_OWNERSHIP: string = [
    `my $flags = ${OwnerlessVolumeFixture.UPDATE_FLAG | OwnerlessVolumeFixture.IGNORE_OWNERSHIP_FLAG};`,
    `syscall(${OwnerlessVolumeFixture.MOUNT_CALL}, $ARGV[0], $ARGV[1], $flags, 0) == 0 or die "$ARGV[1] can't ignore ownership: $!\n";`
  ].join(" ");

  public readonly mountPoint: string;

  private constructor(mountPoint: string) {
    this.mountPoint = mountPoint;
  }

  private static async runAsync(file: string, commandArguments: readonly string[]): Promise<void> {
    await promisify(execFile)(file, commandArguments);
  }

  public static async mountAsync(mountPoint: string): Promise<OwnerlessVolumeFixture> {
    await OwnerlessVolumeFixture.runAsync(OwnerlessVolumeFixture.MOUNT_COMMAND, [OwnerlessVolumeFixture.FILE_SYSTEM, mountPoint]);
    const volume = new OwnerlessVolumeFixture(mountPoint);
    try {
      await OwnerlessVolumeFixture.runAsync(OwnerlessVolumeFixture.PERL_COMMAND, ["-e", OwnerlessVolumeFixture.IGNORE_OWNERSHIP, OwnerlessVolumeFixture.FILE_SYSTEM, mountPoint]);
      return volume;
    }
    catch (error) {
      await volume[Symbol.asyncDispose]();
      throw error;
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await OwnerlessVolumeFixture.runAsync(OwnerlessVolumeFixture.UNMOUNT_COMMAND, ["-f", this.mountPoint]);
  }
}
