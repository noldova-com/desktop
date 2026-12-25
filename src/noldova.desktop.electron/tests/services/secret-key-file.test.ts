/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";
import { SecretKeyProfileFixture } from "../fixtures/secret-key-profile.fixture.js";
import { SecretKeyFile } from "../../src/services/secret-key-file.js";

@TestClass
export class SecretKeyFileTests {
  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async waitsForNothingWhereTheSystemsKeyringHoldsTheKey(platform: string): Promise<void> {
    const app = new FakeApplicationHost(true, true);
    app.sessionData = null;
    let pauses = 0;

    const isWritten = await new SecretKeyFile(app, platform, () => Promise.resolve(void pauses++)).waitAsync();

    Assert.areEqual("true,0", [isWritten, pauses].join(","));
  }

  @TestMethod
  public async findsWindowsKeyAtOnceInAProfileThatHasIt(): Promise<void> {
    await SecretKeyProfileFixture.useAsync(async profile => {
      const app = new FakeApplicationHost(true, true);
      app.sessionData = profile.folder;
      await profile.writeAsync();
      let pauses = 0;

      const isWritten = await new SecretKeyFile(app, "win32", () => Promise.resolve(void pauses++)).waitAsync();

      Assert.areEqual("true,0", [isWritten, pauses].join(","));
    });
  }

  @TestMethod
  public async waitsOnWindowsUntilTheFileHoldsAWholeKey(): Promise<void> {
    await SecretKeyProfileFixture.useAsync(async profile => {
      const app = new FakeApplicationHost(true, true);
      app.sessionData = profile.folder;
      const contents = ["{\"os_cry", "{}", JSON.stringify({ os_crypt: {} }), JSON.stringify({ os_crypt: { encrypted_key: "" } }), SecretKeyProfileFixture.KEY];
      const pauses: number[] = [];

      const isWritten = await new SecretKeyFile(app, "win32", async t => {
        pauses.push(t);
        await profile.writeAsync(contents.shift());
      }).waitAsync();

      Assert.areEqual("true,250,250,250,250,250", [isWritten, ...pauses].join(","));
    });
  }

  @TestMethod
  public async givesUpOnWindowsAfterThirtySecondsWithoutAKey(): Promise<void> {
    const app = new FakeApplicationHost(true, true);
    app.sessionData = null;
    let waited = 0;

    const isWritten = await new SecretKeyFile(app, "win32", t => Promise.resolve(void (waited += t))).waitAsync();

    Assert.areEqual("false,30000", [isWritten, waited].join(","));
  }
}
