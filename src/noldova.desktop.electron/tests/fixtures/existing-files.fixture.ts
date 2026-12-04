/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IMainProcessFiles, IShownPathStatus } from "@noldova/desktop.electron";

export class ExistingFiles implements IMainProcessFiles {
  private readonly existing: ReadonlySet<string>;

  public readonly renames: string[] = [];
  public readonly folders: Map<string, string[]> = new Map();
  public readonly links: Map<string, string> = new Map();
  public renameFailure: Error | null;
  public readdirFailure: Error | null;
  public realpathFailure: Error | null;

  public constructor(existing: readonly string[]) {
    this.existing = new Set(existing);
    this.renameFailure = null;
    this.readdirFailure = null;
    this.realpathFailure = null;
  }

  public static systemError(code: string, message: string): Error {
    return Object.assign(new Error(message), { code });
  }

  public readdir(folder: string): Promise<string[]> {
    const entries = this.folders.get(folder);
    if (!Object.isNull(this.readdirFailure))
      return Promise.reject(this.readdirFailure);
    return Object.isUndefined(entries) ? Promise.reject(ExistingFiles.systemError("ENOENT", `ENOENT: no such file or directory, scandir '${folder}'`)) : Promise.resolve(entries);
  }

  public rename(from: string, to: string): Promise<void> {
    this.renames.push(`${from} -> ${to}`);
    return Object.isNull(this.renameFailure) ? Promise.resolve() : Promise.reject(this.renameFailure);
  }

  public lstat(file: string): Promise<IShownPathStatus> {
    return this.existing.has(file) ? Promise.resolve({ mode: 0o40755, isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false }) : Promise.reject(new Error(`ENOENT: ${file}`));
  }

  public readlink(link: string): Promise<string> {
    return Promise.reject(new Error(`EINVAL: ${link}`));
  }

  public realpath(file: string): Promise<string> {
    if (!Object.isNull(this.realpathFailure))
      return Promise.reject(this.realpathFailure);
    const resolved = this.links.get(file) ?? file;
    return this.existing.has(resolved) ? Promise.resolve(resolved) : Promise.reject(ExistingFiles.systemError("ENOENT", `ENOENT: no such file or directory, realpath '${file}'`));
  }
}
