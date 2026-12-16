/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

export class OwnerlessMountFixture {
  private static readonly FILE_SYSTEM: string = "devfs";
  private static readonly MOUNT_COMMAND: string = "/sbin/mount_devfs";
  private static readonly UNMOUNT_COMMAND: string = "/sbin/umount";
  private static readonly PERL_COMMAND: string = "/usr/bin/perl";
  private static readonly MOUNT_CALL: number = 167;
  private static readonly UPDATE_FLAG: number = 0x1_0000;
  private static readonly IGNORE_OWNERSHIP_FLAG: number = 0x20_0000;
  private static readonly IGNORE_OWNERSHIP: string = [
    `my $flags = ${OwnerlessMountFixture.UPDATE_FLAG | OwnerlessMountFixture.IGNORE_OWNERSHIP_FLAG};`,
    `syscall(${OwnerlessMountFixture.MOUNT_CALL}, $ARGV[0], $ARGV[1], $flags, 0) == 0 or die "$ARGV[1] can't ignore ownership: $!\\n";`
  ].join(" ");

  private static async runAsync(file: string, commandArguments: readonly string[]): Promise<void> {
    await promisify(execFile)(file, commandArguments);
  }

  public async mountAsync(mountPoint: string): Promise<void> {
    await OwnerlessMountFixture.runAsync(OwnerlessMountFixture.MOUNT_COMMAND, [OwnerlessMountFixture.FILE_SYSTEM, mountPoint]);
    await OwnerlessMountFixture.runAsync(OwnerlessMountFixture.PERL_COMMAND, ["-e", OwnerlessMountFixture.IGNORE_OWNERSHIP, OwnerlessMountFixture.FILE_SYSTEM, mountPoint]);
  }

  public async unmountAsync(mountPoint: string): Promise<void> {
    await OwnerlessMountFixture.runAsync(OwnerlessMountFixture.UNMOUNT_COMMAND, ["-f", mountPoint]);
  }

  public async isMountedAsync(mountPoint: string): Promise<boolean> {
    return (await stat(mountPoint)).dev !== (await stat(path.dirname(mountPoint))).dev;
  }
}
