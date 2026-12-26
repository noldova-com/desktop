/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Writable } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandLineStart } from "@noldova/desktop.electron";

class StartRecord {
  public readonly relayed: (readonly string[])[] = [];
  public readonly exits: number[] = [];
  public appStarts: number = 0;
  public written: string = String.empty;

  public readonly error: Writable = new Writable({
    write: (chunk: Buffer, _encoding, callback): void => {
      this.written += chunk.toString();
      callback();
    }
  });

  public async startAsync(argv: readonly string[], relayAsync: (commandArguments: readonly string[]) => Promise<number>): Promise<void> {
    await CommandLineStart.startAsync(argv, t => {
      this.relayed.push(t);
      return relayAsync(t);
    }, () => {
      this.appStarts++;
      return Promise.resolve();
    }, t => this.exits.push(t), this.error);
  }
}

@TestClass
export class CommandLineStartTests {
  @TestMethod
  public readsTheArgumentsAfterTheFirstCommandLineFlagOnly(): void {
    Assert.isNull(CommandLineStart.readArguments(["/opt/Sample/sample", "--no-sandbox", "status"]));
    Assert.isNull(CommandLineStart.readArguments(["/opt/Sample/sample", "--command-line=status"]));
    Assert.isNull(CommandLineStart.readArguments(["sample", "--open-web-link", "--", "--command-line", "status"]));
    Assert.areEqual("--open-web-link", CommandLineStart.readArguments(["sample", "--command-line", "--open-web-link"])?.join());
    Assert.areEqual(JSON.stringify([]), JSON.stringify(CommandLineStart.readArguments(["/opt/Sample/sample", "--command-line"])));
    Assert.areEqual(JSON.stringify(["status", "--json"]), JSON.stringify(CommandLineStart.readArguments(["/tmp/.mount_Sample/sample", "--no-sandbox", "--command-line", "status", "--json"])));
    Assert.areEqual(JSON.stringify(["echo", "--command-line"]), JSON.stringify(CommandLineStart.readArguments(["electron", "main.js", "--command-line", "echo", "--command-line"])));
  }

  @TestMethod
  public async startsTheAppAndNeitherRelaysNorExitsWithoutTheFlagAsync(): Promise<void> {
    const record = new StartRecord();

    await record.startAsync(["/opt/Sample/sample", "--no-sandbox", "status"], () => Promise.resolve(0));

    Assert.areEqual(1, record.appStarts);
    Assert.areEqual(JSON.stringify([]), JSON.stringify(record.relayed));
    Assert.areEqual(JSON.stringify([]), JSON.stringify(record.exits));
  }

  @TestMethod
  public async relaysTheArgumentsAfterTheFlagAndExitsWithTheRelaysCodeWithoutStartingTheAppAsync(): Promise<void> {
    const record = new StartRecord();

    await record.startAsync(["/tmp/.mount_Sample/sample", "--no-sandbox", "--command-line", "status", "--json"], () => Promise.resolve(3));

    Assert.areEqual(JSON.stringify([["status", "--json"]]), JSON.stringify(record.relayed));
    Assert.areEqual(JSON.stringify([3]), JSON.stringify(record.exits));
    Assert.areEqual(0, record.appStarts);
    Assert.areEqual(String.empty, record.written);
  }

  @TestMethod
  public async exitsWithOneAndSaysWhyWhenTheRelayCannotLoadAsync(): Promise<void> {
    const record = new StartRecord();

    await record.startAsync(["sample", "--command-line", "status"], () => Promise.reject(new Error("Cannot find package '@noldova/context.core'")));

    Assert.areEqual(JSON.stringify([1]), JSON.stringify(record.exits));
    Assert.areEqual(0, record.appStarts);
    Assert.areEqual("The command line could not load: Error: Cannot find package '@noldova/context.core'\n", record.written);
  }

  @TestMethod
  public async exitsWithOneAndSaysWhyWhenTheRelayThrowsAsync(): Promise<void> {
    const record = new StartRecord();

    await record.startAsync(["sample", "--command-line", "status"], () => {
      throw new RangeError("spawnSync failed");
    });

    Assert.areEqual(JSON.stringify([1]), JSON.stringify(record.exits));
    Assert.areEqual("The command line could not load: RangeError: spawnSync failed\n", record.written);
  }
}
