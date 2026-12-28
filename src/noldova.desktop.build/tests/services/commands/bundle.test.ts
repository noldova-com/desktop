/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Bundle } from "../../../src/services/commands/bundle.js";
import { TemporaryFolderFixture } from "../../fixtures/temporary-folder.fixture.js";

@TestClass
export class BundleTests {
  private static readonly MODULE: ReadonlyMap<string, string> = new Map([
    ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": \"./index.js\" }"],
    ["index.js", "export { a } from \"./a.js\";\n"],
    ["a.js", "export const a = 1;\n"]
  ]);
  private static readonly OPEN: ReadonlyMap<string, string> = new Map([["package.json", "{ \"name\": \"@noldova/open\", \"type\": \"module\" }"], ["index.js", "export const b = 1;\n"]]);
  private static readonly LEFT: string = "Left @noldova/open's 1 code files as they are: its package.json names no exports, so other code may import any of its files.\n";

  @TestMethod
  public async bundlesTheInstalledPackagesAndLeavesTheOnesTheAppNamesAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/open"] }, new Map([["up", BundleTests.MODULE], ["open", BundleTests.OPEN]]));

    const result = await BundleTests.runAsync(app.path);

    Assert.areEqual(`0 ${BundleTests.LEFT}Bundled @noldova/up: 2 code files are now 1.\n`, result);
    Assert.isTrue((await readFile(path.join(app.path, "node_modules/@noldova/up/index.js"), "utf8")).startsWith("import \"../../../source-stacks.mjs\";"));
  }

  @TestMethod
  public async failsWhenAPackageStaysUnbundledThatTheAppDoesNotNameAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE], ["open", BundleTests.OPEN]]));

    const result = await BundleTests.runAsync(app.path);

    Assert.isTrue(result.startsWith(`1 ${BundleTests.LEFT}`), result);
    Assert.isTrue(result.endsWith("These packages stay unbundled, for the reasons above, and the root package.json's desktop.unbundledPackages doesn't name them: @noldova/open.\n"), result);
  }

  @TestMethod
  public async failsWhenTheAppNamesAPackageThatIsBundledOrNotInstalledAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/open", "@noldova/up", "@noldova/gone"] }, new Map([["up", BundleTests.MODULE], ["open", BundleTests.OPEN]]));

    const result = await BundleTests.runAsync(app.path);

    Assert.isTrue(result.startsWith("1 "), result);
    Assert.isTrue(result.endsWith("The root package.json's desktop.unbundledPackages names packages that were bundled, or that this system should have and that aren't installed: @noldova/up, @noldova/gone.\n"), result);
  }

  @TestMethod
  public async takesANameThatTheLockfileKeepsForAnotherSystemAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/tool.win32-x64"] }, new Map([["up", BundleTests.MODULE]]));
    const packages = { "": {}, "node_modules/@noldova/up": {}, "node_modules/@noldova/tool.win32-x64": { optional: true, os: ["win32"], cpu: ["x64"] } };
    await writeFile(path.join(app.path, "package-lock.json"), JSON.stringify({ packages }));

    const other = await BundleTests.runAsync(app.path);
    await using second = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/tool.win32-x64"] }, new Map([["up", BundleTests.MODULE]]));
    await writeFile(path.join(second.path, "package-lock.json"), JSON.stringify({ packages }));
    const own = await BundleTests.runAsync(second.path, [], "win32");

    Assert.areEqual("0 Bundled @noldova/up: 2 code files are now 1.\n", other);
    Assert.isTrue(own.startsWith("1 "), own);
    Assert.isTrue(own.endsWith(" and that aren't installed: @noldova/tool.win32-x64.\n"), own);
  }

  @TestMethod
  public async leavesAPackageWhoseFileMustStayOutsideTheArchiveAsPackagingDoesAsync(): Promise<void> {
    const files = new Map([...BundleTests.MODULE, ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": \"./index.js\", \"noldovaDesktop\": { \"unpacked\": [\"a.js\"] } }"]]);
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/up"] }, new Map([["up", files]]));

    Assert.areEqual("0 Left @noldova/up's 2 code files as they are: other code imports files that must stay as they are: a.js.\n", await BundleTests.runAsync(app.path));
  }

  @TestMethod
  public async changesNothingWhenAPackageIsALinkToItsSourceAsync(): Promise<void> {
    await using source = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    await using app = await BundleTests.createAppAsync({}, new Map([["other", new Map([...BundleTests.MODULE, ["package.json", "{ \"name\": \"@noldova/other\", \"exports\": \"./index.js\" }"]])]]));
    await symlink(path.join(source.path, "node_modules/@noldova/up"), path.join(app.path, "node_modules/@noldova/up"), "junction");

    const result = await BundleTests.runAsync(app.path);

    Assert.areEqual("1 These packages are links, so bundling them would change the files they lead to; nothing was changed: @noldova/up.\n", result);
    for (const folder of [path.join(source.path, "node_modules/@noldova/up"), path.join(app.path, "node_modules/@noldova/other")])
      for (const file of ["index.js", "a.js"])
        Assert.areEqual(BundleTests.MODULE.get(file), await readFile(path.join(folder, file), "utf8"));
    Assert.isFalse(existsSync(path.join(app.path, "source-stacks.mjs")));
  }

  @TestMethod
  public async keepsAFileOfTheAppInThePlaceOfTheStacksAndRefusesASecondRunAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    const stacks = path.join(app.path, "source-stacks.mjs");
    await writeFile(stacks, "export const own = 1;\n");

    const result = await BundleTests.runAsync(app.path);

    Assert.isTrue(result.startsWith("1 The app's folder already holds source-stacks.mjs, "), result);
    Assert.areEqual("export const own = 1;\n", await readFile(stacks, "utf8"));
    Assert.areEqual(BundleTests.MODULE.get("index.js"), await readFile(path.join(app.path, "node_modules/@noldova/up/index.js"), "utf8"));
  }

  @TestMethod
  public async failsWhenNoPackageIsInstalledAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["data", new Map([["package.json", "{ \"name\": \"@noldova/data\" }"]])]]));

    Assert.areEqual("1 The app's node_modules holds no code of an @noldova/ package, so there is nothing to bundle; install and build the app first.\n", await BundleTests.runAsync(app.path));
    Assert.isFalse(existsSync(path.join(app.path, "source-stacks.mjs")));
  }

  @TestMethod
  public async refusesAListThatIsNotOneOfNamesAsync(): Promise<void> {
    for (const unbundledPackages of ["@noldova/open", [1], null]) {
      await using app = await BundleTests.createAppAsync({ unbundledPackages }, new Map([["up", BundleTests.MODULE]]));

      Assert.areEqual("1 The root package.json's desktop.unbundledPackages must be a list of the names of the packages that may stay unbundled.\n", await BundleTests.runAsync(app.path));
      Assert.areEqual("export const a = 1;\n", await readFile(path.join(app.path, "node_modules/@noldova/up/a.js"), "utf8"));
    }
  }

  @TestMethod
  public async takesNoArgumentsAndLetsAnotherErrorThroughAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", new Map([["package.json", "{"], ["index.js", "export const a = 1;\n"]])]]));

    Assert.areEqual("2 Usage: noldova-desktop-build bundle\n", await BundleTests.runAsync(app.path, ["--quick"]));
    await Assert.throwsAsync(() => BundleTests.runAsync(app.path), Error);
  }

  private static async createAppAsync(desktop: object, packages: ReadonlyMap<string, ReadonlyMap<string, string>>): Promise<TemporaryFolderFixture> {
    const app = await TemporaryFolderFixture.createAsync("bundle-command-");
    await writeFile(path.join(app.path, "package.json"), JSON.stringify({ name: "app", desktop }));
    for (const [name, files] of packages) {
      const folder = path.join(app.path, "node_modules", "@noldova", name);
      await mkdir(folder, { recursive: true });
      for (const [file, content] of files)
        await writeFile(path.join(folder, file), content);
    }
    return app;
  }

  private static async runAsync(folder: string, commandArguments: readonly string[] = [], platform: string = "linux"): Promise<string> {
    const output = new PassThrough();
    const exitCode = await new Bundle(folder, platform, "x64", output).runAsync(commandArguments);
    output.end();
    return `${exitCode} ${await text(output)}`;
  }
}
