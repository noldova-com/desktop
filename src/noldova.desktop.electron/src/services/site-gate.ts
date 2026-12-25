/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ICommandLineHost } from "../interfaces/i-command-line-host.js";
import { Resources } from "../resources.js";

export class SiteGate {
  public readonly isOpen: boolean;
  public readonly offersDebianPackage: boolean;

  public constructor(isOpen: boolean = true, offersDebianPackage: boolean = false) {
    this.isOpen = isOpen;
    this.offersDebianPackage = offersDebianPackage;
  }

  public static read(commandLine: ICommandLineHost, exists: (file: string) => boolean): SiteGate {
    return new SiteGate(!commandLine.hasSwitch(Resources.noSandboxSwitch) || commandLine.hasSwitch(Resources.openSitesSwitch), exists(Resources.debianPackageProgram));
  }
}
