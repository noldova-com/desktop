/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readdir, rmdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { DataDirectoryOwnedException } from "../../exceptions/data-directory-owned.exception.js";
import { PseudoTerminalLibraryException } from "../../exceptions/pseudo-terminal-library.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { ILibraryCopies } from "../../interfaces/i-library-copies.js";
import type { IPseudoTerminalLibrary } from "../../interfaces/i-pseudo-terminal-library.js";
import { Resources } from "../../resources.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { DataDirectory } from "../data-directory/data-directory.js";
import { FileRenamer } from "../files/file-renamer.js";
import { FolderCreation } from "../files/folder-creation.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { ProcessSignals } from "../process/process-signals.js";
import { LibraryFiles } from "./library-files.js";

export class LibraryCopies implements ILibraryCopies {
  private readonly folder: string;
  private readonly platform: string;
  private readonly lockTimeout: number;
  private readonly loaded: Map<string, Promise<IPseudoTerminalLibrary>> = new Map();

  public constructor(folder: string, platform: string, lockTimeout: number = Resources.libraryLockTimeout) {
    this.folder = folder;
    this.platform = platform;
    this.lockTimeout = lockTimeout;
  }

  public async loadAsync(moduleId: string, libraryUrl: string): Promise<IPseudoTerminalLibrary> {
    const entry = LibraryCopies.toPath(libraryUrl);
    const root = LibraryCopies.findPackageRoot(entry);
    const files = await LibraryFiles.readAsync(root, libraryUrl);
    const name = await files.hashAsync();
    const key = path.join(moduleId, name);
    let library = this.loaded.get(key);
    if (Object.isUndefined(library)) {
      library = this.prepareAsync(files, path.join(this.folder, moduleId), name, path.relative(root, entry), libraryUrl);
      this.loaded.set(key, library);
    }
    try {
      return await library;
    }
    catch (error) {
      if (this.loaded.get(key) === library)
        this.loaded.delete(key);
      throw error;
    }
  }

  private async prepareAsync(files: LibraryFiles, folder: string, name: string, entry: string, libraryUrl: string): Promise<IPseudoTerminalLibrary> {
    for (const own of [this.folder, folder]) {
      await FolderCreation.createAsync(own, Resources.privateFolderMode);
      if (!(await lstat(own)).isDirectory())
        throw new PseudoTerminalLibraryException(libraryUrl, new ExceptionOptions(new RuntimeException(Resources.formatLibraryFolderRefused(own))));
    }
    const copy = await LibraryCopies.findAsync(files, folder, name) ?? await this.makeAsync(files, folder, name, libraryUrl);
    return LibraryCopies.importAsync(path.join(copy, entry), libraryUrl);
  }

  private static async readNumbersAsync(folder: string, name: string): Promise<readonly number[]> {
    return (await readdir(folder))
      .map(t => t === name ? 1 : t.startsWith(`${name}${Resources.libraryNumberSeparator}`) ? Number(t.slice(name.length + 1)) : 0)
      .filter(t => Number.isSafeInteger(t) && t > 0)
      .sort((a, b) => b - a);
  }

  private static async findAsync(files: LibraryFiles, folder: string, name: string): Promise<string | null> {
    for (const number of await LibraryCopies.readNumbersAsync(folder, name)) {
      const copy = path.join(folder, Resources.formatLibraryCopyName(name, number));
      if (await files.isCopiedToAsync(copy))
        return copy;
    }
    return null;
  }

  private async makeAsync(files: LibraryFiles, folder: string, name: string, libraryUrl: string): Promise<string> {
    const temporary = path.join(folder, Resources.formatTemporaryName(name, randomUUID()));
    await files.copyAsync(temporary);
    if (!await files.isCopiedToAsync(temporary))
      throw new PseudoTerminalLibraryException(libraryUrl, new ExceptionOptions(new RuntimeException(Resources.formatLibraryCopyDiffers(temporary))));
    const owner = new DataDirectory(path.join(folder, Resources.formatLibraryLockName(name)));
    const lock = await this.lockAsync(owner);
    try {
      return await LibraryCopies.findAsync(files, folder, name) ?? await this.nameAsync(temporary, folder, name);
    }
    finally {
      lock.release();
    }
  }

  private async nameAsync(temporary: string, folder: string, name: string): Promise<string> {
    for (let number = ((await LibraryCopies.readNumbersAsync(folder, name))[0] ?? 0) + 1; ; number++) {
      const target = path.join(folder, Resources.formatLibraryCopyName(name, number));
      if (!await this.reserveAsync(target))
        continue;
      await new FileRenamer().renameAsync(temporary, target);
      return target;
    }
  }

  private async lockAsync(owner: DataDirectory): Promise<OwnershipLock> {
    const deadline = Date.now() + this.lockTimeout;
    for (;;) {
      await ProcessSignals.waitAsync(() => !OwnershipLock.isOwned(owner), deadline - Date.now());
      try {
        return OwnershipLock.acquire(owner);
      }
      catch (error) {
        if (!(error instanceof DataDirectoryOwnedException) || Date.now() >= deadline)
          throw error;
      }
    }
  }

  private async reserveAsync(target: string): Promise<boolean> {
    try {
      await mkdir(target, { mode: Resources.privateFolderMode });
    }
    catch (error) {
      if (SystemErrorCode.is(error, Resources.existingFileErrorCode))
        return false;
      throw error;
    }
    if (this.platform === Resources.windowsPlatform)
      await rmdir(target);
    return true;
  }

  private static toPath(libraryUrl: string): string {
    try {
      return fileURLToPath(libraryUrl);
    }
    catch (error) {
      throw new PseudoTerminalLibraryException(libraryUrl, new ExceptionOptions(error));
    }
  }

  private static findPackageRoot(entry: string): string {
    for (let folder = path.dirname(entry); ; folder = path.dirname(folder)) {
      if (existsSync(path.join(folder, Resources.packageManifestName)))
        return folder;
      if (path.dirname(folder) === folder)
        throw new PseudoTerminalLibraryException(pathToFileURL(entry).href);
    }
  }

  private static async importAsync(entry: string, libraryUrl: string): Promise<IPseudoTerminalLibrary> {
    let exports: object;
    try {
      exports = await import(pathToFileURL(entry).href);
    }
    catch (error) {
      throw new PseudoTerminalLibraryException(libraryUrl, new ExceptionOptions(error));
    }
    const library = Resources.defaultExport in exports && !LibraryCopies.isLibrary(exports) ? exports[Resources.defaultExport] : exports;
    if (!LibraryCopies.isLibrary(library))
      throw new PseudoTerminalLibraryException(libraryUrl);
    return library;
  }

  private static isLibrary(value: unknown): value is IPseudoTerminalLibrary {
    return Object.isObject(value) && Resources.spawnMember in value && Object.isFunction(value[Resources.spawnMember]);
  }
}
