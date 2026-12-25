/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type InputSignal, type OutputEmitterRef, input, output } from "@angular/core";

import "@noldova/context.core";
import { IconButtonComponent, TooltipDirective } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-keyring-notice",
  imports: [IconButtonComponent, TooltipDirective],
  templateUrl: "./keyring-notice.component.html",
  styleUrl: "./keyring-notice.component.css",
  host: { "role": "status" }
})
export class KeyringNoticeComponent {
  protected readonly resources: typeof Resources = Resources;

  public readonly text: InputSignal<string> = input.required<string>();
  public readonly closed: OutputEmitterRef<void> = output<void>();
}
