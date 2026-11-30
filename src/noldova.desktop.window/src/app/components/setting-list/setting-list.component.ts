/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { NgTemplateOutlet } from "@angular/common";
import { Component, ElementRef, Injector, type Signal, type WritableSignal, afterNextRender, computed, inject, input, linkedSignal, output, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, FieldMessageComponent, IconButtonComponent, TextFieldComponent, TooltipDirective } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { ListEdit } from "../../models/list-edit.js";

@Component({
  selector: "nol-setting-list",
  imports: [ButtonComponent, FieldMessageComponent, IconButtonComponent, NgTemplateOutlet, TextFieldComponent, TooltipDirective],
  templateUrl: "./setting-list.component.html",
  styleUrl: "./setting-list.component.css",
  host: {
    "class": "nol-setting-list",
    "role": "group",
    "[attr.aria-label]": "label()",
    "[attr.aria-describedby]": "describedBy()"
  }
})
export class SettingListComponent {
  private static count: number = 0;

  private readonly index: number = SettingListComponent.count++;
  private readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector: Injector = inject(Injector);
  private readonly draft: WritableSignal<string> = signal(String.empty);

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly errorId: string = `${Resources.settingListErrorIdPrefix}${this.index}`;
  protected readonly editing: WritableSignal<ListEdit | null> = linkedSignal<readonly string[], ListEdit | null>({ source: () => this.items(), computation: () => null });
  protected readonly refusals: Signal<readonly (string | null)[]> = computed(() => {
    const check = this.check();
    const items = this.items();
    return Object.isNull(check) ? [] : untracked(() => items.map(t => check(t)));
  });

  public readonly label = input.required<string>();
  public readonly describedBy = input<string | null>(null);
  public readonly items = input<readonly string[]>([]);
  public readonly maxLength = input<number | null>(null);
  public readonly check = input<((value: string) => string | null) | null>(null);
  public readonly changed = output<string[]>();

  protected itemErrorId(item: number): string {
    return `${this.errorId}${Resources.settingListItemIdSeparator}${item}`;
  }

  protected add(): void {
    this.editing.set(new ListEdit(null, String.empty));
    this.draft.set(String.empty);
    this.focusAfterRender(Resources.settingListFieldSelector);
  }

  protected edit(item: number, text: string): void {
    this.editing.set(new ListEdit(item, text));
    this.draft.set(text);
    this.focusAfterRender(Resources.settingListFieldSelector);
  }

  protected remove(item: number): void {
    const items = this.items().filter((_t, i) => i !== item);
    this.changed.emit(items);
    this.focusAfterRender(item < items.length ? this.removeSelector(item) : Resources.settingListAddSelector);
  }

  protected type(event: Event): void {
    if (event.target instanceof HTMLInputElement)
      this.draft.set(event.target.value);
  }

  protected save(edit: ListEdit, event: Event): void {
    if (SettingListComponent.isComposing(event))
      return;
    const text = this.draft();
    const item = text.trim();
    if (item.length === 0) {
      this.close(edit);
      return;
    }
    const message = this.check()?.(item) ?? null;
    if (!Object.isNull(message)) {
      this.editing.set(new ListEdit(edit.index, text, message));
      this.focusAfterRender(Resources.settingListFieldSelector);
      return;
    }
    const items = [...this.items()];
    if (Object.isNull(edit.index))
      items.push(item);
    else
      items.splice(edit.index, 1, item);
    this.close(edit);
    this.changed.emit(items);
  }

  protected cancel(edit: ListEdit, event: Event): void {
    if (SettingListComponent.isComposing(event))
      return;
    event.stopPropagation();
    this.close(edit);
  }

  private static isComposing(event: Event): boolean {
    return event instanceof KeyboardEvent && (event.isComposing || event.keyCode === Resources.compositionKeyCode);
  }

  private close(edit: ListEdit): void {
    this.editing.set(null);
    this.focusAfterRender(Object.isNull(edit.index) ? Resources.settingListAddSelector : this.editSelector(edit.index));
  }

  private editSelector(item: number): string {
    return Resources.formatSettingListItemSelector(item, Resources.settingListEditSelector);
  }

  private removeSelector(item: number): string {
    return Resources.formatSettingListItemSelector(item, Resources.settingListRemoveSelector);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.element.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
