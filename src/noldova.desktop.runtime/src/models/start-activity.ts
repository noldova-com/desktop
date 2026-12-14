/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class StartActivity {
  public static readonly none: StartActivity = new StartActivity(String.empty);

  public readonly description: string;
  public readonly permit: string | null;

  public constructor(description: string, permit: string | null = null) {
    this.description = description;
    this.permit = permit;
  }
}
