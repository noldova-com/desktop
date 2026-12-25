/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FileHandle } from "node:fs/promises";

import "@noldova/context.core";
import type { IProfileLockFiles } from "@noldova/desktop.electron";

export class FakeProfileLockFiles implements IProfileLockFiles {
  private readonly answer: Error | string;

  public closed: number = 0;
  public readonly opened: string[] = [];

  public constructor(answer: Error | string) {
    this.answer = answer;
  }

  public open(file: string, flags: string): Promise<Pick<FileHandle, "close">> {
    this.opened.push(`${flags} ${file}`);
    return this.answer instanceof Error ? Promise.reject(this.answer) : Promise.resolve({
      close: () => {
        this.closed++;
        return Promise.resolve();
      }
    });
  }

  public readlink(link: string): Promise<string> {
    this.opened.push(link);
    return this.answer instanceof Error ? Promise.reject(this.answer) : Promise.resolve(this.answer);
  }
}
