/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { FilePresence } from "../../src/services/file-presence.js";

@TestClass
export class FilePresenceTests {
  @TestMethod
  public async findsAFileAndAFolderButNotAMissingPathOrOneUnderAFile(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-file-presence-");
    try {
      await writeFile(join(folder, "notes.txt"), "notes");
      await mkdir(join(folder, "nested"));

      const found = await Promise.all(["notes.txt", "nested", "missing.txt", join("notes.txt", "below")].map(t => FilePresence.existsAsync(join(folder, t))));

      Assert.areEqual("true,true,false,false", found.join(","));
      const missing = await Promise.all(["notes.txt", "nested", "missing.txt", join("missing", "below"), "can't be asked for\0"].map(t => FilePresence.isMissingAsync(join(folder, t))));
      Assert.areEqual("false,false,true,true,false", missing.join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
