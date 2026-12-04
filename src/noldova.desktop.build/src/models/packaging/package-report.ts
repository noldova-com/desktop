/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { Resources } from "../../resources.ts";
import { SourceFile } from "./source-file.ts";

export class PackageReport {
  public readonly target: string;
  public readonly isSigned: boolean;
  public readonly isChecked: boolean;
  public readonly isStarted: boolean;
  public readonly sourcePages: readonly string[];
  public readonly fixtures: readonly string[];

  public constructor(target: string, isSigned: boolean, isChecked: boolean, isStarted: boolean = false, sourcePages: readonly string[] = [],
    fixtures: readonly string[] = []) {
    this.target = target;
    this.isSigned = isSigned;
    this.isChecked = isChecked;
    this.isStarted = isStarted;
    this.sourcePages = sourcePages;
    this.fixtures = fixtures;
  }

  public static parse(report: JsonReader): PackageReport | null {
    if (Object.keys(report.toJson()).length !== Resources.packageReportFieldCount
      || !report.hasField(Resources.packageReportTargetField) || !report.hasField(Resources.packageReportSignedField) || !report.hasField(Resources.packageReportCheckedField)
      || !report.hasField(Resources.packageReportStartedField) || !report.hasField(Resources.packageReportSourcePagesField)
      || !report.hasField(Resources.packageReportFixturesField))
      return null;
    const target = report.readValue(Resources.packageReportTargetField);
    const signed = report.readValue(Resources.packageReportSignedField);
    const checked = report.readValue(Resources.packageReportCheckedField);
    const started = report.readValue(Resources.packageReportStartedField);
    const listed = report.readValue(Resources.packageReportSourcePagesField);
    const fixtures = report.readValue(Resources.packageReportFixturesField);
    if (!Object.isString(target) || !Object.isBoolean(signed) || !Object.isBoolean(checked) || !Object.isBoolean(started) || !Array.isArray(listed)
      || !Array.isArray(fixtures))
      return null;
    const pages: string[] = [];
    for (const page of listed) {
      if (!SourceFile.isAddress(page))
        return null;
      pages.push(page);
    }
    const ids: string[] = [];
    for (const fixture of fixtures) {
      if (!Object.isString(fixture) || !Resources.moduleIdPattern.test(fixture))
        return null;
      ids.push(fixture);
    }
    return new PackageReport(target, signed, checked, started, pages, ids);
  }

  public static async readAsync(file: string): Promise<PackageReport | null> {
    return existsSync(file) ? PackageReport.parse(JsonReader.parse(await readFile(file, Resources.textEncoding))) : null;
  }

  public static async markStartedAsync(file: string): Promise<void> {
    const report = await PackageReport.readAsync(file);
    if (!Object.isNull(report))
      await new PackageReport(report.target, report.isSigned, report.isChecked, true, report.sourcePages, report.fixtures).writeAsync(file);
  }

  public async writeAsync(file: string): Promise<void> {
    await writeFile(file, Resources.formatJsonFile({ target: this.target, signed: this.isSigned, checked: this.isChecked, started: this.isStarted, sourcePages: this.sourcePages,
      fixtures: this.fixtures }));
  }
}
