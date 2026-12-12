/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ModuleRangeFolderFixture } from "./fixtures/module-range-folder.fixture.ts";

const IS_POSIX = process.platform !== "win32";
const BUILD = { name: "@noldova/desktop.build", peerDependencies: { "@noldova/desktop.runtime": "0.0.10", "@noldova/context.core": ">=0.0.7 <0.1.0" } };
const FILES = {
  "package.json": { name: "@example/notes", devDependencies: { "@noldova/desktop.build": "0.0.10", "@noldova/context.core": "0.0.10" } },
  "packages/window/package.json": { name: "@example/notes.window", dependencies: { "@noldova/desktop.window": "0.0.10" } }
};

function notice(version: string): string {
  return `::notice::Noldova Desktop ${version} is left out, not yet published by @noldova/desktop.runtime, @noldova/desktop.window.`;
}

function registry(versions: Readonly<Record<string, unknown>>): object {
  return { fields: {}, newest: {}, forced: {}, versions };
}

describe("module-range.yml's step that lists the published Noldova Desktop versions", { skip: !IS_POSIX }, () => {
  it("leaves out a version that desktop.build has published while a package the module or desktop.build names hasn't yet, and says which", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync(FILES, registry({
      "@noldova/desktop.build": ["0.0.9", "0.0.10", "0.0.11", "0.0.12"],
      "@noldova/desktop.runtime": ["0.0.9", "0.0.10", "0.0.11"],
      "@noldova/desktop.window": ["0.0.10", "0.0.11"]
    }));

    const result = await folder.listPublishedAsync(BUILD);

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[\"0.0.10\",\"0.0.11\"]\n");
    assert.ok(result.output.includes(notice("0.0.12")), result.output);
    assert.ok(!result.output.includes("0.0.9 is left out"), result.output);
  });

  it("reads npm's answer of one version as a string, and keeps every version all of them have published", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync(FILES, registry({
      "@noldova/desktop.build": "0.0.10",
      "@noldova/desktop.runtime": ["0.0.10"],
      "@noldova/desktop.window": "0.0.10"
    }));

    const result = await folder.listPublishedAsync(BUILD);

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[\"0.0.10\"]\n");
    assert.ok(!result.output.includes("::notice::"), result.output);
  });

  it("lists no version and notes each one when no version is published by all of them", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync(FILES, registry({
      "@noldova/desktop.build": ["0.0.11"],
      "@noldova/desktop.runtime": ["0.0.10"],
      "@noldova/desktop.window": []
    }));

    const result = await folder.listPublishedAsync(BUILD);

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[]\n");
    assert.ok(result.output.includes(notice("0.0.11")), result.output);
  });
});
