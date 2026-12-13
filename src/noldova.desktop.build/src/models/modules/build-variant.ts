/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class BuildVariant {
  public static readonly REGULAR: BuildVariant = new BuildVariant(false, []);

  public readonly isTest: boolean;
  public readonly excluded: readonly string[];
  public readonly isPackaged: boolean;
  public readonly updateFeed: string | null;
  public readonly isDocumentTabs: boolean;
  public readonly isBrowserTabs: boolean;
  public readonly fixtures: readonly string[];

  public constructor(isTest: boolean, excluded: readonly string[], isPackaged: boolean = false, updateFeed: string | null = null, isDocumentTabs: boolean = false,
    fixtures: readonly string[] = [], isBrowserTabs: boolean = false) {
    this.isTest = isTest;
    this.excluded = excluded;
    this.isPackaged = isPackaged;
    this.updateFeed = updateFeed;
    this.isDocumentTabs = isDocumentTabs || isBrowserTabs;
    this.isBrowserTabs = isBrowserTabs;
    this.fixtures = fixtures;
  }
}
