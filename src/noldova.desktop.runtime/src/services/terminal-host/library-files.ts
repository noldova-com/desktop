/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { constants, type Dirent, type Stats } from "node:fs";
import { copyFile, lstat, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { PseudoTerminalLibraryException } from "../../exceptions/pseudo-terminal-library.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import { PackagedPath } from "../../models/packaged-path.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";

export class LibraryFiles {
  private readonly root: string;
  private readonly items: readonly Dirent[];

  private constructor(root: string, items: readonly Dirent[]) {
    this.root = root;
    this.items = items;
  }

  public static async readAsync(root: string, libraryUrl: string): Promise<LibraryFiles> {
    const skipped = path.join(root, ...Resources.nodeGypBinsSegments);
    const items = await LibraryFiles.listAsync(root, skipped);
    const link = items.find(t => t.isSymbolicLink());
    if (!Object.isUndefined(link))
      throw new PseudoTerminalLibraryException(libraryUrl, new ExceptionOptions(new RuntimeException(Resources.formatLibraryLinkRefused(path.join(link.parentPath, link.name)))));
    const files = items.filter(t => t.isFile()).map(t => LibraryFiles.relate(root, t));
    return new LibraryFiles(root, items.filter(t => !t.isDirectory() || files.some(u => u.startsWith(LibraryFiles.relate(root, t) + path.sep))));
  }

  public async hashAsync(): Promise<string> {
    const hash = createHash(Resources.libraryDigestAlgorithm);
    const files = this.items.filter(t => t.isFile()).map(t => LibraryFiles.relate(this.root, t)).sort();
    for (const file of files) {
      hash.update(file.replaceAll(path.sep, Resources.folderSeparator));
      hash.update(Resources.hashFieldSeparator);
      hash.update(await readFile(path.join(this.root, file)));
      hash.update(Resources.hashFieldSeparator);
    }
    return hash.digest(Resources.hexEncoding).slice(0, Resources.libraryHashLength);
  }

  public async copyAsync(target: string): Promise<void> {
    await mkdir(target, { mode: Resources.privateFolderMode });
    for (const item of this.items) {
      const relative = LibraryFiles.relate(this.root, item);
      const destination = path.join(target, relative);
      if (item.isDirectory())
        await mkdir(destination);
      else
        await copyFile(path.join(this.root, relative), destination, constants.COPYFILE_EXCL);
    }
  }

  public async isCopiedToAsync(folder: string): Promise<boolean> {
    try {
      if (!(await lstat(folder)).isDirectory())
        return false;
      const found = new Map((await LibraryFiles.listAsync(folder, null)).map(t => [LibraryFiles.relate(folder, t), t]));
      if (found.size !== this.items.length)
        return false;
      for (const item of this.items) {
        const relative = LibraryFiles.relate(this.root, item);
        const copy = found.get(relative);
        if (Object.isUndefined(copy) || copy.isDirectory() !== item.isDirectory() || copy.isFile() !== item.isFile())
          return false;
        if (item.isFile() && !await LibraryFiles.isSameFileAsync(path.join(this.root, relative), path.join(folder, relative)))
          return false;
      }
      return true;
    }
    catch {
      return false;
    }
  }

  private static async listAsync(folder: string, skipped: string | null): Promise<readonly Dirent[]> {
    const items = (await readdir(folder, { withFileTypes: true })).filter(t => path.join(folder, t.name) !== skipped);
    const nested = await Promise.all(items.filter(t => t.isDirectory()).map(t => LibraryFiles.listAsync(path.join(folder, t.name), skipped)));
    return [...items, ...nested.flat()];
  }

  private static relate(root: string, item: Dirent): string {
    return path.relative(root, path.join(item.parentPath, item.name));
  }

  private static async describeAsync(file: string): Promise<Stats> {
    return await FilePresence.unlessMissingAsync(lstat(PackagedPath.unpacked(file))) ?? await lstat(file);
  }

  private static async isSameFileAsync(file: string, copy: string): Promise<boolean> {
    const [own, other] = await Promise.all([LibraryFiles.describeAsync(file), lstat(copy)]);
    return other.isFile() && own.size === other.size && (own.mode & Resources.runRightsMask) === (other.mode & Resources.runRightsMask)
      && (await readFile(file)).equals(await readFile(copy));
  }
}
