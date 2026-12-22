/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { Resources } from "../../../src/resources.js";
import { LockedInstallCheck } from "../../../src/services/packages/locked-install-check.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class LockedInstallCheckTests {
  private static readonly LOCKFILE: string = "package-lock.json";
  private static readonly INSTALLED: string = "node_modules/.package-lock.json";
  private static readonly LOCKED: Readonly<Record<string, unknown>> = {
    "": { name: "app", version: "1.0.0" },
    "node_modules/@angular/common": { version: "22.2.6" },
    "node_modules/@angular/forms": { version: "22.2.6", peer: true },
    "node_modules/@noldova/window": { resolved: "src/window", link: true },
    "node_modules/@noldova/odd": { link: true },
    "node_modules/@tybys/wasm-util": { version: "0.10.4", dev: true, optional: true },
    "src/window": { version: "0.0.6" },
    "src/window/node_modules/tslib": { version: "2.8.1" }
  };
  private static readonly HELD: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
    "node_modules/a": { version: "1.0.0", resolved: "https://registry.npmjs.org/a/-/a-1.0.0.tgz", integrity: "sha512-a" },
    "node_modules/b": { version: "2.0.0", resolved: "file:_packages/b-2.0.0.tgz", integrity: "sha512-b" },
    "node_modules/c": { resolved: "src/c", link: true },
    "src/c": { version: "0.0.1" }
  };
  private static readonly OTHER_PLATFORM: string = process.platform === "win32" ? "darwin" : "win32";

  @TestMethod
  public async acceptsAnInstallThatHoldsTheLockfilesVersionsBesideTheBuiltArchives(): Promise<void> {
    await using tree = await LockedInstallCheckTests.createAsync({
      "node_modules/@angular/common": { version: "22.2.6", resolved: "https://registry.npmjs.org/@angular/common/-/common-22.2.6.tgz" },
      "node_modules/@angular/forms": { version: "22.2.6", peer: true },
      "node_modules/@noldova/window": { version: "0.0.6", resolved: "file:_packages/noldova-window-0.0.6.tgz" },
      "node_modules/@noldova/window/node_modules/tslib": { version: "2.8.1" },
      "node_modules/@noldova/linked": { resolved: "src/linked", link: true },
      "node_modules/@noldova/odd": { link: true },
      "node_modules/unread": 5,
      "node_modules/@tybys/wasm-util": { version: "0.10.4", dev: true, optional: true },
      "src/window": { version: "0.0.6" }
    });

    await LockedInstallCheck.checkAsync(tree.path);
  }

  @TestMethod
  public async refusesAVersionTheLockfileDoesNotHold(): Promise<void> {
    await using tree = await LockedInstallCheckTests.createAsync({
      "node_modules/@angular/common": { version: "22.2.6" },
      "node_modules/@angular/forms": { version: "22.3.0", peer: true }
    });

    const error = await Assert.throwsAsync(() => LockedInstallCheck.checkAsync(tree.path), BuildException);

    Assert.areEqual(Resources.formatUnlockedInstall("node_modules/@angular/forms", "22.3.0", "22.2.6"), error.message);
    Assert.isTrue(error.message.startsWith("Installing the built packages put node_modules/@angular/forms at 22.3.0, where package-lock.json holds 22.2.6;"), error.message);
  }

  @TestMethod
  public async refusesAnOptionalPackageAtAVersionTheLockfileDoesNotHold(): Promise<void> {
    await using tree = await LockedInstallCheckTests.createAsync({ "node_modules/@tybys/wasm-util": { version: "0.10.5", dev: true, optional: true } });

    const error = await Assert.throwsAsync(() => LockedInstallCheck.checkAsync(tree.path), BuildException);

    Assert.areEqual(Resources.formatUnlockedInstall("node_modules/@tybys/wasm-util", "0.10.5", "0.10.4"), error.message);
  }

  @TestMethod
  public async refusesAPackageTheLockfileDoesNotList(): Promise<void> {
    await using added = await LockedInstallCheckTests.createAsync({ "node_modules/@angular/animations": { version: "22.3.0" } });
    await using nested = await LockedInstallCheckTests.createAsync({ "node_modules/@noldova/window/node_modules/rxjs": { version: "7.8.2" } });
    await using bare = await LockedInstallCheckTests.createAsync({ "node_modules/@angular/common": {} });

    const addedError = await Assert.throwsAsync(() => LockedInstallCheck.checkAsync(added.path), BuildException);
    const nestedError = await Assert.throwsAsync(() => LockedInstallCheck.checkAsync(nested.path), BuildException);
    const bareError = await Assert.throwsAsync(() => LockedInstallCheck.checkAsync(bare.path), BuildException);

    Assert.areEqual(Resources.formatUnlockedInstall("node_modules/@angular/animations", "22.3.0", null), addedError.message);
    Assert.isTrue(addedError.message.includes("at 22.3.0, which package-lock.json doesn't hold;"), addedError.message);
    Assert.areEqual(Resources.formatUnlockedInstall("node_modules/@noldova/window/node_modules/rxjs", "7.8.2", null), nestedError.message);
    Assert.areEqual(Resources.formatUnlockedInstall("node_modules/@angular/common", "", "22.2.6"), bareError.message);
  }

  @TestMethod
  public async namesEachLockedPeerAndInstalledOptionalPackageAtTheVersionTheLockfileHoldsAtTheTop(): Promise<void> {
    const locked = LockedInstallCheckTests.write({
      "node_modules/@angular/cdk": { version: "22.2.7", peerDependencies: { "@angular/forms": "^22.0.0", "@angular/common": "^22.0.0", "@angular/animations": "^22.0.0" } },
      "node_modules/@angular/common": { version: "22.2.6" },
      "node_modules/@angular/forms": { version: "22.2.6", peerDependencies: { "@angular/common": "22.2.6", "@noldova/window": "*", "@noldova/odd": "*" } },
      "node_modules/@noldova/window": { resolved: "src/window", link: true },
      "node_modules/@noldova/odd": { version: 1 },
      "node_modules/@tybys/wasm-util": { version: "0.10.4", dev: true, optional: true },
      "node_modules/@esbuild/win32-x64": { version: "0.27.0", dev: true, optional: true },
      "node_modules/@napi-rs/wasm-runtime": { version: "1.2.7", dev: true, optional: true, peerDependencies: { "@emnapi/core": "^1.7.1" } },
      "node_modules/@napi-rs/wasm-runtime/node_modules/tslib": { version: "2.8.1", dev: true, optional: true },
      "node_modules/tslib": { version: "2.8.1" },
      "src/window": { version: "0.0.6", peerDependencies: { "@angular/cdk": "22.2.7" } },
      "node_modules/plain": 5
    });
    await using tree = await SourceTreeFixture.createAsync({
      [LockedInstallCheckTests.LOCKFILE]: locked,
      [LockedInstallCheckTests.INSTALLED]: LockedInstallCheckTests.write({
        "node_modules/@tybys/wasm-util": { version: "0.10.5", dev: true, optional: true },
        "node_modules/@napi-rs/wasm-runtime": { version: "1.2.7", dev: true, optional: true },
        "node_modules/@napi-rs/wasm-runtime/node_modules/tslib": { version: "2.8.1", dev: true, optional: true },
        "node_modules/tslib": { version: "2.8.1" },
        "src/window": { version: "0.0.6" }
      })
    });
    await using fresh = await SourceTreeFixture.createAsync({ [LockedInstallCheckTests.LOCKFILE]: locked });
    await using none = await SourceTreeFixture.createAsync();

    Assert.areEqual(JSON.stringify(["@angular/cdk@22.2.7", "@angular/common@22.2.6", "@angular/forms@22.2.6", "@tybys/wasm-util@0.10.4"]),
      JSON.stringify(await LockedInstallCheck.listLockedSpecsAsync(tree.path)));
    Assert.areEqual(JSON.stringify(["@angular/cdk@22.2.7", "@angular/common@22.2.6", "@angular/forms@22.2.6"]), JSON.stringify(await LockedInstallCheck.listLockedSpecsAsync(fresh.path)));
    Assert.areEqual(0, (await LockedInstallCheck.listLockedSpecsAsync(none.path)).length);
  }

  @TestMethod
  public async namesEachPeerOfTheBuiltPackagesAtTheVersionTheLockfileHoldsAtTheTop(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({
      [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write({
        "node_modules/@noldova/ui.components.angular": { version: "0.0.12" },
        "node_modules/@noldova/context.core": { version: "0.0.9" },
        "node_modules/@noldova/desktop.protocol": { resolved: "src/protocol", link: true },
        "node_modules/@noldova/desktop.window/node_modules/rxjs": { version: "7.8.2" }
      })
    });

    const specs = await LockedInstallCheck.listLockedSpecsAsync(tree.path, ["@noldova/ui.components.angular", "@noldova/context.core", "@noldova/desktop.protocol", "rxjs", "@noldova/unlocked"]);

    Assert.areEqual(JSON.stringify(["@noldova/context.core@0.0.9", "@noldova/ui.components.angular@0.0.12"]), JSON.stringify(specs));
  }

  @TestMethod
  public async checksNothingWithoutPackageLockJson(): Promise<void> {
    await using empty = await SourceTreeFixture.createAsync();
    await using installedOnly = await SourceTreeFixture.createAsync({ [LockedInstallCheckTests.INSTALLED]: LockedInstallCheckTests.write({ "node_modules/a": { version: "1.0.0" } }) });

    await LockedInstallCheck.checkAsync(empty.path);
    await LockedInstallCheck.checkAsync(installedOnly.path);
  }

  @TestMethod
  public async refusesAnInstallThatLeftNoInstalledLockfileBesidePackageLockJson(): Promise<void> {
    await using lockedOnly = await SourceTreeFixture.createAsync({ [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write(LockedInstallCheckTests.LOCKED) });

    const error = await Assert.throwsAsync(() => LockedInstallCheck.checkAsync(lockedOnly.path), BuildException);

    Assert.areEqual(Resources.formatInstalledLockfileMissing("node_modules/.package-lock.json"), error.message);
    Assert.isTrue(error.message.startsWith("Installing the built packages left no node_modules/.package-lock.json beside package-lock.json,"), error.message);
  }

  @TestMethod
  public async takesAnInstallThatHoldsEachLockedPackageAsItLocksItAsInstalled(): Promise<void> {
    await using tree = await LockedInstallCheckTests.createInstallAsync(LockedInstallCheckTests.HELD, Object.keys(LockedInstallCheckTests.HELD));

    Assert.isTrue(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  public async takesAnOptionalPackageForAnotherPlatformThatTheInstallLeftOutAsInstalled(): Promise<void> {
    const locked = {
      ...LockedInstallCheckTests.HELD,
      "node_modules/other-os": { version: "1.0.0", optional: true, os: [LockedInstallCheckTests.OTHER_PLATFORM] },
      "node_modules/other-cpu": { version: "1.0.0", devOptional: true, cpu: [`!${process.arch}`] }
    };
    await using tree = await LockedInstallCheckTests.createInstallAsync(LockedInstallCheckTests.HELD, Object.keys(LockedInstallCheckTests.HELD), locked);

    Assert.isTrue(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  @TestData("version", "1.0.1")
  @TestData("resolved", "https://registry.npmjs.org/a/-/a-1.0.1.tgz")
  @TestData("integrity", "sha512-other")
  @TestData("link", "true")
  public async refusesAnInstalledPackageWhoseEntryDiffersFromTheLockfiles(field: string, value: string): Promise<void> {
    const installed = { ...LockedInstallCheckTests.HELD, "node_modules/a": { ...LockedInstallCheckTests.HELD["node_modules/a"], [field]: value } };
    await using tree = await LockedInstallCheckTests.createInstallAsync(installed, Object.keys(LockedInstallCheckTests.HELD), LockedInstallCheckTests.HELD);

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  @TestData("{\"version\":\"1.0.0\"}")
  @TestData("{\"version\":\"1.0.0\",\"optional\":true}")
  @TestData("{\"version\":\"1.0.0\",\"devOptional\":true,\"os\":[\"PLATFORM\"]}")
  @TestData("{\"version\":\"1.0.0\",\"os\":[\"OTHER\"]}")
  public async refusesAnInstallThatLeftOutALockedPackageAnInstalledOneNeeds(entry: string): Promise<void> {
    const left = JsonReader.parse(entry.replace("PLATFORM", process.platform).replace("OTHER", LockedInstallCheckTests.OTHER_PLATFORM)).toJson();
    const locked = { ...LockedInstallCheckTests.HELD, "src/c": { version: "0.0.1", optionalDependencies: { left: "1.0.0" } }, "node_modules/left": left };
    await using tree = await LockedInstallCheckTests.createInstallAsync(LockedInstallCheckTests.HELD, Object.keys(LockedInstallCheckTests.HELD), locked);

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  @TestData("a helper only a left-out package needs", true)
  @TestData("a chain of two helpers", true)
  @TestData("a helper of its own copy", true)
  @TestData("a package the app itself needs", false)
  @TestData("a package an installed one needs", false)
  @TestData("a package an installed one needs as a peer", false)
  @TestData("a helper an installed package needs too", false)
  @TestData("a required helper", false)
  public async takesALeftOutPackageAsInstalledOnlyWhenEveryPackageThatNeedsItIsLeftOutToo(left: string, isInstalled: boolean): Promise<void> {
    const other = { version: "1.0.0", optional: true, cpu: ["other"] };
    const helper = { version: "1.0.0", optional: true };
    const packages: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
      "a helper only a left-out package needs": { "node_modules/native": { ...other, dependencies: { helper: "1.0.0" } }, "node_modules/helper": helper },
      "a chain of two helpers": {
        "node_modules/native": { ...other, dependencies: { helper: "1.0.0" } },
        "node_modules/helper": { ...helper, dependencies: { second: "1.0.0" } },
        "node_modules/second": helper
      },
      "a helper of its own copy": { "node_modules/native": { ...other, dependencies: { b: "1.0.0" } }, "node_modules/native/node_modules/b": helper },
      "a package the app itself needs": { "": { name: "app", version: "1.0.0", optionalDependencies: { direct: "1.0.0" } }, "node_modules/direct": helper },
      "a package an installed one needs": { "node_modules/native": helper },
      "a package an installed one needs as a peer": { "node_modules/native": other, "node_modules/peer": helper },
      "a helper an installed package needs too": { "node_modules/native": { ...other, dependencies: { shared: "1.0.0" } }, "node_modules/shared": helper },
      "a required helper": { "node_modules/native": { ...other, dependencies: { helper: "1.0.0" } }, "node_modules/helper": { version: "1.0.0" } }
    };
    const locked = {
      ...LockedInstallCheckTests.HELD,
      "node_modules/a": { ...LockedInstallCheckTests.HELD["node_modules/a"], optionalDependencies: { native: "1.0.0", shared: "1.0.0" }, peerDependencies: { peer: "1.0.0" } },
      "src/c": { version: "0.0.1", dependencies: { a: "1.0.0" } },
      ...packages[left]
    };
    await using tree = await LockedInstallCheckTests.createInstallAsync(LockedInstallCheckTests.HELD, Object.keys(LockedInstallCheckTests.HELD), locked);

    Assert.areEqual(isInstalled, await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  @TestData("", "helper", "node_modules/helper")
  @TestData("any", "helper", "node_modules/helper")
  @TestData("", "b", "node_modules/native/node_modules/b")
  public async refusesAnInstallThatLeftOutAHelperOfAnInstalledOptionalPackage(system: string, name: string, location: string): Promise<void> {
    const native = { version: "1.0.0", optional: true, ...system === "" ? {} : { os: [system], cpu: [system] }, dependencies: { [name]: "1.0.0" } };
    const installed = { ...LockedInstallCheckTests.HELD, "src/c": { version: "0.0.1", optionalDependencies: { native: "1.0.0" } }, "node_modules/native": native };
    const locked = { ...installed, [location]: { version: "1.0.0", optional: true } };
    await using tree = await LockedInstallCheckTests.createInstallAsync(installed, Object.keys(installed), locked);

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  public async refusesAnInstalledPackageWithoutItsManifest(): Promise<void> {
    await using tree = await LockedInstallCheckTests.createInstallAsync(LockedInstallCheckTests.HELD, Object.keys(LockedInstallCheckTests.HELD).slice(1));
    await mkdir(path.join(tree.path, "node_modules", "a"));

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  public async refusesAnInstalledPackageTheLockfileDoesNotList(): Promise<void> {
    const installed = { ...LockedInstallCheckTests.HELD, "node_modules/extra": { version: "1.0.0" } };
    await using tree = await LockedInstallCheckTests.createInstallAsync(installed, Object.keys(installed), LockedInstallCheckTests.HELD);

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  public async refusesAnInstallWhoseInstalledLockfileListsAFolderThatIsGone(): Promise<void> {
    await using tree = await LockedInstallCheckTests.createInstallAsync(LockedInstallCheckTests.HELD, ["node_modules/a"]);

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  public async takesNothingAsInstalledWithoutBothLockfiles(): Promise<void> {
    await using empty = await SourceTreeFixture.createAsync();
    await using installedOnly = await SourceTreeFixture.createAsync({ [LockedInstallCheckTests.INSTALLED]: LockedInstallCheckTests.write({}) });
    await using lockedOnly = await SourceTreeFixture.createAsync({ [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write({}) });

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(empty.path));
    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(installedOnly.path));
    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(lockedOnly.path));
  }

  @TestMethod
  @TestData("{")
  @TestData("{\"name\":\"app\",\"lockfileVersion\":3}")
  public async takesNothingAsInstalledForAHiddenLockfileItCantRead(installed: string): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({
      [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write(LockedInstallCheckTests.HELD),
      [LockedInstallCheckTests.INSTALLED]: installed
    });

    Assert.isFalse(await LockedInstallCheck.isInstalledAsync(tree.path));
  }

  @TestMethod
  public async passesOnAFailureToReadAHiddenLockfile(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({
      [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write(LockedInstallCheckTests.HELD),
      [`${LockedInstallCheckTests.INSTALLED}/file`]: String.empty
    });

    const error = await Assert.throwsAsync(() => LockedInstallCheck.isInstalledAsync(tree.path), Error);

    Assert.isTrue(error.message.startsWith("EISDIR"), error.message);
  }

  private static async createInstallAsync(installed: Readonly<Record<string, unknown>>, folders: readonly string[],
    locked: Readonly<Record<string, unknown>> = installed): Promise<SourceTreeFixture> {
    return await SourceTreeFixture.createAsync({
      [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write({ "": { name: "app", version: "1.0.0" }, ...locked }),
      [LockedInstallCheckTests.INSTALLED]: LockedInstallCheckTests.write(installed),
      ...Object.fromEntries(folders.map(t => [`${t}/package.json`, "{}"]))
    });
  }

  private static async createAsync(installed: Readonly<Record<string, unknown>>): Promise<SourceTreeFixture> {
    return await SourceTreeFixture.createAsync({
      [LockedInstallCheckTests.LOCKFILE]: LockedInstallCheckTests.write(LockedInstallCheckTests.LOCKED),
      [LockedInstallCheckTests.INSTALLED]: LockedInstallCheckTests.write(installed)
    });
  }

  private static write(packages: Readonly<Record<string, unknown>>): string {
    return JSON.stringify({ name: "app", version: "1.0.0", lockfileVersion: 3, packages });
  }
}
