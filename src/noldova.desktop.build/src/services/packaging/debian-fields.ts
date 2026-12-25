/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import { Resources } from "../../resources.ts";

export class DebianFields {
  private readonly runner: ProcessRunner;
  private readonly file: string;
  private readonly folder: string;

  public constructor(runner: ProcessRunner, file: string, folder: string) {
    this.runner = runner;
    this.file = file;
    this.folder = folder;
  }

  public async verifyAsync(license: string): Promise<string> {
    const [summary = String.empty, ...description] = (await this.readAsync(Resources.debianDescriptionField)).split(Resources.lineSeparator);
    if (String.isNullOrWhitespace(summary) || description.every(t => String.isNullOrWhitespace(t) || t.trim() === Resources.debianBlankLine))
      throw new BuildException(Resources.formatDebianDescriptionMissing(this.file, [summary, ...description].join(Resources.lineSeparator)));
    const shown = (await this.readAsync(Resources.debianLicenseField)).trim();
    if (shown !== license)
      throw new BuildException(Resources.formatDebianLicenseWrong(this.file, shown, license));
    const recommended = (await this.readAsync(Resources.debianRecommendsField)).trim();
    if (!recommended.split(Resources.debianPackageSeparator).some(t => t.trim() === Resources.debianAdministratorPackage))
      throw new BuildException(Resources.formatDebianRecommendationMissing(this.file, recommended));
    return Resources.formatDebianFieldsChecked(summary.trim(), license);
  }

  private async readAsync(field: string): Promise<string> {
    const result = await this.runner.captureAsync(Resources.dpkgDebCommand, [Resources.dpkgDebFieldOption, this.file, field], this.folder, Resources.smokeCommandLimit);
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatDebianFieldUnread(this.file, field, result.exitCode, result.text));
    return result.output;
  }
}
