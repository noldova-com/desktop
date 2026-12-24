/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { FolderCreation } from "@noldova/desktop.runtime";

export class SecretKeyProfileFixture {
  public static readonly KEY: string = JSON.stringify({ os_crypt: { encrypted_key: "RFBBUEk=" } });

  public readonly folder: string;

  private constructor(folder: string) {
    this.folder = folder;
  }

  public static async useAsync(run: (profile: SecretKeyProfileFixture) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-secret-key-");
    try {
      await run(new SecretKeyProfileFixture(folder));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public writeAsync(content: string = SecretKeyProfileFixture.KEY): Promise<void> {
    return writeFile(join(this.folder, "Local State"), content);
  }
}
