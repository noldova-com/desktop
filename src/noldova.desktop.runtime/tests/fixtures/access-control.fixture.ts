/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { FolderCreation } from "@noldova/desktop.runtime";

export class AccessControlFixture {
  public static readSddl(target: string): string {
    const folder = path.join(tmpdir(), `desktop-access-${randomUUID()}`);
    FolderCreation.create(folder);
    try {
      const file = path.join(folder, "access.sddl");
      AccessControlFixture.runAccessCommand([target, "/save", file]);
      return readFileSync(file, "utf16le").trim().split(/\r?\n/).join(" ");
    }
    finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }

  public static runAccessCommand(commandArguments: readonly string[]): void {
    execFileSync(path.join(process.env["SystemRoot"] ?? String.empty, "System32", "icacls.exe"), commandArguments, { encoding: "utf8" });
  }
}
