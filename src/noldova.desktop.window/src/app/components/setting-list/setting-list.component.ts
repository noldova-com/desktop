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
import { ListItems } from "../../models/list-items.js";
import type { ListRow } from "../../models/list-row.js";
import { ListRows } from "../../models/list-rows.js";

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
  private readonly list: WritableSignal<ListRows> = linkedSignal<ListItems, ListRows>({
    source: () => new ListItems(this.items(), this.stored()),
    computation: (items, previous) => (previous?.value ?? ListRows.empty).follow(items)
  });

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly errorId: string = `${Resources.settingListErrorIdPrefix}${this.index}`;
  protected readonly rows: Signal<readonly ListRow[]> = computed(() => this.list().shown);
  protected readonly editing: WritableSignal<ListEdit | null> = linkedSignal<readonly ListRow[], ListEdit | null>({
    source: () => this.rows(),
    computation: (rows, previous) => {
      const edit = previous?.value ?? null;
      return Object.isNull(edit) || Object.isNull(edit.key) || rows.some(t => t.key === edit.key) ? edit : null;
    }
  });
  protected readonly refusals: Signal<readonly (string | null)[]> = computed(() => {
    const check = this.check();
    const items = this.items();
    return Object.isNull(check) ? [] : untracked(() => items.map(t => check(t)));
  });

  public readonly label = input.required<string>();
  public readonly describedBy = input<string | null>(null);
  public readonly items = input<readonly string[]>([]);
  public readonly stored = input<readonly string[] | null>(null);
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

  protected edit(row: ListRow): void {
    this.editing.set(new ListEdit(row.key, row.text));
    this.draft.set(row.text);
    this.focusAfterRender(Resources.settingListFieldSelector);
  }

  protected remove(row: ListRow, item: number): void {
    const items = this.items().filter((_t, i) => i !== item);
    this.list.update(t => t.remove(row.key));
    const next = item < items.length ? this.removeSelector(item + 1) : Resources.settingListAddSelector;
    (this.find(next) ?? this.find(Resources.settingListFieldSelector))?.focus();
    this.changed.emit(items);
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
      this.editing.set(new ListEdit(edit.key, text, message));
      this.focusAfterRender(Resources.settingListFieldSelector);
      return;
    }
    const items = [...this.items()];
    const key = edit.key;
    if (Object.isNull(key))
      items.push(item);
    else
      items.splice(this.indexOf(key), 1, item);
    this.list.update(t => Object.isNull(key) ? t.add(item) : t.replace(key, item));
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
    this.focusAfterRender(Object.isNull(edit.key) ? Resources.settingListAddSelector : this.editSelector(this.indexOf(edit.key)));
  }

  private indexOf(key: number): number {
    return this.rows().findIndex(t => t.key === key);
  }

  private editSelector(item: number): string {
    return Resources.formatSettingListItemSelector(item, Resources.settingListEditSelector);
  }

  private removeSelector(item: number): string {
    return Resources.formatSettingListItemSelector(item, Resources.settingListRemoveSelector);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.find(selector)?.focus(), { injector: this.injector });
  }

  private find(selector: string): HTMLElement | null {
    return this.element.querySelector<HTMLElement>(selector);
  }
}
