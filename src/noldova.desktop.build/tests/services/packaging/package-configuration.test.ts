/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProductIdentity } from "../../../src/models/packages/product-identity.js";
import { PackageMetadata } from "../../../src/models/packaging/package-metadata.js";
import { PackageTarget } from "../../../src/models/packaging/package-target.js";
import { Resources } from "../../../src/resources.js";
import { PackageConfiguration } from "../../../src/services/packaging/package-configuration.js";
import { PackageLayout } from "../../../src/services/packaging/package-layout.js";
import { MainPackageConfigurationsFixture } from "../../fixtures/main-package-configurations.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { PostinstallRunFixture } from "../../fixtures/postinstall-run.fixture.js";

@TestClass
export class PackageConfigurationTests {
  private static readonly ROOT: string = path.resolve("sample-app");
  private static readonly APP: string = path.resolve("out", "win-unpacked");
  private static readonly UNPACKED: string = path.join(PackageConfigurationTests.APP, "resources", "app.asar.unpacked");
  private static readonly PTY: string = path.join(PackageConfigurationTests.UNPACKED, "node_modules", "node-pty", "build", "Release");
  private static readonly PRODUCT_FIELDS: Readonly<Record<string, unknown>> = {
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
  private static readonly METADATA: PackageMetadata = new PackageMetadata("Keeps samples", "Sample App keeps samples in order.", "MIT");
  private static readonly AGENTS_PRODUCT: ProductIdentity = ProductIdentity.fromManifest(JsonReader.fromValue({
    desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, permissionsModule: "permissions" } }
  }));
  private static readonly PRODUCT: ProductIdentity = ProductIdentity.fromManifest(JsonReader.fromValue({ desktop: { product: PackageConfigurationTests.PRODUCT_FIELDS } }));
  private static readonly FOLDERED: ProductIdentity = ProductIdentity.fromManifest(JsonReader.fromValue({
    desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, installFolder: "Sample Makers" } }
  }));

  @TestMethod
  public unpacksEachAddonAndEachNativeFileItIsGiven(): void {
    const root = path.resolve("sample-app");
    const configuration = new PackageConfiguration(root, PackageConfigurationTests.PRODUCT, "1.2.3", new PackageTarget("linux", "x64"), path.join(root, "stage"), path.join(root, "out"),
      path.join(root, "electron"), "44.5.1", false, null, false, PackageConfigurationTests.METADATA);
    const helpers = ["node_modules/node-pty/build/Release/conpty/OpenConsole.exe", "node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper"];

    const addons = configuration.toJson([])["asarUnpack"];
    const both = configuration.toJson(helpers)["asarUnpack"];

    Assert.areEqual(JSON.stringify(["**/*.node"]), JSON.stringify(addons));
    Assert.areEqual(JSON.stringify(["**/*.node", ...helpers]), JSON.stringify(both));
  }

  @TestMethod
  public treatsEachLibraryAndEachProgramUnderTheUnpackedNodeModulesAsALibrary(): void {
    const libraries = [
      path.join(PackageConfigurationTests.PTY, "conpty.dll"),
      path.join(PackageConfigurationTests.PTY, "conpty", "OpenConsole.exe"),
      path.join(PackageConfigurationTests.APP, "ffmpeg.dll"),
      path.join("resources", "app.asar.unpacked", "node_modules", "sample", "helper.exe")
    ];

    for (const library of libraries)
      Assert.isTrue(PackageConfiguration.isLibrary(library), library);
  }

  @TestMethod
  public treatsTheAppsOwnProgramsAndAddonsAsItsOwn(): void {
    const own = [
      path.join(PackageConfigurationTests.APP, "Sample.exe"),
      path.join(PackageConfigurationTests.APP, "Uninstall Sample.exe"),
      path.join(PackageConfigurationTests.PTY, "pty.node"),
      path.join(PackageConfigurationTests.UNPACKED, "native", "helper.exe"),
      path.join(PackageConfigurationTests.APP, "resources", "node_modules", "sample", "helper.exe"),
      path.join(PackageConfigurationTests.APP, "resources", "app.asar.unpacked", "sample", "node_modules.exe")
    ];

    for (const file of own)
      Assert.isFalse(PackageConfiguration.isLibrary(file), file);
  }

  @TestMethod
  public readsALibraryOrProgramWhateverTheCaseOfItsExtension(): void {
    Assert.isTrue(PackageConfiguration.isLibrary(path.join(PackageConfigurationTests.PTY, "CONPTY.DLL")));
    Assert.isTrue(PackageConfiguration.isLibrary(path.join(PackageConfigurationTests.PTY, "conpty", "OpenConsole.EXE")));
    Assert.isFalse(PackageConfiguration.isLibrary(path.join(PackageConfigurationTests.APP, "Sample.EXE")));
    Assert.isFalse(PackageConfiguration.isLibrary(path.join(PackageConfigurationTests.PTY, "pty.NODE")));
  }

  @TestMethod
  public signsEveryProgramLibraryAndAddonOnWindowsWhateverTheCaseOfItsExtension(): void {
    const root = path.resolve("sample-app");
    const configuration = new PackageConfiguration(root, PackageConfigurationTests.PRODUCT, "1.2.3", new PackageTarget("windows", "x64"), path.join(root, "stage"),
      path.join(root, "out"), path.join(root, "electron"), "44.5.1", true, "CN=Sample, O=Sample", false, PackageConfigurationTests.METADATA);
    const windows = PackageConfigurationTests.read(configuration).readObject("win");
    const signed = windows.readStringArray("signExts");
    const files = ["helper.exe", "HELPER.EXE", "Helper.Exe", "conpty.dll", "CONPTY.DLL", "conpty.Dll", "pty.node", "PTY.NODE", "pty.NoDe"];

    for (const file of files)
      Assert.isTrue(signed.some(t => file.endsWith(t)), file);
    Assert.isFalse(signed.some(t => "sample-app.cmd".endsWith(t)));
    Assert.areEqual("CN=Sample, O=Sample", windows.readObject("signtoolOptions").readString("publisherName"));
    Assert.isTrue(windows.readObject("signtoolOptions").readString("sign").includes("windows-sign-hook"));
  }

  @TestMethod
  public signsOnWindowsWithoutAPublisherNameWhenTheCertificateNamesNone(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("windows", "arm64"), true, null, false);

    const windows = PackageConfigurationTests.read(configuration).readObject("win");

    Assert.isFalse(windows.readObject("signtoolOptions").hasField("publisherName"));
    Assert.areEqual(JSON.stringify(["sha256"]), JSON.stringify(windows.readObject("signtoolOptions").readStringArray("signingHashAlgorithms")));
  }

  @TestMethod
  public describesAnUnsignedWindowsInstallerAndItsCommand(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("windows", "x64"), false, null, false);

    const json = PackageConfigurationTests.read(configuration);
    const windows = json.readObject("win");
    const installer = json.readObject("nsis");

    Assert.isFalse(json.hasField("forceCodeSigning"));
    Assert.isFalse(windows.hasField("signtoolOptions"));
    Assert.isFalse(windows.hasField("signExts"));
    Assert.areEqual("SampleApp-1.2.3-windows-x64.${ext}", windows.readString("artifactName"));
    Assert.areEqual(path.join(PackageConfigurationTests.ROOT, "assets", "icons", "icon-dark.ico"), windows.readString("icon"));
    Assert.areEqual(JSON.stringify([{ target: "nsis", arch: ["x64"] }]), JSON.stringify(windows.readValue("target")));
    Assert.areEqual(JSON.stringify([{ from: path.join(PackageConfigurationTests.ROOT, "_build", "package", "command", "sample-app.cmd"), to: "bin/sample-app.cmd" }]),
      JSON.stringify(windows.readValue("extraFiles")));
    Assert.areEqual("Sample App|Sample App|true|false|false", [installer.readString("shortcutName"), installer.readString("uninstallDisplayName"),
      installer.readBoolean("oneClick"), installer.readBoolean("perMachine"), installer.readBoolean("packElevateHelper")].join("|"));
    Assert.isTrue(installer.readString("include").endsWith(path.join("assets", "installer", "installer.nsh")));
  }

  @TestMethod
  public describesAnAppThatNamesNoFolderExactlyAsMainDid(): void {
    const cases: readonly (readonly [string, string, boolean, string | null, boolean])[] = [
      ["windows", "x64", false, null, false], ["windows", "arm64", true, "CN=Sample", true], ["macos", "arm64", true, null, false], ["macos", "x64", false, null, true],
      ["linux", "x64", false, null, false], ["linux", "arm64", false, null, true]];
    const cwd = JSON.stringify(process.cwd()).slice(1, -1);

    for (const [platform, architecture, isSigned, publisher, hasWebViews] of cases) {
      const target = new PackageTarget(platform, architecture).withInstallFolder(null);
      const json = JSON.stringify(PackageConfigurationTests.create(target, isSigned, publisher, hasWebViews, PackageConfigurationTests.ROOT, PackageConfigurationTests.AGENTS_PRODUCT)
        .toJson(["node_modules/x/build/Release/x.node"]));

      Assert.areEqual(JSON.stringify(MainPackageConfigurationsFixture.configurations[`${platform}-${architecture}`]), json.replaceAll(cwd, "<cwd>").replaceAll("\\\\", "/"),
        `${platform}-${architecture}`);
    }
  }

  @TestMethod
  public installsInTheFolderTheAppNamesAndPutsItsStartMenuEntryInAFolderOfThatName(): void {
    const json = PackageConfigurationTests.read(PackageConfigurationTests.create(new PackageTarget("windows", "x64", true), false, null, false, PackageConfigurationTests.ROOT,
      PackageConfigurationTests.FOLDERED));

    Assert.areEqual("Sample Makers", json.readObject("nsis").readString("menuCategory"));
    Assert.isFalse(json.readObject("nsis").readBoolean("createStartMenuShortcut"));
    Assert.isFalse(PackageConfigurationTests.read(PackageConfigurationTests.create(new PackageTarget("windows", "x64"), false, null, false)).readObject("nsis")
      .hasField("menuCategory"));
  }

  @TestMethod
  public describesASignedInstallerPackageInPlaceOfTheDiskImageForAnAppThatNamesAFolder(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("macos", "arm64", true), true, null, false, PackageConfigurationTests.ROOT,
      PackageConfigurationTests.FOLDERED);

    const json = PackageConfigurationTests.read(configuration);

    Assert.isFalse(json.hasField("dmg"));
    Assert.areEqual(JSON.stringify({ installLocation: "/Applications/Sample Makers", isRelocatable: false, overwriteAction: "upgrade", allowAnywhere: false, allowCurrentUserHome: false,
      allowRootDirectory: true, scripts: path.join(PackageConfigurationTests.ROOT, "_build", "package", "mac-installer-scripts") }), JSON.stringify(json.readValue("pkg")));
    Assert.areEqual(JSON.stringify([{ target: "pkg", arch: ["arm64"] }, { target: "zip", arch: ["arm64"] }]), JSON.stringify(json.readObject("mac").readValue("target")));
    Assert.isTrue(json.readObject("mac").readBoolean("notarize"));
    Assert.areEqual("SampleApp-1.2.3-macos-arm64.pkg,SampleApp-1.2.3-macos-arm64.zip", configuration.fileNames.join(","));
  }

  @TestMethod
  public describesADebianPackageWhoseScriptsAndProfileComeFromTheFolderedTemplates(): void {
    const json = PackageConfigurationTests.read(PackageConfigurationTests.create(new PackageTarget("linux", "x64", true), false, null, false, PackageConfigurationTests.ROOT,
      PackageConfigurationTests.FOLDERED));
    Assert.areEqual("Keeps samples|Sample App keeps samples in order.",
      `${json.readObject("linux").readString("synopsis")}|${json.readObject("linux").readString("description")}`);
    const templates = path.join(PackageConfigurationTests.ROOT, "_build", "package", "debian-templates");

    Assert.areEqual(JSON.stringify({ maintainer: "Sample", recommends: ["libappindicator3-1", "pkexec | policykit-1"], afterInstall: path.join(templates, "after-install.tpl"), afterRemove: path.join(templates, "after-remove.tpl"),
      appArmorProfile: path.join(templates, "apparmor-profile.tpl") }), JSON.stringify(json.readValue("deb")));
    Assert.areEqual(JSON.stringify([{ target: "AppImage", arch: ["x64"] }, { target: "deb", arch: ["x64"] }]), JSON.stringify(json.readObject("linux").readValue("target")));
  }

  @TestMethod
  public async writesElectronBuildersDebianTemplatesWithTheirPathsInTheFolderAsync(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const configuration = PackageConfigurationTests.create(new PackageTarget("linux", "x64", true), false, null, false, root.path, PackageConfigurationTests.FOLDERED);

    await configuration.writeAsync(path.join(root.path, "_build", "package", "electron-builder.json"));

    for (const file of ["after-install.tpl", "after-remove.tpl", "apparmor-profile.tpl"]) {
      const original = await readFile(path.join(PackageConfiguration.locateBuilderTemplates(), file), "utf8");
      const written = await readFile(path.join(root.path, "_build", "package", "debian-templates", file), "utf8");
      const linked = file === "apparmor-profile.tpl" ? original
        : `${original}${PackageConfigurationTests.describeTemplateAddition(file)}`.replaceAll("'/opt/${sanitizedProductName}/${executable}'",
          "'/opt/${sanitizedProductName}/resources/bin/${executable}'");
      Assert.areEqual(linked.replaceAll("/opt/${sanitizedProductName}/", "/opt/Sample Makers/${sanitizedProductName}/"), written, file);
      Assert.isTrue(written.includes("/opt/Sample Makers/${sanitizedProductName}/"), file);
    }
  }

  @TestMethod
  public async installsAPolkitActionForTheUpdateInstallerAndRemovesItWithThePackageAsync(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const configuration = PackageConfigurationTests.create(new PackageTarget("linux", "x64", true), false, null, false, root.path, PackageConfigurationTests.FOLDERED);

    await configuration.writeAsync(path.join(root.path, "_build", "package", "electron-builder.json"));

    const templates = path.join(root.path, "_build", "package", "debian-templates");
    const installed = await readFile(path.join(templates, "after-install.tpl"), "utf8");
    const removed = await readFile(path.join(templates, "after-remove.tpl"), "utf8");
    for (const line of [
      "if [ -d '/usr/share/polkit-1/actions' ]; then",
      "  cat > '/usr/share/polkit-1/actions/com.example.sample.update.policy' <<'NOLDOVA_UPDATE_POLICY'",
      "  <action id=\"com.example.sample.update\">",
      "    <description>Install an update of Sample App</description>",
      "    <message>Installing the Sample App update needs an administrator's permission.</message>",
      "      <allow_active>auth_admin</allow_active>",
      "    <annotate key=\"org.freedesktop.policykit.exec.path\">/opt/Sample Makers/${sanitizedProductName}/resources/linux-update-install</annotate>",
      "NOLDOVA_UPDATE_POLICY",
      "  chmod 0644 '/usr/share/polkit-1/actions/com.example.sample.update.policy'"
    ])
      Assert.isTrue(installed.split("\n").includes(line), line);
    Assert.isTrue(removed.endsWith("\nrm -f '/usr/share/polkit-1/actions/com.example.sample.update.policy'\n"), removed);
  }

  @TestMethod
  public namesTheUpdatesPolkitActionInLowercaseAndEscapesTheAppsNameInIt(): void {
    const policy = Resources.formatDebianUpdatePolicy("Com.Example_Sample App", "Tom & <Jerry>");

    Assert.areEqual("com.example-sample-app.update", Resources.formatDebianUpdateActionId("Com.Example_Sample App"));
    Assert.isTrue(policy.includes("<action id=\"com.example-sample-app.update\">"), policy);
    Assert.isTrue(policy.includes("<description>Install an update of Tom &amp; &lt;Jerry&gt;</description>"), policy);
  }

  @TestMethod
  public refusesATemplateThatPlacesNothingUnderOpt(): void {
    const refusal = Assert.throws(() => PackageConfiguration.placeDebianTemplate("profile \"/usr/lib/${executable}\"", "apparmor-profile.tpl", "Sample Makers"), BuildException);

    Assert.areEqual("electron-builder's Debian template apparmor-profile.tpl names no /opt/${sanitizedProductName}/, so the package can't move its paths into /opt/Sample Makers.",
      refusal.message);
  }

  @TestMethod
  public refusesAScriptTemplateThatLinksNoProgram(): void {
    const refusal = Assert.throws(() => PackageConfiguration.placeDebianTemplate("ln -sf '/usr/lib/${executable}' '/usr/bin/${executable}'", "/templates/after-remove.tpl", null),
      BuildException);

    Assert.areEqual("electron-builder's Debian template /templates/after-remove.tpl links no '/opt/${sanitizedProductName}/${executable}', so the package can't link /usr/bin to its "
      + "command line in its place.", refusal.message);
  }

  @TestMethod
  public async givesAMacPackageTheCameraAndTheMicrophoneItsModulesDeclare(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const create = (permissions: readonly string[]): PackageConfiguration => new PackageConfiguration(root.path, PackageConfigurationTests.AGENTS_PRODUCT, "1.2.3", new PackageTarget("macos", "arm64"),
      path.join(root.path, "stage"), path.join(root.path, "out"), path.join(root.path, "electron"), "44.5.1", true, null, true, PackageConfigurationTests.METADATA, permissions);
    const file = new PackageLayout(root.path).macEntitlements;

    await create(["Camera", "Microphone", "ClipboardRead"]).writeAsync(new PackageLayout(root.path).configuration);
    const both = await readFile(file, "utf8");
    await create(["Microphone"]).writeAsync(new PackageLayout(root.path).configuration);
    const one = await readFile(file, "utf8");
    const mac = PackageConfigurationTests.read(create(["Microphone"])).readObject("mac");
    const none = PackageConfigurationTests.read(create(["ClipboardRead"])).readObject("mac");

    Assert.isTrue(both.includes("com.apple.security.cs.allow-jit") && both.trimEnd().endsWith("</plist>"));
    Assert.areEqual("true,true,false,true", [both, one].flatMap(u => ["com.apple.security.device.camera", "com.apple.security.device.audio-input"].map(v => u.includes(`<key>${v}</key>\n  <true/>`))).join(","));
    Assert.areEqual(file, mac.readString("entitlements"));
    Assert.areEqual(file, mac.readString("entitlementsInherit"));
    Assert.areEqual("{\"NSMicrophoneUsageDescription\":\"Websites you allow can use your microphone.\"}", JSON.stringify(mac.readValue("extendInfo")));
    Assert.isFalse(none.hasField("extendInfo"));
    Assert.isTrue(none.readString("entitlements").endsWith(path.join("assets", "macos", "entitlements.plist")));
  }

  @TestMethod
  public async givesAMacPackageTheReasonForTheLocalNetworkOnlyInAnAppWithoutAgentsThatShowsWebPages(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const browser = ProductIdentity.fromManifest(JsonReader.fromValue({ desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, browserModule: "browser" } } }));
    const readReasons = (product: ProductIdentity, permissions: readonly string[], hasWebViews: boolean = true): string => {
      const mac = PackageConfigurationTests.read(new PackageConfiguration(root.path, product, "1.2.3", new PackageTarget("macos", "arm64"), path.join(root.path, "stage"),
        path.join(root.path, "out"), path.join(root.path, "electron"), "44.5.1", true, null, hasWebViews, PackageConfigurationTests.METADATA, permissions)).readObject("mac");
      if (!mac.hasField("extendInfo"))
        return String.empty;
      const info = mac.readObject("extendInfo");
      Assert.areEqual(!Object.isNull(product.browserModule), info.hasField("CFBundleURLTypes"));
      return JSON.stringify(mac.readValue("extendInfo"), (key, value: unknown) => ["CFBundleURLTypes", "CFBundleDocumentTypes"].includes(key) ? undefined : value);
    };

    Assert.areEqual([
      "{\"NSLocalNetworkUsageDescription\":\"This lets you open pages on your own network, like your router's.\"}",
      "{\"NSCameraUsageDescription\":\"Websites you allow can use your camera.\",\"NSLocalNetworkUsageDescription\":\"This lets you open pages on your own network, like your router's.\"}",
      "{\"NSLocalNetworkUsageDescription\":\"This lets you open pages on your own network, like your router's.\"}",
      String.empty,
      String.empty
    ].join("|"), [readReasons(browser, []), readReasons(browser, ["Camera"]), readReasons(PackageConfigurationTests.PRODUCT, []), readReasons(PackageConfigurationTests.PRODUCT, [], false),
      readReasons(PackageConfigurationTests.AGENTS_PRODUCT, [])].join("|"));
  }

  @TestMethod
  public describesASignedMacPackageWithItsHardenedRuntimeAndNotarization(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("macos", "arm64"), true, null, false);

    const json = PackageConfigurationTests.read(configuration);
    const mac = json.readObject("mac");

    Assert.isTrue(json.readBoolean("forceCodeSigning"));
    Assert.isTrue(json.readObject("dmg").readBoolean("sign"));
    Assert.isTrue(mac.readBoolean("hardenedRuntime"));
    Assert.isTrue(mac.readBoolean("notarize"));
    Assert.isTrue(mac.readString("entitlements").endsWith(path.join("assets", "macos", "entitlements.plist")));
    Assert.areEqual(mac.readString("entitlements"), mac.readString("entitlementsInherit"));
    Assert.isFalse(json.readObject("electronFuses").hasField("resetAdHocDarwinSignature"));
    Assert.areEqual(JSON.stringify([{ target: "dmg", arch: ["arm64"] }, { target: "zip", arch: ["arm64"] }]), JSON.stringify(mac.readValue("target")));
    Assert.areEqual(JSON.stringify([{ from: path.join(PackageConfigurationTests.ROOT, "_build", "package", "command", "sample-app"), to: "bin/sample-app" }]),
      JSON.stringify(mac.readValue("extraResources")));
  }

  @TestMethod
  public resetsTheAdHocSignatureOfAnUnsignedMacPackage(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("macos", "x64"), false, null, false);

    const json = PackageConfigurationTests.read(configuration);

    Assert.isTrue(json.readObject("electronFuses").readBoolean("resetAdHocDarwinSignature"));
    Assert.isFalse(json.hasField("dmg"));
    Assert.isFalse(json.readObject("mac").hasField("hardenedRuntime"));
    Assert.isTrue(json.readObject("mac").readString("icon").endsWith("icon-dock-512.png"));
  }

  @TestMethod
  public describesALinuxAppImageAndTurnsCookieEncryptionOnForWebViews(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("linux", "arm64"), false, null, true);

    const json = PackageConfigurationTests.read(configuration);
    const linux = json.readObject("linux");

    Assert.isTrue(json.readObject("electronFuses").readBoolean("enableCookieEncryption"));
    Assert.areEqual("1.0.3", json.readObject("toolsets").readString("appimage"));
    Assert.areEqual("sample-app|SampleApp-1.2.3-linux-arm64.${ext}", `${linux.readString("executableName")}|${linux.readString("artifactName")}`);
    Assert.areEqual(JSON.stringify({ entry: { Name: "Sample App", StartupWMClass: "com.example.sample" } }), JSON.stringify(linux.readValue("desktop")));
    Assert.isFalse(json.hasField("appImage"));
    Assert.areEqual("Copyright (c) Sample|com.example.sample|Sample App", [json.readString("copyright"), json.readString("appId"), json.readString("productName")].join("|"));
  }

  @TestMethod
  public describesADebianPackageAlongsideTheAppImageNamingItsMaintainerHomepageSummaryDescriptionAndLicense(): void {
    const json = PackageConfigurationTests.read(PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false));

    Assert.areEqual(JSON.stringify([{ target: "AppImage", arch: ["x64"] }, { target: "deb", arch: ["x64"] }]), JSON.stringify(json.readObject("linux").readValue("target")));
    Assert.areEqual("Keeps samples|Sample App keeps samples in order.",
      `${json.readObject("linux").readString("synopsis")}|${json.readObject("linux").readString("description")}`);
    const templates = path.join(PackageConfigurationTests.ROOT, "_build", "package", "debian-templates");

    Assert.areEqual(JSON.stringify({ maintainer: "Sample", recommends: ["libappindicator3-1", "pkexec | policykit-1"], afterInstall: path.join(templates, "after-install.tpl"), afterRemove: path.join(templates, "after-remove.tpl"),
      appArmorProfile: path.join(templates, "apparmor-profile.tpl") }), JSON.stringify(json.readValue("deb")));
    Assert.areEqual(JSON.stringify([{ from: path.join(PackageConfigurationTests.ROOT, "_build", "package", "command", "sample-app"), to: "bin/sample-app" },
      { from: path.join(PackageConfigurationTests.ROOT, "_build", "package", "command", "linux-update-install"), to: "linux-update-install" }]),
      JSON.stringify(json.readObject("linux").readValue("extraResources")));
    Assert.areEqual(JSON.stringify({ homepage: "https://github.com/example/sample-app", license: "MIT" }), JSON.stringify(json.readValue("extraMetadata")));
  }

  @TestMethod
  public declaresBothWebSchemesForTheBrowserWithoutChangingTheNewWindowAction(): void {
    for (const manyWindows of [false, true]) {
      const product = ProductIdentity.fromManifest(JsonReader.fromValue({
        desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, browserModule: "browser", manyWindows } }
      }));
      const config = (target: PackageTarget): JsonReader => PackageConfigurationTests.read(
        PackageConfigurationTests.create(target, false, null, true, PackageConfigurationTests.ROOT, product));
      const mac = config(new PackageTarget("macos", "arm64")).readObject("mac").readObject("extendInfo");
      const windows = config(new PackageTarget("windows", "x64")).readObject("nsis");
      const linux = config(new PackageTarget("linux", "x64"));

      Assert.areEqual(JSON.stringify([{ CFBundleURLName: "com.example.sample", CFBundleTypeRole: "Viewer", CFBundleURLSchemes: ["http", "https"] }]),
        JSON.stringify(mac.readValue("CFBundleURLTypes")));
      Assert.areEqual(JSON.stringify([{ CFBundleTypeName: "Web page", CFBundleTypeRole: "Viewer", LSHandlerRank: "Alternate", LSItemContentTypes: ["public.html", "public.xhtml"] }]),
        JSON.stringify(mac.readValue("CFBundleDocumentTypes")));
      Assert.isTrue(windows.readString("include").endsWith(path.join("assets", "installer", "browser.nsh")));
      Assert.areEqual("--open-web-link --", linux.readObject("linux").readStringArray("executableArgs").join(" "));
      for (const format of ["deb", "appImage"]) {
        const desktop = linux.readObject(format).readObject("desktop");
        const entry = desktop.readObject("entry");
        const program = format === "deb" ? '"/opt/Sample App/sample-app"' : "AppRun";
        Assert.areEqual("x-scheme-handler/http;x-scheme-handler/https;text/html;application/xhtml+xml;", entry.readString("MimeType"));
        Assert.isFalse(entry.hasField("Exec"));
        Assert.areEqual(manyWindows, desktop.hasField("desktopActions"));
        if (manyWindows)
          Assert.areEqual(`${program} --new-window`, desktop.readObject("desktopActions").readObject("new-window").readString("Exec"));
      }
    }
  }

  @TestMethod
  public givesAManyWindowsAppsLinuxEntriesANewWindowActionForTheDebianPackageAndTheAppImage(): void {
    const product = ProductIdentity.fromManifest(JsonReader.fromValue({ desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, manyWindows: true } } }));

    const json = PackageConfigurationTests.read(PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false, PackageConfigurationTests.ROOT, product));

    const entry = { Name: "Sample App", StartupWMClass: "com.example.sample", Actions: "new-window;" };

    Assert.isFalse(json.readObject("linux").hasField("desktop"));
    Assert.areEqual(JSON.stringify({ entry, desktopActions: { "new-window": { Name: "New Window", Exec: "\"/opt/Sample App/sample-app\" --new-window" } } }),
      JSON.stringify(json.readObject("deb").readValue("desktop")));
    Assert.areEqual("Sample", json.readObject("deb").readString("maintainer"));
    Assert.areEqual(JSON.stringify({ desktop: { entry, desktopActions: { "new-window": { Name: "New Window", Exec: "AppRun --new-window" } } } }), JSON.stringify(json.readValue("appImage")));
  }

  @TestMethod
  public leavesTheQuotesOffANewWindowActionsProgramWithNoSpace(): void {
    const product = ProductIdentity.fromManifest(JsonReader.fromValue({ desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, name: "SampleApp", manyWindows: true } } }));

    const json = PackageConfigurationTests.read(PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false, PackageConfigurationTests.ROOT, product));

    Assert.areEqual("/opt/SampleApp/sample-app --new-window", json.readObject("deb").readObject("desktop").readObject("desktopActions").readObject("new-window").readString("Exec"));
  }

  @TestMethod
  public namesTheProductsWebsiteAsTheDebianPackagesHomepageWhenItHasOne(): void {
    const manifest = JsonReader.fromValue({ desktop: { product: { ...PackageConfigurationTests.PRODUCT_FIELDS, about: { website: "https://sample.example" } } } });
    const root = PackageConfigurationTests.ROOT;
    const configuration = new PackageConfiguration(root, ProductIdentity.fromManifest(manifest), "1.2.3", new PackageTarget("linux", "arm64"), path.join(root, "stage"), path.join(root, "out"),
      path.join(root, "electron"), "44.5.1", false, null, false, PackageConfigurationTests.METADATA);

    Assert.areEqual(JSON.stringify({ homepage: "https://sample.example", license: "MIT" }), JSON.stringify(PackageConfigurationTests.read(configuration).readValue("extraMetadata")));
  }

  @TestMethod
  public shipsTheAppsLicenseItsDictionariesWindowAndThirdPartyLicenses(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false);

    const [license, electron, chromium, fonts, ...others] = PackageConfigurationTests.read(configuration).readObjectArray("extraResources").map(t => t.toJson());

    Assert.areEqual(JSON.stringify({ from: path.join(PackageConfigurationTests.ROOT, "LICENSE"), to: "licenses/LICENSE" }), JSON.stringify(license));
    Assert.areEqual(JSON.stringify([
      { from: path.join(PackageConfigurationTests.ROOT, "electron", "LICENSE"), to: "licenses/LICENSE.electron.txt" },
      { from: path.join(PackageConfigurationTests.ROOT, "electron", "LICENSES.chromium.html"), to: "licenses/LICENSES.chromium.html" }
    ]), JSON.stringify([electron, chromium]));
    Assert.areEqual(JSON.stringify(["licenses", ["*.txt"]]), JSON.stringify([fonts?.["to"], fonts?.["filter"]]));
    Assert.isTrue(String(fonts?.["from"]).endsWith(path.join("assets", "licenses", "fonts")), String(fonts?.["from"]));
    Assert.areEqual(JSON.stringify([
      { from: path.join(PackageConfigurationTests.ROOT, "assets", "dictionaries"), to: "licenses", filter: ["*.txt"] },
      { from: path.join(PackageConfigurationTests.ROOT, "stage", "_build", "window", "3rdpartylicenses.txt"), to: "licenses/window-third-party.txt" },
      { from: path.join(PackageConfigurationTests.ROOT, "_build", "package", "runtime-third-party.txt"), to: "licenses/runtime-third-party.txt" }
    ]), JSON.stringify(others));
  }

  @TestMethod
  public shipsABackgroundProgramOnlyWhenOneWasBuilt(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false);
    const program = path.join(PackageConfigurationTests.ROOT, "background", "sample-background");

    const without = JSON.stringify(configuration.toJson([])["extraResources"]);
    const withProgram = configuration.toJson([], program)["extraResources"];

    Assert.isFalse(without.includes("background"), without);
    Assert.isTrue(Array.isArray(withProgram));
    Assert.areEqual(JSON.stringify({ from: program, to: "background/sample-background" }), JSON.stringify(Array.isArray(withProgram) ? withProgram.at(-1) : null));
  }

  @TestMethod
  public namesTheTargetsPackageFiles(): void {
    const configuration = PackageConfigurationTests.create(new PackageTarget("macos", "arm64"), false, null, false);

    Assert.areEqual("SampleApp-1.2.3-macos-arm64.dmg,SampleApp-1.2.3-macos-arm64.zip", configuration.fileNames.join(","));
  }

  @TestMethod
  public tellsWhetherAFileHasOneOfTheExtensionsWhateverItsCase(): void {
    Assert.isTrue(PackageConfiguration.hasExtension("Sample.EXE", [".exe", ".dll"]));
    Assert.isTrue(PackageConfiguration.hasExtension(path.join("folder", "pty.node"), [".node"]));
    Assert.isFalse(PackageConfiguration.hasExtension("Sample.cmd", [".exe", ".dll"]));
  }

  @TestMethod
  public async writesTheConfigurationAndTheWindowsCommand(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const configuration = PackageConfigurationTests.create(new PackageTarget("windows", "x64"), false, null, false, root.path);
    const file = path.join(root.path, "_build", "package", "electron-builder.json");

    await configuration.writeAsync(file, ["node_modules/sample/helper.exe"]);

    const json = JsonReader.parse(await readFile(file, "utf8"));
    const command = await readFile(path.join(root.path, "_build", "package", "command", "sample-app.cmd"), "utf8");
    Assert.areEqual(JSON.stringify(["**/*.node", "node_modules/sample/helper.exe"]), JSON.stringify(json.readStringArray("asarUnpack")));
    Assert.areEqual(["@echo off", "setlocal", "set ELECTRON_RUN_AS_NODE=1",
      "\"%~dp0..\\Sample App.exe\" \"%~dp0..\\resources\\app.asar\\node_modules\\@noldova\\desktop.cli\\services\\cli-entry.js\" %*", "exit /b %ERRORLEVEL%", String.empty]
      .join("\r\n"), command);
    Assert.isFalse(existsSync(path.join(root.path, "_build", "package", "command", "sample-app")));
  }

  @TestMethod
  public async writesTheConfigurationAndAnExecutableMacCommand(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const configuration = PackageConfigurationTests.create(new PackageTarget("macos", "arm64"), false, null, false, root.path);
    const file = path.join(root.path, "_build", "package", "electron-builder.json");

    await configuration.writeAsync(file);

    const command = await readFile(path.join(root.path, "_build", "package", "command", "sample-app"), "utf8");
    Assert.isTrue(command.startsWith("#!/bin/sh\n"), command);
    Assert.isTrue(command.endsWith("exec \"$resources/../MacOS/Sample App\" \"$resources/app.asar/node_modules/@noldova/desktop.cli/services/cli-entry.js\" \"$@\"\n"), command);
    Assert.areEqual(JSON.stringify(["**/*.node"]), JSON.stringify(JsonReader.parse(await readFile(file, "utf8")).readStringArray("asarUnpack")));
    Assert.isFalse(existsSync(path.join(root.path, "_build", "package", "command", "sample-app.cmd")));
    Assert.isFalse(existsSync(path.join(root.path, "_build", "package", "mac-installer-scripts")));
  }

  @TestMethod
  public async writesAnExecutablePostinstallThatGivesTheInstalledAppToThePersonAtTheMacsScreenAsync(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const configuration = PackageConfigurationTests.create(new PackageTarget("macos", "arm64", true), false, null, false, root.path, PackageConfigurationTests.FOLDERED);

    await configuration.writeAsync(path.join(root.path, "_build", "package", "electron-builder.json"));

    const postinstall = path.join(root.path, "_build", "package", "mac-installer-scripts", "postinstall");
    Assert.areEqual([
      "#!/bin/sh",
      "set -u",
      "folder=\"${3%/}\"'/Applications/Sample Makers'",
      "application=\"$folder/\"'Sample App.app'",
      "[ -d \"$application\" ] || exit 0",
      "user=$(/usr/bin/stat -f %Su /dev/console)",
      "case $user in",
      "  ''|root|loginwindow|_mbsetupuser) exit 0 ;;",
      "esac",
      "/usr/sbin/dseditgroup -o checkmember -m \"$user\" admin >/dev/null 2>&1 || exit 0",
      "group=$(/usr/bin/id -gn \"$user\") || exit 0",
      "/usr/sbin/chown -R \"$user:$group\" \"$application\" || { /usr/sbin/chown -R root:wheel \"$application\"; exit 0; }",
      "/usr/sbin/chown root:admin \"$folder\" && /bin/chmod 775 \"$folder\"",
      "exit 0",
      ""
    ].join("\n"), await readFile(postinstall, "utf8"));
    Assert.isTrue(process.platform === "win32" || ((await stat(postinstall)).mode & 0o777) === 0o755);
  }

  @TestMethod
  public quotesTheInstallFolderAndTheAppNameForTheShell(): void {
    const script = Resources.formatMacPostinstallScript("Bob's Tools", "Bob's App");

    Assert.isTrue(script.includes("folder=\"${3%/}\"'/Applications/Bob'\\''s Tools'\n"), script);
    Assert.isTrue(script.includes("application=\"$folder/\"'Bob'\\''s App.app'\n"), script);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async runsThePostinstallToItsEndWithoutFailingTheInstallAsync(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const scripts = path.join(root.path, "scripts");
    const volume = path.join(root.path, "volume");
    const application = path.join(volume, "Applications", "Bob's Tools", "Bob's App.app");
    await mkdir(scripts);
    await writeFile(path.join(scripts, "postinstall"), Resources.formatMacPostinstallScript("Bob's Tools", "Bob's App"));
    const postinstall = new PostinstallRunFixture(path.join(scripts, "postinstall"), volume);

    Assert.areEqual(String.empty, await postinstall.runAsync());
    await mkdir(path.join(application, "Contents"), { recursive: true });
    await writeFile(path.join(application, "Contents", "Info.plist"), "plist");
    Assert.areEqual(String.empty, await postinstall.runAsync());
    Assert.areEqual("plist", await readFile(path.join(application, "Contents", "Info.plist"), "utf8"));
  }

  @TestMethod
  public async writesTheConfigurationALinuxCommandAndTheDebianTemplatesLinkingTheCommandLine(): Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    const configuration = PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false, root.path);
    const file = path.join(root.path, "_build", "package", "electron-builder.json");

    await configuration.writeAsync(file);

    const command = await readFile(path.join(root.path, "_build", "package", "command", "sample-app"), "utf8");
    const installer = path.join(root.path, "_build", "package", "command", "linux-update-install");
    Assert.isTrue(existsSync(file));
    Assert.isTrue((await readFile(installer, "utf8")).startsWith("#!/bin/sh\nset -eu\n"));
    Assert.isTrue(process.platform === "win32" || ((await stat(installer)).mode & 0o777) === 0o755);
    Assert.isTrue(command.startsWith("#!/bin/sh\n"), command);
    Assert.isTrue(command.endsWith("exec \"$resources/../sample-app\" \"$resources/app.asar/node_modules/@noldova/desktop.cli/services/cli-entry.js\" \"$@\"\n"), command);
    Assert.isTrue(command.includes("export ELECTRON_RUN_AS_NODE=1\n"), command);
    for (const name of ["after-install.tpl", "after-remove.tpl", "apparmor-profile.tpl"]) {
      const original = await readFile(path.join(PackageConfiguration.locateBuilderTemplates(), name), "utf8");
      const written = await readFile(path.join(root.path, "_build", "package", "debian-templates", name), "utf8");
      Assert.areEqual(name === "apparmor-profile.tpl" ? original
        : `${original}${PackageConfigurationTests.describeTemplateAddition(name)}`.replaceAll("'/opt/${sanitizedProductName}/${executable}'",
          "'/opt/${sanitizedProductName}/resources/bin/${executable}'"), written, name);
      Assert.areEqual(name !== "apparmor-profile.tpl", written.includes("'/opt/${sanitizedProductName}/resources/bin/${executable}'"), name);
      Assert.isFalse(written.includes("'/opt/${sanitizedProductName}/${executable}'"), name);
    }
  }

  @TestMethod
  @PlatformFixture.linuxOnly()
  public async refusesArgumentsTheDebianUpdateInstallerCannotTrustAndLeavesNothingAsync(): Promise<void> {
    await PackageConfigurationTests.withUpdateInstallerAsync(async (folder, runAsync) => {
      const file = path.join(folder, "update.deb");
      await writeFile(file, "the package");
      const hash = createHash("sha512").update("the package").digest("hex");
      const size = String("the package".length);
      const cases: readonly (readonly string[])[] = [
        [],
        [file],
        [file, hash],
        [file, hash, size, "extra"],
        [file, hash.toUpperCase(), size],
        [file, hash.slice(1), size],
        [file, `${hash.slice(1)}g`, size],
        [file, `${hash.slice(1)} `, size],
        [file, hash, String.empty],
        [file, hash, "0"],
        [file, hash, `0${size}`],
        [file, hash, `${size}x`],
        [file, hash, `-${size}`]
      ];

      const codes: number[] = [];
      for (const args of cases)
        codes.push(await runAsync(args));

      Assert.areEqual(JSON.stringify(cases.map(() => 64)), JSON.stringify(codes));
    });
  }

  @TestMethod
  @PlatformFixture.linuxOnly()
  public async refusesOnItsOwnCopyAnythingButTheCheckedPackageAndRemovesTheCopyAsync(): Promise<void> {
    await PackageConfigurationTests.withUpdateInstallerAsync(async (folder, runAsync) => {
      const target = `${folder}${"/.".repeat(8)}/checked.deb`;
      const content = "the checked package".padEnd(target.length, ".");
      const file = path.join(folder, "update.deb");
      await writeFile(file, content);
      const checked = createHash("sha512").update(content).digest("hex");
      const size = String(content.length);
      await writeFile(path.join(folder, "checked.deb"), content);
      const link = path.join(folder, "link.deb");
      Assert.isTrue(path.isAbsolute(target) && target.length === content.length, target);
      await symlink(target, link);
      const directory = path.join(folder, "directory.deb");
      await mkdir(directory);
      const swapped = path.join(folder, "swapped.deb");
      await writeFile(swapped, "the swapped package".padEnd(target.length, "."));
      const cases: readonly (readonly string[])[] = [
        [link, checked, size],
        [directory, checked, size],
        [path.join(folder, "missing.deb"), checked, size],
        [file, checked, String(Number(size) + 1)],
        [swapped, checked, size]
      ];

      const codes: number[] = [];
      for (const args of cases)
        codes.push(await runAsync(args));

      Assert.areEqual(JSON.stringify(cases.map(() => 65)), JSON.stringify(codes));
    });
  }

  @TestMethod
  @PlatformFixture.linuxOnly()
  public async stopsCopyingAFileThatNeverEndsAtItsLimitAsync(): Promise<void> {
    await PackageConfigurationTests.withUpdateInstallerAsync(async (folder, runAsync, installer) => {
      const fifo = path.join(folder, "update.deb");
      await promisify(execFile)("mkfifo", [fifo]);
      const limited = path.join(folder, "limited-update-install");
      const script = await readFile(installer, "utf8");
      Assert.isTrue(script.includes("/usr/bin/timeout 300 "), script);
      await writeFile(limited, script.replace("/usr/bin/timeout 300 ", "/usr/bin/timeout 1 "), { mode: 0o755 });

      const code = await runAsync([fifo, "a".repeat(128), "1"], limited);

      Assert.areEqual(65, code);
    });
  }

  @TestMethod
  @PlatformFixture.linuxOnly()
  public async reportsADpkgThatFailsOnTheCheckedCopyAndRemovesTheCopyAsync(): Promise<void> {
    await PackageConfigurationTests.withUpdateInstallerAsync(async (folder, runAsync) => {
      const file = path.join(folder, "update.deb");
      await writeFile(file, "not a Debian archive");

      const code = await runAsync([file, createHash("sha512").update("not a Debian archive").digest("hex"), String("not a Debian archive".length)]);

      Assert.areEqual(66, code);
    });
  }

  private static async withUpdateInstallerAsync(test: (folder: string, runAsync: (args: readonly string[], program?: string) => Promise<number>, installer: string) => Promise<void>):
    Promise<void> {
    await using root = await PackageConfigurationTests.createRootAsync();
    await PackageConfigurationTests.create(new PackageTarget("linux", "x64"), false, null, false, root.path).writeAsync(path.join(root.path, "_build", "package", "electron-builder.json"));
    const installer = path.join(root.path, "_build", "package", "command", "linux-update-install");
    const copies = async (): Promise<string> => JSON.stringify((await readdir("/tmp")).filter(t => t.startsWith("noldova-desktop-update.")).sort());
    const before = await copies();
    const folder = path.join(root.path, "packages");
    await mkdir(folder);
    await test(folder, async (args, program = installer) => {
      try {
        await promisify(execFile)(program, [...args]);
        return 0;
      }
      catch (error) {
        return error instanceof Error && "code" in error && Object.isNumber(error.code) ? error.code : -1;
      }
    }, installer);
    Assert.areEqual(before, await copies());
  }

  private static describeTemplateAddition(file: string): string {
    if (file === "after-install.tpl")
      return Resources.formatDebianUpdatePolicyInstall("com.example.sample", "Sample App");
    return file === "after-remove.tpl" ? Resources.formatDebianUpdatePolicyRemove("com.example.sample") : String.empty;
  }

  private static create(target: PackageTarget, isSigned: boolean, publisher: string | null, hasWebViews: boolean, root: string = PackageConfigurationTests.ROOT,
    product: ProductIdentity = PackageConfigurationTests.PRODUCT): PackageConfiguration {
    return new PackageConfiguration(root, product, "1.2.3", target, path.join(root, "stage"), path.join(root, "out"), path.join(root, "electron"), "44.5.1",
      isSigned, publisher, hasWebViews, PackageConfigurationTests.METADATA);
  }

  private static read(configuration: PackageConfiguration): JsonReader {
    return JsonReader.parse(JSON.stringify(configuration.toJson([])));
  }

  private static async createRootAsync(): Promise<{ path: string } & AsyncDisposable> {
    const folder = await FolderCreation.createTemporaryAsync("package-configuration-");
    return { path: folder, [Symbol.asyncDispose]: () => rm(folder, { recursive: true, force: true }) };
  }
}
