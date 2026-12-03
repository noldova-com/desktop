/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackageBuild } from "../../../src/services/packages/package-build.js";
import { ProductIcons } from "../../../src/services/packages/product-icons.js";
import { ProcessRunner } from "../../../src/services/processes/process-runner.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class ProductIconsTests {
  private static readonly PRODUCT: Readonly<Record<string, unknown>> = {
    name: "Sample App",
    publisher: "Sample",
    slug: "sample-app",
    applicationId: "com.example.sample",
    developmentApplicationId: "com.example.sample.development",
    dataFolder: ".sample/app",
    deviceFolders: { windows: "Sample/App", macos: "Sample/App", linux: "sample/app" },
    dataDirectoryVariable: "SAMPLE_APP_DATA_DIR",
    releaseRepository: "example/sample-app"
  };
  private static readonly BRAND: Readonly<Record<string, string>> = {
    "node_modules/@noldova/brand/package.json": JSON.stringify({ name: "@noldova/brand", exports: { "./icons/*": "./icons/*" } }),
    "node_modules/@noldova/brand/icons/commitline.ico": "brand ico",
    "node_modules/@noldova/brand/icons/commitline-512.png": "brand 512",
    "node_modules/@noldova/brand/icons/commitline-128.png": "brand 128",
    "node_modules/@noldova/brand/icons/commitline-dock-512.png": "brand dock",
    "node_modules/@noldova/brand/icons/teamrun.ico": "another app",
    ...ProductIconsTests.trayFiles("commitline")
  };
  private static readonly TRAY: readonly string[] = ["idle", "unread", "running", "both"]
    .flatMap(t => [".ico", ".png", "@2x.png", "Template.png", "Template@2x.png"].map(u => `tray-${t}${u}`));

  @TestMethod
  public async writesThePackagesIconsForTheAppUnderTheBuildsNamesWithTheAppsOwnFilesWinning(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({
      ...ProductIconsTests.BRAND,
      ...ProductIconsTests.manifest({ package: "@noldova/brand", app: "commitline", folder: "assets/icons" }),
      "assets/icons/icon-light-512.png": "own light",
      "assets/icons/icon-dark-128.png": "own 128",
      "assets/icons/tray/tray-idle.png": "own tray"
    });

    await new ProductIcons(tree.path).writeAsync();

    Assert.areEqual(JSON.stringify(["icon-dark-128.png", "icon-dark-512.png", "icon-dark.ico", "icon-dock-512.png", "icon-light-512.png", "tray"]),
      JSON.stringify((await readdir(ProductIconsTests.folder(tree))).sort()));
    Assert.areEqual("brand ico|brand 512|own 128|brand dock|own light|own tray|brand tray-bothTemplate@2x.png", (await Promise.all(["icon-dark.ico", "icon-dark-512.png",
      "icon-dark-128.png", "icon-dock-512.png", "icon-light-512.png", "tray/tray-idle.png", "tray/tray-bothTemplate@2x.png"].map(t => readFile(path.join(ProductIconsTests.folder(tree), ...t.split("/")), "utf8")))).join("|"));
  }

  @TestMethod
  public async writesOnlyThePackagesIconsWithoutAnOwnFolderAndRemovesWhatAnEarlierWriteLeft(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({
      ...ProductIconsTests.BRAND,
      ...ProductIconsTests.manifest({ package: "@noldova/brand", app: "commitline" }),
      "_build/icons/icon-light-512.png": "left by an earlier write"
    });

    await new ProductIcons(tree.path).writeAsync();

    Assert.areEqual(JSON.stringify(["icon-dark-128.png", "icon-dark-512.png", "icon-dark.ico", "icon-dock-512.png", "tray"]), JSON.stringify((await readdir(ProductIconsTests.folder(tree))).sort()));
    Assert.areEqual(JSON.stringify([...ProductIconsTests.TRAY].sort()), JSON.stringify((await readdir(path.join(ProductIconsTests.folder(tree), "tray"))).sort()));
    Assert.areEqual("brand tray-unread@2x.png", await readFile(path.join(ProductIconsTests.folder(tree), "tray", "tray-unread@2x.png"), "utf8"));
  }

  @TestMethod
  public async leavesFilesWhoseBytesMatchRewritesChangedOnesAndRemovesOnlyStaleOnes(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ ...ProductIconsTests.BRAND, ...ProductIconsTests.manifest({ package: "@noldova/brand", app: "commitline" }) });
    await new ProductIcons(tree.path).writeAsync();
    const earlier = new Date(Date.UTC(2000, 0, 1));
    const kept = ["icon-dark.ico", "tray/tray-idle.png", "icon-dark-512.png"].map(t => path.join(ProductIconsTests.folder(tree), ...t.split("/")));
    for (const file of kept)
      await utimes(file, earlier, earlier);
    await writeFile(path.join(tree.path, "node_modules", "@noldova", "brand", "icons", "commitline-512.png"), "brand 512, changed");
    await writeFile(path.join(ProductIconsTests.folder(tree), "tray", "tray-stale.png"), "stale");

    await new ProductIcons(tree.path).writeAsync();

    const times = await Promise.all(kept.map(async t => (await stat(t)).mtime.getTime() === earlier.getTime()));
    Assert.areEqual(JSON.stringify([true, true, false]), JSON.stringify(times));
    Assert.areEqual("brand 512, changed", await readFile(path.join(ProductIconsTests.folder(tree), "icon-dark-512.png"), "utf8"));
    Assert.isFalse(existsSync(path.join(ProductIconsTests.folder(tree), "tray", "tray-stale.png")));
    Assert.areEqual(JSON.stringify([...ProductIconsTests.TRAY].sort()), JSON.stringify((await readdir(path.join(ProductIconsTests.folder(tree), "tray"))).sort()));
  }

  @TestMethod
  public async writesTheIconsWhenTheBuildAsksForThem(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ ...ProductIconsTests.BRAND, ...ProductIconsTests.manifest({ package: "@noldova/brand", app: "commitline" }) });

    await new PackageBuild(tree.path, new ProcessRunner(), {}).writeIconsAsync();

    Assert.areEqual("brand dock", await readFile(path.join(ProductIconsTests.folder(tree), "icon-dock-512.png"), "utf8"));
  }

  @TestMethod
  public async leavesAnAppThatNamesAFolderAlone(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ ...ProductIconsTests.manifest("assets/icons"), "assets/icons/icon-dark-512.png": "own" });

    await new ProductIcons(tree.path).writeAsync();

    Assert.isFalse(existsSync(path.join(tree.path, "_build")));
  }

  @TestMethod
  public async failsNamingThePackageTheAppAndTheFileWhenOneIsMissingAndWritesNothing(): Promise<void> {
    const trees = new Map<string, Readonly<Record<string, string>>>()
      .set("icons/commitline-dock-512.png for the app commitline", ProductIconsTests.without("icons/commitline-dock-512.png"))
      .set("icons/tray/commitline/tray-runningTemplate.png for the app commitline", ProductIconsTests.without("icons/tray/commitline/tray-runningTemplate.png"))
      .set("icons/commitline.ico for the app commitline", {});

    for (const [missing, files] of trees) {
      await using tree = await SourceTreeFixture.createAsync({ ...files, ...ProductIconsTests.manifest({ package: "@noldova/brand", app: "commitline" }) });

      const refusal = await Assert.throwsAsync(() => new ProductIcons(tree.path).writeAsync(), BuildException);

      Assert.areEqual(`The package @noldova/brand, which desktop.product.icons names, has no ${missing}: install the package, or name an app it has icons for.`, refusal.message);
      Assert.isFalse(existsSync(path.join(tree.path, "_build")), missing);
    }
  }

  @TestMethod
  public async failsNamingTheAppsOwnFolderWhenItDoesNotExist(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ ...ProductIconsTests.BRAND, ...ProductIconsTests.manifest({ package: "@noldova/brand", app: "commitline", folder: "assets/icons" }) });

    const refusal = await Assert.throwsAsync(() => new ProductIcons(tree.path).writeAsync(), BuildException);

    Assert.areEqual("The folder assets/icons, which desktop.product.icons.folder names, does not exist.", refusal.message);
  }

  private static trayFiles(app: string): Readonly<Record<string, string>> {
    return Object.fromEntries(["idle", "unread", "running", "both"].flatMap(t => [".ico", ".png", "@2x.png", "Template.png", "Template@2x.png"]
      .map(u => [`node_modules/@noldova/brand/icons/tray/${app}/tray-${t}${u}`, `brand tray-${t}${u}`])));
  }

  private static without(file: string): Readonly<Record<string, string>> {
    return Object.fromEntries(Object.entries(ProductIconsTests.BRAND).filter(t => t[0] !== `node_modules/@noldova/brand/${file}`));
  }

  private static manifest(icons: unknown): Readonly<Record<string, string>> {
    return { "package.json": JSON.stringify({ name: "sample-app", desktop: { product: { ...ProductIconsTests.PRODUCT, icons } } }) };
  }

  private static folder(tree: SourceTreeFixture): string {
    return path.join(tree.path, "_build", "icons");
  }
}
