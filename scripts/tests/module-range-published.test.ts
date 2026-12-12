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
const INSTALLED = { "node_modules/.package-lock.json": { lockfileVersion: 3 } };
const RUNTIME_ONLY = {
  "package.json": { name: "@example/notes", devDependencies: { "@noldova/desktop.runtime": "0.0.10", "@noldova/context.core": "0.0.10" } },
  ...INSTALLED
};
const FIELDS = {
  "@noldova/desktop.build": { dependencies: {}, peerDependencies: { "@noldova/desktop.runtime": "0.0.10", "@noldova/context.core": ">=0.0.7 <0.1.0" } },
  "@noldova/desktop.runtime": { dependencies: { "@noldova/desktop.protocol": "0.0.10" }, peerDependencies: {} },
  "@noldova/desktop.protocol": { dependencies: {}, peerDependencies: {} },
  "@noldova/desktop.window": { dependencies: {}, peerDependencies: {} }
};

function notice(version: string, missing: string): string {
  return `::notice::Noldova Desktop ${version} is left out, not yet published by ${missing}.`;
}

function registry(versions: Readonly<Record<string, unknown>>): object {
  return { fields: FIELDS, newest: {}, forced: {}, versions };
}

describe("module-range.yml's step that lists the published Noldova Desktop versions", { skip: !IS_POSIX }, () => {
  it("falls back to the release before one whose package a Desktop package it reads depends on hasn't published, and says which", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync(RUNTIME_ONLY, registry({
      "@noldova/desktop.build": ["0.0.9", "0.0.10", "0.0.11", "0.0.12"],
      "@noldova/desktop.runtime": ["0.0.9", "0.0.10", "0.0.11", "0.0.12"],
      "@noldova/desktop.protocol": ["0.0.9", "0.0.10", "0.0.11"]
    }));

    const result = await folder.listPublishedAsync();

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[\"0.0.9\",\"0.0.10\",\"0.0.11\"]\n");
    assert.ok(result.output.includes(notice("0.0.12", "@noldova/desktop.protocol")), result.output);
    assert.ok(!result.output.includes("0.0.11 is left out"), result.output);
  });

  it("reads the packages of installed folders and a window app's folder only, so an example outside the install changes nothing", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync({
      ...RUNTIME_ONLY,
      "src/notes.window.app/package.json": { name: "@example/notes.window", dependencies: { "@noldova/desktop.window": "0.0.10" } },
      "examples/old/package.json": { name: "@example/old", dependencies: { "@noldova/desktop.legacy": "0.0.1" } }
    }, registry({
      "@noldova/desktop.build": ["0.0.10", "0.0.11"],
      "@noldova/desktop.runtime": ["0.0.10", "0.0.11"],
      "@noldova/desktop.protocol": ["0.0.10", "0.0.11"],
      "@noldova/desktop.window": ["0.0.10"],
      "@noldova/desktop.legacy": []
    }));

    const result = await folder.listPublishedAsync();

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[\"0.0.10\"]\n");
    assert.ok(result.output.includes(notice("0.0.11", "@noldova/desktop.window")), result.output);
    assert.ok(!result.output.includes("legacy"), result.output);
  });

  it("reads npm's answer of one version as a string, and notes nothing when every package has published the newest", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync(RUNTIME_ONLY, registry({
      "@noldova/desktop.build": "0.0.10",
      "@noldova/desktop.runtime": ["0.0.10"],
      "@noldova/desktop.protocol": "0.0.10"
    }));

    const result = await folder.listPublishedAsync();

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[\"0.0.10\"]\n");
    assert.ok(!result.output.includes("::notice::"), result.output);
  });

  it("lists no version and notes each one when none has every package it reads published", async () => {
    await using folder = await ModuleRangeFolderFixture.createAsync(RUNTIME_ONLY, registry({
      "@noldova/desktop.build": ["0.0.10", "0.0.11"],
      "@noldova/desktop.runtime": ["0.0.10", "0.0.11"],
      "@noldova/desktop.protocol": []
    }));

    const result = await folder.listPublishedAsync();

    assert.equal(result.status, 0, result.output);
    assert.equal(await folder.readOutputAsync(), "versions=[]\n");
    assert.ok(result.output.includes(notice("0.0.11", "@noldova/desktop.protocol")), result.output);
    assert.ok(result.output.includes(notice("0.0.10", "@noldova/desktop.protocol")), result.output);
  });
});
