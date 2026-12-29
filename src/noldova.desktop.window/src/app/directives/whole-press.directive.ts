/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Directive, type InputSignal, type OutputEmitterRef, input, output } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

@Directive({
  selector: "button[nolWholePress]",
  host: {
    "(pointerdown)": "hold()",
    "(keydown)": "onKeyDown($event)",
    "(click)": "onClick()"
  }
})
export class WholePressDirective {
  private held: string | null = null;

  public readonly meaning: InputSignal<string> = input.required<string>({ alias: "nolWholePress" });
  public readonly pressed: OutputEmitterRef<void> = output<void>();

  protected hold(): void {
    this.held = this.meaning();
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (!event.repeat)
      this.hold();
    else if (event.key === Resources.enterKey)
      event.preventDefault();
  }

  protected onClick(): void {
    const held = this.held;
    this.held = null;
    if (Object.isNull(held) || held === this.meaning())
      this.pressed.emit();
  }
}
