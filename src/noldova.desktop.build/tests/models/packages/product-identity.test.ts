/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProductIdentity } from "../../../src/models/packages/product-identity.js";
import { Resources } from "../../../src/resources.js";

@TestClass
export class ProductIdentityTests {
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
  public refusesAnInvalidUpdateExplanation(): void {
    for (const updateExplanation of ["", "   ", "a\nb", "a\rb", "a\u2028b", "a\u2029b", "a".repeat(161), true, 42, null, []]) {
      const error = Assert.throws(() => ProductIdentityTests.read({ updateExplanation }), BuildException);
      Assert.isTrue(error.message.includes("desktop.product.updateExplanation"));
    }
  }

  @TestMethod
  public readsTheAppsOwnFeedAndOtherwiseItsReleaseRepositorysLatestRelease(): void {
    const named = ProductIdentityTests.read({ updateFeed: "https://updates.example.test/" });
    const nested = ProductIdentityTests.read({ updateFeed: "https://updates.example.test/sample-app/" });
    const none = ProductIdentityTests.read({});

    Assert.areEqual(["https://updates.example.test/", "https://updates.example.test/"].join(" "), [named.namedUpdateFeed, named.updateFeed].join(" "));
    Assert.areEqual("https://updates.example.test/sample-app/", nested.updateFeed);
    Assert.isNull(none.namedUpdateFeed);
    Assert.areEqual("https://github.com/example/sample-app/releases/latest/download/", none.updateFeed);
  }

  @TestMethod
  public refusesAFeedThatIsNotAnHttpsFolderOrCarriesUserInfoAQueryOrAFragment(): void {
    const refused = [
      "http://updates.example.test/",
      "http://127.0.0.1:47325/",
      "https://updates.example.test",
      "https://updates.example.test/latest-linux-x64.yml",
      "https://user:secret@updates.example.test/",
      "https://user@updates.example.test/",
      "https://updates.example.test/?id=1/",
      "https://updates.example.test/?/",
      "https://updates.example.test/#a/",
      "https://updates.example.test/a b/",
      "updates.example.test/",
      String.empty,
      42
    ];

    for (const updateFeed of refused) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ updateFeed }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.updateFeed must be an https folder URL ending in /, with no user info, query or fragment.", refusal.message,
        JSON.stringify(updateFeed));
    }
  }

  @TestMethod
  public readsTheInstallFolderTheAppNamesAndNoneWhenItNamesNone(): void {
    Assert.areEqual("Noldova", ProductIdentityTests.read({ installFolder: "Noldova" }).installFolder);
    Assert.areEqual("Noldova Apps|Noldova.Apps|N", ["Noldova Apps", "Noldova.Apps", "N"].map(t => ProductIdentityTests.read({ installFolder: t }).installFolder).join("|"));
    Assert.isNull(ProductIdentityTests.read({}).installFolder);
  }

  @TestMethod
  public refusesANameTheScriptsOrTheUploadWouldReadOrThePackagesWouldNameOtherwise(): void {
    for (const value of ["Te\"st", "Te\\st", "Te\nst", "Te\rst", "Te\tst", "Te\u0000st", "Te\u007fst", "Te\u0085st", "100% Done", "Done!", "Te$t", "Te`st`", "A#B", "Notes/Pro", "Notes?",
      "<Notes>", "Notes: Pro", "Notes*", "Notes|Pro", "[Notes]", "{Notes}", "Notes@{HOME}", "Notes.", "Notes ", "...", "CON", "con.app", "Nul", "COM1", "lpt9", " ", String.empty]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ name: value }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.name must be a name without quotes, backslashes, % ! $ ` # / ? < > : * | [ ] { } or control characters, "
        + "with no dot or space at its end, and not a name Windows reserves, such as CON.", refusal.message, JSON.stringify(value));
    }
    for (const name of ["Sample & App (2)", "Notes Pro 2.0", "Console", "COM", "Notes@Work", ".Notes"])
      Assert.areEqual(name, ProductIdentityTests.read({ name }).name);
  }

  @TestMethod
  public refusesANameThatLeavesNothingToNameTheReleaseFilesFrom(): void {
    for (const value of ["\u65e5\u672c", "&", "- _"]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ name: value }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.name must be a name with a letter from A to Z or a digit, since the release files are named from those.", refusal.message,
        JSON.stringify(value));
    }
    Assert.areEqual("\u65e5\u672c 2", ProductIdentityTests.read({ name: "\u65e5\u672c 2" }).name);
  }

  @TestMethod
  public refusesAPublisherTheGeneratedScriptsWouldRead(): void {
    for (const value of ["Te\"st", "Te\\st", "Te\nst", "Te\rst", "100% Done", "Done!", "Te$t", "Te`st`", " ", String.empty]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ publisher: value }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.publisher must be a name without quotes, backslashes, % ! $ ` or line breaks.", refusal.message,
        JSON.stringify(value));
    }
    Assert.areEqual("Sample Inc.", ProductIdentityTests.read({ publisher: "Sample Inc." }).publisher);
  }

  @TestMethod
  public refusesAnInstallFolderThatIsNotOneSafeFolderName(): void {
    for (const installFolder of ["Noldova/Apps", "Noldova\\Apps", "C:", " Noldova", "Noldova ", ".", "..", ".Noldova", "Noldova.", "No?va", "No'va", "No$va", "No`va",
      "No\tva", String.empty, 42]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ installFolder }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.installFolder must be one folder name such as Noldova, without / \\ : * ? \" < > | ' $ ` or control characters, "
        + "and with no space or dot at either end.", refusal.message, JSON.stringify(installFolder));
    }
  }

  @TestMethod
  public readsTheTitleBarsNameAndIconTheAppGivesAndNoneWhenItGivesNone(): void {
    const given = ProductIdentityTests.read({ titleBarName: "Sample: Notes", titleBarIcon: "assets/Title Bar.SVG" });
    const none = ProductIdentityTests.read({});
    const icons = ["assets/title-bar.png", "data:image/png;base64,iVBORw0KGgo=", "data:image/svg+xml,%3Csvg%2F%3E"].map(t => ProductIdentityTests.read({ titleBarIcon: t }).titleBarIcon);

    Assert.areEqual(JSON.stringify([["Sample: Notes", "assets/Title Bar.SVG"], [null, null], ["assets/title-bar.png", "data:image/png;base64,iVBORw0KGgo=", "data:image/svg+xml,%3Csvg%2F%3E"]]),
      JSON.stringify([[given.titleBarName, given.titleBarIcon], [none.titleBarName, none.titleBarIcon], icons]));
  }

  @TestMethod
  public readsWhetherTheDocumentTabsStandInTheTitleBarAndLeavesThemOutWhenTheAppSaysNothing(): void {
    const read = [true, false].map(titleBarDocumentTabs => ProductIdentityTests.read({ titleBarDocumentTabs }).isTitleBarDocumentTabs);

    Assert.areEqual(JSON.stringify([true, false, false]), JSON.stringify([...read, ProductIdentityTests.read({}).isTitleBarDocumentTabs]));
  }

  @TestMethod
  public readsWhetherTheAppAllowsManyWindowsAndAllowsOneWhenTheAppSaysNothing(): void {
    const read = [true, false].map(manyWindows => ProductIdentityTests.read({ manyWindows }).isManyWindows);

    Assert.areEqual(JSON.stringify([true, false, false]), JSON.stringify([...read, ProductIdentityTests.read({}).isManyWindows]));
  }

  @TestMethod
  public refusesAManyWindowsValueThatIsNotTrueOrFalse(): void {
    for (const manyWindows of ["true", 1, 0, null, String.empty, []]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ manyWindows }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.manyWindows must be true or false.", refusal.message, JSON.stringify(manyWindows));
    }
  }

  @TestMethod
  public readsWhetherTheAppOffersWindowOpacityAndOffersNoneWhenTheAppSaysNothing(): void {
    const read = [true, false].map(windowOpacity => ProductIdentityTests.read({ windowOpacity }).hasWindowOpacity);

    Assert.areEqual(JSON.stringify([true, false, false]), JSON.stringify([...read, ProductIdentityTests.read({}).hasWindowOpacity]));
  }

  @TestMethod
  public readsTheSizeOfTheWebViewsCacheAndNoneWhenTheAppSaysNothing(): void {
    const read = [10, 250, 1000].map(webCacheSize => ProductIdentityTests.read({ webCacheSize }).webCacheSize);

    Assert.areEqual(JSON.stringify([10, 250, 1000, null]), JSON.stringify([...read, ProductIdentityTests.read({}).webCacheSize]));
  }

  @TestMethod
  public refusesASizeOfTheWebViewsCacheThatIsNoWholeNumberOfMegabytesInItsRange(): void {
    for (const webCacheSize of ["250", 9, 1001, 99.5, 0, -1, true, null, []]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ webCacheSize }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.webCacheSize must be a whole number of megabytes from 10 to 1000.", refusal.message, JSON.stringify(webCacheSize));
    }
  }

  @TestMethod
  public refusesAWindowOpacityValueThatIsNotTrueOrFalse(): void {
    for (const windowOpacity of ["true", 1, 0, null, String.empty, []]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ windowOpacity }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.windowOpacity must be true or false.", refusal.message, JSON.stringify(windowOpacity));
    }
  }

  @TestMethod
  public readsWhetherTheAppHidesTheLayoutButtonOnMacosAndKeepsItWhenTheAppSaysNothing(): void {
    const read = [true, false].map(hideMacLayoutButton => ProductIdentityTests.read({ hideMacLayoutButton }).hidesMacLayoutButton);

    Assert.areEqual(JSON.stringify([true, false, false]), JSON.stringify([...read, ProductIdentityTests.read({}).hidesMacLayoutButton]));
  }

  @TestMethod
  public refusesAHideMacLayoutButtonValueThatIsNotTrueOrFalse(): void {
    for (const hideMacLayoutButton of ["true", 1, 0, null, String.empty, []]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ hideMacLayoutButton }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.hideMacLayoutButton must be true or false.", refusal.message, JSON.stringify(hideMacLayoutButton));
    }
  }

  @TestMethod
  public keepsTheLeftDockButtonTheNavigationAndTheStatusBarUnlessTheAppLeavesOneOut(): void {
    const read = [{}, { titleBarLeftDock: false }, { titleBarNavigation: false }, { statusBar: false }, { titleBarLeftDock: true, titleBarNavigation: true, statusBar: true }]
      .map(fields => ProductIdentityTests.read(fields))
      .map(t => [t.hasTitleBarLeftDock, t.hasTitleBarNavigation, t.hasStatusBar]);

    Assert.areEqual(JSON.stringify([[true, true, true], [false, true, true], [true, false, true], [true, true, false], [true, true, true]]), JSON.stringify(read));
  }

  @TestMethod
  public refusesALeftDockNavigationOrStatusBarValueThatIsNotTrueOrFalse(): void {
    for (const field of ["titleBarLeftDock", "titleBarNavigation", "statusBar"])
      for (const value of ["false", 1, 0, null, String.empty, []]) {
        const refusal = Assert.throws(() => ProductIdentityTests.read({ [field]: value }), BuildException);
        Assert.areEqual(`The root package.json's desktop.product.${field} must be true or false.`, refusal.message, JSON.stringify(value));
      }
  }

  @TestMethod
  public refusesATitleBarDocumentTabsValueThatIsNotTrueOrFalse(): void {
    for (const titleBarDocumentTabs of ["true", 1, 0, null, String.empty, []]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ titleBarDocumentTabs }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.titleBarDocumentTabs must be true or false.", refusal.message, JSON.stringify(titleBarDocumentTabs));
    }
  }

  @TestMethod
  public readsTheTabStyleAndWhetherThePanelActionsStandAndGivesPanelTabsWithActionsWhenTheAppSaysNothing(): void {
    const browser = ProductIdentityTests.read({ titleBarDocumentTabs: true, titleBarTabStyle: "browser", titleBarPanelActions: false });
    const panel = ProductIdentityTests.read({ titleBarTabStyle: "panel", titleBarPanelActions: true });
    const none = ProductIdentityTests.read({});

    Assert.areEqual(JSON.stringify([["browser", false], ["panel", true], ["panel", true]]),
      JSON.stringify([browser, panel, none].map(t => [t.titleBarTabStyle, t.hasTitleBarPanelActions])));
  }

  @TestMethod
  public refusesATabStyleThatIsNotPanelOrBrowserAndBrowserTabsWithoutTheDocumentTabs(): void {
    const cases = [{ titleBarTabStyle: "Browser", titleBarDocumentTabs: true }, { titleBarTabStyle: "tabs" }, { titleBarTabStyle: String.empty }, { titleBarTabStyle: 1 },
      { titleBarTabStyle: null }, { titleBarTabStyle: "browser" }, { titleBarTabStyle: "browser", titleBarDocumentTabs: false }];

    for (const fields of cases) {
      const refusal = Assert.throws(() => ProductIdentityTests.read(fields), BuildException);
      Assert.areEqual("The root package.json's desktop.product.titleBarTabStyle must be \"panel\" or \"browser\", and \"browser\" only with titleBarDocumentTabs true.",
        refusal.message, JSON.stringify(fields));
    }
  }

  @TestMethod
  public refusesATitleBarPanelActionsValueThatIsNotTrueOrFalse(): void {
    for (const titleBarPanelActions of ["true", 1, 0, null, String.empty, []]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ titleBarPanelActions }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.titleBarPanelActions must be true or false.", refusal.message, JSON.stringify(titleBarPanelActions));
    }
  }

  @TestMethod
  public refusesATitleBarNameThatIsNotOneLineOfText(): void {
    for (const titleBarName of ["Sample\nNotes", "Sample\rNotes", " ", String.empty, 42]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ titleBarName }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.titleBarName must be one line of text.", refusal.message, JSON.stringify(titleBarName));
    }
  }

  @TestMethod
  public refusesATitleBarIconThatIsNotAPngOrSvgInTheAppOrADataUrlOfOne(): void {
    for (const titleBarIcon of ["assets/title-bar.jpg", "assets/title-bar", "/assets/title-bar.svg", "../title-bar.svg", "assets/../title-bar.svg", "assets//title-bar.svg",
      "C:\\title-bar.svg", "https://example.test/title-bar.svg", "data:image/jpeg;base64,AAAA", "data:image/png;base64,", "data:text/html,<svg/>", String.empty, 42]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ titleBarIcon }), BuildException);
      Assert.areEqual("The root package.json's desktop.product.titleBarIcon must be a PNG or SVG file's path from the app's root, such as assets/title-bar.svg, "
        + "or a data: URL of a PNG or SVG image.", refusal.message, JSON.stringify(titleBarIcon));
    }
  }

  @TestMethod
  public readsTheTraysEntriesInOrderAndNoneWhenTheAppListsNone(): void {
    const tray = ProductIdentityTests.read({
      permissionsModule: "permissions",
      tray: [
        { item: "open", text: "Open Sample", icon: "assets/openTemplate.png", iconDark: "data:image/png;base64,REFSSw==" },
        { separator: true },
        { text: "Fetch", command: "git.fetch", icon: "assets/Fetch.PNG" },
        { item: "agents", text: "Pause agents", toggledText: "Go on" },
        { item: "doNotDisturb", toggledText: "Ring again" }
      ]
    }).tray;

    Assert.areEqual(JSON.stringify([
      { item: "open", isSeparator: false, text: "Open Sample", toggledText: null, command: null, icon: "assets/openTemplate.png", iconDark: "data:image/png;base64,REFSSw==" },
      { item: null, isSeparator: true, text: null, toggledText: null, command: null, icon: null, iconDark: null },
      { item: null, isSeparator: false, text: "Fetch", toggledText: null, command: "git.fetch", icon: "assets/Fetch.PNG", iconDark: null },
      { item: "agents", isSeparator: false, text: "Pause agents", toggledText: "Go on", command: null, icon: null, iconDark: null },
      { item: "doNotDisturb", isSeparator: false, text: null, toggledText: "Ring again", command: null, icon: null, iconDark: null }
    ]), JSON.stringify(tray));
    Assert.isNull(ProductIdentityTests.read({}).tray);
  }

  @TestMethod
  public refusesATrayEntryThatIsNoBuiltInItemSeparatorOrCommandAndNamesItsField(): void {
    const item = "one of work, notifications, entries, agents, open, newWindow, doNotDisturb or quit, listed once";
    const command = "a module's command, such as git.fetch, and only in an entry without item";
    ProductIdentityTests.refusesTrays([{ item: "open" }], "tray", "a list of the tray menu's items");
    ProductIdentityTests.refusesTrays([["open"], [null]], "tray[0]", Resources.productTrayEntryExpected);
    ProductIdentityTests.refusesTrays([[{ separator: false }], [{ separator: true, text: "Line" }]], "tray[0].separator", "true, alone in its entry");
    ProductIdentityTests.refusesTrays([[{ item: "settings" }], [{ item: 42 }]], "tray[0].item", item);
    ProductIdentityTests.refusesTrays([[{ item: "quit" }, { item: "quit" }]], "tray[1].item", item);
    ProductIdentityTests.refusesTrays([[{ item: "open", command: "git.fetch" }], [{}], [{ text: "Fetch", command: "fetch" }]], "tray[0].command", command);
    ProductIdentityTests.refusesTrays([[{ command: "git.fetch" }], [{ text: " ", command: "git.fetch" }], [{ item: "open", text: "Open\nSample" }]], "tray[0].text", "one line of text");
    ProductIdentityTests.refusesTrays([[{ item: "notifications", text: "News" }], [{ item: "entries", text: "New" }]], "tray[0].text", "left out of notifications and entries, whose rows show their own titles");
    ProductIdentityTests.refusesTrays([[{ item: "notifications", toggledText: "News" }], [{ item: "entries", toggledText: "New" }]], "tray[0].toggledText", "left out of notifications and entries, whose rows show their own titles");
    ProductIdentityTests.refusesTrays([[{ item: "open", toggledText: "Hide" }], [{ text: "Fetch", command: "git.fetch", toggledText: "Stop" }], [{ item: "agents", toggledText: " " }],
      [{ item: "doNotDisturb", toggledText: "Turn\roff" }], [{ item: "quit", toggledText: 42 }]], "tray[0].toggledText", "one line of text, and only on agents or doNotDisturb");
    ProductIdentityTests.refusesTrays([[{ item: "open", icon: "assets/open.svg" }], [{ item: "open", icon: "../open.png" }], [{ item: "open", icon: "data:image/svg+xml,%3Csvg%2F%3E" }]],
      "tray[0].icon", Resources.productTrayIconExpected);
    ProductIdentityTests.refusesTrays([[{ item: "open", iconDark: "https://example.test/open.png" }]], "tray[0].iconDark", Resources.productTrayIconExpected);
  }

  @TestMethod
  public readsANewWindowItemOnlyFromAnAppWithManyWindowsAndNamesItsEntry(): void {
    const tray = [{ item: "open" }, { item: "newWindow", text: "New notebook" }];

    for (const fields of [{ tray, manyWindows: false }, { tray }]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read(fields), BuildException);
      Assert.areEqual("The root package.json's desktop.product.tray[1].item must be an item only of an app whose manyWindows is true.", refusal.message, JSON.stringify(fields));
    }
    Assert.areEqual("open,newWindow", ProductIdentityTests.read({ tray, manyWindows: true }).tray?.map(t => t.item).join(","));
  }

  @TestMethod
  public readsAnAgentsItemOnlyFromAnAppWithAPermissionsModuleAndNamesItsEntry(): void {
    const tray = [{ item: "open" }, { item: "agents", text: "Pause agents" }];

    const refusal = Assert.throws(() => ProductIdentityTests.read({ tray }), BuildException);

    Assert.areEqual("The root package.json's desktop.product.tray[1].item must be an item only of an app that names a permissionsModule.", refusal.message);
    Assert.areEqual("open,agents", ProductIdentityTests.read({ tray, permissionsModule: "permissions" }).tray?.map(t => t.item).join(","));
  }

  @TestMethod
  public readsAnIconsPackageAndItsAppWithTheAppsOwnFolderIntoTheBuildsIconsFolder(): void {
    const own = ProductIdentityTests.read({ icons: { package: "@noldova/brand", app: "commitline", folder: "assets/icons" } });
    const bare = ProductIdentityTests.read({ icons: { package: "brand-icons", app: "teamrun-2" } });
    const folder = ProductIdentityTests.read({});

    Assert.areEqual(JSON.stringify([["_build/icons", "@noldova/brand", "commitline", "assets/icons"], ["_build/icons", "brand-icons", "teamrun-2", null], ["assets/icons", null]]),
      JSON.stringify([[own.icons, own.iconsPackage?.name, own.iconsPackage?.app, own.iconsPackage?.folder], [bare.icons, bare.iconsPackage?.name, bare.iconsPackage?.app,
        bare.iconsPackage?.folder], [folder.icons, folder.iconsPackage]]));
  }

  @TestMethod
  public refusesIconsThatNameNoFolderOrPackageAndNamesTheFieldThatIsWrong(): void {
    const refusals = new Map<unknown, string>()
      .set(42, "icons must be a relative folder whose segments are separated by /, or an object naming an installed package and an app in it, such as "
        + "{ \"package\": \"@noldova/brand\", \"app\": \"commitline\" }")
      .set(["assets/icons"], "icons must be a relative folder whose segments are separated by /, or an object naming an installed package and an app in it, such as "
        + "{ \"package\": \"@noldova/brand\", \"app\": \"commitline\" }")
      .set({ app: "commitline" }, "icons.package must be an npm package's name, such as @noldova/brand")
      .set({ package: "@Noldova/Brand", app: "commitline" }, "icons.package must be an npm package's name, such as @noldova/brand")
      .set({ package: "@noldova/brand" }, "icons.app must be an app's name in the package, in lowercase letters, digits and hyphens, such as commitline")
      .set({ package: "@noldova/brand", app: "../commitline" }, "icons.app must be an app's name in the package, in lowercase letters, digits and hyphens, such as commitline")
      .set({ package: "@noldova/brand", app: "commitline", folder: "../icons" }, "icons.folder must be a relative folder whose segments are separated by /")
      .set({ package: "@noldova/brand", app: "commitline", folder: "assets\\icons" }, "icons.folder must be a relative folder whose segments are separated by /");

    for (const [icons, expected] of refusals) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ icons }), BuildException);
      Assert.areEqual(`The root package.json's desktop.product.${expected}.`, refusal.message, JSON.stringify(icons));
    }
  }

  @TestMethod
  public async readsTheProductFromTheRootsManifestOrRefusesWithoutOneAsync(): Promise<void> {
    const root = await FolderCreation.createTemporaryAsync("product-identity-");
    try {
      const missing = await Assert.throwsAsync(() => ProductIdentity.readAsync(root), BuildException);
      await writeFile(path.join(root, "package.json"), JSON.stringify({ desktop: { product: ProductIdentityTests.PRODUCT } }));

      const product = await ProductIdentity.readAsync(root);

      Assert.areEqual(Resources.productMissing, missing.message);
      Assert.areEqual("sample-app", product.slug);
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public readsTheAppsPlacesForItsViewsAndTheDocksThatStartCollapsedAndNoneWhenTheAppSaysNothing(): void {
    const layout = { views: { "git.view": { side: "left", group: 0, order: 20 }, "notes.pages": { order: 5 } }, collapsedDocks: ["bottom", "right"] };

    Assert.areEqual(JSON.stringify([
      { views: { "git.view": { side: "Left", group: 0, order: 20 }, "notes.pages": { side: null, group: null, order: 5 } }, collapsedDocks: ["Bottom", "Right"] },
      { views: {}, collapsedDocks: [] },
      { views: {}, collapsedDocks: [] }
    ]), JSON.stringify([ProductIdentityTests.read({ layout }).layout.toJson(), ProductIdentityTests.read({ layout: {} }).layout.toJson(), ProductIdentityTests.read({}).layout.toJson()]));
  }

  @TestMethod
  public refusesALayoutTheWindowCantUseAndNamesItsField(): void {
    ProductIdentityTests.refusesLayouts([[], "left", null, { colapsedDocks: [] }], "layout", Resources.productLayoutExpected);
    ProductIdentityTests.refusesLayouts([{ views: [] }, { views: "git.view" }], "layout.views", Resources.productLayoutViewsExpected);
    ProductIdentityTests.refusesLayouts([{ views: { "Git View": {} } }], "layout.views.Git View", Resources.productLayoutViewNameExpected);
    ProductIdentityTests.refusesLayouts([{ views: { "git.view": "left" } }, { views: { "git.view": { side: "left", width: 3 } } }], "layout.views.git.view",
      Resources.productLayoutViewExpected);
    ProductIdentityTests.refusesLayouts(["top", "Left", 3, null].map(side => ({ views: { "git.view": { side } } })), "layout.views.git.view.side", Resources.productLayoutSideExpected);
    ProductIdentityTests.refusesLayouts([-1, 1.5, "0", null].map(group => ({ views: { "git.view": { group } } })), "layout.views.git.view.group", Resources.productLayoutNumberExpected);
    ProductIdentityTests.refusesLayouts([{ views: { "git.view": { order: -2 } } }], "layout.views.git.view.order", Resources.productLayoutNumberExpected);
    ProductIdentityTests.refusesLayouts(["bottom", ["top"], ["bottom", "bottom"], [1]].map(collapsedDocks => ({ collapsedDocks })), "layout.collapsedDocks",
      Resources.productLayoutCollapsedDocksExpected);
  }

  @TestMethod
  public readsTheMenuGroupsTheAppHidesAndNoneWhenItSaysNothing(): void {
    const hiddenMenuGroups = ["desktop.docks", "desktop.layoutDocks"];

    Assert.areEqual("desktop.docks, desktop.layoutDocks", ProductIdentityTests.read({ hiddenMenuGroups }).hiddenMenuGroups.join(", "));
    Assert.areEqual(0, ProductIdentityTests.read({}).hiddenMenuGroups.length);
  }

  @TestMethod
  public refusesHiddenMenuGroupsThatAreNoListOfNoldovaDesktopsGroupsEachNamedOnce(): void {
    for (const hiddenMenuGroups of ["desktop.docks", null, [1], ["notes.files"], ["desktop.file"], ["desktop.docks", "desktop.docks"]]) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ hiddenMenuGroups }), BuildException);
      Assert.areEqual(`The root package.json's desktop.product.hiddenMenuGroups must be ${Resources.productHiddenMenuGroupsExpected}.`, refusal.message, JSON.stringify(hiddenMenuGroups));
    }
  }

  private static refusesLayouts(layouts: readonly unknown[], field: string, expected: string): void {
    for (const layout of layouts) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ layout }), BuildException);
      Assert.areEqual(`The root package.json's desktop.product.${field} must be ${expected}.`, refusal.message, JSON.stringify(layout));
    }
  }

  private static refusesTrays(trays: readonly unknown[], field: string, expected: string): void {
    for (const tray of trays) {
      const refusal = Assert.throws(() => ProductIdentityTests.read({ tray, permissionsModule: "permissions" }), BuildException);
      Assert.areEqual(`The root package.json's desktop.product.${field} must be ${expected}.`, refusal.message, JSON.stringify(tray));
    }
  }

  private static read(fields: Readonly<Record<string, unknown>>): ProductIdentity {
    return ProductIdentity.fromManifest(JsonReader.fromValue({ desktop: { product: { ...ProductIdentityTests.PRODUCT, ...fields } } }));
  }
}
