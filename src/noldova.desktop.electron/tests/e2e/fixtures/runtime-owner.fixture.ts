/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, stat } from "node:fs/promises";

import "@noldova/context.core";
import { type DataDirectory, DiscoveryReader } from "@noldova/desktop.runtime";

import { ProcessListFixture } from "./process-list.fixture.ts";

export class RuntimeOwnerFixture {
  private static readonly WRITE_LOCK: RegExp = /^\d+:\s+POSIX\s+ADVISORY\s+WRITE\s+(\d+)\s+(\S+)\s+/;

  public static async describeAsync(directory: DataDirectory): Promise<string> {
    const holder = process.platform === "linux" ? await RuntimeOwnerFixture.findWriterAsync(directory).catch(() => null) : null;
    const processId = holder ?? (await DiscoveryReader.readAsync(directory).catch(() => null))?.processId;
    if (Object.isUndefined(processId))
      return "The holder could not be identified.";
    const source = Object.isNull(holder) ? "Discovery now names" : "The kernel reports a write lock held by";
    try {
      const name = ProcessListFixture.readNames([processId]).get(processId);
      return `${source} PID ${processId} (${name ?? "name unavailable"}).`;
    }
    catch {
      return `${source} PID ${processId} (name unavailable).`;
    }
  }

  private static async findWriterAsync(directory: DataDirectory): Promise<number | null> {
    const { dev, ino } = await stat(directory.ownershipDatabase, { bigint: true });
    const major = ((dev >> 8n) & 0xfffn) | ((dev >> 32n) & ~0xfffn);
    const minor = (dev & 0xffn) | ((dev >> 12n) & ~0xffn);
    const device = [major, minor].map(t => t.toString(16).padStart(2, "0")).join(":");
    const file = `${device}:${ino}`;
    const locks = await readFile("/proc/locks", "utf8");
    for (const line of locks.split("\n")) {
      const match = RuntimeOwnerFixture.WRITE_LOCK.exec(line);
      if (match?.[2] === file)
        return Number(match[1]);
    }
    return null;
  }
}
