/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../../src/resources.js";
import { ProductFile } from "../../../src/services/angular/product-file.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class ProductFileTests {
  private static readonly PRODUCT: Readonly<Record<string, unknown>> = {
    name: "Sample App",
    publisher: "Sample",
    slug: "sample-app",
    applicationId: "com.example.sample",
    developmentApplicationId: "com.example.sample.development",
    dataFolder: ".sample/app",
    deviceFolders: { windows: "Sample/App", macos: "Sample/App", linux: "sample/app" },
    dataDirectoryVariable: "SAMPLE_APP_DATA_DIR",
    icons: "assets/icons",
    releaseRepository: "example/sample-app"
  };

  @TestMethod
  public async writesTheNameAndAboutWithoutALogoForAnAppWithoutIcons(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: ProductFileTests.PRODUCT } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);
    const text = await readFile(file.file, "utf8");

    Assert.areEqual(path.join(tree.path, ...Resources.productFileSegments), file.file);
    Assert.isTrue(text.startsWith(Resources.licenseHeaderBlock), text);
    Assert.isTrue(text.includes("export const productName: string = \"Sample App\";"), text);
    Assert.isTrue(text.includes("\"logo\":null"), text);
  }

  @TestMethod
  public async writesTheLogoOfAnAppWithIcons(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ "assets/icons/icon-dark-512.png": "dark" });
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: ProductFileTests.PRODUCT } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);

    Assert.isTrue((await readFile(file.file, "utf8")).includes("\"logo\":{\"light\":\"about/icon-dark-512.png\",\"dark\":\"about/icon-dark-512.png\"}"));
  }

  @TestMethod
  public async writesAnEmptyTitleBarForAnAppThatGivesItNothing(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: ProductFileTests.PRODUCT } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);
    const text = await readFile(file.file, "utf8");

    Assert.isTrue(text.includes("import type { IProductAbout, IProductLayout, IProductTitleBar } from \"@noldova/desktop.window/build\";"), text);
    Assert.isTrue(text.includes("export const productTitleBar: IProductTitleBar = {\"name\":null,\"icon\":null,\"documentTabs\":false,\"tabStyle\":\"panel\",\"panelActions\":true,\"leftDock\":true,\"navigation\":true};"), text);
    Assert.isTrue(text.includes("export const productLayout: IProductLayout = {\"views\":{},\"collapsedDocks\":[]};"), text);
  }

  @TestMethod
  public async writesThatTheDocumentTabsStandInTheTitleBarWhenTheAppAsks(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: { ...ProductFileTests.PRODUCT, titleBarDocumentTabs: true } } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);

    Assert.isTrue((await readFile(file.file, "utf8")).includes("export const productTitleBar: IProductTitleBar = {\"name\":null,\"icon\":null,\"documentTabs\":true,\"tabStyle\":\"panel\",\"panelActions\":true,\"leftDock\":true,\"navigation\":true};"));
  }

  @TestMethod
  public async writesTheDocumentTabsInTheTitleBarForATestVariantThatAsksForThemWhenTheAppDoesNot(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: ProductFileTests.PRODUCT } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(true);

    Assert.isTrue((await readFile(file.file, "utf8")).includes("export const productTitleBar: IProductTitleBar = {\"name\":null,\"icon\":null,\"documentTabs\":true,\"tabStyle\":\"panel\",\"panelActions\":true,\"leftDock\":true,\"navigation\":true};"));
  }

  @TestMethod
  public async writesTheAppsBrowserTabStyleAndThatItLeavesOutThePanelActions(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: { ...ProductFileTests.PRODUCT, titleBarDocumentTabs: true,
      titleBarTabStyle: "browser", titleBarPanelActions: false } } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);

    Assert.isTrue((await readFile(file.file, "utf8")).includes(
      "export const productTitleBar: IProductTitleBar = {\"name\":null,\"icon\":null,\"documentTabs\":true,\"tabStyle\":\"browser\",\"panelActions\":false,\"leftDock\":true,\"navigation\":true};"));
  }

  @TestMethod
  public async writesTheBrowserTabsWithoutPanelActionsTheRowsOwnButtonsAndTheStatusBarForATestVariantThatAsksForThemWhenTheAppDoesNot(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: ProductFileTests.PRODUCT } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(true, true);

    Assert.isTrue((await readFile(file.file, "utf8")).includes(
      "export const productTitleBar: IProductTitleBar = {\"name\":null,\"icon\":null,\"documentTabs\":true,\"tabStyle\":\"browser\",\"panelActions\":false,\"leftDock\":false,\"navigation\":false};"));
    Assert.isTrue((await readFile(file.file, "utf8")).includes("export const productStatusBar: boolean = false;"));
  }

  @TestMethod
  public async writesTheTitleBarsNameAndTheAddressItsIconFileIsCopiedTo(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ "assets/Title Bar.svg": "<svg/>" });
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: { ...ProductFileTests.PRODUCT, titleBarName: "Sample \"Notes\"",
      titleBarIcon: "assets/Title Bar.svg" } } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);

    Assert.isTrue((await readFile(file.file, "utf8")).includes("export const productTitleBar: IProductTitleBar = {\"name\":\"Sample \\\"Notes\\\"\",\"icon\":\"title-bar/Title%20Bar.svg\",\"documentTabs\":false,\"tabStyle\":\"panel\",\"panelActions\":true,\"leftDock\":true,\"navigation\":true};"));
  }

  @TestMethod
  public writesTheAppsLayoutWithEachSideAsTheWindowSpellsIt(): Promise<void> {
    return ProductFileTests.writesAsync({ layout: { views: { "git.view": { side: "left", group: 0 } }, collapsedDocks: ["bottom"] } },
      "export const productLayout: IProductLayout = {\"views\":{\"git.view\":{\"side\":\"Left\",\"group\":0,\"order\":null}},\"collapsedDocks\":[\"Bottom\"]};");
  }

  @TestMethod
  public writesTheMenuGroupsTheAppHides(): Promise<void> {
    return ProductFileTests.writesAsync({ hiddenMenuGroups: ["desktop.docks", "desktop.commandLine"] },
      "export const productHiddenMenuGroups: readonly string[] = [\"desktop.docks\",\"desktop.commandLine\"];");
  }

  @TestMethod
  public writesThatTheAppHidesTheLayoutButtonOnMacos(): Promise<void> {
    return ProductFileTests.writesAsync({ hideMacLayoutButton: true }, "export const productHideMacLayoutButton: boolean = true;");
  }

  @TestMethod
  public async writesTheTitleBarButtonsAndTheStatusBarTheAppLeavesOut(): Promise<void> {
    await ProductFileTests.writesAsync({ titleBarLeftDock: false }, "\"leftDock\":false,\"navigation\":true};");
    await ProductFileTests.writesAsync({ titleBarNavigation: false }, "\"leftDock\":true,\"navigation\":false};");
    await ProductFileTests.writesAsync({ statusBar: false }, "export const productStatusBar: boolean = false;");
  }

  @TestMethod
  public writesThatTheAppIsABrowserItselfWhenItNamesABrowserModule(): Promise<void> {
    return ProductFileTests.writesAsync({ browserModule: "browser" }, "export const productIsBrowserApp: boolean = true;");
  }

  private static async writesAsync(fields: Readonly<Record<string, unknown>>, line: string): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    await writeFile(path.join(tree.path, "package.json"), JSON.stringify({ desktop: { product: { ...ProductFileTests.PRODUCT, ...fields } } }));
    const file = new ProductFile(tree.path);

    await file.writeAsync(false);
    const text = await readFile(file.file, "utf8");

    Assert.isTrue(text.includes(line), text);
  }
}
