/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Directive, ElementRef, type InputSignal, type OutputEmitterRef, inject, input, output } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

@Directive({
  selector: "button[nolWholePress]",
  host: {
    "(pointerdown)": "onPointerDown($event)",
    "(pointercancel)": "forgetPointer()",
    "(document:pointerup)": "onPointerUp($event)",
    "(keydown)": "onKeyDown($event)",
    "(keyup)": "onKeyUp($event)",
    "(blur)": "forgetKeys()",
    "(click)": "onClick($event)"
  }
})
export class WholePressDirective {
  private readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private pointed: string | null = null;
  private spaced: string | null = null;
  private keyed: string | null = null;

  public readonly meaning: InputSignal<string> = input.required<string>({ alias: "nolWholePress" });
  public readonly pressed: OutputEmitterRef<void> = output<void>();

  protected onPointerDown(event: PointerEvent): void {
    if (event.isPrimary)
      this.pointed = this.meaning();
  }

  protected onPointerUp(event: PointerEvent): void {
    if (event.isPrimary && !event.composedPath().includes(this.element))
      this.forgetPointer();
  }

  protected forgetPointer(): void {
    this.pointed = null;
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (event.key === Resources.enterKey && event.repeat)
      event.preventDefault();
    else if (event.key === Resources.enterKey)
      this.keyed = this.meaning();
    else if (event.key === Resources.spaceKey && !event.repeat)
      this.spaced = this.meaning();
  }

  protected onKeyUp(event: KeyboardEvent): void {
    if (event.key === Resources.enterKey)
      this.keyed = null;
    if (event.key !== Resources.spaceKey)
      return;
    this.keyed = this.spaced;
    this.spaced = null;
  }

  protected forgetKeys(): void {
    this.keyed = null;
    this.spaced = null;
  }

  protected onClick(event: MouseEvent): void {
    const held = event.detail === 0 ? this.keyed : this.pointed;
    if (event.detail === 0)
      this.keyed = null;
    else
      this.pointed = null;
    if (Object.isNull(held) || held === this.meaning())
      this.pressed.emit();
  }
}
