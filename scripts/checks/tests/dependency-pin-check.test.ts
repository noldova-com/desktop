/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { ProcessRunner } from "../../../src/noldova.desktop.build/src/services/processes/process-runner.ts";
import { Git } from "../../../src/noldova.desktop.build/src/services/repository/git.ts";
import { RepositoryFiles } from "../../structure/repository-files.ts";
import { DependencyPinCheck } from "../dependency-pin-check.ts";
import { DependencyPinCheckResources } from "../dependency-pin-check.resources.ts";
import { CheckResult } from "./fixtures/check-result.ts";

const WINDOW_FILE = "src/noldova.desktop.window/package.json";
const FIXTURE_FILE = "src/noldova.desktop.electron/tests/e2e/fixtures/modules/packages/beacon.window/package.json";
const PROTOCOL = "@noldova/desktop.protocol";
const WINDOW = "@noldova/desktop.window";
const RANGE = ">=__VERSION__ <__NEXT_MINOR__";
const RUNTIME_FILE = "src/noldova.desktop.runtime/package.json";
const NODE_TYPES = "@types/node";
const NODE_TYPES_PIN = "26.6.6";
const NODE_TYPES_RANGE = ">=26.6.6 <27.0.0";
const CDK = "@angular/cdk";
const CDK_PIN = "22.3.2";
const WINDOW_APP_FILE = "src/noldova.desktop.window.app/package.json";
const RANGE_FORM = ">=<lowest version> <first version refused>, such as >=0.0.70 <0.1.0";

async function checkAsync(windowPeer: string, fixturePeer: string): Promise<CheckResult> {
  return await checkManifestsAsync([
    [WINDOW_FILE, { name: WINDOW, version: "__VERSION__", peerDependencies: { [PROTOCOL]: windowPeer } }],
    [FIXTURE_FILE, { name: "@noldova/desktop.fixture.packages.beacon.window", version: "__VERSION__", peerDependencies: { [WINDOW]: fixturePeer } }]
  ]);
}

async function checkNodeTypesAsync(peer: string): Promise<CheckResult> {
  return await checkManifestsAsync([
    ["package.json", { name: "noldova-desktop", devDependencies: { [NODE_TYPES]: NODE_TYPES_PIN } }],
    [RUNTIME_FILE, { name: "@noldova/desktop.runtime", version: "__VERSION__", peerDependencies: { [NODE_TYPES]: peer }, peerDependenciesMeta: { [NODE_TYPES]: { optional: true } } }]
  ]);
}

async function checkCdkAsync(peer: string): Promise<CheckResult> {
  return await checkManifestsAsync([
    [WINDOW_APP_FILE, { name: "noldova-desktop-window-app", dependencies: { [CDK]: CDK_PIN } }],
    [WINDOW_FILE, { name: WINDOW, version: "__VERSION__", peerDependencies: { [CDK]: peer } }]
  ]);
}

async function checkManifestsAsync(manifests: readonly (readonly [string, Readonly<Record<string, unknown>>])[]): Promise<CheckResult> {
  const root = await FolderCreation.createTemporaryAsync("dependency-pin-check-");
  try {
    for (const [file, manifest] of manifests) {
      await mkdir(path.join(root, path.dirname(file)), { recursive: true });
      await writeFile(path.join(root, file), JSON.stringify(manifest));
    }
    const git = new Git(root, new ProcessRunner());
    await git.readOutputAsync(["init", "--quiet"]);
    const chunks: string[] = [];
    const output = new PassThrough();
    output.on("data", (t: Buffer) => chunks.push(t.toString()));
    const passed = await new DependencyPinCheck(root, new RepositoryFiles(root, git)).runAsync(output);
    return new CheckResult(passed, chunks.join(""));
  }
  finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("DependencyPinCheck", () => {
  it("accepts a peer between two of Noldova Desktop's packages at the range the build stamps, and a fixture module's peer at the version", async () => {
    const result = await checkAsync(RANGE, "__VERSION__");

    assert.equal(result.passed, true, result.output);
  });

  for (const peer of ["__VERSION__", "0.0.21", ">=__VERSION__ <0.1.0", "^0.0.1"])
    it(`refuses a peer between two of Noldova Desktop's packages at "${peer}"`, async () => {
      const result = await checkAsync(peer, "__VERSION__");

      assert.equal(result.passed, false);
      assert.ok(result.output.includes(DependencyPinCheckResources.formatOwnPeer(WINDOW_FILE, PROTOCOL, peer, RANGE)), result.output);
    });

  it("refuses the range on a fixture module's peer on Noldova Desktop's packages", async () => {
    const result = await checkAsync(RANGE, RANGE);

    assert.equal(result.passed, false);
    assert.ok(result.output.includes(DependencyPinCheckResources.formatOwnVersion(FIXTURE_FILE, DependencyPinCheckResources.peerSection, WINDOW, RANGE)), result.output);
  });

  it("accepts an optional peer on Node's types up to the next major that holds the version Noldova Desktop installs", async () => {
    const result = await checkNodeTypesAsync(NODE_TYPES_RANGE);

    assert.equal(result.passed, true, result.output);
  });

  for (const peer of [NODE_TYPES_PIN, `^${NODE_TYPES_PIN}`, ">=26.6.6 <28.0.0"])
    it(`refuses a peer on Node's types at "${peer}"`, async () => {
      const result = await checkNodeTypesAsync(peer);

      assert.equal(result.passed, false);
      assert.ok(result.output.includes(DependencyPinCheckResources.formatPeerForm(RUNTIME_FILE, NODE_TYPES, peer, RANGE_FORM)), result.output);
    });

  it("accepts a peer on the Angular CDK up to the next minor that holds the version the window app installs", async () => {
    const result = await checkCdkAsync(">=22.3.2 <22.4.0");

    assert.equal(result.passed, true, result.output);
  });

  for (const peer of [CDK_PIN, `^${CDK_PIN}`, ">=22.3.2 <23.0.0", ">=22.3.2 <22.5.0"])
    it(`refuses a peer on the Angular CDK at "${peer}"`, async () => {
      const result = await checkCdkAsync(peer);

      assert.equal(result.passed, false);
      assert.ok(result.output.includes(DependencyPinCheckResources.formatCdkPeerForm(WINDOW_FILE, CDK, peer)), result.output);
    });

  it("refuses a peer on the Angular CDK whose range doesn't hold the version the window app installs", async () => {
    const result = await checkCdkAsync(">=22.3.3 <22.4.0");

    assert.equal(result.passed, false);
    assert.ok(result.output.includes(DependencyPinCheckResources.formatPeerPin(WINDOW_FILE, CDK, ">=22.3.3 <22.4.0", CDK_PIN)), result.output);
  });

  it("refuses a peer on Node's types whose range doesn't hold the version Noldova Desktop installs", async () => {
    const result = await checkNodeTypesAsync(">=26.7.0 <27.0.0");

    assert.equal(result.passed, false);
    assert.ok(result.output.includes(DependencyPinCheckResources.formatPeerPin(RUNTIME_FILE, NODE_TYPES, ">=26.7.0 <27.0.0", NODE_TYPES_PIN)), result.output);
  });
});
