/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import "@noldova/context.core";

import { CodedError } from "./coded-error.fixture.js";

export class FailingFileCallFixture implements Disposable {
  private readonly name: "access" | "link" | "open" | "readdir" | "readFile" | "rename" | "rm" | "stat";
  private readonly access: typeof fs.access = fs.access;
  private readonly link: typeof fs.link = fs.link;
  private readonly open: typeof fs.open = fs.open;
  private readonly readdir: typeof fs.readdir = fs.readdir;
  private readonly readFile: typeof fs.readFile = fs.readFile;
  private readonly rename: typeof fs.rename = fs.rename;
  private readonly rm: typeof fs.rm = fs.rm;
  private readonly stat: typeof fs.stat = fs.stat;
  private callsValue: number = 0;

  public constructor(name: "access" | "link" | "open" | "readdir" | "readFile" | "rename" | "rm" | "stat", file: string, code: string | null, failingCalls: number | readonly number[] | null = null) {
    this.name = name;
    const { access, link, open, readdir, readFile, rename, rm, stat } = this;
    const isFailing = (...paths: readonly unknown[]): boolean =>
      paths.some(t => String(t) === file) && [null, this.callsValue++].some(t => [failingCalls].flat().includes(t));
    const fail = (): Promise<never> => Promise.reject(Object.isNull(code) ? new Error(`${name} failed without a code`) : new CodedError(code, `${code}: operation failed, ${name} '${file}'`));
    if (name === "access")
      fs.access = (target, mode) => isFailing(target) ? fail() : access(target, mode);
    else if (name === "link")
      fs.link = (from, to) => isFailing(from, to) ? fail() : link(from, to);
    else if (name === "open")
      fs.open = (target, flags, mode) => isFailing(target) ? fail() : open(target, flags, mode);
    else if (name === "readdir")
      fs.readdir = new Proxy(readdir, { apply: (target, _self, args: Parameters<typeof fs.readdir>) => isFailing(args[0]) ? fail() : target(...args) });
    else if (name === "readFile")
      fs.readFile = new Proxy(readFile, { apply: (target, _self, args: Parameters<typeof fs.readFile>) => isFailing(args[0]) ? fail() : target(...args) });
    else if (name === "rename")
      fs.rename = (from, to) => isFailing(from, to) ? fail() : rename(from, to);
    else if (name === "rm")
      fs.rm = (target, options) => isFailing(target) ? fail() : rm(target, options);
    else
      fs.stat = new Proxy(stat, { apply: (target, _self, args: Parameters<typeof fs.stat>) => isFailing(args[0]) ? fail() : target(...args) });
    syncBuiltinESMExports();
  }

  public get calls(): number {
    return this.callsValue;
  }

  public [Symbol.dispose](): void {
    if (this.name === "access")
      fs.access = this.access;
    else if (this.name === "link")
      fs.link = this.link;
    else if (this.name === "open")
      fs.open = this.open;
    else if (this.name === "readdir")
      fs.readdir = this.readdir;
    else if (this.name === "readFile")
      fs.readFile = this.readFile;
    else if (this.name === "rename")
      fs.rename = this.rename;
    else if (this.name === "rm")
      fs.rm = this.rm;
    else
      fs.stat = this.stat;
    syncBuiltinESMExports();
  }
}
