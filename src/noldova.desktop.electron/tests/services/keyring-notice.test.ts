/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeProgramHost } from "../fixtures/fake-program-host.fixture.js";
import { FakeSecretStorageHost } from "../fixtures/fake-secret-storage-host.fixture.js";
import { DeviceState } from "../../src/services/device-state.js";
import { KeyringNotice } from "../../src/services/keyring-notice.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";

class KeyringHarness {
  private readonly platform: string;
  public readonly storage: FakeSecretStorageHost = new FakeSecretStorageHost();
  public readonly store: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly app: FakeApplicationHost = new FakeApplicationHost(true, false);
  public readonly programs: FakeProgramHost = new FakeProgramHost();
  public readonly environment: NodeJS.ProcessEnv = { DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus" };
  public readonly shown: string[] = [];

  public constructor(platform: string = "linux") {
    this.platform = platform;
    this.programs.answers = () => Promise.resolve("(true,)\n");
  }

  public start(): KeyringNotice {
    return new KeyringNotice(this.platform, new ProtectedStorage(this.storage, this.platform), new DeviceState(this.store, () => undefined), this.app.commandLine, this.programs, this.environment);
  }

  public async openSiteAsync(notice: KeyringNotice = this.start(), isTemporary: boolean = false): Promise<void> {
    await notice.noteSiteAsync(isTemporary, t => {
      this.shown.push(t);
      return true;
    });
  }
}

@TestClass
export class KeyringNoticeTests {
  @TestMethod
  @TestData("gnome_libsecret", "org.freedesktop.secrets")
  @TestData("kwallet", "org.kde.kwalletd")
  @TestData("kwallet5", "org.kde.kwalletd5")
  @TestData("kwallet6", "org.kde.kwalletd6")
  public async tellsALockedKeyringFromAMissingOneByWhetherItsServiceRuns(backend: string, name: string): Promise<void> {
    const harness = new KeyringHarness();
    harness.storage.backend = backend;
    harness.storage.hasFixedKey = true;

    await harness.openSiteAsync();
    harness.programs.answers = () => Promise.resolve("(false,)\n");
    await harness.openSiteAsync();

    Assert.areEqual("KeyringLocked,KeyringMissing", harness.shown.join(","));
    const [run] = harness.programs.runs;
    Assert.areEqual(`/usr/bin/gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner ${name}`,
      [run?.file, ...run?.programArguments ?? []].join(" "));
    Assert.areEqual(harness.environment, run?.environment);
  }

  @TestMethod
  public async takesADesktopsKeyringForLockedWhenTheBusCantBeAsked(): Promise<void> {
    const harness = new KeyringHarness();
    harness.storage.hasFixedKey = true;
    harness.programs.answers = () => Promise.reject(new Error("There is no gdbus."));

    await harness.openSiteAsync();

    Assert.areEqual("KeyringLocked", harness.shown.join(","));
  }

  @TestMethod
  @TestData("(true,)", "KeyringLocked")
  @TestData("(false,)", "KeyringMissing")
  @TestData(null, "KeyringMissing")
  public async asksForTheSecretServiceOnADesktopTheEngineDoesNotName(answer: string | null, kind: string): Promise<void> {
    const harness = new KeyringHarness();
    harness.storage.backend = "basic_text";
    harness.storage.hasFixedKey = true;
    harness.programs.answers = () => Object.isNull(answer) ? Promise.reject(new Error("There is no gdbus.")) : Promise.resolve(answer);

    await harness.openSiteAsync();

    Assert.areEqual(kind, harness.shown.join(","));
    Assert.areEqual("org.freedesktop.secrets", harness.programs.runs.map(t => t.programArguments.at(-1)).join(","));
  }

  @TestMethod
  public async showsEachCaseOnceAndAgainOnlyAfterTheCaseChanged(): Promise<void> {
    const harness = new KeyringHarness();
    const states: string[] = [];
    for (const isFixed of [true, true, false, false, true]) {
      harness.storage.hasFixedKey = isFixed;
      const notice = harness.start();
      await harness.openSiteAsync(notice);
      await harness.openSiteAsync(notice);
      states.push(`${harness.shown.length} ${String(harness.store.kept?.["keyring"])}`);
    }

    Assert.areEqual("1 Locked,1 Locked,1 Protected,1 Protected,2 Locked", states.join(","));
    Assert.areEqual(3, harness.store.writes.length);
  }

  @TestMethod
  @TestData("gnome_libsecret")
  @TestData("basic_text")
  public async writesNothingWhereTheKeyringAlwaysAnswered(backend: string): Promise<void> {
    const harness = new KeyringHarness();
    harness.storage.backend = backend;

    await harness.openSiteAsync();

    Assert.areEqual(0, harness.shown.length + harness.store.writes.length + harness.programs.runs.length);
  }

  @TestMethod
  public async triesAgainWithTheNextSiteWhenTheViewClosedBeforeTheLineShowed(): Promise<void> {
    const harness = new KeyringHarness();
    harness.storage.hasFixedKey = true;
    const notice = harness.start();

    await notice.noteSiteAsync(false, () => false);
    const writes = harness.store.writes.length;
    await harness.openSiteAsync(notice);

    Assert.areEqual(0, writes);
    Assert.areEqual("KeyringLocked", harness.shown.join(","));
  }

  @TestMethod
  public async waitsForTheKeyringsAnswerHoweverLongThePersonTakes(): Promise<void> {
    const harness = new KeyringHarness();
    const keyring = Promise.withResolvers<boolean>();
    harness.storage.answer = keyring.promise;

    const waiting = harness.openSiteAsync();
    await FakeProgramHost.settleAsync();
    const before = harness.shown.length;
    keyring.resolve(false);
    await waiting;

    Assert.areEqual(0, before);
    Assert.areEqual("KeyringLocked", harness.shown.join(","));
  }

  @TestMethod
  @TestData("win32")
  @TestData("darwin")
  public async asksNothingOnASystemThatAlwaysProtects(platform: string): Promise<void> {
    const harness = new KeyringHarness(platform);
    harness.storage.isAvailable = false;

    await harness.openSiteAsync();

    Assert.areEqual(0, harness.shown.length + harness.storage.probes + harness.programs.runs.length);
  }

  @TestMethod
  @TestData("linux", "SignInsUnread")
  @TestData("darwin", "KeychainRefused")
  public async saysAtEveryStartThatTheSavedSignInsCantBeUsed(platform: string, kind: string): Promise<void> {
    const harness = new KeyringHarness(platform);
    harness.app.switches.set("password-store", "basic");
    for (let start = 0; start < 2; start += 1) {
      const notice = harness.start();
      await notice.noteSiteAsync(true, () => false);
      await harness.openSiteAsync(notice, true);
      await harness.openSiteAsync(notice, true);
    }

    Assert.areEqual(`${kind},${kind}`, harness.shown.join(","));
    Assert.areEqual(0, harness.store.writes.length + harness.programs.runs.length);
  }

  @TestMethod
  public async saysNothingWhenThePersonStartedTheAppToUseNoKeyring(): Promise<void> {
    const harness = new KeyringHarness();
    harness.app.switches.set("password-store", "basic");
    harness.storage.backend = "basic_text";
    harness.storage.hasFixedKey = true;

    await harness.openSiteAsync();

    Assert.areEqual(0, harness.shown.length + harness.store.writes.length);
  }
}
