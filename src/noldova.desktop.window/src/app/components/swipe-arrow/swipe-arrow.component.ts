/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type InputSignal, type Signal, computed, input } from "@angular/core";
import { WebViewAction } from "@noldova/desktop.protocol";
import type { IconName } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-swipe-arrow",
  templateUrl: "./swipe-arrow.component.html",
  styleUrl: "./swipe-arrow.component.css",
  host: { "aria-hidden": "true" }
})
export class SwipeArrowComponent {
  protected readonly isForward: Signal<boolean> = computed(() => this.action() === WebViewAction.Forward);
  protected readonly glyph: Signal<IconName> = computed(() => this.isForward() ? Resources.goForwardGlyph : Resources.goBackGlyph);

  public readonly action: InputSignal<WebViewAction> = input.required<WebViewAction>();
}
