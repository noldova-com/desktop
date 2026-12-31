/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingCondition, SettingDefinition, SettingKey, SettingLocality, SettingMatch, SettingOption, SettingType,
  SettingValue } from "@noldova/desktop.protocol";
import { ProductFileException, ProductInfo, SettingsService, ShellSettings } from "@noldova/desktop.runtime";

import { SettingsFixture } from "../fixtures/settings.fixture.js";

import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

class ProductFileCase {
  public readonly text: string;
  public readonly reason: string;

  public constructor(text: string, reason: string) {
    this.text = text;
    this.reason = reason;
  }
}

@TestClass
export class ProductInfoTests {
  private static readonly PRODUCT: Readonly<Record<string, unknown>> = {
    name: "Fixture Studio",
    slug: "fixture-studio",
    applicationId: "org.fixtureworks.studio",
    developmentApplicationId: "org.fixtureworks.studio.development",
    dataFolder: ".fixtureworks/studio",
    deviceFolders: { windows: "Fixture Works/Studio", macos: "Fixture Works/Studio Mac", linux: "fixtureworks/studio" },
    dataDirectoryVariable: "FIXTURE_STUDIO_DATA_DIR",
    icons: "assets/fixture-icons",
    windowsPublisher: "CN=Fixture Works, O=Fixture Works, C=US",
    linuxUpdateKeys: ["first", "second"],
    updateFeed: "https://example.com/feed/",
    permissionsModule: "studio",
    browserModule: "pages",
    microphoneModule: "recorder",
    webCacheSize: 250,
    updateExplanation: "Your files are kept.",
    installFolder: "Fixture Works",
    website: "https://fixtureworks.example/studio",
    tray: [
      { item: "open", text: "Open Studio", icon: "data:image/png;base64,AAAA", iconDark: "data:image/png;base64,BBBB" },
      { item: "agents", text: "Pause", toggledText: "Go on" },
      { separator: true },
      { text: "Fetch", command: "git.fetch", icon: "data:image/png;base64,CCCC", isTemplate: true }
    ],
    manyWindows: true,
    windowOpacity: true,
    version: "1.2.3",
    build: "abc123"
  };

  @TestMethod
  public readsEveryFieldOfAProductFile(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));

      const product = ProductInfo.read(file);

      Assert.areEqual(
        "Fixture Studio|fixture-studio|org.fixtureworks.studio|org.fixtureworks.studio.development|.fixtureworks/studio|Fixture Works/Studio|Fixture Works/Studio Mac|" +
          "fixtureworks/studio|FIXTURE_STUDIO_DATA_DIR|FIXTURE_STUDIO_CHECKOUT|assets/fixture-icons|CN=Fixture Works, O=Fixture Works, C=US|https://example.com/feed/|studio|pages|Fixture Works|https://fixtureworks.example/studio|1.2.3|abc123",
        [product.name, product.slug, product.applicationId, product.developmentApplicationId, product.dataFolder, product.windowsDeviceFolder,
          product.macosDeviceFolder, product.linuxDeviceFolder, product.dataDirectoryVariable, product.checkoutVariable, product.icons, product.windowsPublisher, product.updateFeed,
          product.permissionsModule, product.browserModule, product.installFolder, product.website, product.version, product.build].join("|"));
      Assert.areEqual("first,second", product.linuxUpdateKeys.join());
      Assert.areEqual("Your files are kept.", product.updateExplanation);
      Assert.areEqual(250, product.webCacheSize);
      Assert.areEqual("recorder", product.microphoneModule);
      Assert.isTrue(product.isManyWindows);
      Assert.isTrue(product.hasWindowOpacity);
      Assert.areEqual(
        JSON.stringify([
          { item: "open", isSeparator: false, text: "Open Studio", toggledText: null, command: null, icon: "data:image/png;base64,AAAA", iconDark: "data:image/png;base64,BBBB", isTemplate: false },
          { item: "agents", isSeparator: false, text: "Pause", toggledText: "Go on", command: null, icon: null, iconDark: null, isTemplate: false },
          { item: null, isSeparator: true, text: null, toggledText: null, command: null, icon: null, iconDark: null, isTemplate: false },
          { item: null, isSeparator: false, text: "Fetch", toggledText: null, command: "git.fetch", icon: "data:image/png;base64,CCCC", iconDark: null, isTemplate: true }
        ]),
        JSON.stringify(product.tray));
      Assert.isNull(ProductInfo.read(file).localAddressModule);
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "permissionsModule"))));
      Assert.areEqual("pages", ProductInfo.read(file).localAddressModule);
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, updateFeed: null, windowsPublisher: null }));
      const unsigned = ProductInfo.read(file);
      Assert.isNull(unsigned.updateFeed);
      Assert.isNull(unsigned.windowsPublisher);
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "linuxUpdateKeys"))));
      Assert.areEqual(0, ProductInfo.read(file).linuxUpdateKeys.length);
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "permissionsModule" && key !== "browserModule" && key !== "microphoneModule" && key !== "updateExplanation" && key !== "webCacheSize" && key !== "installFolder" && key !== "website" && key !== "tray" && key !== "manyWindows" && key !== "windowOpacity"))));
      Assert.isNull(ProductInfo.read(file).tray);
      Assert.isNull(ProductInfo.read(file).permissionsModule);
      Assert.isNull(ProductInfo.read(file).browserModule);
      Assert.isNull(ProductInfo.read(file).microphoneModule);
      Assert.isNull(ProductInfo.read(file).localAddressModule);
      Assert.isNull(ProductInfo.read(file).installFolder);
      Assert.isNull(ProductInfo.read(file).website);
      Assert.isNull(ProductInfo.read(file).updateExplanation);
      Assert.areEqual(100, ProductInfo.read(file).webCacheSize);
      Assert.isFalse(ProductInfo.read(file).isManyWindows);
      Assert.isFalse(ProductInfo.read(file).hasWindowOpacity);
    });
  }

  @TestMethod
  public offersWindowOpacityAsASliderInTheThemeGroupOnlyForAnAppThatTurnsItOn(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));
      const offering = ShellSettings.definitionsFor("linux", ProductInfo.read(file));
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, windowOpacity: false }));
      const plain = ShellSettings.definitionsFor("linux", ProductInfo.read(file));
      const opacity = offering.find(t => t.name.text === "desktop.windowOpacity");

      Assert.areEqual("Number 0 100 5 true 100 Device Appearance Theme",
        [opacity?.type.kind, opacity?.type.minimum, opacity?.type.maximum, opacity?.type.step, opacity?.type.isSlider, opacity?.defaultValue, opacity?.locality, opacity?.page, opacity?.group].join(" "));
      Assert.areEqual(offering.length - 1, plain.length);
      Assert.isFalse(plain.some(t => t.name.text === "desktop.windowOpacity"));
    });
  }

  @TestMethod
  public offersBlurBesideWindowOpacityOnlyOnASystemThatCanBlurAndShowClear(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));
      const offering = ProductInfo.read(file);
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, windowOpacity: false }));
      const plain = ProductInfo.read(file);
      const names = (platform: string, info: ProductInfo): string => ShellSettings.definitionsFor(platform, info).map(t => t.name.text).filter(t => t.startsWith("desktop.window")).join(" ");
      const blur = ShellSettings.definitionsFor("darwin", offering).find(t => t.name.text === "desktop.windowBlur");

      Assert.areEqual("Boolean true Device Appearance Theme", [blur?.type.kind, blur?.defaultValue, blur?.locality, blur?.page, blur?.group].join(" "));
      Assert.areEqual("desktop.windowOpacity desktop.windowBlur", names("darwin", offering));
      Assert.areEqual("desktop.windowOpacity desktop.windowBlur", names("win32", offering));
      Assert.areEqual("desktop.windowOpacity", names("linux", offering));
      Assert.areEqual(String.empty, names("darwin", plain));
    });
  }

  @TestMethod
  public readsTheAppsSettingDefaultsAndNoneWhenTheFileGivesNone(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.restoreAtStart": false, "notes.width": 40 } }));
      const product = ProductInfo.read(file);
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));

      Assert.areEqual(JSON.stringify([["clock.restoreAtStart", false], ["notes.width", 40]]), JSON.stringify([...product.settingDefaults]));
      Assert.areEqual(0, ProductInfo.read(file).settingDefaults.size);
    });
  }

  @TestMethod
  public givesASettingTheAppsDefaultWhileAValueThePersonSetStillWins(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.restoreAtStart": false } }));
      const product = ProductInfo.read(file);
      const restore = new SettingDefinition(QualifiedName.parse("clock.restoreAtStart"), "Restore clocks", "Restores clocks at start.", SettingType.boolean(), true,
        SettingLocality.Shared, [], "Clock", "Start", null, new SettingMatch(QualifiedName.parse("clock.start"), "Own"));
      const other = new SettingDefinition(QualifiedName.parse("clock.bell"), "Bell", "Rings.", SettingType.boolean(), true, SettingLocality.Shared, [], "Clock", "Start");
      const key = new SettingKey(restore.name);
      await using settings = await SettingsFixture.createAsync([restore, other].map(t => product.withAppDefault(t)));

      const shown = settings.service.snapshot(null).definitions.map(t => `${t.name.text}=${String(t.defaultValue)}`);
      const before = settings.service.read(key);
      settings.service.write(new SettingValue(key, true));
      const set = settings.service.readEntry(key);
      settings.service.reset(key);

      Assert.areEqual("clock.restoreAtStart=false,clock.bell=true", shown.join());
      Assert.areEqual("false,true,true,false", [before, set.value, set.isSet, settings.service.read(key)].join());
      Assert.areEqual(other, product.withAppDefault(other));
      Assert.areEqual(JSON.stringify(restore.toJson()), JSON.stringify({ ...product.withAppDefault(restore).toJson(), default: true }));
    });
  }

  @TestMethod
  public hidesASettingTheAppFixesAndShowsTheOneThatGoesWithItsValue(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      const start = new SettingDefinition(QualifiedName.parse("clock.start"), "Start", "What starts.", SettingType.choice([new SettingOption("Last", "Last"), new SettingOption("Own", "Own")]), "Last",
        SettingLocality.Shared, [], "Clock", "Start");
      const own = new SettingDefinition(QualifiedName.parse("clock.own"), "Own", "The one that starts.", SettingType.text(10), "", SettingLocality.Shared, [], "Clock", "Start",
        null, new SettingMatch(start.name, "Own"));
      const key = new SettingKey(start.name);
      await using stored = await SettingsFixture.createAsync([start, own]);
      await stored.service.write(new SettingValue(key, "Own"));
      const results: string[] = [];
      for (const lists of [{ fixedSettings: { "clock.start": "Own" } }, { fixedSettings: { "clock.start": "Last" }, settingDefaults: { "clock.own": "noon" } }, {}]) {
        await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, ...lists }));
        const product = ProductInfo.read(file);
        const definitions = [start, own].map(t => product.withAppDefault(t));
        const service = new SettingsService(stored.database, definitions, stored.diagnostics, product.hiddenSettings(definitions), definitions.map(t => t.name).filter(t => product.isFixed(t)));
        results.push([service.read(key), service.snapshot(null).hidden.map(t => t.text).join(), definitions[1]?.shownWhile?.value ?? "always", definitions[1]?.defaultValue].join("/"));
      }

      Assert.areEqual("Own/clock.start/always/,Last/clock.start/Own/noon,Own//Own/", results.join());
    });
  }

  @TestMethod
  public hidesASettingOnAPlatformItDoesNotNameWhileItsValueStays(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.dock": false } }));
      const product = ProductInfo.read(file);
      const dock = product.withAppDefault(new SettingDefinition(QualifiedName.parse("clock.dock"), "Dock", "Shows it there.", SettingType.boolean(), true, SettingLocality.Shared, [], "Clock",
        "Start", null, null, ["windows", "linux"]));
      const everywhere = new SettingDefinition(QualifiedName.parse("clock.bell"), "Bell", "Rings.", SettingType.boolean(), true, SettingLocality.Shared, [], "Clock", "Start");

      const hidden = ["win32", "darwin", "linux", "freebsd"].map(t => product.hiddenSettings([dock, everywhere], t).map(u => u.text).join());

      Assert.areEqual(",clock.dock,,clock.dock", hidden.join());
      Assert.areEqual(process.platform === "darwin" ? "clock.dock" : String.empty, product.hiddenSettings([dock, everywhere]).map(t => t.text).join());
      Assert.isFalse(product.isFixed(dock.name));
    });
  }

  @TestMethod
  public hidesASettingThatShowsWithAPermissionsModuleFromThePersonAloneInAnAppThatNamesNone(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.tools": false } }));
      const naming = ProductInfo.read(file);
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.tools": false } }).filter(([key]) => key !== "permissionsModule"))));
      const plain = ProductInfo.read(file);
      const tools = new SettingDefinition(QualifiedName.parse("clock.tools"), "Clock tools", "Lets others set the clock.", SettingType.boolean(), true,
        SettingLocality.Shared, [], "Clock", "Tools", SettingCondition.PermissionsModule);
      const bell = new SettingDefinition(QualifiedName.parse("clock.bell"), "Bell", "Rings.", SettingType.boolean(), true, SettingLocality.Shared, [], "Clock", "Start");
      const definitions = [tools, bell].map(t => plain.withAppDefault(t));
      const key = new SettingKey(tools.name);
      await using settings = await SettingsFixture.createAsync(definitions, SettingsFixture.PROCESS_LIMITS, plain.hiddenSettings(definitions));

      const before = settings.service.read(key);
      settings.service.write(new SettingValue(key, true));
      const snapshot = settings.service.snapshot(null);

      Assert.areEqual(0, naming.hiddenSettings(definitions).length);
      Assert.areEqual("clock.tools", snapshot.hidden.map(t => t.text).join());
      Assert.areEqual("clock.tools=true true,clock.bell=true false", snapshot.entries.map(t => `${t.name.text}=${String(t.value)} ${t.isSet}`).join());
      Assert.areEqual("false,true", [before, settings.service.read(key)].join());
    });
  }

  @TestMethod
  public hidesASettingThatShowsOnlyWithoutABrowserModuleInAnAppThatNamesOne(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));
      const browser = ProductInfo.read(file);
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "browserModule"))));
      const other = ProductInfo.read(file);
      const links = new SettingDefinition(QualifiedName.parse("clock.links"), "Open a link", "Where a link opens.", SettingType.boolean(), true,
        SettingLocality.Shared, [], "Clock", "Links", SettingCondition.NoBrowserModule);
      const bell = new SettingDefinition(QualifiedName.parse("clock.bell"), "Bell", "Rings.", SettingType.boolean(), true, SettingLocality.Shared, [], "Clock", "Start");

      Assert.areEqual("clock.links", browser.hiddenSettings([links, bell]).map(t => t.text).join());
      Assert.areEqual(0, other.hiddenSettings([links, bell]).length);
    });
  }

  @TestMethod
  public showsASettingWithTheAppsDefaultOnlyInAnAppThatNamesItInItsSettingDefaults(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.alarm": true } }));
      const naming = ProductInfo.read(file);
      await writeFile(file, JSON.stringify({ ...ProductInfoTests.PRODUCT, settingDefaults: { "clock.bell": false } }));
      const other = ProductInfo.read(file);
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));
      const plain = ProductInfo.read(file);
      const alarm = new SettingDefinition(QualifiedName.parse("clock.alarm"), "Alarm", "Rings at a time.", SettingType.boolean(), false,
        SettingLocality.Shared, [], "Clock", "Start", SettingCondition.SettingDefault);
      const bell = new SettingDefinition(QualifiedName.parse("clock.bell"), "Bell", "Rings.", SettingType.boolean(), true, SettingLocality.Shared, [], "Clock", "Start");
      const key = new SettingKey(alarm.name);

      const results: string[] = [];
      for (const product of [naming, other, plain]) {
        const definitions = [alarm, bell].map(t => product.withAppDefault(t));
        await using settings = await SettingsFixture.createAsync(definitions, SettingsFixture.PROCESS_LIMITS, product.hiddenSettings(definitions));
        results.push(`${settings.service.snapshot(null).hidden.map(t => t.text).join()}=${String(settings.service.read(key))}`);
      }

      Assert.areEqual("=true;clock.alarm=false;clock.alarm=false", results.join(";"));
    });
  }

  @TestMethod
  public marksTheOptionsThisAppHidesAndKeepsTheirStoredValue(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      await writeFile(file, JSON.stringify(ProductInfoTests.PRODUCT));
      const browser = ProductInfo.read(file);
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "browserModule"))));
      const other = ProductInfo.read(file);
      const options = [new SettingOption("Keep", "Keep it"), new SettingOption("Stop", "Stop the clock", SettingCondition.BrowserModule),
        new SettingOption("Ring", "Ring", SettingCondition.NoBrowserModule)];
      const last = new SettingDefinition(QualifiedName.parse("clock.last"), "Last clock", "What happens then.", SettingType.choice(options), "Keep",
        SettingLocality.Shared, [], "Clock", "Start",
        SettingCondition.PermissionsModule, new SettingMatch(QualifiedName.parse("clock.start"), "Chosen"));
      const bell = new SettingDefinition(QualifiedName.parse("clock.bell"), "Bell", "Rings.", SettingType.choice([new SettingOption("On", "On")]), "On",
        SettingLocality.Shared, [], "Clock", "Start");
      const marked = other.withHiddenOptions(last);
      const key = new SettingKey(last.name);
      await using settings = await SettingsFixture.createAsync([marked]);

      settings.service.write(new SettingValue(key, "Stop"));

      Assert.areEqual("Keep=false,Stop=true,Ring=false", marked.type.options.map(t => `${t.value}=${t.isHidden}`).join());
      Assert.areEqual("Keep=false,Stop=false,Ring=true", browser.withHiddenOptions(last).type.options.map(t => `${t.value}=${t.isHidden}`).join());
      Assert.areEqual(JSON.stringify(last.toJson()), JSON.stringify(marked.toJson()).replace(",\"hidden\":true", String.empty));
      Assert.areEqual(bell, other.withHiddenOptions(bell));
      Assert.areEqual("Stop", settings.service.read(key));
    });
  }

  @TestMethod
  public theCurrentProductIsTheBuildsFileBesideTheInstalledRuntime(): void {
    const current = ProductInfo.current;
    const read = ProductInfo.read(ProductInfo.file);

    Assert.isTrue(ProductInfo.file.endsWith(path.join("_build", "product.json")), ProductInfo.file);
    Assert.areEqual(current, ProductInfo.current);
    Assert.areEqual(`${read.name} ${read.version} ${read.build}`, `${current.name} ${current.version} ${current.build}`);
  }

  @TestMethod
  public refusesAMissingOrMalformedFileAndNamesIt(): Promise<void> {
    return ProductInfoTests.runAsync(async file => {
      const missing = Assert.throws(() => ProductInfo.read(file), ProductFileException);
      const withoutBuild = Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "build"));
      const cases: readonly ProductFileCase[] = [
        new ProductFileCase("{", "The text is not valid JSON."),
        new ProductFileCase(JSON.stringify(withoutBuild), "build"),
        new ProductFileCase(JSON.stringify({ ...ProductInfoTests.PRODUCT, version: " " }), "version"),
        new ProductFileCase(JSON.stringify({ ...ProductInfoTests.PRODUCT, deviceFolders: { windows: "Studio" } }), "macos"),
        new ProductFileCase(JSON.stringify(Object.fromEntries(Object.entries(ProductInfoTests.PRODUCT).filter(([key]) => key !== "updateFeed"))), "updateFeed"),
        new ProductFileCase(JSON.stringify({ ...ProductInfoTests.PRODUCT, linuxUpdateKeys: ["first", 2] }), "linuxUpdateKeys"),
        new ProductFileCase(JSON.stringify({ ...ProductInfoTests.PRODUCT, manyWindows: "yes" }), "manyWindows")
      ];

      Assert.isTrue(missing.message.startsWith(`The build's product file ${file} is not valid: Error: ENOENT`), missing.message);
      Assert.isDefined(missing.cause);
      for (const { text, reason } of cases) {
        await writeFile(file, text);
        const exception = Assert.throws(() => ProductInfo.read(file), ProductFileException);
        Assert.isTrue(exception.message.startsWith(`The build's product file ${file} is not valid: `), exception.message);
        Assert.isTrue(exception.message.includes(reason), exception.message);
      }
    });
  }

  private static async runAsync(action: (file: string) => Promise<void>): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await action(path.join(folder.path, "product.json"));
  }
}
