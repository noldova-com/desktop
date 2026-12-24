/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { SourceStacks } from "../../../src/services/packaging/source-stacks.js";
import { TemporaryFolderFixture } from "../../fixtures/temporary-folder.fixture.js";

@TestClass
export class SourceStacksTests {
  private static readonly MAP: string = "{\"version\":3,\"sources\":[\"../src/fails.ts\"],\"names\":[],\"mappings\":\"AAKA;IACE\"}";

  @TestMethod
  public async namesTheSourcePlaceOfEachFrameItsMapKnows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("source-stacks-");
    const file = pathToFileURL(path.join(folder.path, "api", "index.js")).href;
    const source = pathToFileURL(path.join(folder.path, "src", "fails.ts")).href;
    await mkdir(path.join(folder.path, "api"));
    await writeFile(path.join(folder.path, "api", "index.js.map"), SourceStacksTests.MAP);

    const stack = new SourceStacks().format(new TypeError("made up"), [`run (${file}:2:5)`, `${file}:1:1`, "node:internal:1:1"]);

    Assert.areEqual(`TypeError: made up\n    at run (${source}:7:3)\n    at ${source}:6:1\n    at node:internal:1:1`, stack);
  }

  @TestMethod
  public async leavesThePlainStackWhenAMapIsMissingBrokenOrNamesNoPlace(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("source-stacks-");
    const texts = new Map([["broken.js", "{"], ["other.js", "{\"version\":3,\"sources\":5}"], ["empty.js", "{\"version\":3,\"sources\":[],\"names\":[],\"mappings\":\"\"}"],
      ["wrong.js", "{\"version\":3,\"sources\":[\"http://[\"],\"names\":[],\"mappings\":\"AAAA\"}"]]);
    for (const [name, text] of texts)
      await writeFile(path.join(folder.path, `${name}.map`), text);

    for (const name of [...texts.keys(), "missing.js"]) {
      const frame = `run (${pathToFileURL(path.join(folder.path, name)).href}:1:1)`;
      const stacks = new SourceStacks();
      Assert.areEqual(`Error: made up\n    at ${frame}`, stacks.format(new Error("made up"), [frame]));
      Assert.areEqual(`Error: made up\n    at ${frame}`, stacks.format(new Error("made up"), [frame]));
    }
  }

  @TestMethod
  public describesAnErrorThatCannotSayItsName(): void {
    const strange = Object.create(Error.prototype, { name: { get: () => { throw new Error("no name"); } } }) as Error;

    Assert.areEqual("<error>\n    at a", new SourceStacks().format(strange, ["a"]));
  }

  @TestMethod
  public async takesOverTheStacksOfTheProcessThatLoadsItsEntry(): Promise<void> {
    const before = Error.prepareStackTrace;
    let stack: string | undefined;
    try {
      await import("../../../src/services/packaging/source-stacks-entry.js");
      Assert.isFalse(before === Error.prepareStackTrace);
      stack = new Error("made up").stack;
    }
    finally {
      Error.prepareStackTrace = before;
    }

    Assert.isTrue(String(stack).startsWith("Error: made up\n    at "), stack);
  }
}
