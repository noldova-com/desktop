/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DesktopTheme } from "@noldova/desktop.electron";

import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeProgramHost } from "../fixtures/fake-program-host.fixture.js";
import { FakeThemeHost } from "../fixtures/fake-theme-host.fixture.js";

const DARK = "(<<uint32 1>>,)\n";
const LIGHT = "(<<uint32 2>>,)\n";
const NO_PREFERENCE = "(<<uint32 0>>,)\n";

class ThemeFixture {
  public readonly engine: FakeThemeHost = new FakeThemeHost();
  public readonly programs: FakeProgramHost = new FakeProgramHost();
  public readonly clock: FakeClock = new FakeClock();
  public readonly environment: NodeJS.ProcessEnv = { DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus" };
  public readonly heard: boolean[] = [];
  public readonly theme: DesktopTheme;
  public readonly listener: () => void;

  public constructor(platform: string, isDark: boolean) {
    this.engine.update(isDark, isDark);
    this.theme = new DesktopTheme(this.engine, platform, this.programs, this.environment, t => this.clock.waitAsync(t, new AbortController().signal));
    this.listener = () => this.heard.push(this.theme.shouldUseDarkColors);
    this.theme.on("updated", this.listener);
  }
}

@TestClass
export class DesktopThemeTests {
  @TestMethod
  @TestData("win32")
  @TestData("darwin")
  public givesTheEnginesOwnLookOutsideLinuxWithoutRunningAnything(platform: string): void {
    const fixture = new ThemeFixture(platform, false);

    fixture.theme.themeSource = "dark";

    Assert.areEqual("dark", fixture.engine.themeSource);
    Assert.areEqual("dark", fixture.theme.themeSource);
    Assert.isTrue(fixture.theme.shouldUseDarkColors);
    Assert.isFalse(fixture.theme.shouldUseDarkColorsForSystemIntegratedUI);
    Assert.areEqual(0, fixture.programs.runs.length + fixture.programs.starts.length);
  }

  @TestMethod
  public async asksTheLinuxDesktopForItsLookOnceTheAppShowsOneOfItsOwnAndTellsWhenItDiffers(): Promise<void> {
    const fixture = new ThemeFixture("linux", false);
    Assert.areEqual(0, fixture.programs.starts.length);

    fixture.theme.themeSource = "light";
    fixture.theme.themeSource = "dark";
    const before = fixture.theme.shouldUseDarkColors;
    await fixture.programs.answerAsync(DARK);

    Assert.isFalse(before);
    Assert.isTrue(fixture.theme.shouldUseDarkColors);
    Assert.areEqual("true", fixture.heard.join());
    Assert.areEqual("monitor --session --dest org.freedesktop.portal.Desktop --object-path /org/freedesktop/portal/desktop",
      fixture.programs.starts.map(t => t.programArguments.join(" ")).join("\n"));
    Assert.areEqual("call --session --dest org.freedesktop.portal.Desktop --object-path /org/freedesktop/portal/desktop "
      + "--method org.freedesktop.portal.Settings.Read org.freedesktop.appearance color-scheme", fixture.programs.runs.map(t => t.programArguments.join(" ")).join("\n"));
    Assert.areEqual(fixture.environment, fixture.programs.runs[0]?.environment);
  }

  @TestMethod
  public async followsTheLinuxDesktopWhileTheAppShowsItsOwnLookAndTellsOnlyRealChanges(): Promise<void> {
    const fixture = new ThemeFixture("linux", true);
    fixture.theme.themeSource = "light";

    for (const answer of [DARK, LIGHT, NO_PREFERENCE, DARK]) {
      await fixture.programs.answerAsync(answer);
      fixture.programs.output("SettingChanged");
    }
    fixture.theme.off("updated", fixture.listener);
    await fixture.programs.answerAsync(LIGHT);

    Assert.areEqual("false,true", fixture.heard.join());
    Assert.isFalse(fixture.theme.shouldUseDarkColors);
    Assert.areEqual(0, fixture.engine.listenerCount);
  }

  @TestMethod
  public async keepsTheLookTheEngineLastToldOnALinuxDesktopThatCannotBeAsked(): Promise<void> {
    const fixture = new ThemeFixture("linux", true);

    fixture.theme.themeSource = "light";
    await fixture.programs.failAsync();

    Assert.isTrue(fixture.theme.shouldUseDarkColors);
    Assert.areEqual(0, fixture.heard.length);
  }

  @TestMethod
  public async goesByTheEngineAgainOnceTheAppFollowsTheLinuxDesktop(): Promise<void> {
    const fixture = new ThemeFixture("linux", false);
    fixture.theme.themeSource = "dark";
    await fixture.programs.answerAsync(LIGHT);

    fixture.theme.themeSource = "system";
    fixture.engine.update(true, true);

    Assert.isTrue(fixture.theme.shouldUseDarkColors);
    Assert.areEqual("true", fixture.heard.join());
    Assert.areEqual(1, fixture.programs.stops);
  }

  @TestMethod
  public async keepsItsNewMonitorWhenTheStoppedOneEndsLate(): Promise<void> {
    const fixture = new ThemeFixture("linux", false);
    fixture.theme.themeSource = "dark";
    fixture.theme.themeSource = "system";
    fixture.theme.themeSource = "dark";

    fixture.programs.exit(0);
    await FakeProgramHost.settleAsync();
    const waits = fixture.clock.waits.length;
    fixture.theme.release();

    Assert.areEqual(0, waits);
    Assert.areEqual(2, fixture.programs.starts.length);
    Assert.areEqual(2, fixture.programs.stops);
  }

  @TestMethod
  public async asksNothingMoreOnceItIsReleased(): Promise<void> {
    const fixture = new ThemeFixture("linux", false);
    fixture.theme.themeSource = "dark";

    fixture.theme.release();
    await fixture.programs.answerAsync(DARK);
    fixture.theme.themeSource = "light";

    Assert.areEqual(1, fixture.programs.starts.length);
    Assert.areEqual(1, fixture.programs.stops);
    Assert.areEqual(0, fixture.heard.length);
  }
}
