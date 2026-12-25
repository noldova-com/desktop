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
  private readonly opening: PromiseWithResolvers<void> = Promise.withResolvers();
  private isOpenValue: boolean;

  public readonly offersDebianPackage: boolean;

  public constructor(isOpen: boolean = true, offersDebianPackage: boolean = false) {
    this.isOpenValue = isOpen;
    this.offersDebianPackage = offersDebianPackage;
  }

  public get isOpen(): boolean {
    return this.isOpenValue;
  }

  public get opened(): Promise<void> {
    return this.opening.promise;
  }

  public static read(commandLine: ICommandLineHost, exists: (file: string) => boolean): SiteGate {
    return new SiteGate(!commandLine.hasSwitch(Resources.noSandboxSwitch), exists(Resources.debianPackageProgram));
  }

  public open(): void {
    this.isOpenValue = true;
    this.opening.resolve();
  }
}
