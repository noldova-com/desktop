/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../../resources.js";

export class Confirmation {
  public readonly title: string;
  public readonly text: string;
  public readonly confirmLabel: string;

  public constructor(title: string, text: string, confirmLabel: string) {
    ArgumentException.throwIfNullOrWhitespace(title, Resources.titleParameter);
    ArgumentException.throwIfNullOrWhitespace(text, Resources.textParameter);
    ArgumentException.throwIfNullOrWhitespace(confirmLabel, Resources.confirmLabelParameter);

    this.title = title;
    this.text = text;
    this.confirmLabel = confirmLabel;
  }
}
