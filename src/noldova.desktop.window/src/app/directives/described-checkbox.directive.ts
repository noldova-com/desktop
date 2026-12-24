/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Directive, ElementRef, afterRenderEffect, inject, input } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

@Directive({
  selector: "nol-checkbox[nolDescribedBy]"
})
export class DescribedCheckboxDirective {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly nolDescribedBy = input.required<string | null>();

  public constructor() {
    afterRenderEffect(() => {
      const id = this.nolDescribedBy();
      const box = this.host.querySelector(Resources.checkboxInputSelector);
      if (Object.isNull(id))
        box?.removeAttribute(Resources.describedByAttribute);
      else
        box?.setAttribute(Resources.describedByAttribute, id);
    });
  }
}
