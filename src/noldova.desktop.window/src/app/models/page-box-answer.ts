/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { PageBoxOutcome } from "../enums/page-box-outcome.js";
import { Resources } from "../../resources.js";

export class PageBoxAnswer {
  public readonly outcome: PageBoxOutcome;
  public readonly text: string;
  public readonly stops: boolean;

  public constructor(outcome: PageBoxOutcome, text: string = String.empty, stops: boolean = false) {
    this.outcome = outcome;
    this.text = text;
    this.stops = stops;
  }

  public toJson(id: number): JsonObject {
    return { [Resources.idField]: id, [Resources.outcomeField]: this.outcome, [Resources.webViewTextField]: this.text, [Resources.stopsField]: this.stops };
  }
}
