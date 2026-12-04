/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { StartupTimeline } from "@noldova/desktop.runtime";

@TestClass
export class StartupTimelineTests {
  @TestMethod
  public takesTheDebugLevelOutOfTheEnvironmentInAnyCaseAndWithSurroundingWhiteSpace(): void {
    const environment: NodeJS.ProcessEnv = { NOLDOVA_DESKTOP_LOG_LEVEL: " Debug\n", PATH: "/usr/bin" };

    const timeline = StartupTimeline.take(environment);

    Assert.isTrue(timeline.isOn);
    Assert.areEqual(JSON.stringify({ PATH: "/usr/bin" }), JSON.stringify(environment));
  }

  @TestMethod
  public isOffAndStillTakesTheVariableOutForAnyOtherLevel(): void {
    const environment: NodeJS.ProcessEnv = { NOLDOVA_DESKTOP_LOG_LEVEL: "info" };

    const timeline = StartupTimeline.take(environment);

    Assert.isFalse(timeline.isOn);
    Assert.isFalse(Object.hasOwn(environment, "NOLDOVA_DESKTOP_LOG_LEVEL"));
    Assert.isFalse(StartupTimeline.take({}).isOn);
    Assert.isFalse(StartupTimeline.off.isOn);
  }

  @TestMethod
  public passesTheDebugLevelInACopyOnlyWhenItIsOn(): void {
    const environment: NodeJS.ProcessEnv = { PATH: "/usr/bin" };

    const passed = new StartupTimeline(true).pass(environment);

    Assert.areEqual(JSON.stringify({ PATH: "/usr/bin", NOLDOVA_DESKTOP_LOG_LEVEL: "debug" }), JSON.stringify(passed));
    Assert.areEqual(JSON.stringify({ PATH: "/usr/bin" }), JSON.stringify(environment));
    Assert.areEqual(environment, new StartupTimeline(false).pass(environment));
  }

  @TestMethod
  public keepsItsPhasesUntilALogIsAttachedThenWritesEachAsItIsReached(): void {
    const times = [12.25, 30, 75.5];
    const lines: string[] = [];
    const timeline = new StartupTimeline(true, () => times.shift() ?? Number.NaN);

    timeline.mark("declarations read");
    timeline.mark("ownership taken");
    timeline.attach(t => lines.push(t));
    timeline.mark("log opened");
    timeline.report("the window", "parts activated", 412.5);

    Assert.areEqual(JSON.stringify([
      "Debug: startup reached declarations read at 12.3 ms.",
      "Debug: startup reached ownership taken at 30.0 ms, 17.8 ms after declarations read.",
      "Debug: startup reached log opened at 75.5 ms, 45.5 ms after ownership taken.",
      "Debug: the window reached parts activated at 412.5 ms of its own."
    ]), JSON.stringify(lines));
  }

  @TestMethod
  public measuresSinceTheProcessStartedByDefault(): void {
    const lines: string[] = [];
    const timeline = StartupTimeline.take({ NOLDOVA_DESKTOP_LOG_LEVEL: "debug" });
    timeline.attach(t => lines.push(t));
    const before = performance.now();

    timeline.mark("log opened");

    const at = Number(/at (?<at>[\d.]+) ms\.$/u.exec(lines[0] ?? String.empty)?.groups?.["at"]);
    Assert.isTrue(at >= Math.floor(before * 10) / 10 && at <= performance.now() + 0.1, lines[0]);
  }

  @TestMethod
  public writesNothingWhenOff(): void {
    const lines: string[] = [];
    const timeline = new StartupTimeline(false, () => 1);

    timeline.mark("declarations read");
    timeline.report("the window", "parts activated", 412.5);
    timeline.attach(t => lines.push(t));
    timeline.mark("log opened");

    Assert.areEqual(0, lines.length);
  }
}
