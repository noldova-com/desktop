/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir, readFile, rename } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { NamedEngineInstall } from "../../../src/services/desktop/named-engine-install.js";
import { NamedEngineFixture } from "../../fixtures/named-engine.fixture.js";

@TestClass
export class NamedEngineInstallTests {
  @TestMethod
  public async installsTheNamedElectronOnceWithItsRecordAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    const output = new PassThrough();
    const install = new NamedEngineInstall(selection, engine.download);

    await install.runAsync(output);
    await install.runAsync(output);

    Assert.areEqual(NamedEngineFixture.ADDRESS, engine.requests.join("|"));
    Assert.areEqual("Installing Electron 44.9.1+sample for linux-x64, as desktop.electron names it...\n", String(output.read()));
    Assert.areEqual("44.9.1+sample", await readFile(path.join(selection.distribution, "version"), "utf8"));
    Assert.areEqual(selection.record, await readFile(path.join(selection.location, "electron.json"), "utf8"));
    Assert.areEqual("dist,electron.json", (await readdir(selection.location)).sort().join());
    Assert.areEqual(path.basename(selection.location), (await readdir(engine.engines)).join());
    Assert.isFalse(existsSync(path.join(engine.path, "node_modules", "electron", "dist")));
  }

  @TestMethod
  public async findsTheProgramWhereEachSystemHasItAsync(): Promise<void> {
    const cases = [
      ["win32", "x64", "electron.exe", NamedEngineFixture.pe(0x8664)],
      ["win32", "arm64", "electron.exe", NamedEngineFixture.pe(0xaa64)],
      ["darwin", "arm64", "Electron.app/Contents/MacOS/Electron", NamedEngineFixture.mach(0x0100000c)]
    ] as const;
    for (const [platform, architecture, file, program] of cases) {
      await using engine = await NamedEngineFixture.createAsync([...NamedEngineFixture.listEntries(NamedEngineFixture.VERSION, program, file),
        { name: "tools/helper", content: program }], platform, architecture);
      const selection = await engine.selectAsync();

      await new NamedEngineInstall(selection, engine.download).runAsync(new PassThrough());

      Assert.isTrue(await selection.isNamedInstalledAsync(), `${platform}-${architecture}`);
      Assert.isTrue(existsSync(path.join(selection.distribution, ...file.split("/"))));
    }
  }

  @TestMethod
  public async refusesAnotherProcessorsHelperThatWindowsCouldRunAsync(): Promise<void> {
    for (const [architecture, own, other, name] of [["x64", 0x8664, 0x14c, "x86"], ["arm64", 0xaa64, 0x8664, "x64"]] as const) {
      await using engine = await NamedEngineFixture.createAsync([...NamedEngineFixture.listEntries(NamedEngineFixture.VERSION, NamedEngineFixture.pe(own), "electron.exe"),
        { name: "tools/helper.exe", content: NamedEngineFixture.pe(other) }], "win32", architecture);
      const selection = await engine.selectAsync();

      const error = await Assert.throwsAsync(() => new NamedEngineInstall(selection, engine.download).runAsync(new PassThrough()), BuildException);

      Assert.isTrue(error.message.includes(`${path.join("tools", "helper.exe")} is ${name}, not an ${architecture}-only PE file`), error.message);
      Assert.areEqual(0, (await readdir(engine.engines)).length);
    }
  }

  @TestMethod
  public async letsOnlyOneOfTwoInstallsWinAndBothUseItAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    const both = Promise.withResolvers<undefined>();
    let arrived = 0;
    const won: boolean[] = [];
    const move = async (source: Parameters<typeof rename>[0], target: Parameters<typeof rename>[1]): Promise<void> => {
      if (++arrived === 2)
        both.resolve(undefined);
      await both.promise;
      await rename(source, target).then(() => won.push(true), (error: unknown) => {
        won.push(false);
        throw error;
      });
    };

    await Promise.all([1, 2].map(() => new NamedEngineInstall(selection, engine.download, move).runAsync(new PassThrough())));

    Assert.areEqual("false,true", won.sort().join());
    Assert.isTrue(await selection.isNamedInstalledAsync());
    Assert.areEqual(path.basename(selection.location), (await readdir(engine.engines)).join());
  }

  @TestMethod
  public async takesAnEmptyFolderThatAppearsBeforeTheMoveAsUnusedAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    const download: typeof fetch = async address => {
      await engine.makeFolderAsync(selection.location);
      return engine.download(address);
    };

    await new NamedEngineInstall(selection, download).runAsync(new PassThrough());

    Assert.isTrue(await selection.isNamedInstalledAsync());
  }

  @TestMethod
  public async refusesAFolderOfAnotherThatAppearsBeforeTheMoveAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    const relative = path.relative(engine.path, selection.location).split(path.sep).join("/");
    const download: typeof fetch = async address => {
      await engine.writeAsync({ [`${relative}/mine`]: "kept" });
      return engine.download(address);
    };

    const error = await Assert.throwsAsync(() => new NamedEngineInstall(selection, download).runAsync(new PassThrough()), BuildException);

    Assert.areEqual(`${selection.location} doesn't hold the record of the Electron that desktop.electron names. Move the folder away, then build again.`, error.message);
    Assert.areEqual("mine", (await readdir(selection.location)).join());
    Assert.areEqual(path.basename(selection.location), (await readdir(engine.engines)).join());
  }

  @TestMethod
  public async leavesNothingInPlaceWhenTheMoveFailsAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    let tries = 0;
    const installAsync = (code: string): Promise<void> => new NamedEngineInstall(selection, engine.download, () => {
      tries++;
      return Promise.reject(Object.assign(new Error("The move failed."), { code }));
    }).runAsync(new PassThrough());

    const other = await Assert.throwsAsync(() => installAsync("EIO"), Error);
    const first = tries;
    const held = await Assert.throwsAsync(() => installAsync("EPERM"), BuildException);

    Assert.areEqual("The move failed.", other.message);
    Assert.areEqual("1,4", [first, tries - first].join());
    Assert.areEqual(`The downloaded Electron couldn't get its place at ${selection.location}, since another program holds its files.`, held.message);
    Assert.isFalse(existsSync(selection.location));
    Assert.areEqual(0, (await readdir(engine.engines)).length);
  }

  @TestMethod
  public async refusesAnElectronThatIsNotTheOneNamedAsync(): Promise<void> {
    const whole = NamedEngineFixture.listEntries();
    const cases = [
      [NamedEngineFixture.listEntries("44.9.1"), "calls itself 44.9.1, not 44.9.1+sample"],
      [NamedEngineFixture.listEntries("v44.9.1+sample"), "calls itself v44.9.1+sample, not 44.9.1+sample"],
      [whole.filter(t => t.name !== "version"), "calls itself nothing, not 44.9.1+sample"],
      [NamedEngineFixture.listEntries(NamedEngineFixture.VERSION, NamedEngineFixture.pe(0x8664)), "is in the PE format, while every program for linux is in the ELF format"],
      [NamedEngineFixture.listEntries(NamedEngineFixture.VERSION, NamedEngineFixture.elf(183)), "arm64"],
      [NamedEngineFixture.listEntries(NamedEngineFixture.VERSION, Buffer.from("#!/bin/sh")), "is missing or no program for linux"],
      [[...whole.filter(t => t.name !== "electron"), { name: "libEGL.so", content: NamedEngineFixture.elf(62) }], "is missing or no program for linux"],
      [whole.filter(t => t.name !== "LICENSE"), "is missing or empty"]
    ] as const;
    for (const [entries, expected] of cases) {
      await using engine = await NamedEngineFixture.createAsync(entries);
      const selection = await engine.selectAsync();

      const error = await Assert.throwsAsync(() => new NamedEngineInstall(selection, engine.download).runAsync(new PassThrough()), BuildException);

      Assert.isTrue(error.message.includes(expected), error.message);
      Assert.areEqual(0, (await readdir(engine.engines)).length);
    }
  }
}
