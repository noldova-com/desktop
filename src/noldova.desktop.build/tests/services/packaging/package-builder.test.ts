/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import type { IBuilderRun } from "../../../src/interfaces/i-builder-run.js";
import { PackageBuilder } from "../../../src/services/packaging/package-builder.js";
import { PackageConfiguration } from "../../../src/services/packaging/package-configuration.js";
import { ProgramRunFixture } from "../../fixtures/program-run.fixture.js";

@TestClass
export class PackageBuilderTests {
  private static readonly ENTRY: string = "[Desktop Entry]\nName=Sample App\nExec=\"/opt/Sample App/sample-app\" %U\nIcon=sample-app\n";

  @TestMethod
  public passesTheConfigurationAndPublishesNothing(): void {
    const options = PackageBuilder.formatOptions(["/app/_build/package/electron-builder.json", "Sample Makers"]);
    const bare = PackageBuilder.formatOptions([]);

    Assert.areEqual("/app/_build/package/electron-builder.json never", `${String(options.config)} ${String(options.publish)}`);
    Assert.areEqual(String.empty, bare.config);
  }

  @TestMethod
  public movesTheDebianPackagesAppAndItsDesktopEntryIntoTheFolder(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      const packageArguments = ["--name", "sample-app", "/app/out/linux-unpacked/=/opt/Sample App", "/app/icons/512.png=/usr/share/icons/hicolor/512x512/apps/sample-app.png",
        `${desktopFile}=/usr/share/applications/sample-app.desktop`];

      const isDone = await PackageBuilder.formatOptions(["config.json", "Sample Makers"]).effectiveOptionComputed([packageArguments, desktopFile]);

      Assert.isFalse(isDone);
      Assert.areEqual("/app/out/linux-unpacked/=/opt/Sample Makers/Sample App", packageArguments[2]);
      Assert.areEqual("/app/icons/512.png=/usr/share/icons/hicolor/512x512/apps/sample-app.png", packageArguments[3]);
      Assert.areEqual(PackageBuilderTests.ENTRY.replace("Exec=\"/opt/", "Exec=\"/opt/Sample Makers/"), await readFile(desktopFile, "utf8"));
    });
  }

  @TestMethod
  public movesEveryExecLineOfTheEntryIntoTheFolder(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      const action = "\n[Desktop Action new-window]\nName=New Window\nExec=\"/opt/Sample App/sample-app\" --new-window\n";
      await writeFile(desktopFile, `${PackageBuilderTests.ENTRY}${action}`);

      await new PackageBuilder("Sample Makers").computeAsync([["/app/out/linux-unpacked/=/opt/Sample App"], desktopFile]);

      Assert.areEqual(`${PackageBuilderTests.ENTRY}${action}`.replaceAll("Exec=\"/opt/", "Exec=\"/opt/Sample Makers/"), await readFile(desktopFile, "utf8"));
    });
  }

  @TestMethod
  public movesAnUnquotedExecLineToo(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      await writeFile(desktopFile, "[Desktop Entry]\nExec=/opt/SampleApp/sample-app %U\n");

      await new PackageBuilder("Sample$&Makers").computeAsync([["/app/out/linux-unpacked/=/opt/SampleApp"], desktopFile]);

      Assert.areEqual("[Desktop Entry]\nExec=/opt/Sample$&Makers/SampleApp/sample-app %U\n", await readFile(desktopFile, "utf8"));
    });
  }

  @TestMethod
  public leavesEveryCallAloneForAnAppThatNamesNoFolderOrThatIsNoDebianPackage(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      const packageArguments = ["/app/out/linux-unpacked/=/opt/Sample App"];
      const unmapped = ["--package", "/app/dist/sample-app_1.2.3_amd64.deb"];
      const unnamed = ["/app/out/linux-unpacked/=/opt/Sample App", "--package"];
      const defines = { APP_FILENAME: "sample-app" };

      const results = [
        await new PackageBuilder(null).computeAsync([packageArguments, desktopFile]),
        await new PackageBuilder(null).computeAsync([unmapped, desktopFile]),
        await new PackageBuilder(null).computeAsync([unnamed, desktopFile]),
        await new PackageBuilder("Sample Makers").computeAsync({ args: packageArguments }),
        await new PackageBuilder("Sample Makers").computeAsync([defines, ["!define X"]]),
        await new PackageBuilder("Sample Makers").computeAsync([packageArguments, 42])
      ];

      Assert.areEqual("false,false,false,false,false,false", results.join(","));
      Assert.areEqual("/app/out/linux-unpacked/=/opt/Sample App", packageArguments[0]);
      Assert.areEqual(1, packageArguments.length);
      Assert.areEqual(2, unmapped.length);
      Assert.areEqual(2, unnamed.length);
      Assert.isFalse(existsSync(`${desktopFile}.package-type`));
      Assert.areEqual(PackageBuilderTests.ENTRY, await readFile(desktopFile, "utf8"));
    });
  }

  @TestMethod
  public keepsTheArgumentsOfAnAppThatNamesNoFolderAndAddsOnlyItsPackageType(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      const packageArguments = ["--architecture", "amd64", "--after-install", "/tmp/after-install.sh", "--after-remove", "/tmp/after-remove.sh", "--version", "1.2.3",
        "--package", "/app/dist/sample-app_1.2.3_amd64.deb", "--deb-priority", "optional", "--name", "sample-app",
        "/app/out/linux-unpacked/=/opt/Sample App", `${desktopFile}=/usr/share/applications/sample-app.desktop`];
      const before = [...packageArguments];

      const isDone = await PackageBuilder.formatOptions(["config.json"]).effectiveOptionComputed([packageArguments, desktopFile]);

      Assert.isFalse(isDone);
      Assert.areEqual(JSON.stringify([...before, `${desktopFile}.package-type=/opt/Sample App/resources/package-type`]), JSON.stringify(packageArguments));
      Assert.areEqual(PackageBuilderTests.ENTRY, await readFile(desktopFile, "utf8"));
    });
  }

  @TestMethod
  public placesAFileNamingThePackageTypeInTheResourcesOfTheAppItPackages(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      const deb = ["--package", "/app/dist/sample-app_1.2.3_amd64.deb", "/app/out/linux-unpacked/=/opt/Sample App", `${desktopFile}=/usr/share/applications/sample-app.desktop`];
      const rpm = ["--package", "/app/dist/sample-app-1.2.3.x86_64.rpm", "/app/out/linux-unpacked/=/opt/Sample App"];

      await new PackageBuilder("Sample Makers").computeAsync([deb, desktopFile]);
      const debianType = await readFile(`${desktopFile}.package-type`, "utf8");
      await new PackageBuilder(null).computeAsync([rpm, desktopFile]);

      Assert.areEqual(JSON.stringify(["/app/out/linux-unpacked/=/opt/Sample Makers/Sample App", `${desktopFile}=/usr/share/applications/sample-app.desktop`,
        `${desktopFile}.package-type=/opt/Sample Makers/Sample App/resources/package-type`]), JSON.stringify(deb.slice(2)));
      Assert.areEqual("deb", debianType);
      Assert.areEqual(`${desktopFile}.package-type=/opt/Sample App/resources/package-type`, rpm[3]);
      Assert.areEqual(4, rpm.length);
      Assert.areEqual("rpm", await readFile(`${desktopFile}.package-type`, "utf8"));
    });
  }

  @TestMethod
  public async runsTheBuildersBuildWithItsOptionsAndRefusesExportsWithoutOne(): Promise<void> {
    const runs: string[] = [];
    const exports = { build: async (options: IBuilderRun): Promise<null> => {
      runs.push(`${options.config} ${options.publish}`);
      return null;
    } };

    await PackageBuilder.runAsync(exports, ["/app/_build/package/electron-builder.json"]);
    const refusal = await Assert.throwsAsync(() => PackageBuilder.runAsync({ build: "electron-builder" }, []), BuildException);
    const absent = await Assert.throwsAsync(() => PackageBuilder.runAsync({}, []), BuildException);

    Assert.areEqual("/app/_build/package/electron-builder.json never", runs.join("|"));
    Assert.areEqual("electron-builder exports no build function, so the package cannot be built.", refusal.message);
    Assert.areEqual(refusal.message, absent.message);
  }

  @TestMethod
  public async takesElectronBuilderFromTheAppsRootAndFailsWhereTheAppHasNone(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-builder-root-");
    try {
      const builder = PackageBuilder.locateBuilder(process.cwd());

      Assert.areEqual(path.dirname(fileURLToPath(import.meta.resolve("electron-builder"))), path.dirname(builder));
      Assert.throws(() => PackageBuilder.locateBuilder(folder), Error);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async runsAsAProgramWithTheAppsElectronBuilderAndFailsWhenItExportsNoBuildAsync(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-builder-program-");
    try {
      const builder = path.join(folder, "node_modules", "electron-builder");
      await mkdir(builder, { recursive: true });
      await writeFile(path.join(builder, "package.json"), JSON.stringify({ name: "electron-builder", main: "index.js" }));
      await writeFile(path.join(builder, "index.js"),
        "exports.build = async options => require(\"node:fs\").writeFileSync(\"ran.txt\", options.config + \" \" + options.publish);\n");
      const program = import.meta.resolve("../../../src/services/packaging/package-builder.js");

      const ran = await ProgramRunFixture.runAsync(program, ["/app/_build/package/electron-builder.json"], folder);
      const written = await readFile(path.join(folder, "ran.txt"), "utf8");
      await writeFile(path.join(builder, "index.js"), "exports.version = \"26.16.1\";\n");
      const refused = await ProgramRunFixture.runAsync(program, [], folder);

      Assert.areEqual(0, ran.exitCode, ran.output);
      Assert.areEqual("/app/_build/package/electron-builder.json never", written);
      Assert.areEqual(1, refused.exitCode);
      Assert.isTrue(refused.output.includes("electron-builder exports no build function, so the package cannot be built."), refused.output);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
    }
  }

  @TestMethod
  public async checksTheElectronBuilderWhoseDebianArgumentsAndTemplatesItRewrites(): Promise<void> {
    const library = path.resolve(PackageConfiguration.locateBuilderTemplates(), "..", "..", "package.json");
    const builder = path.resolve(path.dirname(fileURLToPath(import.meta.resolve("electron-builder"))), "..", "package.json");
    const versions: string[] = [];
    for (const manifest of [builder, library])
      versions.push(JsonReader.parse(await readFile(manifest, "utf8")).readString("version"));

    Assert.areEqual("26.16.1 26.16.1", versions.join(" "), "electron-builder moved: check that its Debian package still maps the app to /opt/<product> in fpm's "
      + "arguments and its desktop entry, and that templates/linux after-install.tpl, after-remove.tpl and apparmor-profile.tpl still name /opt/<sanitizedProductName>/, "
      + "then set the version here.");
  }

  @TestMethod
  public refusesAPackageWhoseAppOrDesktopEntryItCantPlace(): Promise<void> {
    return PackageBuilderTests.runAsync(async desktopFile => {
      const unmapped = await Assert.throwsAsync(() => new PackageBuilder("Sample Makers").computeAsync([["/app/out/linux-unpacked/=/usr/lib/Sample App"], desktopFile]),
        BuildException);
      await writeFile(desktopFile, "[Desktop Entry]\nExec=/usr/bin/sample-app\n");
      const unrun = await Assert.throwsAsync(() => new PackageBuilder("Sample Makers").computeAsync([["/app/out/linux-unpacked/=/opt/Sample App"], desktopFile]),
        BuildException);

      for (const refusal of [unmapped, unrun])
        Assert.areEqual(`electron-builder's Debian package arguments map no app folder into /opt, or its desktop entry ${desktopFile} runs no program there, `
          + "so the package can't move them into /opt/Sample Makers.", refusal.message);
    });
  }

  private static async runAsync(test: (desktopFile: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-builder-");
    try {
      const desktopFile = path.join(folder, "sample-app.desktop");
      await writeFile(desktopFile, PackageBuilderTests.ENTRY);
      await test(desktopFile);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
