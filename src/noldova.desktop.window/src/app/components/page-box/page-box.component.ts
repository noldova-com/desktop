/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ElementRef, type InputSignal, type OutputEmitterRef, type Signal, type WritableSignal, afterNextRender, input, output, signal, viewChild } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, CheckboxComponent, TextFieldComponent } from "@noldova/ui.components.angular";

import { PageBoxOutcome } from "../../enums/page-box-outcome.js";
import { PageBoxAnswer } from "../../models/page-box-answer.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-page-box",
  imports: [ButtonComponent, CheckboxComponent, TextFieldComponent],
  templateUrl: "./page-box.component.html",
  styleUrl: "./page-box.component.css",
  host: {
    "(pointerdown)": "noteStart($event)",
    "(keydown)": "noteKey($event)",
    "(keydown.escape)": "dismissByKey($event)"
  }
})
export class PageBoxComponent {
  private static nextId: number = 0;

  private readonly field: Signal<ElementRef<HTMLInputElement> | undefined> = viewChild<string, ElementRef<HTMLInputElement>>("field", { read: ElementRef });
  private readonly acceptButton: Signal<ElementRef<HTMLButtonElement>> = viewChild.required<string, ElementRef<HTMLButtonElement>>("accept", { read: ElementRef });
  private readonly cancelButton: Signal<ElementRef<HTMLButtonElement> | undefined> =
    viewChild<string, ElementRef<HTMLButtonElement>>("cancel", { read: ElementRef });
  private readonly key: string = `${Resources.pageBoxIdPrefix}${PageBoxComponent.nextId++}`;
  private shownAt: number = Number.POSITIVE_INFINITY;
  private startedAt: number | null = null;

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly titleId: string = `${this.key}-title`;
  protected readonly textId: string = `${this.key}-text`;
  protected readonly stops: WritableSignal<boolean> = signal(false);

  public readonly title: InputSignal<string> = input.required<string>();
  public readonly text: InputSignal<string> = input.required<string>();
  public readonly preset: InputSignal<string | null> = input<string | null>(null);
  public readonly offersStop: InputSignal<boolean> = input<boolean>(false);
  public readonly acceptLabel: InputSignal<string> = input<string>(Resources.okLabel);
  public readonly cancelLabel: InputSignal<string | null> = input<string | null>(null);
  public readonly startsAtCancel: InputSignal<boolean> = input<boolean>(false);
  public readonly takesFocus: InputSignal<boolean> = input<boolean>(false);
  public readonly answered: OutputEmitterRef<PageBoxAnswer> = output<PageBoxAnswer>();

  public constructor() {
    afterNextRender(() => {
      this.shownAt = performance.now();
      if (this.takesFocus())
        this.takeFocus();
    });
  }

  public takeFocus(): void {
    const field = this.field()?.nativeElement;
    const cancel = this.startsAtCancel() ? this.cancelButton()?.nativeElement : undefined;
    (field ?? cancel ?? this.acceptButton().nativeElement).focus({ preventScroll: true });
    field?.select();
  }

  protected noteStart(event: Event): void {
    this.startedAt = event.timeStamp;
  }

  protected noteKey(event: KeyboardEvent): void {
    if (!event.repeat)
      this.startedAt = event.timeStamp;
    else
      this.startedAt ??= 0;
  }

  protected press(event: Event, isAccepted: boolean): void {
    const startedAt = this.startedAt ?? event.timeStamp;
    this.startedAt = null;
    if (startedAt - this.shownAt >= Resources.pageBoxPressDelay)
      this.answer(isAccepted);
  }

  protected acceptByKey(event: Event): void {
    this.answerByKey(event, true);
  }

  protected dismissByKey(event: Event): void {
    this.answerByKey(event, false);
  }

  private answerByKey(event: Event, isAccepted: boolean): void {
    if (!(event instanceof KeyboardEvent) || event.isComposing)
      return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && event.timeStamp - this.shownAt >= Resources.pageBoxPressDelay)
      this.answer(isAccepted);
  }

  private answer(isAccepted: boolean): void {
    const text = isAccepted ? this.field()?.nativeElement.value ?? String.empty : String.empty;
    this.answered.emit(new PageBoxAnswer(isAccepted ? PageBoxOutcome.Accepted : PageBoxOutcome.Dismissed, text, this.stops()));
  }
}
