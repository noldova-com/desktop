/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PathLike, StatOptions } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import "@noldova/context.core";

import { CodedError } from "./coded-error.fixture.js";

export class FailingFileCallFixture implements Disposable {
  private readonly name: "link" | "open" | "rename" | "rm" | "stat";
  private readonly link: typeof fs.link = fs.link;
  private readonly open: typeof fs.open = fs.open;
  private readonly rename: typeof fs.rename = fs.rename;
  private readonly rm: typeof fs.rm = fs.rm;
  private readonly stat: typeof fs.stat = fs.stat;

  public constructor(name: "link" | "open" | "rename" | "rm" | "stat", file: string, code: string | null) {
    this.name = name;
    const { link, open, rename, rm, stat } = this;
    const isFailing = (...paths: readonly unknown[]): boolean => paths.some(t => String(t) === file);
    const fail = (): Promise<never> => Promise.reject(Object.isNull(code) ? new Error(`${name} failed without a code`) : new CodedError(code, `${code}: operation failed, ${name} '${file}'`));
    if (name === "link")
      fs.link = (from, to) => isFailing(from, to) ? fail() : link(from, to);
    else if (name === "open")
      fs.open = (target, flags, mode) => isFailing(target) ? fail() : open(target, flags, mode);
    else if (name === "rename")
      fs.rename = (from, to) => isFailing(from, to) ? fail() : rename(from, to);
    else if (name === "rm")
      fs.rm = (target, options) => isFailing(target) ? fail() : rm(target, options);
    else
      Reflect.set(fs, "stat", (target: PathLike, options?: StatOptions) => isFailing(target) ? fail() : stat(target, options));
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    if (this.name === "link")
      fs.link = this.link;
    else if (this.name === "open")
      fs.open = this.open;
    else if (this.name === "rename")
      fs.rename = this.rename;
    else if (this.name === "rm")
      fs.rm = this.rm;
    else
      fs.stat = this.stat;
    syncBuiltinESMExports();
  }
}
