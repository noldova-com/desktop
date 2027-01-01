/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { UpdateProcess } from "@noldova/desktop.protocol";
import { LeftoverRuntime } from "@noldova/desktop.runtime";
import { StartupState, StartupStateKind } from "@noldova/desktop.electron";

@TestClass
export class StartupStateTests {
  @TestMethod
  public namesEachStageWithItsDetails(): void {
    const states = [
      StartupState.connecting(),
      StartupState.closing(),
      StartupState.preShellData("/data"),
      StartupState.workInProgress(["Indexing the project"]),
      StartupState.waitingForWork(["Indexing the project", "Building"]),
      StartupState.newerBuild("2.0.0"),
      StartupState.failed("The runtime could not start."),
      StartupState.leftoverRuntime(new LeftoverRuntime(new UpdateProcess(4100, 1, 2, "runtime"), "/opt/app")),
      StartupState.leftoverRuntime(null),
      StartupState.keyFolderNotPrivate("/data", false),
      StartupState.keyFolderNotPrivate("/data/discovery", true),
      StartupState.updating("0.3.0"),
      StartupState.ready()
    ];

    Assert.areEqual(
      JSON.stringify([
        { kind: StartupStateKind.Connecting, details: [] },
        { kind: StartupStateKind.Closing, details: [] },
        { kind: StartupStateKind.PreShellData, details: ["/data"] },
        { kind: StartupStateKind.WorkInProgress, details: ["Indexing the project"] },
        { kind: StartupStateKind.WaitingForWork, details: ["Indexing the project", "Building"] },
        { kind: StartupStateKind.NewerBuild, details: ["2.0.0"] },
        { kind: StartupStateKind.Failed, details: ["The runtime could not start."] },
        { kind: StartupStateKind.LeftoverRuntime, details: ["Process 4100 (app)", "/opt/app"] },
        { kind: StartupStateKind.LeftoverRuntime, details: [] },
        { kind: StartupStateKind.KeyFolderNotPrivate, details: ["/data"] },
        { kind: StartupStateKind.KeyFolderOfAnotherAccount, details: ["/data/discovery"] },
        { kind: StartupStateKind.Updating, details: ["0.3.0"] },
        { kind: StartupStateKind.Ready, details: [] }
      ]),
      JSON.stringify(states.map(t => ({ kind: t.kind, details: t.details }))));
    Assert.areEqual(JSON.stringify(states.map(t => ({ kind: t.kind, details: t.details }))), JSON.stringify(states.map(t => t.toJson())));
  }

  @TestMethod
  public namesTheProgramOfALeftoverRuntimeOnlyWhenItIsNotTheAppsName(): void {
    const programs = [
      "/Applications/Noldova Desktop Sample.app/Contents/MacOS/Noldova Desktop Sample",
      "C:\\Programs\\Noldova Desktop Sample\\Noldova Desktop Sample.exe",
      "/opt/noldova-desktop-sample/noldova-desktop-sample",
      "/home/person/NoldovaDesktopSample.AppImage",
      "/home/person/sample-2.AppImage",
      "C:\\Tools\\node.exe"
    ];

    const details = programs.map(t => StartupState.leftoverRuntime(new LeftoverRuntime(new UpdateProcess(4100, 1, 2, "runtime"), t)).details);

    Assert.areEqual("Process 4100,Process 4100,Process 4100,Process 4100,Process 4100 (sample-2.AppImage),Process 4100 (node.exe)", details.map(t => t[0]).join());
    Assert.areEqual(programs.join(), details.map(t => t[1]).join());
  }

  @TestMethod
  public keepsItsOwnCopyOfTheDetails(): void {
    const descriptions = ["Indexing the project"];

    const state = StartupState.workInProgress(descriptions);
    descriptions.push("Building");

    Assert.areEqual(JSON.stringify(["Indexing the project"]), JSON.stringify(state.details));
  }
}
