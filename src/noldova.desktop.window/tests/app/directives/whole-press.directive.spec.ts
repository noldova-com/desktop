/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type WritableSignal, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { WholePressDirective } from "../../../src/app/directives/whole-press.directive";
import { DomFixture } from "../../fixtures/dom.fixture";

@Component({
  imports: [WholePressDirective],
  template: `<button type="button" [nolWholePress]="meaning()" (pressed)="runs.push(meaning())">Run</button>`
})
class HostComponent {
  public readonly meaning: WritableSignal<string> = signal("undo");
  public readonly runs: string[] = [];
}

describe("WholePressDirective", () => {
  function show(): { readonly button: HTMLButtonElement; readonly host: HostComponent; readonly change: (meaning: string) => void } {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return {
      button: DomFixture.oneOf(DomFixture.host(fixture), "button", HTMLButtonElement),
      host: fixture.componentInstance,
      change: meaning => {
        fixture.componentInstance.meaning.set(meaning);
        fixture.detectChanges();
      }
    };
  }

  const press = (button: HTMLButtonElement, key: string, repeat: boolean = false): boolean =>
    button.dispatchEvent(new KeyboardEvent("keydown", { key, repeat, bubbles: true, cancelable: true }));

  it.each(["pointer", "key"])("tells a whole press by the %s, and none whose meaning changed before it ended", kind => {
    const { button, host, change } = show();
    const hold = (): boolean => kind === "key" ? press(button, " ") : button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    hold();
    button.click();
    hold();
    change("discard");
    button.click();
    const afterChange = [...host.runs];
    hold();
    button.click();

    expect([afterChange, host.runs]).toEqual([["undo"], ["undo", "discard"]]);
  });

  it("goes by the meaning the held key began with, not the one its repeats find", () => {
    const { button, host, change } = show();

    press(button, " ");
    change("discard");
    const isRepeatAllowed = press(button, " ", true);
    button.click();

    expect([isRepeatAllowed, host.runs]).toEqual([true, []]);
  });

  it("runs once for a held Enter, and tells a click that no press began, such as a screen reader's", () => {
    const { button, host } = show();

    const allowed = [press(button, "Enter"), press(button, "Enter", true)];
    button.click();

    expect([allowed, host.runs]).toEqual([[true, false], ["undo"]]);
  });
});
