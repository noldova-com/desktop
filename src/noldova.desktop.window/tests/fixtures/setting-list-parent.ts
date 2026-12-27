/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { Component, type Signal, type WritableSignal, computed, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import "@noldova/context.core";

import { SettingListComponent } from "../../src/app/components/setting-list/setting-list.component";
import { DomFixture } from "./dom.fixture";
import type { SeededRandom } from "./seeded-random";
import { SettingListAction } from "./setting-list-action";

@Component({
  imports: [SettingListComponent],
  template: `<nol-setting-list label="Ignored files" [items]="items" (changed)="change($event)" />`
})
export class SettingListParent {
  private static readonly lists: readonly (readonly string[])[] = [["a", "b"], ["b", "a", "b"], ["a", "c", "b", "a"], ["c"]];

  private readonly waiting: WritableSignal<readonly (readonly string[])[]> = signal([]);
  private fixture: ComponentFixture<SettingListParent> | null = null;
  private original: string | null = null;

  public readonly stored: WritableSignal<readonly string[]> = signal([]);
  public readonly items: Signal<readonly string[]> = computed(() => this.waiting().at(-1) ?? this.stored());
  public readonly sent: (readonly string[])[] = [];
  public readonly newest: (readonly string[])[] = [];

  public static async createAsync(items: readonly string[]): Promise<SettingListParent> {
    const fixture = TestBed.createComponent(SettingListParent);
    const parent = fixture.componentInstance;
    parent.fixture = fixture;
    parent.stored.set(items);
    await parent.renderAsync();
    return parent;
  }

  public change(items: readonly string[]): void {
    this.newest.push(this.items());
    this.sent.push(items);
    this.waiting.update(t => [...t, items]);
  }

  public fail(): void {
    this.waiting.set([]);
  }

  public async renderAsync(): Promise<void> {
    this.host().detectChanges();
    await this.host().whenStable();
  }

  public field(): HTMLInputElement | null {
    return this.element().querySelector<HTMLInputElement>(".nol-setting-list-field");
  }

  public click(label: string): void {
    DomFixture.one(this.element(), `[aria-label='${label}']`).click();
  }

  public focus(label: string): void {
    DomFixture.one(this.element(), `[aria-label='${label}']`).focus();
  }

  public type(text: string): void {
    const field = DomFixture.oneOf(this.element(), ".nol-setting-list-field", HTMLInputElement);
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  public press(key: string): void {
    this.field()?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  }

  public async actAsync(random: SeededRandom): Promise<SettingListAction> {
    switch (random.below(8)) {
      case 0:
        return this.settle(random.below(2) === 0);
      case 1:
        this.waiting.set([]);
        this.stored.set(random.pick(SettingListParent.lists));
        return new SettingListAction("reset");
      case 2:
        return this.remove(random);
      case 3:
        return await this.openAsync(random);
      default:
        return await this.saveAsync(random);
    }
  }

  private settle(isSaved: boolean): SettingListAction {
    const [first, ...others] = this.waiting();
    if (isSaved && !Object.isUndefined(first))
      this.stored.set(first);
    this.waiting.set(others);
    return new SettingListAction(isSaved ? "saved" : "failed");
  }

  private remove(random: SeededRandom): SettingListAction {
    const button = this.pickButton(random, ".nol-setting-list-remove");
    const text = this.textOf(button);
    button?.click();
    return new SettingListAction("remove", text);
  }

  private async openAsync(random: SeededRandom): Promise<SettingListAction> {
    const button = random.below(4) === 0 ? this.pickButton(random, ".nol-setting-list-add") : this.pickButton(random, ".nol-setting-list-edit");
    if (!Object.isNull(button)) {
      const text = this.textOf(button);
      if (Object.isNull(text) || this.items().includes(text))
        this.original = text;
      button.click();
      await this.renderAsync();
    }
    return new SettingListAction("open");
  }

  private async saveAsync(random: SeededRandom): Promise<SettingListAction> {
    const field = this.field();
    if (Object.isNull(field))
      return await this.openAsync(random);
    const original = Object.isNull(field.closest("li")) ? null : this.original;
    const text = random.pick(["a", "b", "c", "d"]);
    this.type(text);
    if (random.below(2) === 0)
      this.settle(random.below(2) === 0);
    this.press("Enter");
    return new SettingListAction(Object.isNull(original) ? "add" : "edit", original, text);
  }

  private pickButton(random: SeededRandom, selector: string): HTMLElement | null {
    const buttons = DomFixture.all(this.element(), selector);
    return buttons[random.below(Math.max(buttons.length, 1))] ?? null;
  }

  private textOf(button: HTMLElement | null): string | null {
    return button?.closest("li")?.querySelector(".nol-setting-list-text")?.textContent ?? null;
  }

  private element(): HTMLElement {
    return DomFixture.host(this.host());
  }

  private host(): ComponentFixture<SettingListParent> {
    return DomFixture.present(this.fixture);
  }
}
