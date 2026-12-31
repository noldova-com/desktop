/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import "@noldova/context.core";
import { Assert } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

export class AddonShimFixture {
  private static readonly NODE_GYP_SEGMENTS: readonly string[] = ["..", "node_modules", "node-gyp", "bin", "node-gyp.js"];
  private static readonly PACKAGE_SEGMENTS: readonly string[] = ["src", "noldova.desktop.electron", "package.json"];
  private static readonly HEADERS_SEGMENTS: readonly string[] = ["_build", "node-gyp"];
  private static readonly LOCAL_HEADERS_SEGMENTS: readonly string[] = ["include", "node", "common.gypi"];
  private static readonly SOURCE: string = "shim.c";
  private static readonly TARGET: string = "shim";
  private static readonly CHILD_LIMIT: number = 60_000;

  public static async playAsync(source: string, script: string, addon: string): Promise<readonly string[]> {
    const npm = process.env["npm_execpath"];
    if (Object.isUndefined(npm) || npm.length === 0)
      Assert.fail("npm_execpath is not set; run the tests through npm test.");
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(path.join(folder.path, AddonShimFixture.SOURCE), source);
    await writeFile(path.join(folder.path, "binding.gyp"), JSON.stringify({
      targets: [{ target_name: AddonShimFixture.TARGET, sources: [AddonShimFixture.SOURCE], defines: ["NAPI_VERSION=8"] }]
    }));
    const runAsync = promisify(execFile);
    await runAsync(process.execPath, [
      path.join(path.dirname(String(npm)), ...AddonShimFixture.NODE_GYP_SEGMENTS), "rebuild", "--loglevel=error",
      "--enable-lto=false", "--enable-thin-lto=false",
      ...AddonShimFixture.locateHeaders()
    ], { cwd: folder.path });
    const shim = path.join(folder.path, "build", "Release", `${AddonShimFixture.TARGET}.node`);
    const { stdout } = await runAsync(process.execPath, ["-e", script, shim, addon], { timeout: AddonShimFixture.CHILD_LIMIT, killSignal: "SIGKILL" });
    return stdout.trim().split("\n");
  }

  private static locateHeaders(): readonly string[] {
    const node = path.dirname(path.dirname(process.execPath));
    return existsSync(path.join(node, ...AddonShimFixture.LOCAL_HEADERS_SEGMENTS))
      ? ["--nodedir", node]
      : ["--devdir", path.join(AddonShimFixture.findRoot(), ...AddonShimFixture.HEADERS_SEGMENTS)];
  }

  private static findRoot(): string {
    let folder = path.dirname(fileURLToPath(import.meta.url));
    while (!existsSync(path.join(folder, ...AddonShimFixture.PACKAGE_SEGMENTS))) {
      const parent = path.dirname(folder);
      if (parent === folder)
        Assert.fail("The repository was not found above the tests.");
      folder = parent;
    }
    return folder;
  }
}
