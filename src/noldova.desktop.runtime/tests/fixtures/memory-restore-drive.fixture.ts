/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import type { IRestoreDrive } from "../../src/interfaces/i-restore-drive.js";
import { MemoryFileFixture } from "./memory-file.fixture.js";

export class MemoryRestoreDriveFixture implements IRestoreDrive {
  public readonly files: Map<string, MemoryFileFixture> = new Map();
  public readonly folders: Set<string> = new Set();
  public readonly births: Map<MemoryFileFixture, string> = new Map();
  public readonly late: Set<MemoryFileFixture> = new Set();
  public readonly taken: Set<MemoryFileFixture> = new Set();
  public readonly edited: Set<MemoryFileFixture> = new Set();
  public steps: number = 0;
  public disturbance: string = "none";
  public disturbedStep: number = 0;
  public intruders: readonly string[] = [];
  public isIdle: boolean = false;
  public hasEnded: boolean = false;
  private lastId: number = 100;
  private lastMade: string = String.empty;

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
    if (!["none", "cut", "failure"].includes(this.disturbance) && this.steps === this.disturbedStep)
      this.isIdle = this.hasEnded || !(this.disturbance === "intruder" ? this.intrude(target) : this.disturbLast());
    if (this.isIdle)
      throw new Error("The disturbance changed nothing.");
  }

  public tidy(): boolean {
    const empty = [...this.folders].filter(t => t !== "/data" && ![...this.files.keys()].some(u => u.startsWith(`${t}/`)));
    for (const folder of empty)
      this.folders.delete(folder);
    return empty.length > 0;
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

  public createAsync(file: string): Promise<string> {
    return this.change(file, () => {
      this.requireVacant(file);
      this.lastMade = MemoryRestoreDriveFixture.nameOf(file);
      return this.add(file, "copy", String.empty).origin;
    });
  }

  public linkAsync(from: string, to: string): Promise<void> {
    return this.change(to, () => {
      const source = this.find(from);
      if (Object.isUndefined(source))
        throw new Error("Nothing to link.");
      this.requireVacant(to);
      this.lastMade = MemoryRestoreDriveFixture.nameOf(to);
      if (!this.isFolder(path.posix.dirname(this.lastMade)))
        throw new Error("ENOENT");
      this.files.set(MemoryRestoreDriveFixture.nameOf(to), source);
    });
  }

  public async removeAsync(file: string, print: string, confirmAsync?: () => Promise<void>): Promise<void> {
    await this.change(file, () => undefined);
    await confirmAsync?.();
    if (this.find(file)?.print === print)
      this.files.delete(MemoryRestoreDriveFixture.nameOf(file));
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

  private intrude(target: string): boolean {
    const vacant = [...new Set([...this.intruders, MemoryRestoreDriveFixture.nameOf(target)])]
      .filter(t => t.length > 0 && !this.files.has(t) && !this.folders.has(t) && !t.endsWith("-restore"));
    for (const file of vacant)
      this.add(file, "intruder");
    return vacant.length > 0;
  }

  private disturbLast(): boolean {
    const file = this.files.get(this.lastMade);
    if (Object.isUndefined(file) || (this.disturbance === "edited" && file.owner === "copy" && !this.isRecorded(file)))
      return false;
    if (this.disturbance === "edited") {
      file.text = `${file.text} edited`;
      file.version++;
      this.edited.add(file);
      return true;
    }
    this.add(this.lastMade, "intruder");
    if (![...this.files.values()].includes(file))
      this.taken.add(file);
    return true;
  }

  private isRecorded(file: MemoryFileFixture): boolean {
    return [...this.files.values()].some(t => t.owner === "request" && t.text.includes(`\n${file.print}\n`));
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
