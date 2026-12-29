/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Dirent } from "node:fs";
import { cp, mkdir, readdir, readFile, readlink, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { InstalledBundle } from "../../../src/services/packaging/installed-bundle.js";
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
    Assert.areEqual(JSON.stringify(["@noldova"]), JSON.stringify(await readdir(path.join(app.path, "node_modules"))));
    Assert.areEqual(JSON.stringify(["node_modules", "package.json", "source-stacks.mjs"]), JSON.stringify((await readdir(app.path)).sort()));
  }

  @TestMethod
  public async failsWhenAPackageStaysUnbundledThatTheAppDoesNotNameAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE], ["open", BundleTests.OPEN]]));

    const result = await BundleTests.failAsync(app.path);

    Assert.isTrue(result.startsWith(`1 ${BundleTests.LEFT}`), result);
    Assert.isTrue(result.endsWith("These packages stay unbundled, for the reasons above, and the root package.json's desktop.unbundledPackages doesn't name them: @noldova/open.\n"), result);
  }

  @TestMethod
  public async failsWhenTheAppNamesAPackageThatIsBundledHoldsNoCodeOrIsNotInstalledAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/open", "@noldova/up", "@noldova/data", "@noldova/gone"] },
      new Map([["up", BundleTests.MODULE], ["open", BundleTests.OPEN], ["data", new Map([["package.json", "{ \"name\": \"@noldova/data\" }"]])]]));

    const result = await BundleTests.failAsync(app.path);

    Assert.isTrue(result.startsWith("1 "), result);
    Assert.isTrue(result.endsWith("The root package.json's desktop.unbundledPackages names packages that weren't left unbundled, since each was bundled, holds no code, or isn't installed though this system should have it: @noldova/up, @noldova/data, @noldova/gone.\n"), result);
  }

  @TestMethod
  public async takesANameThatTheLockfileKeepsForAnotherSystemAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/tool.win32-x64"] }, new Map([["up", BundleTests.MODULE]]));
    const packages = { "": {}, "node_modules/@noldova/up": {}, "node_modules/@noldova/tool.win32-x64": { optional: true, os: ["win32"], cpu: ["x64"] } };
    await writeFile(path.join(app.path, "package-lock.json"), JSON.stringify({ packages }));

    const other = await BundleTests.runAsync(app.path);
    await using second = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/tool.win32-x64"] }, new Map([["up", BundleTests.MODULE]]));
    await writeFile(path.join(second.path, "package-lock.json"), JSON.stringify({ packages }));
    const own = await BundleTests.failAsync(second.path, "win32");

    Assert.areEqual("0 Bundled @noldova/up: 2 code files are now 1.\n", other);
    Assert.isTrue(own.startsWith("1 "), own);
    Assert.isTrue(own.endsWith(" though this system should have it: @noldova/tool.win32-x64.\n"), own);
  }

  @TestMethod
  public async leavesAPackageWhoseFileMustStayOutsideTheArchiveAsPackagingDoesAsync(): Promise<void> {
    const files = new Map([...BundleTests.MODULE, ["package.json", "{ \"name\": \"@noldova/up\", \"type\": \"module\", \"exports\": \"./index.js\", \"noldovaDesktop\": { \"unpacked\": [\"a.js\"] } }"]]);
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/up"] }, new Map([["up", files]]));

    for (let run = 0; run < 2; run++)
      Assert.areEqual("0 Left @noldova/up's 2 code files as they are: other code imports files that must stay as they are: a.js.\n", await BundleTests.failAsync(app.path));
  }

  @TestMethod
  public async failsOnAPackageForAnotherSystemThatIsInstalledAndBundledAllTheSameAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({ unbundledPackages: ["@noldova/up"] }, new Map([["up", BundleTests.MODULE]]));
    await writeFile(path.join(app.path, "package-lock.json"), JSON.stringify({ packages: { "node_modules/@noldova/up": { os: ["win32"], cpu: ["x64"] } } }));

    const result = await BundleTests.failAsync(app.path);

    Assert.isTrue(result.startsWith("1 "), result);
    Assert.isTrue(result.endsWith(" though this system should have it: @noldova/up.\n"), result);
  }

  @TestMethod
  public async namesAPackageInsideAnotherByItsPathAsync(): Promise<void> {
    const inner = ["@noldova/up/node_modules/@noldova/open", "plain/node_modules/@noldova/open"];
    const left = inner.map(t => `Left ${t}'s 1 code files as they are: it is installed inside another package, and only the packages at the top of node_modules are bundled.\n`).join(String.empty);
    for (const unbundledPackages of [[], inner]) {
      await using app = await BundleTests.createAppAsync({ unbundledPackages }, new Map([["up", BundleTests.MODULE]]));
      for (const place of inner) {
        await mkdir(path.join(app.path, "node_modules", place), { recursive: true });
        for (const [file, content] of BundleTests.OPEN)
          await writeFile(path.join(app.path, "node_modules", place, file), content);
      }
      const round = path.join(app.path, "node_modules/round");
      await mkdir(round);
      await symlink(path.join(app.path, "node_modules"), path.join(round, "node_modules"), "junction");
      Assert.areEqual(JSON.stringify([`node_modules: ${await readlink(path.join(round, "node_modules"))}`]), await BundleTests.readFolderAsync(round));
      const bundled = "Bundled @noldova/up: 2 code files are now 1.\n";

      if (unbundledPackages.length > 0) {
        Assert.areEqual(`0 ${bundled}${left}`, await BundleTests.runAsync(app.path));
        Assert.areEqual("export const b = 1;\n", await readFile(path.join(app.path, "node_modules/@noldova/up/node_modules/@noldova/open/index.js"), "utf8"));
      }
      else {
        const result = await BundleTests.failAsync(app.path);
        Assert.isTrue(result.startsWith(`1 ${bundled}${left}`), result);
        Assert.isTrue(result.endsWith(`doesn't name them: ${inner.join(", ")}.\n`), result);
      }
    }
  }

  @TestMethod
  public async refusesAPackageThatIsALinkOrLiesBehindOneAsync(): Promise<void> {
    await using source = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    await using one = await BundleTests.createAppAsync({}, new Map([["other", BundleTests.MODULE]]));
    await symlink(path.join(source.path, "node_modules/@noldova/up"), path.join(one.path, "node_modules/@noldova/up"), "junction");
    await using all = await BundleTests.createAppAsync({}, new Map());
    await symlink(path.join(source.path, "node_modules"), path.join(all.path, "node_modules"), "junction");
    const before = await BundleTests.readFolderAsync(source.path);
    const refused = "1 These places in the app are links or lie behind one, so bundling would change files outside its own node_modules; nothing was changed: ";

    Assert.areEqual(`${refused}node_modules/@noldova/up.\n`, await BundleTests.failAsync(one.path));
    Assert.areEqual(`${refused}node_modules/@noldova, node_modules/@noldova/up.\n`, await BundleTests.failAsync(all.path));
    Assert.areEqual(before, await BundleTests.readFolderAsync(source.path));
  }

  @TestMethod
  public async refusesAFolderThatHoldsAFileInThePlaceOfTheStacksAsync(): Promise<void> {
    await using own = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    await using empty = await BundleTests.createAppAsync({}, new Map());
    await using codeless = await BundleTests.createAppAsync({}, new Map([["data", new Map([["package.json", "{ \"name\": \"@noldova/data\" }"]])]]));
    for (const app of [own, empty, codeless])
      await writeFile(path.join(app.path, "source-stacks.mjs"), "export const own = 1;\n");
    await using bundled = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    Assert.isTrue((await BundleTests.runAsync(bundled.path)).startsWith("0 "));

    for (const app of [own, empty, codeless, bundled]) {
      const result = await BundleTests.failAsync(app.path);
      Assert.isTrue(result.startsWith("1 The app's folder already holds source-stacks.mjs, "), result);
    }
  }

  @TestMethod
  public async putsEveryPackageBackWhenOneCannotBeReplacedAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["one", BundleTests.MODULE], ["two", BundleTests.MODULE]]));
    const installed = new InstalledBundle(await realpath(app.path));
    const before = await BundleTests.readFolderAsync(app.path);
    const stage = await installed.copyAsync();
    await writeFile(path.join(stage, "source-stacks.mjs"), "export {};\n");
    await writeFile(path.join(stage, "node_modules/@noldova/one/index.js"), "export const bundled = 1;\n");
    await rm(path.join(stage, "node_modules/@noldova/two"), { recursive: true });

    await Assert.throwsAsync(() => installed.replaceAsync(stage, ["@noldova/one", "@noldova/two"]), Error);
    await installed.removeAsync(stage);

    Assert.areEqual(before, await BundleTests.readFolderAsync(app.path));
  }

  @TestMethod
  public async keepsTheOriginalsAndNamesTheirPlaceWhenAPackageCannotBePutBackAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["one", BundleTests.MODULE], ["two", BundleTests.MODULE], ["three", BundleTests.MODULE]]));
    const root = await realpath(app.path);
    const own = (name: string): string => path.join(root, "node_modules", "@noldova", name);
    const installed = new InstalledBundle(root, cp, (from, to) => to === own("three") && !String(from).includes("replaced") || from === own("two") && !String(to).includes("replaced")
      ? Promise.reject(new Error("The folder is in use.")) : rename(from, to));
    const stage = await installed.copyAsync();
    await writeFile(path.join(stage, "source-stacks.mjs"), "export {};\n");
    for (const name of ["one", "two", "three"])
      await writeFile(path.join(stage, "node_modules/@noldova", name, "index.js"), "export const bundled = 1;\n");

    const error = await Assert.throwsAsync(() => installed.replaceAsync(stage, ["@noldova/one", "@noldova/two", "@noldova/three"]), BuildException);
    await installed.removeAsync(stage);

    const kept = `node_modules/${path.basename(stage)}/replaced`;
    Assert.areEqual("The bundled packages couldn't be put in place (Error: The folder is in use.), and these places couldn't be put back as they were: node_modules/@noldova/two. "
      + `The packages that belong there are kept in ${kept}; move them back, or remove node_modules and source-stacks.mjs, then install and build the app again.`, error.message);
    for (const folder of [own("one"), own("three"), path.join(root, kept, "@noldova/two")])
      Assert.areEqual(BundleTests.MODULE.get("index.js"), await readFile(path.join(folder, "index.js"), "utf8"));
    Assert.isFalse((await readdir(root)).includes("source-stacks.mjs"));
  }

  @TestMethod
  public async asksOnlyForTheStacksToBeRemovedWhenEveryPackageIsBackAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["one", BundleTests.MODULE]]));
    const root = await realpath(app.path);
    const stacks = path.join(root, "source-stacks.mjs");
    const installed = new InstalledBundle(root, cp, async (from, to) => {
      if (String(from).includes("replaced") || String(to).includes("replaced"))
        return rename(from, to);
      await rm(stacks);
      await mkdir(stacks);
      throw new Error("The folder is in use.");
    });
    const stage = await installed.copyAsync();
    await writeFile(path.join(stage, "source-stacks.mjs"), "export {};\n");

    const error = await Assert.throwsAsync(() => installed.replaceAsync(stage, ["@noldova/one"]), BuildException);
    await installed.removeAsync(stage);

    Assert.areEqual("The bundled packages couldn't be put in place (Error: The folder is in use.), and these places couldn't be put back as they were: source-stacks.mjs. "
      + "Every package is back; remove source-stacks.mjs.", error.message);
    Assert.areEqual(JSON.stringify(["@noldova"]), JSON.stringify(await readdir(path.join(root, "node_modules"))));
    Assert.areEqual(BundleTests.MODULE.get("index.js"), await readFile(path.join(root, "node_modules/@noldova/one/index.js"), "utf8"));
  }

  @TestMethod
  public async failsWhenAPartOfTheInstallCannotBeReadAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    const modules = path.join(app.path, "node_modules/plain/node_modules");
    await mkdir(path.dirname(modules));
    await symlink(modules, modules, "junction");
    const before = await BundleTests.readFolderAsync(app.path);

    await Assert.throwsAsync(() => BundleTests.runAsync(app.path), Error);

    Assert.areEqual(before, await BundleTests.readFolderAsync(app.path));
  }

  @TestMethod
  public async removesItsCopyWhenThePackagesCannotBeCopiedAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", BundleTests.MODULE]]));
    const before = await BundleTests.readFolderAsync(app.path);

    await Assert.throwsAsync(async () => new InstalledBundle(await realpath(app.path), () => Promise.reject(new Error("The disk is full."))).copyAsync(), Error);

    Assert.areEqual(before, await BundleTests.readFolderAsync(app.path));
  }

  @TestMethod
  public async failsWhenNoPackageIsInstalledAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["data", new Map([["package.json", "{ \"name\": \"@noldova/data\" }"]])]]));

    Assert.areEqual("1 The app's node_modules holds no code of an @noldova/ package, so there is nothing to bundle; install and build the app first.\n", await BundleTests.failAsync(app.path));
    await using empty = await BundleTests.createAppAsync({}, new Map());
    Assert.isTrue((await BundleTests.failAsync(empty.path)).startsWith("1 The app's node_modules holds no code "));
  }

  @TestMethod
  public async refusesAListThatIsNotOneOfNamesAsync(): Promise<void> {
    for (const unbundledPackages of ["@noldova/open", [1], null]) {
      await using app = await BundleTests.createAppAsync({ unbundledPackages }, new Map([["up", BundleTests.MODULE]]));

      Assert.areEqual("1 The root package.json's desktop.unbundledPackages must be a list of the names of the packages that may stay unbundled.\n", await BundleTests.failAsync(app.path));
    }
  }

  @TestMethod
  public async takesNoArgumentsAndLetsAnotherErrorThroughAsync(): Promise<void> {
    await using app = await BundleTests.createAppAsync({}, new Map([["up", new Map([["package.json", "{"], ["index.js", "export const a = 1;\n"]])]]));

    Assert.areEqual("2 Usage: noldova-desktop-build bundle\n", await BundleTests.runAsync(app.path, ["--quick"]));
    const before = await BundleTests.readFolderAsync(app.path);
    await Assert.throwsAsync(() => BundleTests.runAsync(app.path), Error);
    Assert.areEqual(before, await BundleTests.readFolderAsync(app.path));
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

  private static async failAsync(folder: string, platform: string = "linux"): Promise<string> {
    const before = await BundleTests.readFolderAsync(folder);
    const result = await BundleTests.runAsync(folder, [], platform);
    Assert.areEqual(before, await BundleTests.readFolderAsync(folder));
    return result;
  }

  private static async readFolderAsync(folder: string): Promise<string> {
    const entries = (await BundleTests.listEntriesAsync(folder)).map(t => ({ entry: t, place: path.join(t.parentPath, t.name) }));
    return JSON.stringify((await Promise.all(entries.map(async ({ entry, place }) => [path.relative(folder, place),
      entry.isFile() ? await readFile(place, "utf8") : entry.isSymbolicLink() ? await readlink(place) : "folder"].join(": ")))).sort());
  }

  private static async listEntriesAsync(folder: string): Promise<readonly Dirent[]> {
    const entries = await readdir(folder, { withFileTypes: true });
    const inner = await Promise.all(entries.filter(t => t.isDirectory()).map(t => BundleTests.listEntriesAsync(path.join(folder, t.name))));
    return [...entries, ...inner.flat()];
  }

  private static async runAsync(folder: string, commandArguments: readonly string[] = [], platform: string = "linux"): Promise<string> {
    const output = new PassThrough();
    const exitCode = await new Bundle(folder, platform, "x64", output).runAsync(commandArguments);
    output.end();
    return `${exitCode} ${await text(output)}`;
  }
}
