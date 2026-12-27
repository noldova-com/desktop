/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { NgTemplateOutlet } from "@angular/common";
import { Component, ElementRef, Injector, type Signal, type WritableSignal, afterNextRender, computed, effect, inject, input, linkedSignal, output, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { ButtonComponent, ButtonVariant, FieldMessageComponent, IconButtonComponent, TextFieldComponent, TooltipDirective } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { ListEdit } from "../../models/list-edit.js";
import type { ListItem } from "../../models/list-item.js";
import { ListRow } from "../../models/list-row.js";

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
  private drawn: readonly ListRow[] = [];
  private session: number = 0;
  private removed: string | null = null;

  protected readonly resources: typeof Resources = Resources;
  protected readonly secondary: ButtonVariant = ButtonVariant.Secondary;
  protected readonly errorId: string = `${Resources.settingListErrorIdPrefix}${this.index}`;
  protected readonly editing: WritableSignal<ListEdit | null> = linkedSignal<readonly string[], ListEdit | null>({
    source: () => this.items()(),
    computation: (items, previous) => previous?.value?.follow(items) ?? null
  });
  protected readonly rows: Signal<readonly ListRow[]> = computed(() => ListRow.list(this.items()(), this.editing()));
  protected readonly refusals: Signal<readonly (string | null)[]> = computed(() => {
    const check = this.check();
    const items = this.items()();
    return Object.isNull(check) ? [] : untracked(() => items.map(t => check(t)));
  });

  public readonly label = input.required<string>();
  public readonly describedBy = input<string | null>(null);
  public readonly items = input.required<Signal<readonly string[]>>();
  public readonly maxLength = input<number | null>(null);
  public readonly check = input<((value: string) => string | null) | null>(null);
  public readonly changed = output<string[]>();

  public constructor() {
    effect(() => this.keepFocus(this.rows()));
  }

  protected itemErrorId(item: number): string {
    return `${this.errorId}${Resources.settingListItemIdSeparator}${item}`;
  }

  protected add(): void {
    this.open(null, String.empty);
  }

  protected edit(item: ListItem): void {
    const found = item.follow(this.items()());
    if (!Object.isNull(found))
      this.open(found, found.text);
  }

  protected remove(row: ListRow): void {
    const found = row.item.follow(this.items()());
    if (Object.isNull(found))
      return;
    this.removed = row.key;
    this.changed.emit(this.items()().filter((_t, index) => index !== found.index));
  }

  protected type(event: Event): void {
    if (event.target instanceof HTMLInputElement)
      this.draft.set(event.target.value);
  }

  protected save(edit: ListEdit, event: Event): void {
    if (SettingListComponent.isComposing(event))
      return;
    const text = this.draft();
    const typed = text.trim();
    if (typed.length === 0) {
      this.close(edit);
      return;
    }
    const items = [...this.items()()];
    const found = edit.follow(items);
    if (Object.isNull(found)) {
      this.open(null, text);
      return;
    }
    const message = this.check()?.(typed) ?? null;
    if (!Object.isNull(message)) {
      this.editing.set(new ListEdit(found.session, found.item, text, message));
      this.focusAfterRender(Resources.settingListFieldSelector);
      return;
    }
    items.splice(found.item?.index ?? items.length, 1, typed);
    this.close(found);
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

  private open(item: ListItem | null, text: string): void {
    this.editing.set(new ListEdit(++this.session, item, text));
    this.draft.set(text);
    this.focusAfterRender(Resources.settingListFieldSelector);
  }

  private close(edit: ListEdit): void {
    this.editing.set(null);
    this.draft.set(String.empty);
    this.focusAfterRender(Object.isNull(edit.item) ? Resources.settingListAddSelector : this.editSelector(edit.item.index));
  }

  private keepFocus(rows: readonly ListRow[]): void {
    const drawn = this.drawn;
    const removed = this.removed;
    this.drawn = rows;
    this.removed = null;
    const page = this.element.ownerDocument;
    const focused = page.activeElement;
    const line = this.element.contains(focused) ? focused?.closest<HTMLElement>(Resources.settingListItemSelector) ?? null : null;
    if (Object.isNull(focused) || Object.isNull(line))
      return;
    const following = drawn.slice(Number(line.dataset["item"]));
    const next = following[0]?.key === removed ? following.map(t => rows.findIndex(row => row.key === t.key)).find(t => t >= 0) : undefined;
    afterNextRender(() => {
      if (page.activeElement !== page.body)
        return;
      (this.find(Object.isUndefined(next) ? Resources.settingListAddSelector : this.removeSelector(next)) ?? this.find(Resources.settingListFieldSelector))?.focus();
    }, { injector: this.injector });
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
