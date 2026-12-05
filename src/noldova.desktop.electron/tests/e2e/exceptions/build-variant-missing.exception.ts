/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { installedElectron } from "../fixtures/installed-electron.fixture.ts";

export class BuildVariantMissingException extends installedElectron.ElectronException {
  public readonly variantName: string;
  public readonly variant: string;

  public constructor(variantName: string, variant: string) {
    super(`The build variant ${variantName} is missing from ${variant}: a run builds a variant only when it lists the spec scripts/ui-workflows.resources.ts names for it, `
      + "so name this spec there, or build every variant with npm run test:ui:build.");

    this.variantName = variantName;
    this.variant = variant;
  }
}
