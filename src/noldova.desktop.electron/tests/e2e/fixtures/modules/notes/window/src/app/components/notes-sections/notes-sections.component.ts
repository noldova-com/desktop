/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { afterNextRender, Component, DestroyRef, type ElementRef, inject, input, type InputSignal, type Signal, viewChild } from "@angular/core";

import { type IWindowPartContext, WindowPartTokens } from "@noldova/desktop.window";

import { NotesSections } from "../../notes-sections";

@Component({
  selector: "nol-notes-sections",
  templateUrl: "./notes-sections.component.html"
})
export class NotesSectionsComponent {
  public readonly instance: InputSignal<string> = input.required<string>();

  protected readonly sections: readonly number[] = Array.from({ length: 50 }, (_, index) => index);
  private readonly list: Signal<ElementRef<HTMLElement>> = viewChild.required<ElementRef<HTMLElement>>("list");
  private readonly context: IWindowPartContext = inject(WindowPartTokens.context);

  public constructor() {
    const destroyed = inject(DestroyRef);
    afterNextRender(() => destroyed.onDestroy(NotesSections.attach(this.instance(), this.list().nativeElement)));
  }

  protected jump(instance: string, section: number): void {
    if (instance !== this.instance())
      this.context.openDocument("notes.sections", instance, "Plan");
    this.context.recordPlace("notes.sections", String(section), instance);
    void NotesSections.showAsync(instance, section);
  }
}
