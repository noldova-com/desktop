/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IRestoreDrive } from "../../src/interfaces/i-restore-drive.js";
import { MemoryFileFixture } from "./memory-file.fixture.js";

export class MemoryRestoreDriveFixture implements IRestoreDrive {
  public readonly files: Map<string, MemoryFileFixture> = new Map();
  public readonly folders: Set<string> = new Set();
  public readonly births: Map<MemoryFileFixture, string> = new Map();
  public readonly late: Set<MemoryFileFixture> = new Set();
  public steps: number = 0;
  public disturbance: string = "none";
  public disturbedStep: number = 0;
  public intruders: readonly string[] = [];
  private lastId: number = 100;

  public static nameOf(file: string): string {
    return file.replaceAll("\\", "/");
  }

  public add(file: string, owner: string, text: string = owner): MemoryFileFixture {
    const added = new MemoryFileFixture(++this.lastId, owner, text);
    this.put(file, added);
    return added;
  }

  public find(file: string): MemoryFileFixture | undefined {
    return this.files.get(MemoryRestoreDriveFixture.nameOf(file));
  }

  public put(file: string, added: MemoryFileFixture): void {
    const name = MemoryRestoreDriveFixture.nameOf(file);
    this.files.set(name, added);
    this.births.set(added, name);
    if (![...this.files].some(([key, there]) => key.endsWith("-restore") && there.text.includes("Asked")))
      this.late.add(added);
  }

  public takeStep(target: string): void {
    this.steps++;
    if (this.disturbance === "cut" ? this.steps >= this.disturbedStep : this.disturbance === "failure" && this.steps === this.disturbedStep)
      throw new Error("The drive refused.");
    if (this.disturbance === "intruder" && this.steps === this.disturbedStep)
      for (const file of new Set([...this.intruders, MemoryRestoreDriveFixture.nameOf(target)]))
        if (file.length > 0 && !this.files.has(file) && !this.folders.has(file) && !file.endsWith("-restore"))
          this.add(file, "intruder");
  }

  public identifyAsync(file: string): Promise<string | null> {
    return Promise.resolve(this.find(file)?.print ?? null);
  }

  public findOriginAsync(file: string): Promise<string | null> {
    return Promise.resolve(this.find(file)?.origin ?? null);
  }

  public readAsync(file: string): Promise<string | null> {
    return Promise.resolve(this.find(file)?.text ?? null);
  }

  public async replaceAsync(file: string, text: string): Promise<void> {
    this.takeStep(file);
    this.add(file, "request", text);
    await this.flushFolderAsync();
  }

  public createAsync(file: string): Promise<void> {
    return this.change(file, () => {
      this.requireVacant(file);
      this.add(file, "copy", String.empty);
    });
  }

  public linkAsync(from: string, to: string): Promise<void> {
    return this.change(to, () => {
      const source = this.find(from);
      if (Object.isUndefined(source))
        throw new Error("Nothing to link.");
      this.requireVacant(to);
      this.files.set(MemoryRestoreDriveFixture.nameOf(to), source);
    });
  }

  public removeAsync(file: string, print: string): Promise<void> {
    return this.change(file, () => {
      if (this.find(file)?.print === print)
        this.files.delete(MemoryRestoreDriveFixture.nameOf(file));
    });
  }

  public createFolderAsync(place: string): Promise<boolean> {
    const folder = MemoryRestoreDriveFixture.nameOf(place);
    return this.change(`${folder}/notes.sqlite`, () => {
      const isNew = !this.isFolder(folder);
      this.folders.add(folder);
      return isNew;
    });
  }

  public removeEmptyFolderAsync(place: string): Promise<void> {
    const folder = MemoryRestoreDriveFixture.nameOf(place);
    return this.change(`${folder}/notes.sqlite`, () => {
      if (![...this.files.keys()].some(t => t.startsWith(`${folder}/`)))
        this.folders.delete(folder);
    });
  }

  public flushFolderAsync(): Promise<void> {
    return this.change(String.empty, () => undefined);
  }

  private isFolder(folder: string): boolean {
    return this.folders.has(folder) || [...this.files.keys()].some(t => t.startsWith(`${folder}/`));
  }

  private requireVacant(file: string): void {
    if (!Object.isUndefined(this.find(file)))
      throw new Error("EEXIST");
  }

  private change<T>(target: string, action: () => T): Promise<T> {
    try {
      this.takeStep(target);
      return Promise.resolve(action());
    }
    catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
