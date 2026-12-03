/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SettingsPageOwner {
  public readonly title: string;
  public readonly moduleId: string;
  public readonly owner: string;

  public constructor(title: string, moduleId: string, owner: string) {
    this.title = title;
    this.moduleId = moduleId;
    this.owner = owner;
  }
}
