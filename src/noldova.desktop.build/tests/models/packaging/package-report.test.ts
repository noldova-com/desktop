/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { PackageReport } from "../../../src/models/packaging/package-report.js";

@TestClass
export class PackageReportTests {
  private static readonly PAGE: string = "https://example.com/sample/releases/tag/v1.0.0";

  @TestMethod
  public readsAReportWithExactlyItsSixFields(): void {
    const report = PackageReport.parse(JsonReader.fromValue({ target: "windows-x64", signed: true, checked: false, started: true, sourcePages: [PackageReportTests.PAGE],
      fixtures: ["clock"] }));

    Assert.areEqual(`{"target":"windows-x64","isSigned":true,"isChecked":false,"isStarted":true,"sourcePages":["${PackageReportTests.PAGE}"],"fixtures":["clock"]}`,
      JSON.stringify(report));
  }

  @TestMethod
  public readsNoReportWithOtherFieldsOrTypes(): void {
    const reports = [
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [] },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [], fixtures: [], extra: 1 },
      { target: "windows-x64", signed: true, checked: false, other: false, sourcePages: [], fixtures: [] },
      { target: "windows-x64", signed: true, other: false, started: false, sourcePages: [], fixtures: [] },
      { target: "windows-x64", other: true, checked: false, started: false, sourcePages: [], fixtures: [] },
      { other: "windows-x64", signed: true, checked: false, started: false, sourcePages: [], fixtures: [] },
      { target: "windows-x64", signed: true, checked: false, started: false, other: [], fixtures: [] },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [], other: [] },
      { target: 1, signed: true, checked: false, started: false, sourcePages: [], fixtures: [] },
      { target: "windows-x64", signed: "yes", checked: false, started: false, sourcePages: [], fixtures: [] },
      { target: "windows-x64", signed: true, checked: "no", started: false, sourcePages: [], fixtures: [] },
      { target: "windows-x64", signed: true, checked: false, started: "no", sourcePages: [], fixtures: [] },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: PackageReportTests.PAGE, fixtures: [] },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [PackageReportTests.PAGE, "http://example.com/sample"], fixtures: [] },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [], fixtures: "clock" },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [], fixtures: [1] },
      { target: "windows-x64", signed: true, checked: false, started: false, sourcePages: [], fixtures: ["../clock"] }
    ];

    for (const report of reports)
      Assert.isNull(PackageReport.parse(JsonReader.fromValue(report)), JSON.stringify(report));
  }

  @TestMethod
  public writesItsFieldsAsJson(): Promise<void> {
    return PackageReportTests.withFolderAsync(async folder => {
      const file = path.join(folder, "report.json");

      await new PackageReport("macos-arm64", false, true).writeAsync(file);

      Assert.areEqual("{\n  \"target\": \"macos-arm64\",\n  \"signed\": false,\n  \"checked\": true,\n  \"started\": false,\n  \"sourcePages\": [],\n  \"fixtures\": []\n}\n", await readFile(file, "utf8"));
    });
  }

  @TestMethod
  public marksAWrittenReportStarted(): Promise<void> {
    return PackageReportTests.withFolderAsync(async folder => {
      const file = path.join(folder, "report.json");
      await new PackageReport("linux-arm64", false, true, false, [PackageReportTests.PAGE], ["clock"]).writeAsync(file);

      await PackageReport.markStartedAsync(file);

      Assert.areEqual(`{\n  "target": "linux-arm64",\n  "signed": false,\n  "checked": true,\n  "started": true,\n  "sourcePages": [\n    "${PackageReportTests.PAGE}"\n  ],\n`
        + `  "fixtures": [\n    "clock"\n  ]\n}\n`, await readFile(file, "utf8"));
    });
  }

  @TestMethod
  public marksNoReportWhereNoneWasWritten(): Promise<void> {
    return PackageReportTests.withFolderAsync(async folder => {
      const file = path.join(folder, "report.json");

      await PackageReport.markStartedAsync(file);

      Assert.isFalse(existsSync(file));
    });
  }

  private static async withFolderAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-report-");
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
