/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonException, type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";

import { PlatformFit } from "../../models/packages/platform-fit.ts";
import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";
import { LinuxLibrary } from "./linux-library.ts";

export class LockedInstallCheck {
  public static async listLockedSpecsAsync(root: string, builtPeers: readonly string[] = []): Promise<readonly string[]> {
    const lockfile = path.join(root, Resources.packageLockFileName);
    if (!existsSync(lockfile))
      return [];
    const locked = await LockedInstallCheck.readPackagesAsync(lockfile);
    const installedLockfile = path.join(root, ...Resources.installedLockfileSegments);
    const installed = existsSync(installedLockfile) ? await LockedInstallCheck.readPackagesAsync(installedLockfile) : {};
    const names = new Set([...builtPeers, ...Object.values(locked).flatMap(t => Object.keys(LockedInstallCheck.toRecord(LockedInstallCheck.toRecord(t)[Resources.lockfilePeerDependenciesField])))]);
    const top = Resources.formatPackageLockKey(String.empty);
    for (const location of Object.keys(installed)) {
      const name = location.slice(top.length);
      const entry = LockedInstallCheck.toRecord(locked[location]);
      if (location.startsWith(top) && !name.includes(`${Resources.pathSegmentSeparator}${top}`) && entry[Resources.optionalField] === true
        && Object.keys(LockedInstallCheck.toRecord(entry[Resources.lockfilePeerDependenciesField])).length === 0)
        names.add(name);
    }
    const specs: string[] = [];
    for (const name of [...names].sort()) {
      const entry = LockedInstallCheck.toRecord(locked[Resources.formatPackageLockKey(name)]);
      const version = entry[Resources.manifestVersionField];
      if (entry[Resources.lockLinkField] !== true && Object.isString(version))
        specs.push(Resources.formatLockedSpec(name, version));
    }
    return specs;
  }

  public static async checkAsync(root: string): Promise<void> {
    const lockfile = path.join(root, Resources.packageLockFileName);
    const installedLockfile = path.join(root, ...Resources.installedLockfileSegments);
    if (!existsSync(lockfile))
      return;
    if (!existsSync(installedLockfile))
      throw new BuildException(Resources.formatInstalledLockfileMissing(Resources.installedLockfileSegments.join(Resources.pathSegmentSeparator)));
    const locked = await LockedInstallCheck.readPackagesAsync(lockfile);
    const installed = await LockedInstallCheck.readPackagesAsync(installedLockfile);
    const links = new Map<string, string>();
    for (const [location, value] of Object.entries(locked)) {
      const entry = LockedInstallCheck.toRecord(value);
      const resolved = entry[Resources.lockResolvedField];
      if (entry[Resources.lockLinkField] === true && Object.isString(resolved))
        links.set(location, resolved);
    }
    for (const [location, value] of Object.entries(installed)) {
      const entry = LockedInstallCheck.toRecord(value);
      const resolved = entry[Resources.lockResolvedField];
      if (entry[Resources.lockLinkField] === true || links.has(location) || (Object.isString(resolved) && resolved.startsWith(Resources.archiveScheme)))
        continue;
      const version = entry[Resources.manifestVersionField];
      const lockedEntry = LockedInstallCheck.toRecord(locked[LockedInstallCheck.locate(location, links)]);
      const held = lockedEntry[Resources.manifestVersionField];
      if (version !== held)
        throw new BuildException(Resources.formatUnlockedInstall(location, Object.isString(version) ? version : String.empty, Object.isString(held) ? held : null));
    }
  }

  public static async isInstalledAsync(root: string): Promise<boolean> {
    const lockfile = path.join(root, Resources.packageLockFileName);
    const installedLockfile = path.join(root, ...Resources.installedLockfileSegments);
    if (!existsSync(lockfile) || !existsSync(installedLockfile))
      return false;
    const locked = await LockedInstallCheck.readPackagesOrNullAsync(lockfile);
    const installed = await LockedInstallCheck.readPackagesOrNullAsync(installedLockfile);
    if (Object.isNull(locked) || Object.isNull(installed))
      return false;
    for (const [location, value] of Object.entries(installed)) {
      const entry = LockedInstallCheck.toRecord(locked[location]);
      const held = LockedInstallCheck.toRecord(value);
      if (!Object.hasOwn(locked, location) || Resources.installedEntryFields.some(t => entry[t] !== held[t]) || !existsSync(path.join(root, location, Resources.packageManifestFileName)))
        return false;
    }
    const needed = LockedInstallCheck.listNeeded(locked, await LinuxLibrary.readAsync(process.platform));
    return Object.entries(locked).every(([location, value]) => location === String.empty || Object.hasOwn(installed, location)
      || (LockedInstallCheck.isOptional(LockedInstallCheck.toRecord(value)) && !needed.has(location)));
  }

  public static async listForOtherSystemsAsync(root: string, platform: string, architecture: string): Promise<ReadonlySet<string>> {
    const lockfile = path.join(root, Resources.packageLockFileName);
    const locked = existsSync(lockfile) ? await LockedInstallCheck.readPackagesAsync(lockfile) : {};
    const library = await LinuxLibrary.readAsync(platform);
    const top = Resources.formatPackageLockKey(String.empty);
    return new Set(Object.entries(locked).filter(([location, value]) => location.startsWith(top) && !PlatformFit.fits(LockedInstallCheck.toRecord(value), platform, architecture, library))
      .map(([location]) => location.slice(top.length)));
  }

  private static isOptional(entry: JsonObject): boolean {
    return entry[Resources.optionalField] === true || entry[Resources.lockDevOptionalField] === true;
  }

  private static listNeeded(locked: JsonObject, library: string): ReadonlySet<string> {
    const needed = new Set(Object.keys(locked).filter(t => !t.split(Resources.pathSegmentSeparator).includes(Resources.nodeModulesFolder)));
    for (const location of needed) {
      const entry = LockedInstallCheck.toRecord(locked[location]);
      for (const name of Resources.lockNeedFields.flatMap(t => Object.keys(LockedInstallCheck.toRecord(entry[t])))) {
        const found = LockedInstallCheck.findNeeded(locked, location, name);
        if (!Object.isNull(found) && PlatformFit.fits(LockedInstallCheck.toRecord(locked[found]), process.platform, process.arch, library))
          needed.add(found);
      }
    }
    return needed;
  }

  private static findNeeded(locked: JsonObject, location: string, name: string): string | null {
    const segments = location === String.empty ? [] : location.split(Resources.pathSegmentSeparator);
    for (let count = segments.length; count >= 0; count--) {
      const candidate = [...segments.slice(0, count), Resources.nodeModulesFolder, name].join(Resources.pathSegmentSeparator);
      if (Object.hasOwn(locked, candidate))
        return candidate;
    }
    return null;
  }

  private static locate(location: string, links: ReadonlyMap<string, string>): string {
    for (const [link, target] of links)
      if (location.startsWith(`${link}${Resources.pathSegmentSeparator}`))
        return `${target}${location.slice(link.length)}`;
    return location;
  }

  private static async readPackagesAsync(file: string): Promise<JsonObject> {
    return JsonReader.parse(await readFile(file, Resources.textEncoding)).readObject(Resources.lockfilePackagesField).toJson();
  }

  private static async readPackagesOrNullAsync(file: string): Promise<JsonObject | null> {
    try {
      return await LockedInstallCheck.readPackagesAsync(file);
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      return null;
    }
  }

  private static toRecord(value: JsonValue | undefined): JsonObject {
    return Object.isPlainObject(value) ? Object.fromEntries(Object.entries(value)) : {};
  }
}
