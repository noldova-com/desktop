/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, type FileHandle, mkdir, open, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import "@noldova/context.core";
import { Assert } from "@noldova/context.testing";

import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { WaitFixture } from "./wait.fixture.js";

export class FolderWatchShimFixture implements AsyncDisposable {
  public static readonly HOLD_STOP: string = "hold-stop";
  public static readonly HOLD_START: string = "hold-start";
  public static readonly FAIL_START: string = "fail-start";
  public static readonly LOSE_EVENTS: string = "lose-events";
  private static readonly LIMIT: number = 20_000;
  private static readonly SOURCE_SEGMENTS: readonly string[] = ["src", "noldova.desktop.runtime", "src", "native", "folder-watch.c"];
  private static readonly NODE_GYP_SEGMENTS: readonly string[] = ["..", "node_modules", "node-gyp", "bin", "node-gyp.js"];
  private static readonly HEADERS_SEGMENTS: readonly string[] = ["_build", "node-gyp"];
  private static readonly LOCAL_HEADERS_SEGMENTS: readonly string[] = ["include", "node", "common.gypi"];
  private static readonly TARGET: string = "folder_watch";
  private static readonly LOG: string = "calls";
  private static readonly NO_NPM: string = "npm_execpath is not set; run the tests through npm test.";
  private static readonly SHIM: string = `
#include_next <CoreServices/CoreServices.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
static FSEventStreamCallback shim_callback;
static void *shim_info;
static const char *shim_beside(const char *name, char path[PATH_MAX]) {
  Dl_info self;
  if (dladdr((void *)&shim_info, &self) == 0)
    return "";
  snprintf(path, PATH_MAX, "%.*s/%s", (int)(strrchr(self.dli_fname, '/') - self.dli_fname), self.dli_fname, name);
  return path;
}
static int shim_has(const char *name) {
  char path[PATH_MAX];
  return access(shim_beside(name, path), F_OK) == 0;
}
static void shim_log(const char *line) {
  char path[PATH_MAX];
  int file = open(shim_beside("calls", path), O_WRONLY | O_APPEND | O_CREAT, 0600);
  if (file >= 0) {
    (void)!write(file, line, strlen(line));
    close(file);
  }
}
static void shim_hold(const char *gate) {
  char path[PATH_MAX];
  int file = shim_has(gate) ? open(shim_beside(gate, path), O_RDONLY) : -1;
  if (file >= 0)
    close(file);
}
static FSEventStreamRef shim_create(CFAllocatorRef allocator, FSEventStreamCallback callback, FSEventStreamContext *context, CFArrayRef paths,
    FSEventStreamEventId since, CFTimeInterval latency, FSEventStreamCreateFlags flags) {
  shim_callback = callback;
  shim_info = context->info;
  return FSEventStreamCreate(allocator, callback, context, paths, since, latency, flags);
}
static Boolean shim_start(FSEventStreamRef stream) {
  char *paths[] = { "/lost", "/lost", "/lost" };
  FSEventStreamEventFlags flags[] = { kFSEventStreamEventFlagUserDropped, kFSEventStreamEventFlagKernelDropped, kFSEventStreamEventFlagMustScanSubDirs };
  FSEventStreamEventId ids[] = { 1, 2, 3 };
  Boolean is_started;
  shim_log("start\\n");
  shim_hold("hold-start");
  if (shim_has("fail-start"))
    return false;
  is_started = FSEventStreamStart(stream);
  if (shim_has("lose-events"))
    for (int i = 0; i < 3; i++)
      shim_callback(stream, shim_info, 1, &paths[i], &flags[i], &ids[i]);
  return is_started;
}
static void shim_stop(FSEventStreamRef stream) {
  shim_log("stop\\n");
  shim_hold("hold-stop");
  FSEventStreamStop(stream);
}
static void shim_invalidate(FSEventStreamRef stream) {
  shim_log("invalidate\\n");
  FSEventStreamInvalidate(stream);
}
static void shim_release(FSEventStreamRef stream) {
  shim_log("release\\n");
  FSEventStreamRelease(stream);
}
#define FSEventStreamCreate shim_create
#define FSEventStreamStart shim_start
#define FSEventStreamStop shim_stop
#define FSEventStreamInvalidate shim_invalidate
#define FSEventStreamRelease shim_release
`;

  private static addon: Promise<Buffer> | null = null;

  private readonly folder: TemporaryFolderFixture;
  private readonly gates: FileHandle[] = [];

  public readonly file: string;

  private constructor(folder: TemporaryFolderFixture, file: string) {
    this.folder = folder;
    this.file = file;
  }

  public static async createAsync(...behaviors: readonly string[]): Promise<FolderWatchShimFixture> {
    const addon = await (FolderWatchShimFixture.addon ??= FolderWatchShimFixture.compileAsync());
    const folder = await TemporaryFolderFixture.createAsync();
    const fixture = new FolderWatchShimFixture(folder, path.join(folder.path, `${FolderWatchShimFixture.TARGET}.node`));
    await writeFile(fixture.file, addon);
    for (const behavior of behaviors)
      await fixture.addAsync(behavior);
    return fixture;
  }

  public async readCallsAsync(): Promise<readonly string[]> {
    const file = path.join(this.folder.path, FolderWatchShimFixture.LOG);
    return existsSync(file) ? (await readFile(file, "utf8")).split("\n").filter(t => t.length > 0) : [];
  }

  public async waitForCallsAsync(call: string, count: number): Promise<boolean> {
    return await WaitFixture.untilAsync(async () => (await this.readCallsAsync()).filter(t => t === call).length >= count, FolderWatchShimFixture.LIMIT);
  }

  public async releaseAsync(gate: string): Promise<void> {
    this.gates.push(await open(path.join(this.folder.path, gate), "r+"));
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const gate of this.gates)
      await gate.close();
    await this.folder[Symbol.asyncDispose]();
  }

  private static async compileAsync(): Promise<Buffer> {
    const npm = process.env["npm_execpath"];
    if (Object.isUndefined(npm) || npm.length === 0)
      Assert.fail(FolderWatchShimFixture.NO_NPM);
    const root = FolderWatchShimFixture.findRoot();
    await using folder = await TemporaryFolderFixture.createAsync();
    const shim = path.join(folder.path, "shim", "CoreServices");
    await mkdir(shim, { recursive: true });
    await writeFile(path.join(shim, "CoreServices.h"), FolderWatchShimFixture.SHIM);
    await copyFile(path.join(root, ...FolderWatchShimFixture.SOURCE_SEGMENTS), path.join(folder.path, "folder-watch.c"));
    await writeFile(path.join(folder.path, "binding.gyp"), JSON.stringify({
      targets: [{ target_name: FolderWatchShimFixture.TARGET, sources: ["folder-watch.c"], include_dirs: ["shim"], defines: ["NAPI_VERSION=8"] }]
    }));
    await promisify(execFile)(process.execPath, [
      path.join(path.dirname(String(npm)), ...FolderWatchShimFixture.NODE_GYP_SEGMENTS), "rebuild", "--loglevel=error", "--enable-lto=false", "--enable-thin-lto=false",
      ...FolderWatchShimFixture.locateHeaders(root)
    ], { cwd: folder.path });
    return await readFile(path.join(folder.path, "build", "Release", `${FolderWatchShimFixture.TARGET}.node`));
  }

  private static locateHeaders(root: string): readonly string[] {
    const node = path.dirname(path.dirname(process.execPath));
    return existsSync(path.join(node, ...FolderWatchShimFixture.LOCAL_HEADERS_SEGMENTS))
      ? ["--nodedir", node]
      : ["--devdir", path.join(root, ...FolderWatchShimFixture.HEADERS_SEGMENTS)];
  }

  private static findRoot(): string {
    let folder = path.dirname(fileURLToPath(import.meta.url));
    while (!existsSync(path.join(folder, ...FolderWatchShimFixture.SOURCE_SEGMENTS))) {
      const parent = path.dirname(folder);
      if (parent === folder)
        Assert.fail("The repository holding the folder watch addon's source was not found above the tests.");
      folder = parent;
    }
    return folder;
  }

  private async addAsync(behavior: string): Promise<void> {
    const file = path.join(this.folder.path, behavior);
    if (behavior === FolderWatchShimFixture.HOLD_STOP || behavior === FolderWatchShimFixture.HOLD_START)
      await promisify(execFile)("/usr/bin/mkfifo", [file]);
    else
      await writeFile(file, String.empty);
  }
}
