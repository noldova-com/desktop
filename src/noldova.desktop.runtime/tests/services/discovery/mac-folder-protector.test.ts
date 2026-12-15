/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile, execFileSync } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  AddonIncompleteException, AddonUnexpectedValueException, CommandFailedException, FolderNotPrivateException, FolderProtectorFactory, MacFolderProtector, SystemCommand
} from "@noldova/desktop.runtime";

import type { IPosixProcessAddon } from "../../../src/interfaces/i-posix-process-addon.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { CommandOutcomeFixture } from "../../fixtures/command-outcome.fixture.js";
import { MacListingFixture } from "../../fixtures/mac-listing.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { SystemCommandFixture } from "../../fixtures/system-command.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class MacFolderProtectorTests {
  private static readonly KEPT_VOLUME: string = "{ calls: [], readVolume(...values) { this.calls.push(values); return ['/System/Volumes/Data', false]; } }";
  private static readonly IGNORED: string = "the volume /Volumes/Shared is mounted with ownership ignored, so every account acts as the owner of its files";
  private static readonly RELEASE_CHANNEL: string = "noldova.test-run.release";
  private static readonly RELEASE_ATTEMPTS: number = 30;
  private static readonly RELEASE_PAUSE_MILLISECONDS: number = 2000;
  private static readonly COMMAND_LIMIT_MILLISECONDS: number = 20_000;
  private static readonly IMAGE_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly MOUNT_LIMIT_MILLISECONDS: number = 2_000;
  private static readonly REFUSAL_LIMIT_MILLISECONDS: number = 2_000;
  private static readonly HOLDERS_LIMIT_MILLISECONDS: number = 8_000;
  private static readonly STALL_LIMIT_MILLISECONDS: number = 5_000;
  private static readonly EXPIRED: unique symbol = Symbol("expired");
  private static readonly SAMPLE_SECONDS: string = "1";
  private static readonly IMAGE_TOOL: string = "/usr/bin/hdiutil";
  private static readonly SAMPLING_TOOLS: readonly string[] = ["/usr/bin/sudo", "/usr/bin/sample"];
  private static readonly SAMPLE_FOLDER_PREFIX: string = "image-stall-";
  private static readonly SAMPLE_FILE: string = "sample.txt";
  private static readonly SAMPLED_PROCESSES: readonly string[] = ["hdiutil", "diskimagesiond", "diskimages-helper", "hdiejectd", "diskarbitrationd"];
  private static readonly CALL_GRAPH_LINES: number = 120;
  private static readonly CALL_GRAPH_START: string = "Call graph:";
  private static readonly CALL_GRAPH_END: RegExp = /^(Total number in stack|Binary Images:)/u;
  private static readonly HOLDER_PROCESS: RegExp = /diskimage|mds|mdworker|fseventsd|fsck|diskarbitration|hdiutil|diskutil|xprotect|syspolicyd/iu;
  private static readonly IMAGE_ENTRIES: RegExp = /^=+$/mu;
  private static readonly WHOLE_DISK: RegExp = /^(\/dev\/disk\d+)\s/mu;

  private static volumes(fake: AddonModuleFixture, functions: readonly (keyof IPosixProcessAddon)[] = ["readVolume"]): NativeAddon<IPosixProcessAddon> {
    return new NativeAddon<IPosixProcessAddon>(fake.file, functions);
  }

  private static async stepAsync<T>(steps: string[], step: string, limit: number, action: () => Promise<T>, details: readonly string[] = [],
    readStall: (signal: AbortSignal) => Promise<string> = () => Promise.resolve(String.empty)): Promise<T> {
    const started = performance.now();
    const timer = new AbortController();
    const reading = AbortSignal.any([timer.signal, AbortSignal.timeout(limit + MacFolderProtectorTests.STALL_LIMIT_MILLISECONDS)]);
    const stalled = setTimeout(limit / 2, undefined, { signal: timer.signal }).then(() => readStall(reading)).catch((error: unknown) => `\n${String(error)}`);
    try {
      const finished = await Promise.race([action(), setTimeout(limit, MacFolderProtectorTests.EXPIRED, { signal: timer.signal })]);
      steps.push(`${step} ${Math.round(performance.now() - started)} ms`);
      if (finished !== MacFolderProtectorTests.EXPIRED)
        return finished;
      const stall = await stalled;
      throw new Error(`The volume test was still ${step} after ${limit} ms; ${steps.length === 1 ? "no step finished before it" : `the steps before it took ${steps.slice(0, -1).join(", ")}`}.${details.map(t => `\n${t}`).join("")}${stall}`);
    }
    finally {
      timer.abort();
      await stalled;
    }
  }

  private static async createAsync(image: string, limit: number): Promise<void> {
    const created = await MacFolderProtectorTests.runAsync("/usr/bin/hdiutil", ["create", "-quiet", "-size", "8m", "-fs", "HFS+", "-volname", "Shared", image], limit);
    if (created.status !== 0)
      throw new Error(`hdiutil could not create ${image}: ${created.text}`);
  }

  private static async attachAsync(image: string, mountPoint: string, limit: number): Promise<string> {
    const attached = await MacFolderProtectorTests.runAsync("/usr/bin/hdiutil", ["attach", "-nobrowse", "-owners", "off", "-mountpoint", mountPoint, image], limit);
    if (attached.status !== 0)
      throw new Error(`hdiutil could not attach ${image}: ${attached.text}`);
    const disk = MacFolderProtectorTests.WHOLE_DISK.exec(attached.output)?.[1];
    if (Object.isUndefined(disk))
      throw new Error(`hdiutil attach printed no whole disk's device:\n${attached.output}`);
    return disk;
  }

  private static async findDiskAsync(image: string): Promise<string | undefined> {
    const real = await realpath(image).catch(() => image);
    const images = await MacFolderProtectorTests.runAsync("/usr/bin/hdiutil", ["info"]);
    if (images.status !== 0)
      throw new Error(`hdiutil info could not list the attached images: ${images.text}`);
    const entry = images.output.split(MacFolderProtectorTests.IMAGE_ENTRIES).find(t => t.split("\n").some(u => u.startsWith("image-path") && u.endsWith(` ${real}`)));
    return Object.isUndefined(entry) ? undefined : MacFolderProtectorTests.WHOLE_DISK.exec(entry)?.[1];
  }

  private static cleanUpAsync(attaching: Promise<string> | undefined, image: string, mountPoint: string, folder: TemporaryFolderFixture): Promise<void> {
    if (Object.isUndefined(attaching))
      return folder[Symbol.asyncDispose]();
    channel(MacFolderProtectorTests.RELEASE_CHANNEL).publish(MacFolderProtectorTests.detachLaterAsync(attaching, image, mountPoint, folder));
    return Promise.resolve();
  }

  private static async detachLaterAsync(attaching: Promise<string>, image: string, mountPoint: string, folder: TemporaryFolderFixture): Promise<void> {
    const disk = await attaching.catch(() => MacFolderProtectorTests.findDiskAsync(image));
    const failures: string[] = [];
    const holders: Promise<string>[] = [];
    if (!Object.isUndefined(disk))
      await MacFolderProtectorTests.detachAsync(disk, mountPoint, failures, holders);
    if ((await stat(mountPoint)).dev !== (await stat(folder.path)).dev) {
      const held = (await Promise.all(holders)).map(t => `\n${t}`).join(String.empty);
      throw new Error(`The volume test left a volume mounted at ${mountPoint} after its end${failures.length === 0 ? String.empty : `:\n${failures.join("\n")}`}${held}\nThe test left ${folder.path} in place.`);
    }
    if (Object.isUndefined(disk) || failures.length === 0)
      await folder[Symbol.asyncDispose]();
    else
      await MacFolderProtectorTests.releaseAsync(image, disk, folder, failures, holders);
  }

  private static async detachAsync(disk: string, mountPoint: string, failures: string[], holders: Promise<string>[]): Promise<void> {
    const result = await MacFolderProtectorTests.runAsync("/usr/bin/hdiutil", ["detach", "-force", disk]);
    if (result.status === 0)
      return;
    failures.push(`attempt 1: ${result.text}`);
    holders.push(MacFolderProtectorTests.readHoldersAsync(disk, mountPoint));
  }

  private static async releaseAsync(image: string, disk: string, folder: TemporaryFolderFixture, failures: string[], holders: readonly Promise<string>[]): Promise<void> {
    for (let attempt = 2; attempt <= MacFolderProtectorTests.RELEASE_ATTEMPTS; attempt++) {
      await setTimeout(MacFolderProtectorTests.RELEASE_PAUSE_MILLISECONDS);
      let attached: string | undefined;
      try {
        attached = await MacFolderProtectorTests.findDiskAsync(image);
      }
      catch (error) {
        failures.push(`attempt ${attempt}: ${String(error)}`);
        continue;
      }
      const result = Object.isUndefined(attached) ? undefined : await MacFolderProtectorTests.runAsync("/usr/bin/hdiutil", ["detach", "-force", attached]);
      if (Object.isUndefined(result) || result.status === 0) {
        await Promise.all(holders);
        await folder[Symbol.asyncDispose]();
        return;
      }
      failures.push(`attempt ${attempt}: ${result.text}`);
    }
    const held = (await Promise.all(holders)).map(t => `\n${t}`).join(String.empty);
    throw new Error(`The volume test unmounted its volume, but hdiutil could not eject ${disk} in ${MacFolderProtectorTests.RELEASE_ATTEMPTS} attempts, the first at the test's end and the rest ${MacFolderProtectorTests.RELEASE_PAUSE_MILLISECONDS} ms apart:\n${failures.join("\n")}${held}\nThe test left ${folder.path} in place.`);
  }

  private static async readHoldersAsync(disk: string, mountPoint: string): Promise<string> {
    const started = performance.now();
    const name = path.basename(disk);
    const targets = [mountPoint, disk, `${disk}s1`, `/dev/r${name}`, `/dev/r${name}s1`];
    const limit = MacFolderProtectorTests.HOLDERS_LIMIT_MILLISECONDS;
    const lsofAsync = async (): Promise<CommandOutcomeFixture> => {
      const asRoot = await MacFolderProtectorTests.runAsync("/usr/bin/sudo", ["-n", "/usr/sbin/lsof", "-n", "-P", "-w", ...targets], limit);
      return asRoot.text.includes("sudo:") ? MacFolderProtectorTests.runAsync("/usr/sbin/lsof", ["-n", "-P", "-w", ...targets], limit) : asRoot;
    };
    const opening = lsofAsync();
    const listing = MacFolderProtectorTests.runAsync("/bin/ps", ["-axww", "-o", "pid,ppid,etime,stat,%cpu,command"], limit);
    const imaging = MacFolderProtectorTests.runAsync("/usr/bin/hdiutil", ["info"], limit);
    const open = await opening;
    const processes = await listing;
    const images = await imaging;
    const device = new RegExp(`^${disk}(?:s\\d+)?\\s`, "mu");
    return [
      `What held ${disk} or ${mountPoint} after the first attempt, read in ${Math.round(performance.now() - started)} ms:`,
      `lsof ${targets.join(" ")}: ${open.text}`,
      processes.status === 0 ? MacFolderProtectorTests.selectHolders(processes.output) : `ps: ${processes.text}`,
      images.status === 0 ? images.output.split(MacFolderProtectorTests.IMAGE_ENTRIES).filter(t => t.includes(mountPoint) || device.test(t)).join("\n") : `hdiutil info: ${images.text}`
    ].join("\n");
  }

  private static async readImageStallAsync(signal: AbortSignal): Promise<string> {
    const limit = MacFolderProtectorTests.COMMAND_LIMIT_MILLISECONDS;
    const sampleAsync = async (name: string): Promise<string> => {
      const started = performance.now();
      const folder = await mkdtemp(path.join(tmpdir(), MacFolderProtectorTests.SAMPLE_FOLDER_PREFIX));
      try {
        const file = path.join(folder, MacFolderProtectorTests.SAMPLE_FILE);
        const sampling = ["/usr/bin/sample", name, MacFolderProtectorTests.SAMPLE_SECONDS, "-mayDie", "-file", file];
        const asRoot = await MacFolderProtectorTests.runAsync("/usr/bin/sudo", ["-n", ...sampling], limit, signal);
        const sampled = asRoot.text.includes("sudo:") ? await MacFolderProtectorTests.runAsync("/usr/bin/sample", sampling.slice(1), limit, signal) : asRoot;
        const title = `sample ${name}, ${Math.round(performance.now() - started)} ms`;
        return sampled.status === 0 ? `${title}:\n${MacFolderProtectorTests.callGraph(await readFile(file, "utf8").catch((error: unknown) => String(error)))}` : `${title}: ${sampled.text}`;
      }
      finally {
        await rm(folder, { recursive: true, force: true, maxRetries: 5 });
      }
    };
    const processes = await MacFolderProtectorTests.runAsync("/bin/ps", ["-axww", "-o", "pid,ppid,etime,stat,%cpu,command"], limit, signal);
    const helpers = processes.status === 0 ? MacFolderProtectorTests.selectChildren(processes.output, MacFolderProtectorTests.IMAGE_TOOL) : [];
    const samples = await Promise.all([...MacFolderProtectorTests.SAMPLED_PROCESSES, ...helpers].map(t => sampleAsync(t)));
    return ["\nThe disk image processes halfway to the limit:", processes.status === 0 ? MacFolderProtectorTests.selectHolders(processes.output) : `ps: ${processes.text}`, ...samples].join("\n");
  }

  private static callGraph(report: string): string {
    const lines = report.split("\n");
    const from = lines.slice(Math.max(0, lines.findIndex(t => t.startsWith(MacFolderProtectorTests.CALL_GRAPH_START))));
    const end = from.findIndex(t => MacFolderProtectorTests.CALL_GRAPH_END.test(t));
    return from.slice(0, end < 0 ? from.length : end).slice(0, MacFolderProtectorTests.CALL_GRAPH_LINES).join("\n");
  }

  private static selectChildren(listing: string, parent: string): readonly string[] {
    const rows = listing.split("\n").map(t => t.trim().split(/\s+/u));
    const parents = new Set(rows.filter(t => t[5] === parent).map(t => t[0]));
    return rows.filter(t => parents.has(t[1]) && !MacFolderProtectorTests.SAMPLING_TOOLS.includes(t[5] ?? String.empty)).map(t => t[0] ?? String.empty);
  }

  private static selectHolders(listing: string): string {
    const rows = listing.split("\n");
    const fields = (row: string): readonly string[] => row.trim().split(/\s+/u);
    const matched = rows.filter(t => MacFolderProtectorTests.HOLDER_PROCESS.test(t));
    const parents = new Set(matched.map(t => fields(t)[1]));
    return rows.filter(t => matched.includes(t) || parents.has(fields(t)[0])).join("\n");
  }

  private static runAsync(file: string, commandArguments: readonly string[], limit: number = MacFolderProtectorTests.COMMAND_LIMIT_MILLISECONDS,
    signal: AbortSignal = new AbortController().signal): Promise<CommandOutcomeFixture> {
    return new Promise(resolve => {
      execFile(file, commandArguments, { encoding: "utf8", timeout: limit, killSignal: "SIGKILL", signal }, (error, stdout, stderr) => {
        const status = Object.isNull(error) ? 0 : Object.isNumber(error.code) ? error.code : null;
        const ending = Object.isNull(error) || Object.isNumber(error.code)
          ? `exit ${String(status)}, signal ${String(error?.signal ?? null)}`
          : `${error.message}${error.killed === true ? `, ended by ${String(error.signal)} at the ${limit} ms limit` : ""}`;
        resolve(new CommandOutcomeFixture(status, stdout, `${ending}\n${stdout}${stderr}`));
      });
    });
  }

  @TestMethod
  @TestData("drwx------  2 person  staff  64 Oct 16 12:00 /Users/person/discovery\n")
  @TestData(`${MacListingFixture.HEADER}\n 0: group:everyone deny delete\n`)
  @TestData(`${MacListingFixture.HEADER}\n 0: user:person inherited allow list,add_file,search,delete_child\n 1: group:staff inherited deny read\n`)
  @TestData(`${MacListingFixture.ATTRIBUTES_HEADER}\n`)
  public async passesAFolderOnlyThePersonCanReach(listing: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await chmod(folder.path, 0o755);
    await using fake = await AddonModuleFixture.createAsync(MacFolderProtectorTests.KEPT_VOLUME);
    const command = new SystemCommandFixture([listing]);

    await new MacFolderProtector(command, MacFolderProtectorTests.volumes(fake), "person").protectAsync(folder.path);

    Assert.areEqual(`/bin/ls -led ${folder.path}`, command.calls.map(t => t.join(" ")).join(";"));
    Assert.areEqual(JSON.stringify([[folder.path]]), JSON.stringify(createRequire(import.meta.url)(fake.file).calls));
    if (process.platform !== "win32")
      Assert.areEqual(0o700, (await stat(folder.path)).mode & 0o777);
  }

  @TestMethod
  @TestData(`${MacListingFixture.HEADER}\n 0: group:everyone inherited allow list,search\n`)
  @TestData(`${MacListingFixture.HEADER}\n 0: user:visitor allow read\n`)
  @TestData(`${MacListingFixture.HEADER}\n 0: group:Domain Users allow list\n`)
  @TestData(`${MacListingFixture.HEADER}\n 0: user:person allow list\n 1: an entry ls never writes\n`)
  @TestData("drwxrwxrwx  2 person  staff  64 Oct 16 12:00 /Volumes/Shared/discovery\n")
  @TestData(`${MacListingFixture.HEADER}\n`)
  @TestData(`${MacListingFixture.HEADER}\n entries in a form ls never writes\n`)
  @TestData(`${MacListingFixture.HEADER}\n 0: user:person allow list\n entries in a form ls never writes\n`)
  @TestData(`${MacListingFixture.ATTRIBUTES_HEADER}\n entries in a form ls never writes\n`)
  @TestData(`${MacListingFixture.ATTRIBUTES_HEADER}\n 0: user:visitor allow read\n`)
  public async refusesAFolderStillOpenToAnyoneElse(listing: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using fake = await AddonModuleFixture.createAsync(MacFolderProtectorTests.KEPT_VOLUME);

    const exception = await Assert.throwsAsync(
      () => new MacFolderProtector(new SystemCommandFixture([listing]), MacFolderProtectorTests.volumes(fake), "person").protectAsync(folder.path),
      FolderNotPrivateException);

    Assert.areEqual(`The folder ${folder.path} is still open to others: ${listing.trim()}`, exception.message);
  }

  @TestMethod
  public async refusesAFolderOnAVolumeThatIgnoresOwnership(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await chmod(folder.path, 0o755);
    await using fake = await AddonModuleFixture.createAsync("{ calls: [], readVolume(...values) { this.calls.push(values); return ['/Volumes/Shared', true]; } }");
    const command = new SystemCommandFixture([`${MacListingFixture.HEADER}\n`]);

    const exception = await Assert.throwsAsync(
      () => new MacFolderProtector(command, MacFolderProtectorTests.volumes(fake), "person").protectAsync(folder.path),
      FolderNotPrivateException);

    Assert.areEqual(`The folder ${folder.path} is still open to others: ${MacFolderProtectorTests.IGNORED}`, exception.message);
    Assert.areEqual(folder.path, exception.folder);
    Assert.areEqual(MacFolderProtectorTests.IGNORED, exception.access);
    Assert.areEqual(JSON.stringify([[folder.path]]), JSON.stringify(createRequire(import.meta.url)(fake.file).calls));
    Assert.areEqual(0, command.calls.length);
    if (process.platform !== "win32")
      Assert.areEqual(0o755, (await stat(folder.path)).mode & 0o777);
  }

  @TestMethod
  @TestData("null")
  @TestData("['/Volumes/Shared']")
  @TestData("['/Volumes/Shared', 'true']")
  @TestData("[7, false]")
  @TestData("['/Volumes/Shared', false, 0]")
  public async reportsAVolumeTheAddonCannotDescribe(volume: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using fake = await AddonModuleFixture.createAsync(`{ readVolume: () => ${volume} }`);
    const command = new SystemCommandFixture([]);

    await Assert.throwsAsync(() => new MacFolderProtector(command, MacFolderProtectorTests.volumes(fake), "person").protectAsync(folder.path), AddonUnexpectedValueException);

    Assert.areEqual(0, command.calls.length);
  }

  @TestMethod
  public async reportsAVolumeThatCannotBeRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using fake = await AddonModuleFixture.createAsync("{ readVolume: () => { throw new Error('statfs failed: Permission denied'); } }");

    const exception = await Assert.throwsAsync(() => new MacFolderProtector(new SystemCommandFixture([]), MacFolderProtectorTests.volumes(fake), "person").protectAsync(folder.path), Error);

    Assert.areEqual("statfs failed: Permission denied", exception.message);
  }

  @TestMethod
  public async reportsAnAddonWithoutTheVolumeCall(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using fake = await AddonModuleFixture.createAsync("{ readEnvironment: () => [] }");

    await Assert.throwsAsync(() => new MacFolderProtector(new SystemCommandFixture([]), MacFolderProtectorTests.volumes(fake, []), "person").protectAsync(folder.path), AddonIncompleteException);
  }

  @TestMethod
  public async reportsAListingThatFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using fake = await AddonModuleFixture.createAsync(MacFolderProtectorTests.KEPT_VOLUME);
    const failure = new CommandFailedException("ls", new Error("Operation not permitted"));

    const exception = await Assert.throwsAsync(() => new MacFolderProtector(new SystemCommandFixture([failure]), MacFolderProtectorTests.volumes(fake)).protectAsync(folder.path), CommandFailedException);

    Assert.areEqual(failure, exception);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async refusesARealFolderWithAnInheritedEntryAndPassesAPlainOne(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const shared = path.join(folder.path, "shared");
    const plain = path.join(folder.path, "plain");
    await mkdir(shared);
    await mkdir(plain);
    execFileSync("/bin/chmod", ["+a", "group:everyone allow list,search,file_inherit,directory_inherit", shared]);
    const inheriting = path.join(shared, "discovery");
    await mkdir(inheriting);
    const before = execFileSync("/bin/ls", ["-led", inheriting], { encoding: "utf8" });

    const protector = FolderProtectorFactory.create("darwin", new SystemCommand(), {});

    const exception = await Assert.throwsAsync(() => protector.protectAsync(inheriting), FolderNotPrivateException);
    await protector.protectAsync(plain);

    Assert.isTrue(before.includes("group:everyone inherited allow"), before);
    Assert.isTrue(exception.message.includes("group:everyone inherited allow"), exception.message);
    Assert.areEqual(0o700, (await stat(plain)).mode & 0o777);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async refusesAFolderOnARealVolumeMountedWithOwnershipIgnored(): Promise<void> {
    const folder = await TemporaryFolderFixture.createAsync();
    const image = path.join(folder.path, "shared.dmg");
    const mountPoint = path.join(folder.path, "shared");
    await mkdir(mountPoint);
    const steps: string[] = [];
    let attaching: Promise<string> | undefined;
    let failure: Error | undefined;
    try {
      const imageLimit = MacFolderProtectorTests.IMAGE_LIMIT_MILLISECONDS;
      const imageShare = [`Creating and attaching the image share ${imageLimit} ms.`];
      const imageEnds = performance.now() + imageLimit;
      await MacFolderProtectorTests.stepAsync(steps, "creating the image", imageLimit, () => MacFolderProtectorTests.createAsync(image, imageLimit), imageShare,
        t => MacFolderProtectorTests.readImageStallAsync(t));
      const attachLimit = Math.max(1, Math.round(imageEnds - performance.now()));
      attaching = MacFolderProtectorTests.attachAsync(image, mountPoint, attachLimit);
      const pending = attaching;
      await MacFolderProtectorTests.stepAsync(steps, "attaching the image", attachLimit, () => pending, imageShare, t => MacFolderProtectorTests.readImageStallAsync(t));
      const discovery = path.join(mountPoint, "discovery");
      await MacFolderProtectorTests.stepAsync(steps, "making a folder on the volume", MacFolderProtectorTests.MOUNT_LIMIT_MILLISECONDS, () => mkdir(discovery));

      const exception = await MacFolderProtectorTests.stepAsync(steps, "refusing the folder", MacFolderProtectorTests.REFUSAL_LIMIT_MILLISECONDS,
        () => Assert.throwsAsync(() => FolderProtectorFactory.create("darwin", new SystemCommand(), {}).protectAsync(discovery), FolderNotPrivateException));

      Assert.areEqual(`the volume ${await realpath(mountPoint)} is mounted with ownership ignored, so every account acts as the owner of its files`, exception.access);
    }
    catch (error) {
      failure = error instanceof Error ? error : new Error(String(error));
    }
    await MacFolderProtectorTests.cleanUpAsync(attaching, image, mountPoint, folder);
    if (!Object.isUndefined(failure))
      throw failure;
  }
}
