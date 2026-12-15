/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";

export class DatabaseLockFixture {
  private static readonly SCRIPT: string = [
    "open(my $file, '+<', $ARGV[0]) or die $!;",
    "my $mac = $^O eq 'darwin';",
    "my $lock = $mac ? pack('qqlss', 0x40000002, 510, 0, 3, 0) : pack('ssx4qqlx4', 1, 0, 0x40000002, 510, 0);",
    "fcntl($file, $mac ? 7 : 5, $lock) or die $!;",
    "print(($mac ? (unpack('qqlss', $lock))[3] : (unpack('ss', $lock))[0]) == 2 ? 'free' : 'held');"
  ].join(" ");

  public static read(file: string): string {
    return execFileSync("/usr/bin/perl", ["-e", DatabaseLockFixture.SCRIPT, file], { encoding: "utf8" });
  }
}
