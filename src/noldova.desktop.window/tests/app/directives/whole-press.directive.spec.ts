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

  const key = (type: "keydown" | "keyup", name: string, repeat: boolean = false) => (button: HTMLButtonElement): boolean =>
    button.dispatchEvent(new KeyboardEvent(type, { key: name, repeat, bubbles: true, cancelable: true }));
  const mouse = 1;
  const finger = 7;
  const point = (type: string, pointerId: number = mouse) => (target: EventTarget): boolean => target.dispatchEvent(new PointerEvent(type, { pointerId, isPrimary: true, bubbles: true }));
  const click = (detail: number, pointerId: number = detail === 0 ? -1 : mouse) => (button: HTMLButtonElement): boolean => button.dispatchEvent(new PointerEvent("click", { detail, pointerId, bubbles: true }));
  const ways = [
    ["a pointer", [point("pointerdown")], [point("pointerup"), click(1)]],
    ["Space", [key("keydown", " ")], [key("keyup", " "), click(0)]],
    ["a held Space", [key("keydown", " "), key("keydown", " ", true)], [key("keyup", " "), click(0)]],
    ["Enter", [key("keydown", "Enter")], [click(0), key("keyup", "Enter")]]
  ] as const;
  const others = [
    ["nothing", []],
    ["Shift", [key("keydown", "Shift"), key("keyup", "Shift")]],
    ["a letter", [key("keydown", "a"), key("keyup", "a")]],
    ["a finger that taps elsewhere", [() => point("pointerdown", finger)(document.body), () => point("pointerup", finger)(document.body)]],
    ["a finger that is let go elsewhere", [point("pointerdown", finger), () => point("pointerup", finger)(document.body)]],
    ["a finger that is cancelled", [point("pointerdown", finger), point("pointercancel", finger)]]
  ] as const;

  for (const [way, begin, end] of ways)
    for (const [other, between] of others)
      it(`tells a whole press by ${way} with ${other} meanwhile, and none whose meaning changed before it ended`, () => {
        const { button, host, change } = show();
        const run = (steps: readonly ((target: HTMLButtonElement) => boolean)[]): void => steps.forEach(t => t(button));

        run([...begin, ...between, ...end]);
        run(begin);
        change("discard");
        run([...between, ...end]);
        const afterChange = [...host.runs];
        run([...begin, ...end]);

        expect([afterChange, host.runs]).toEqual([["undo"], ["undo", "discard"]]);
      });

  it("keeps a held press apart from another one that begins and ends meanwhile", () => {
    const { button, host, change } = show();

    point("pointerdown")(button);
    key("keydown", " ")(button);
    change("discard");
    [key("keydown", "Enter"), click(0), key("keyup", "Enter")].forEach(t => t(button));
    const byEnter = [...host.runs];
    [key("keyup", " "), click(0), point("pointerup"), click(1)].forEach(t => t(button));

    expect([byEnter, host.runs]).toEqual([["discard"], ["discard"]]);
  });

  it.each([[mouse, finger], [finger, mouse]])("tells each of two pointers on the button by what it began with (%i, then %i)", (first, second) => {
    const { button, host, change } = show();

    point("pointerdown", first)(button);
    change("discard");
    [point("pointerdown", second), point("pointerup", second), click(1, second)].forEach(t => t(button));
    const bySecond = [...host.runs];
    [point("pointerup", first), click(1, first)].forEach(t => t(button));

    expect([bySecond, host.runs]).toEqual([["discard"], ["discard"]]);
  });

  const left: readonly (readonly [string, readonly ((button: HTMLButtonElement) => boolean)[]])[] = [
    ["let go elsewhere", [point("pointerdown"), () => point("pointerup")(document.body)]],
    ["cancelled", [point("pointerdown"), point("pointercancel")]],
    ["left with Space down", [key("keydown", " "), t => t.dispatchEvent(new FocusEvent("blur"))]],
    ["ended without a click by Enter", [key("keydown", "Enter"), key("keyup", "Enter")]]
  ];
  for (const [name, steps] of left)
    it.each([0, 1])(`forgets a press ${name}, so a click of its own after the meaning changed runs (detail %i)`, detail => {
      const { button, host, change } = show();

      steps.forEach(t => t(button));
      change("discard");
      click(detail)(button);

      expect(host.runs).toEqual(["discard"]);
    });

  it("runs once for a held Enter, and tells a click that no press began, such as a screen reader's", () => {
    const { button, host } = show();

    const allowed = [key("keydown", "Enter")(button), key("keydown", "Enter", true)(button), key("keydown", " ", true)(button)];
    button.click();

    expect([allowed, host.runs]).toEqual([[true, false, true], ["undo"]]);
  });
});
