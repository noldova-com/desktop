/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash, randomUUID } from "node:crypto";
import { type Dirent, existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { PseudoTerminalLibraryException } from "../../exceptions/pseudo-terminal-library.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { ILibraryCopies } from "../../interfaces/i-library-copies.js";
import type { IPseudoTerminalLibrary } from "../../interfaces/i-pseudo-terminal-library.js";
import { LibraryCopy } from "../../models/library-copy.js";
import { Resources } from "../../resources.js";
import { FileRenamer } from "../files/file-renamer.js";

export class LibraryCopies implements ILibraryCopies {
  private readonly folder: string;
  private readonly diagnostics: Writable;
  private readonly users: Map<string, number> = new Map();
  private readonly loaded: Map<string, Promise<IPseudoTerminalLibrary>> = new Map();
  private readonly removals: Map<string, Promise<void>> = new Map();

  public constructor(folder: string, diagnostics: Writable) {
    this.folder = folder;
    this.diagnostics = diagnostics;
  }

  public get count(): number {
    return this.users.size;
  }

  public clearAsync(): Promise<void> {
    return rm(this.folder, { recursive: true, force: true });
  }

  public async acquireAsync(moduleId: string, libraryUrl: string): Promise<LibraryCopy> {
    const entry = LibraryCopies.toPath(libraryUrl);
    const root = LibraryCopies.findPackageRoot(entry);
    const target = path.join(this.folder, moduleId, await LibraryCopies.hashAsync(root, libraryUrl));
    for (let removal = this.removals.get(target); !Object.isUndefined(removal); removal = this.removals.get(target))
      await removal;
    this.users.set(target, (this.users.get(target) ?? 0) + 1);
    try {
      let library = this.loaded.get(target);
      if (Object.isUndefined(library)) {
        library = this.prepareAsync(root, target, path.join(target, path.relative(root, entry)), libraryUrl);
        this.loaded.set(target, library);
      }
      return new LibraryCopy(target, await library);
    }
    catch (error) {
      await this.releaseAsync(target);
      throw error;
    }
  }

  public async releaseAsync(folder: string): Promise<void> {
    const users = this.users.get(folder);
    if (Object.isUndefined(users))
      return;
    if (users > 1) {
      this.users.set(folder, users - 1);
      return;
    }
    this.users.delete(folder);
    this.loaded.delete(folder);
    const removal = this.removeAsync(folder);
    this.removals.set(folder, removal);
    await removal;
    this.removals.delete(folder);
  }

  private async removeAsync(folder: string): Promise<void> {
    if (!existsSync(folder))
      return;
    const aside = path.join(path.dirname(folder), Resources.formatTemporaryName(path.basename(folder), randomUUID()));
    try {
      await new FileRenamer().renameAsync(folder, aside);
      await rm(aside, { recursive: true, force: true });
    }
    catch (error) {
      this.diagnostics.write(Resources.formatLibraryCopyKept(folder, inspect(error)));
    }
  }

  private async prepareAsync(root: string, target: string, entry: string, libraryUrl: string): Promise<IPseudoTerminalLibrary> {
    if (!existsSync(target))
      await this.copyAsync(root, target, libraryUrl);
    return LibraryCopies.loadAsync(entry, libraryUrl);
  }

  private async copyAsync(root: string, target: string, libraryUrl: string): Promise<void> {
    const temporary = path.join(path.dirname(target), Resources.formatTemporaryName(path.basename(target), randomUUID()));
    await mkdir(path.dirname(target), { recursive: true, mode: Resources.privateFolderMode });
    try {
      await LibraryCopies.copyFolderAsync(root, temporary, libraryUrl);
      await new FileRenamer().renameAsync(temporary, target);
    }
    finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }

  private static async copyFolderAsync(root: string, target: string, libraryUrl: string): Promise<void> {
    await mkdir(target, { recursive: true });
    for (const item of await LibraryCopies.listAsync(root, root, libraryUrl)) {
      const source = path.join(item.parentPath, item.name);
      const destination = path.join(target, path.relative(root, source));
      if (item.isDirectory())
        await mkdir(destination, { recursive: true });
      else {
        await mkdir(path.dirname(destination), { recursive: true });
        await copyFile(source, destination);
      }
    }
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

  private static async listAsync(root: string, folder: string, libraryUrl: string): Promise<readonly Dirent[]> {
    const skipped = path.join(root, ...Resources.nodeGypBinsSegments);
    const items = (await readdir(folder, { withFileTypes: true })).filter(t => path.join(folder, t.name) !== skipped);
    const link = items.find(t => t.isSymbolicLink());
    if (!Object.isUndefined(link))
      throw new PseudoTerminalLibraryException(libraryUrl, new ExceptionOptions(new RuntimeException(Resources.formatLibraryLinkRefused(path.join(folder, link.name)))));
    const nested = await Promise.all(items.filter(t => t.isDirectory()).map(t => LibraryCopies.listAsync(root, path.join(folder, t.name), libraryUrl)));
    return [...items, ...nested.flat()];
  }

  private static async hashAsync(root: string, libraryUrl: string): Promise<string> {
    const hash = createHash(Resources.libraryDigestAlgorithm);
    const files = (await LibraryCopies.listAsync(root, root, libraryUrl))
      .filter(t => t.isFile())
      .map(t => path.relative(root, path.join(t.parentPath, t.name)))
      .sort();
    for (const file of files) {
      hash.update(file.replaceAll(path.sep, Resources.folderSeparator));
      hash.update(Resources.hashFieldSeparator);
      hash.update(await readFile(path.join(root, file)));
      hash.update(Resources.hashFieldSeparator);
    }
    return hash.digest(Resources.hexEncoding).slice(0, Resources.libraryHashLength);
  }

  private static async loadAsync(entry: string, libraryUrl: string): Promise<IPseudoTerminalLibrary> {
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
