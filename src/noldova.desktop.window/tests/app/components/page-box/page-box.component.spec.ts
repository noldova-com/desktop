/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

import "@noldova/context.core";
import { DefaultTheme, ThemeMode } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { PageBoxComponent } from "../../../../src/app/components/page-box/page-box.component";
import { DomFixture } from "../../../fixtures/dom.fixture";

describe("PageBoxComponent", () => {
  let host: HTMLElement;
  let answers: string[];
  let box: ComponentFixture<PageBoxComponent>;

  beforeEach(() => {
    host = document.createElement("div");
    Object.assign(host.style, { position: "fixed", left: "0", top: "0", width: "40rem", height: "20rem" });
    document.body.append(host);
    answers = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    box.destroy();
    host.remove();
    AppearanceFixture.reset();
  });

  async function renderAsync(inputs: Partial<Record<string, unknown>> = {}, age: number = 500): Promise<HTMLElement> {
    box = TestBed.createComponent(PageBoxComponent);
    box.componentRef.setInput("title", "example.com asks");
    box.componentRef.setInput("text", "Go on?");
    for (const [name, value] of Object.entries(inputs))
      box.componentRef.setInput(name, value);
    box.componentInstance.answered.subscribe(t => answers.push(`${t.outcome} ${t.text} ${t.stops}`));
    const element = DomFixture.host(box);
    host.append(element);
    const now = performance.now.bind(performance);
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now() - age);
    await box.whenStable();
    clock.mockRestore();
    return element;
  }

  function button(element: HTMLElement, name: "Accept" | "Cancel"): HTMLElement {
    return DomFixture.one(element, `[data-nol-page-box="${name}"]`);
  }

  function key(target: HTMLElement, name: string, options: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...options });
    target.dispatchEvent(event);
    return event;
  }

  it("names the site and describes itself with the page's words, and offers only what it was given", async () => {
    const element = await renderAsync();
    const dialog = DomFixture.one(element, "[role=alertdialog]");
    const words = ["aria-labelledby", "aria-describedby"].map(t => DomFixture.present(document.getElementById(DomFixture.present(dialog.getAttribute(t)))).textContent.trim());
    const plain = [DomFixture.all(element, "button").map(t => t.textContent.trim()).join(), DomFixture.all(element, "input").length];
    box.componentRef.setInput("cancelLabel", "Cancel");
    box.componentRef.setInput("offersStop", true);
    box.componentRef.setInput("preset", "Untitled");
    await box.whenStable();
    const field = DomFixture.oneOf(element, "input[nol-text-field]", HTMLInputElement);

    expect(words).toEqual(["example.com asks", "Go on?"]);
    expect(plain).toEqual(["OK", 0]);
    expect(DomFixture.all(element, "button").map(t => t.textContent.trim())).toEqual(["Cancel", "OK"]);
    expect([field.value, field.getAttribute("aria-labelledby"), DomFixture.one(element, "nol-checkbox").textContent.trim()])
      .toEqual(["Untitled", dialog.getAttribute("aria-labelledby"), "Don’t show more boxes from this page"]);
  });

  it("answers with the button, the field's text and the check box", async () => {
    const element = await renderAsync({ preset: "Untitled", cancelLabel: "Cancel", offersStop: true });
    const field = DomFixture.oneOf(element, "input[nol-text-field]", HTMLInputElement);
    field.value = "Ideas";
    DomFixture.one(element, "nol-checkbox input").click();
    button(element, "Accept").click();
    button(element, "Cancel").click();

    expect(answers).toEqual(["Accepted Ideas true", "Dismissed  true"]);
  });

  it("answers yes with an empty text when it asks for none", async () => {
    const element = await renderAsync();
    button(element, "Accept").click();

    expect(answers).toEqual(["Accepted  false"]);
  });

  it("takes no press in its first half second, neither one that began in it nor a key", async () => {
    const element = await renderAsync({ preset: "Untitled", cancelLabel: "Cancel" }, 0);
    const accept = button(element, "Accept");
    const field = DomFixture.oneOf(element, "input[nol-text-field]", HTMLInputElement);
    accept.click();
    accept.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    const now = performance.now.bind(performance);
    const later = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(later, "timeStamp", { value: now() + 600 });
    accept.dispatchEvent(later);
    key(field, "Enter");
    key(field, "Escape");
    const early = answers.length;
    for (const next of [new PointerEvent("pointerdown", { bubbles: true }), new MouseEvent("click", { bubbles: true })]) {
      Object.defineProperty(next, "timeStamp", { value: now() + 600 });
      accept.dispatchEvent(next);
    }

    expect([early, answers]).toEqual([0, ["Accepted Untitled false"]]);
  });

  it("takes Enter in the field as OK and Escape as Cancel, keeps both keys to itself, and no held key or one of an input method", async () => {
    const element = await renderAsync({ preset: "Untitled" });
    const field = DomFixture.oneOf(element, "input[nol-text-field]", HTMLInputElement);
    const outside: string[] = [];
    host.addEventListener("keydown", t => outside.push(t.key));
    for (const name of ["Enter", "Escape"]) {
      key(field, name, { repeat: true });
      key(field, name, { isComposing: true });
    }
    const before = answers.length;
    const prevented = ["Enter", "Escape"].map(t => key(field, t).defaultPrevented);

    expect([before, answers]).toEqual([0, ["Accepted Untitled false", "Dismissed  false"]]);
    expect([prevented, outside]).toEqual([[true, true], ["Enter", "Escape"]]);
  });

  it("takes no press of a key that was already held when it came, and the next one", async () => {
    const element = await renderAsync();
    const accept = button(element, "Accept");
    key(accept, "Enter", { repeat: true });
    accept.click();
    const held = answers.length;
    key(accept, "Enter");
    key(accept, "Enter", { repeat: true });
    accept.click();

    expect([held, answers]).toEqual([0, ["Accepted  false"]]);
  });

  it("takes the focus only when it is told to: the field with its text selected, or OK", async () => {
    const outside = host.appendChild(document.createElement("button"));
    outside.focus();
    await renderAsync({ preset: "Untitled" });
    const kept = document.activeElement === outside;
    box.destroy();
    const asking = await renderAsync({ preset: "Untitled", takesFocus: true });
    const field = DomFixture.oneOf(asking, "input[nol-text-field]", HTMLInputElement);
    const selected = [document.activeElement === field, field.selectionStart, field.selectionEnd];
    box.destroy();
    const plain = await renderAsync({ takesFocus: true });

    expect([kept, selected]).toEqual([true, [true, 0, 8]]);
    expect(document.activeElement).toBe(button(plain, "Accept"));
  });

  it("starts at Cancel when it's told to and there is one", async () => {
    const alone = await renderAsync({ startsAtCancel: true, takesFocus: true });
    const accepts = document.activeElement === button(alone, "Accept");
    box.destroy();
    const element = await renderAsync({ startsAtCancel: true, takesFocus: true, cancelLabel: "Cancel" });

    expect([accepts, document.activeElement === button(element, "Cancel")]).toEqual([true, true]);
  });

  it("answers a real press of its button by pointer and by key", async () => {
    const element = await renderAsync({ cancelLabel: "Cancel", takesFocus: true });
    await userEvent.click(button(element, "Cancel"));
    button(element, "Accept").focus();
    await userEvent.keyboard("{Enter}");

    expect(answers).toEqual(["Dismissed  false", "Accepted  false"]);
  });

  it("keeps its buttons in view and scrolls the page's words when they are long, however narrow the page is", async () => {
    host.style.width = "14rem";
    const element = await renderAsync({ text: `${"word ".repeat(2000)}${"x".repeat(500)}`, cancelLabel: "Cancel", offersStop: true });
    const page = host.getBoundingClientRect();
    const dialog = DomFixture.one(element, "[role=alertdialog]").getBoundingClientRect();
    const buttons = DomFixture.all(element, "button").map(t => t.getBoundingClientRect());
    const body = DomFixture.one(element, ".nol-page-box-body");

    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth);
    expect([dialog, ...buttons].every(t => t.left >= page.left && t.right <= page.right && t.top >= page.top && t.bottom <= page.bottom)).toBe(true);
  });

  it("scrolls as a whole in a page too low for its buttons, and keeps a line of the page's words", async () => {
    host.style.height = "6rem";
    const element = await renderAsync({ text: "word ".repeat(2000), preset: "Untitled", cancelLabel: "Cancel", offersStop: true });
    const dialog = DomFixture.one(element, "[role=alertdialog]");
    const body = DomFixture.one(element, ".nol-page-box-body");
    const line = Number.parseFloat(getComputedStyle(body).lineHeight);
    dialog.scrollTop = dialog.scrollHeight;
    const page = host.getBoundingClientRect();
    const accept = button(element, "Accept").getBoundingClientRect();

    expect(getComputedStyle(dialog).overflowY).toBe("auto");
    expect(body.clientHeight).toBeGreaterThanOrEqual(Math.floor(line));
    expect([accept.top >= page.top, accept.bottom <= page.bottom]).toEqual([true, true]);
  });

  it.each([ThemeMode.Light, ThemeMode.Dark])("paints itself opaque in the theme's colors over the page it dims (%s)", async mode => {
    AppearanceFixture.apply(DefaultTheme.theme, mode, 13);
    const element = await renderAsync();
    const dialog = getComputedStyle(DomFixture.one(element, "[role=alertdialog]"));
    const cover = getComputedStyle(DomFixture.one(element, ".nol-page-box-cover")).backgroundColor;

    expect([DomFixture.alphaOf(dialog.backgroundColor), DomFixture.alphaOf(cover)]).toEqual([1, mode === ThemeMode.Light ? 0.12 : 0.35]);
    expect(dialog.color).not.toBe(dialog.backgroundColor);
  });
});
