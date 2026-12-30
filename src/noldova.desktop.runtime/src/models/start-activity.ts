/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";
import { StartExplanation } from "./start-explanation.js";

export class StartActivity {
  public static readonly none: StartActivity = new StartActivity(String.empty);

  public readonly description: string;
  public readonly permit: string | null;

  public constructor(description: string, permit: string | null = null) {
    this.description = description;
    this.permit = permit;
  }

  public explanation(text: string | null, elapsed: number): StartExplanation | undefined {
    if (this.description !== Resources.migratingDatabase || Object.isNull(text))
      return undefined;
    return new StartExplanation(text, elapsed >= Resources.updateExplanationDelay);
  }
}
