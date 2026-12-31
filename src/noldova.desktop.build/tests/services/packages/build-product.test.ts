/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { BuildVariant } from "../../../src/models/modules/build-variant.js";
import { BuildProduct } from "../../../src/services/packages/build-product.js";

@TestClass
export class BuildProductTests {
  private static readonly FEED: string = "https://updates.example.test/";
  private static readonly RELEASE_FEED: string = "https://github.com/example/sample-app/releases/latest/download/";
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
  public async writesTheDevelopmentProductIntoTheBuildFolderWithoutAFeedAsync(): Promise<void> {
    const root = await BuildProductTests.createRootAsync({});
    try {
      await new BuildProduct(root).writeAsync("print", null, new BuildVariant(false, [], true, BuildProductTests.FEED));

      const product = await BuildProductTests.readAsync(path.join(root, "_build", "product.json"));
      Assert.areEqual(["Sample App", "sample-app", "Sample/App", "assets/icons", "1.2.3", "print"].join(), [product.readString("name"), product.readString("slug"), product.readObject("deviceFolders").readString("windows"), product.readString("icons"), product.readString("version"), product.readString("build")].join());
      Assert.isNull(product.readValue("updateFeed"));
      Assert.isNull(product.readValue("windowsPublisher"));
      Assert.isFalse(product.hasField("permissionsModule"));
      Assert.isFalse(product.hasField("browserModule"));
      Assert.isFalse(product.hasField("microphoneModule"));
      Assert.isFalse(product.hasField("updateExplanation"));
      Assert.isFalse(product.hasField("webCacheSize"));
      Assert.isFalse(product.hasField("installFolder"));
      Assert.isFalse(product.hasField("manyWindows"));
      Assert.isFalse(product.hasField("windowOpacity"));
      Assert.isFalse(product.hasField("website"));
      Assert.isFalse(product.hasField("settingDefaults"));
      Assert.isFalse(product.hasField("fixedSettings"));
      Assert.isFalse(product.hasField("shownSettings"));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async takesAPackagedVariantsFeedOrElseTheProductsAsync(): Promise<void> {
    const root = await BuildProductTests.createRootAsync({ permissionsModule: "permissions", browserModule: "browser", microphoneModule: "recorder", webCacheSize: 250, updateExplanation: "a".repeat(160), installFolder: "Sample", about: { website: "https://sample.example/" }, manyWindows: true, windowOpacity: true });
    try {
      const output = path.join(root, "out");
      const product = new BuildProduct(root);

      await product.writeAsync("print", output, new BuildVariant(false, [], true, BuildProductTests.FEED));
      const variantFeed = (await BuildProductTests.readAsync(path.join(output, "product.json"))).readValue("updateFeed");
      await product.writeAsync("print", output, new BuildVariant(false, [], true));
      const productFeed = await BuildProductTests.readAsync(path.join(output, "product.json"));

      Assert.areEqual(BuildProductTests.FEED, variantFeed);
      Assert.areEqual(BuildProductTests.RELEASE_FEED, productFeed.readValue("updateFeed"));
      Assert.areEqual("permissions", productFeed.readString("permissionsModule"));
      Assert.areEqual("browser", productFeed.readString("browserModule"));
      Assert.areEqual("recorder", productFeed.readString("microphoneModule"));
      Assert.areEqual("a".repeat(160), productFeed.readValue("updateExplanation"));
      Assert.areEqual(250, productFeed.readValue("webCacheSize"));
      Assert.areEqual("Sample", productFeed.readString("installFolder"));
      Assert.areEqual(true, productFeed.readValue("manyWindows"));
      Assert.areEqual(true, productFeed.readValue("windowOpacity"));
      Assert.areEqual("https://sample.example/", productFeed.readString("website"));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  @TestData("[]")
  @TestData("[\"desktop.codeSize\"]")
  public async writesTheValuesTheAppFixesAndTheSettingsItShowsAsync(shown: string): Promise<void> {
    const root = await FolderCreation.createTemporaryAsync("build-product-");
    try {
      const lists = { fixedSettings: { "clock.keep": true }, shownSettings: JSON.parse(shown) };
      await writeFile(path.join(root, "package.json"), JSON.stringify({ version: "1.2.3", desktop: { product: BuildProductTests.PRODUCT, ...lists } }));

      await new BuildProduct(root).writeAsync("print", null, new BuildVariant(false, []));

      const product = await BuildProductTests.readAsync(path.join(root, "_build", "product.json"));
      Assert.areEqual(JSON.stringify(lists), JSON.stringify({ fixedSettings: product.readValue("fixedSettings"), shownSettings: product.readValue("shownSettings") }));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async writesTheAppsSettingDefaultsAsync(): Promise<void> {
    const root = await FolderCreation.createTemporaryAsync("build-product-");
    try {
      const defaults = { "clock.restoreAtStart": false, "notes.width": 40 };
      await writeFile(path.join(root, "package.json"), JSON.stringify({ version: "1.2.3", desktop: { product: BuildProductTests.PRODUCT, settingDefaults: defaults } }));

      await new BuildProduct(root).writeAsync("print", null, new BuildVariant(false, []));

      Assert.areEqual(JSON.stringify(defaults), JSON.stringify((await BuildProductTests.readAsync(path.join(root, "_build", "product.json"))).readValue("settingDefaults")));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async takesOnlyTheVariantsFeedForAnUnpackagedOutputAsync(): Promise<void> {
    const root = await BuildProductTests.createRootAsync({});
    try {
      const output = path.join(root, "out");
      const product = new BuildProduct(root);

      await product.writeAsync("print", output, new BuildVariant(false, []));
      const none = (await BuildProductTests.readAsync(path.join(output, "product.json"))).readValue("updateFeed");
      await product.writeAsync("print", output, new BuildVariant(true, [], false, BuildProductTests.FEED));
      const named = (await BuildProductTests.readAsync(path.join(output, "product.json"))).readValue("updateFeed");

      Assert.isNull(none);
      Assert.areEqual(BuildProductTests.FEED, named);
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async setsTheWindowsPublisherAndKeepsTheRestAsync(): Promise<void> {
    const root = await BuildProductTests.createRootAsync({});
    try {
      const output = path.join(root, "out");
      await new BuildProduct(root).writeAsync("print", output, BuildVariant.REGULAR);

      await BuildProduct.setWindowsPublisherAsync(output, "CN=Sample");

      const product = await BuildProductTests.readAsync(path.join(output, "product.json"));
      Assert.areEqual("CN=Sample", product.readString("windowsPublisher"));
      Assert.areEqual("Sample App", product.readString("name"));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async writesTheTrayWithEachIconAsADataUrlAndMarksTemplateImagesAsync(): Promise<void> {
    const root = await BuildProductTests.createRootAsync({
      permissionsModule: "permissions",
      tray: [
        { item: "open", text: "Open Sample", icon: "assets/openTemplate.png", iconDark: "data:image/png;base64,REFSSw==" },
        { separator: true },
        { text: "Fetch", command: "git.fetch", icon: "assets/fetch.png" },
        { item: "agents", text: "Pause agents", toggledText: "Go on" },
        { item: "quit", icon: "data:image/png;base64,UVVJVA==" }
      ]
    });
    try {
      await mkdir(path.join(root, "assets"));
      await writeFile(path.join(root, "assets", "openTemplate.png"), "OPEN");
      await writeFile(path.join(root, "assets", "fetch.png"), "FETCH");
      const output = path.join(root, "out");

      await new BuildProduct(root).writeAsync("print", output, BuildVariant.REGULAR);

      Assert.areEqual(JSON.stringify([
        { item: "open", text: "Open Sample", icon: "data:image/png;base64,T1BFTg==", iconDark: "data:image/png;base64,REFSSw==", isTemplate: true },
        { separator: true },
        { text: "Fetch", command: "git.fetch", icon: "data:image/png;base64,RkVUQ0g=" },
        { item: "agents", text: "Pause agents", toggledText: "Go on" },
        { item: "quit", icon: "data:image/png;base64,UVVJVA==" }
      ]), JSON.stringify((await BuildProductTests.readAsync(path.join(output, "product.json"))).readValue("tray")));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async writesNoTrayWhenTheAppListsNoneAsync(): Promise<void> {
    const root = await BuildProductTests.createRootAsync({});
    try {
      const output = path.join(root, "out");

      await new BuildProduct(root).writeAsync("print", output, BuildVariant.REGULAR);

      Assert.isFalse((await BuildProductTests.readAsync(path.join(output, "product.json"))).hasField("tray"));
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async refusesATrayIconTheAppsTreeDoesNotHoldAndNamesItsFieldAsync(): Promise<void> {
    for (const entry of [{ item: "open", icon: "assets/missing.png" }, { item: "open", iconDark: "assets/missing.png" }]) {
      const root = await BuildProductTests.createRootAsync({ tray: [{ separator: true }, entry] });
      try {
        const refusal = await Assert.throwsAsync(() => new BuildProduct(root).writeAsync("print", path.join(root, "out"), BuildVariant.REGULAR), BuildException);

        Assert.areEqual(`The root package.json's desktop.product.tray[1].${Object.keys(entry)[1]} names assets/missing.png, which isn't in the app's tree.`, refusal.message);
      }
      finally {
        await rm(root, { recursive: true, force: true });
      }
    }
  }

  private static async createRootAsync(fields: Readonly<Record<string, unknown>>): Promise<string> {
    const root = await FolderCreation.createTemporaryAsync("build-product-");
    await writeFile(path.join(root, "package.json"), JSON.stringify({ version: "1.2.3", desktop: { product: { ...BuildProductTests.PRODUCT, ...fields } } }));
    return root;
  }

  private static async readAsync(file: string): Promise<JsonReader> {
    return JsonReader.parse(await readFile(file, "utf8"));
  }
}
