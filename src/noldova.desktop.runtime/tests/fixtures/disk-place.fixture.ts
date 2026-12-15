/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";

export class DiskPlaceFixture {
  public static readonly OFFSET: number = 4_194_304;
  private static readonly SCRIPT: string =
    "open(my $file, '<', $ARGV[0]) or die $!; my $place = pack('Lqq', 0, 4096, $ARGV[1]); fcntl($file, 65, $place) or die $!; print((unpack('Lqq', $place))[2]);";

  public static read(file: string): string {
    return execFileSync("/usr/bin/perl", ["-e", DiskPlaceFixture.SCRIPT, file, String(DiskPlaceFixture.OFFSET)], { encoding: "utf8" });
  }
}
