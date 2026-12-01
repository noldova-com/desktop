/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PathOpener {
  public readonly moduleId: string;
  public readonly open: (path: string) => void;

  public constructor(moduleId: string, open: (path: string) => void) {
    this.moduleId = moduleId;
    this.open = open;
  }
}
