/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { cp, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { DeviceFolderOwner } from "../../src/services/device-folder-owner.js";

@TestClass
export class DeviceFolderOwnerTests {
  @TestMethod
  public async staysTheSameForAFolderAndDiffersForACopyOfIt(): Promise<void> {
    const root = await FolderCreation.createTemporaryAsync("desktop-folder-owner-");
    try {
      const folder = path.join(root, "device");
      await mkdir(folder);
      const first = await DeviceFolderOwner.readAsync(folder);
      await writeFile(path.join(folder, "microphone.json"), "{}");
      await cp(folder, path.join(root, "copy"), { recursive: true, preserveTimestamps: true });
      const copied = await DeviceFolderOwner.readAsync(path.join(root, "copy"));
      await rename(folder, path.join(root, "moved"));
      const moved = await DeviceFolderOwner.readAsync(path.join(root, "moved"));

      Assert.isTrue(/^[0-9a-f]{64}$/u.test(first), first);
      Assert.areEqual(first, moved);
      Assert.areNotEqual(first, copied);
      await Assert.throwsAsync(() => DeviceFolderOwner.readAsync(folder), Error);
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}
