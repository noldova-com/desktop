/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import type {} from "@vitest/browser-playwright";
import { page, userEvent } from "vitest/browser";

import { DefaultTheme, SelectOption, type Theme, ThemeMode } from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";
import { SettingCondition, type SettingDefinition, SettingOption, SettingType } from "@noldova/desktop.protocol";

import { SettingRowComponent } from "../../../../src/app/components/setting-row/setting-row.component";
import { SettingNoteAction } from "../../../../src/app/models/setting-note-action";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { SettingsFixture } from "../../../fixtures/settings.fixture";
import { MediaFixture } from "../../../fixtures/media.fixture";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { UnlimitedPlacement } from "../../../fixtures/unlimited-placement";

describe("SettingRowComponent", () => {
  let fixture: ComponentFixture<SettingRowComponent>;
  let changes: JsonValue[];
  let drafts: (string | undefined)[];
  let resets: number;
  let runs: number;
  const checkedSites: SettingDefinition = SettingsFixture.define("notes.sites", "Sites", "The sites notes link to.", SettingType.text(200, true), String.empty, "Notes", "Links");
  const opacity: SettingDefinition = SettingsFixture.define("clock.opacity", "Opacity", "How much of the face shows.", SettingType.number(0, 1, 0.25, true), 0.5, "Clock", "Face");
  const handOffs: SettingDefinition = SettingsFixture.define("chat.handOffs", "Hand-offs", "How deep work passes.", SettingType.number(0, 100, 1, false, true), 4, "Chat", "Replies");
  const glow: SettingDefinition = SettingsFixture.define("clock.glow", "Glow", "How far the glow reaches.", SettingType.number(0, 10, 1, true, true), 4, "Clock", "Face");

  function render(definition: SettingDefinition, value?: JsonValue, isSet: boolean = false, query: string = String.empty, theme = DefaultTheme.theme, mode = ThemeMode.Light,
    panelSize?: number): HTMLElement {
    AppearanceFixture.apply(theme, mode, panelSize);
    fixture = TestBed.createComponent(SettingRowComponent);
    fixture.componentRef.setInput("definition", definition);
    fixture.componentRef.setInput("value", value);
    fixture.componentRef.setInput("isSet", isSet);
    fixture.componentRef.setInput("query", query);
    fixture.componentRef.setInput("modules", [new SelectOption("clock", "Clock"), new SelectOption("notes", "Notes")]);
    fixture.componentInstance.changed.subscribe(t => changes.push(t));
    fixture.componentInstance.drafted.subscribe(t => {
      drafts.push(t?.text);
      fixture.componentRef.setInput("draft", t);
    });
    fixture.componentInstance.reset.subscribe(() => resets++);
    fixture.componentInstance.run.subscribe(() => runs++);
    fixture.detectChanges();
    return DomFixture.host(fixture);
  }

  function baseline(host: Element): number {
    const probe = document.createElement("span");
    probe.style.display = "inline-block";
    host.prepend(probe);
    const bottom = probe.getBoundingClientRect().bottom;
    probe.remove();
    return bottom;
  }

  function measureBaselineThroughAlignedCopy(field: HTMLInputElement): number {
    const line = document.createElement("div");
    line.style.display = "flex";
    line.style.alignItems = "baseline";
    const copy = field.cloneNode();
    if (!(copy instanceof HTMLInputElement))
      throw new Error("The copy is not an input.");
    copy.value = field.value;
    const text = document.createElement("div");
    line.append(copy, text);
    document.body.append(line);
    const offset = baseline(text) - copy.getBoundingClientRect().top;
    line.remove();
    return field.getBoundingClientRect().top + offset;
  }

  function renderChecked(value: string, theme = DefaultTheme.theme, mode = ThemeMode.Light): HTMLElement {
    const row = render(checkedSites, value, true, String.empty, theme, mode);
    fixture.componentRef.setInput("check", (text: string): string | null => text.includes(" ") ? "Enter hosts only." : null);
    fixture.detectChanges();
    return row;
  }

  function renderFormat(format: readonly [SettingDefinition, string], note: string, theme: Theme, mode: ThemeMode, panelSize?: number): HTMLElement {
    const row = render(format[0], format[1], false, String.empty, theme, mode, panelSize);
    fixture.componentRef.setInput("note", note);
    fixture.detectChanges();
    return row;
  }

  function measureFormat(row: HTMLElement): { gap: number; baseline: number } {
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    const note = DomFixture.one(row, ".nol-setting-row-note");
    return {
      gap: Math.round(note.getBoundingClientRect().left - field.getBoundingClientRect().right - AppearanceFixture.measureLook("space-2")),
      baseline: Math.round(baseline(note) - measureBaselineThroughAlignedCopy(field))
    };
  }

  const timeFormat: readonly [SettingDefinition, string] = [SettingsFixture.timeFormat, "HH:mm"];
  const dateTimeFormat: readonly [SettingDefinition, string] = [SettingsFixture.dateTimeFormat, "d MMM yyyy, HH:mm"];
  const formats: readonly (readonly [SettingDefinition, string])[] = [timeFormat, dateTimeFormat];

  beforeEach(() => {
    changes = [];
    drafts = [];
    resets = 0;
    runs = 0;
  });

  afterEach(async () => {
    await userEvent.keyboard("{Escape}");
    await userEvent.unhover(DomFixture.host(fixture));
    AppearanceFixture.reset();
  });

  it("shows the title, name and description with the query's matches marked, and no marker or Reset while the value is not set", () => {
    const row = render(SettingsFixture.panelSize, undefined, false, "size");

    expect(row.getAttribute("data-setting")).toBe("desktop.panelSize");
    expect(row.querySelector(".nol-setting-row-title")?.textContent).toBe("Interface text size");
    expect(row.querySelector(".nol-setting-row-name")?.textContent).toBe("desktop.panelSize");
    expect([...row.querySelectorAll("mark")].map(t => t.textContent)).toEqual(["size", "Size", "size"]);
    expect([row.querySelector(".nol-setting-row-marker"), row.querySelector(".nol-setting-row-reset")]).toEqual([null, null]);
    expect(DomFixture.oneOf(row, "input", HTMLInputElement).value).toBe("13");
  });

  it("marks a set value with a named marker that is not color alone, and resets it", async () => {
    const row = render(SettingsFixture.mode, "Dark", true);
    const marker = DomFixture.one(row, ".nol-setting-row-marker");

    await page.getByRole("button", { name: "Reset Mode" }).click();

    expect([marker.getAttribute("role"), marker.getAttribute("aria-label"), marker.textContent]).toEqual(["img", "Modified", "circle"]);
    expect(getComputedStyle(marker).color).toBe(AppearanceFixture.readColor(DefaultTheme.theme, ThemeMode.Light, "accent"));
    expect(getComputedStyle(marker).fontVariationSettings).toBe("\"FILL\" 1");
    const title = getComputedStyle(DomFixture.oneOf(row, ".nol-setting-row-title", Element));
    expect(title.fontWeight).toBe(title.getPropertyValue("--nol-weight-emphasis").trim());
    expect(resets).toBe(1);
  });

  it("shows an action as its title and description with a button that runs it from the keyboard, never as modified", async () => {
    const row = render(SettingsFixture.alarms, undefined, false, "alarm");
    fixture.componentRef.setInput("canRun", true);
    fixture.detectChanges();

    row.querySelector<HTMLButtonElement>(".nol-setting-row-control button")?.focus();
    await userEvent.keyboard("{Enter}");

    expect([row.querySelector(".nol-setting-row-title")?.textContent, row.querySelector(".nol-setting-row-description")?.textContent]).toEqual(["Alarms", "The times the clock rings, in a tab of their own."]);
    expect([...row.querySelectorAll("mark")].map(t => t.textContent)).toEqual(["Alarm", "alarm", "alarm"]);
    expect([row.querySelector(".nol-setting-row-marker"), row.querySelector(".nol-setting-row-reset")]).toEqual([null, null]);
    expect([runs, changes]).toEqual([1, []]);
  });

  it("disables an action while its command cannot run", () => {
    const row = render(SettingsFixture.alarms);
    const button = row.querySelector<HTMLButtonElement>(".nol-setting-row-control button");

    button?.click();

    expect([button?.disabled, runs]).toEqual([true, 0]);
  });

  it("describes every kind of control by its description, which a boolean's checkbox takes as its label instead", () => {
    const controls: readonly (readonly [SettingDefinition, JsonValue, string])[] = [
      [SettingsFixture.mode, "Dark", "[role=radiogroup]"],
      [SettingsFixture.accent, "Blue", ".nol-select-button"],
      [SettingsFixture.panelSize, 14, "input"],
      [opacity, 0.5, "[role=slider]"],
      [SettingsFixture.greeting, "Noon", "input"],
      [SettingsFixture.alarms, null, "button"],
      [SettingsFixture.mutedModules, [], "[role=group]"]
    ];
    const described = controls.map(([definition, value, selector]) => {
      const row = render(definition, value);
      const ids = row.querySelector(`.nol-setting-row-control ${selector}`)?.getAttribute("aria-describedby")?.split(" ") ?? [];
      return [definition.name.text, ids.map(t => document.getElementById(t)?.textContent?.trim())];
    });
    const languages = render(SettingsFixture.spellCheckLanguages, []);
    fixture.componentRef.setInput("languages", [new SelectOption("en-US", "English (United States)")]);
    fixture.detectChanges();
    const languageIds = languages.querySelector(".nol-setting-row-control [role=group]")?.getAttribute("aria-describedby")?.split(" ") ?? [];
    const languagesDescribed = languageIds.map(t => document.getElementById(t)?.textContent?.trim());
    const boolean = render(SettingsFixture.doNotDisturb, false);

    expect(languagesDescribed).toEqual([SettingsFixture.spellCheckLanguages.description]);
    expect(described).toEqual(controls.map(([definition]) => [definition.name.text, [definition.description]]));
    expect([boolean.querySelector(".nol-setting-row-description"), boolean.querySelector("input")?.getAttribute("aria-describedby")]).toEqual([null, null]);
  });

  it("changes a boolean with its checkbox, labelled by the description", async () => {
    render(SettingsFixture.doNotDisturb, false);

    await page.getByRole("checkbox", { name: "Holds back notifications on this device." }).click();

    expect(changes).toEqual([true]);
  });

  it("shows a choice of few options as choice pills, and changes it with the pointer and the arrow keys", async () => {
    const row = render(SettingsFixture.mode, "System");
    const pills = (): string[] => [...row.querySelectorAll("[role=radio]")].filter(t => t.getAttribute("aria-checked") === "true").map(t => t.textContent?.trim() ?? String.empty);

    expect(row.querySelector("nol-select")).toBeNull();
    expect(row.querySelector("[role=radiogroup]")?.getAttribute("aria-label")).toBe("Mode");
    expect(pills()).toEqual(["System"]);
    await page.getByRole("radio", { name: "Dark" }).click();
    fixture.componentRef.setInput("value", "Dark");
    fixture.detectChanges();
    DomFixture.one(row, "[role=radio][aria-checked=true]").focus();
    await userEvent.keyboard("{ArrowLeft}");

    expect(changes).toEqual(["Dark", "Light"]);
  });

  it("leaves an option the app hides out of a choice, and shows the default as chosen while that option is stored", () => {
    const options = [new SettingOption("Page", "Open a page"), new SettingOption("Close", "Close the window", SettingCondition.BrowserModule, true),
      new SettingOption("Keep", "Do nothing")];
    const row = render(SettingsFixture.define("notes.last", "Last note", "What happens then.", SettingType.choice(options), "Keep", "Notes", "Start"),
      "Close", true);
    const pills = [...row.querySelectorAll("[role=radio]")];

    expect(pills.map(t => [t.textContent?.trim(), t.getAttribute("aria-checked")])).toEqual([["Open a page", "false"], ["Do nothing", "true"]]);
  });

  it("shows a choice of more than four options, or of a single one, as a select", async () => {
    const lone = render(SettingsFixture.theme, "Default");
    const isLoneSelect = [lone.querySelector("[role=radiogroup]"), lone.querySelector("nol-select")?.tagName];
    const row = render(SettingsFixture.accent, "Blue");

    expect(isLoneSelect).toEqual([null, "NOL-SELECT"]);
    expect([row.querySelector("[role=radiogroup]"), row.querySelector("nol-select")?.tagName]).toEqual([null, "NOL-SELECT"]);
    await page.getByRole("button", { name: "Accent, Blue" }).click();
    await page.getByRole("option", { name: "Violet" }).click();

    expect(changes).toEqual(["Violet"]);
  });

  it("shows a dynamic choice with the options it is supplied, as pills for a few and a select for more", async () => {
    const row = render(SettingsFixture.model, String.empty);
    fixture.componentRef.setInput("supplied", [new SettingOption(String.empty, "Provider default"), new SettingOption("large", "Large")]);
    fixture.detectChanges();
    const titles = [...row.querySelectorAll("[role=radio]")].map(t => t.textContent?.trim());

    await page.getByRole("radio", { name: "Large" }).click();
    fixture.componentRef.setInput("supplied", ["a", "b", "c", "d", "e"].map(t => new SettingOption(t, t.toUpperCase())));
    fixture.componentRef.setInput("value", "a");
    fixture.detectChanges();

    expect(titles).toEqual(["Provider default", "Large"]);
    expect([row.querySelector("[role=radiogroup]"), row.querySelector("nol-select")?.tagName]).toEqual([null, "NOL-SELECT"]);
    expect(changes).toEqual(["large"]);
  });

  it("keeps a value that is not among the supplied options, marked unavailable and still selected, empty or not", () => {
    const titles = (value: string): (string | undefined)[] => {
      const row = render(SettingsFixture.model, value);
      fixture.componentRef.setInput("supplied", [new SettingOption("small", "Small"), new SettingOption("large", "Large")]);
      fixture.detectChanges();
      return [...row.querySelectorAll("[role=radio]")].map(t => `${t.textContent?.trim()}${t.getAttribute("aria-checked") === "true" ? " checked" : String.empty}`);
    };

    expect(titles("retired")).toEqual(["retired (unavailable) checked", "Small", "Large"]);
    expect(titles(String.empty)).toEqual(["None (unavailable) checked", "Small", "Large"]);
    expect(changes).toEqual([]);
  });

  for (const mode of [ThemeMode.Light, ThemeMode.Dark])
    it(`shows the value alone in a disabled select of the same size until options are supplied, in ${mode} mode`, () => {
      const row = render(SettingsFixture.model, "large", true, String.empty, DefaultTheme.theme, mode);
      const button = (): HTMLButtonElement => DomFixture.oneOf(row, ".nol-select-button", HTMLButtonElement);
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      const waiting = button().getBoundingClientRect();
      const waitingState = [button().getAttribute("aria-disabled"), button().getAttribute("aria-label")];
      fixture.componentRef.setInput("supplied", [new SettingOption("large", "Large")]);
      fixture.detectChanges();
      const supplied = button().getBoundingClientRect();

      expect(waitingState).toEqual(["true", "Model, large"]);
      expect([button().getAttribute("aria-disabled"), button().getAttribute("aria-label")]).toEqual([null, "Model, Large"]);
      expect([waiting.left / rem, waiting.top / rem, waiting.height / rem]).toEqual([supplied.left / rem, supplied.top / rem, supplied.height / rem]);
    });

  it("keeps a number outside its range or step as typed, marked invalid and explained, until it is corrected", () => {
    const row = render(SettingsFixture.panelSize, 14);
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    const shown: string[][] = [];

    for (const value of ["20", "13.5", String.empty, "16"]) {
      field.value = value;
      field.dispatchEvent(new Event("change"));
      fixture.detectChanges();
      const alert = row.querySelector("[role=alert]");
      const description = row.querySelector(".nol-setting-row-description")?.id;
      shown.push([field.value, alert?.textContent?.trim() ?? String.empty, String(field.getAttribute("aria-invalid")), String(field.getAttribute("aria-describedby") === `${description} ${alert?.id}`)]);
    }

    expect(shown).toEqual([
      ["20", "Enter a whole number from 12 to 18.", "true", "true"],
      ["13.5", "Enter a whole number from 12 to 18.", "true", "true"],
      [String.empty, "Enter a whole number from 12 to 18.", "true", "true"],
      ["16", String.empty, "null", "false"]
    ]);
    expect(changes).toEqual([16]);
  });

  it("puts the stored number back with Escape, and lets Escape through when there is nothing to put back", async () => {
    const row = render(SettingsFixture.panelSize, 14);
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    const passed: string[] = [];
    const listen = (event: KeyboardEvent): number => passed.push(event.key);
    document.addEventListener("keydown", listen);
    let reverted: unknown[] = [];

    try {
      field.focus();
      await userEvent.keyboard("{Escape}");
      field.value = "20";
      field.dispatchEvent(new Event("change"));
      fixture.detectChanges();
      await userEvent.keyboard("{Escape}");
      fixture.detectChanges();
      reverted = [field.value, row.querySelector("[role=alert]"), field.getAttribute("aria-invalid")];
      field.value = "17";
      await userEvent.keyboard("{Escape}");
    } finally {
      document.removeEventListener("keydown", listen);
    }

    expect(reverted).toEqual(["14", null, null]);
    expect([field.value, passed, changes]).toEqual(["14", ["Escape"], []]);
  });

  it("keeps a rejected number and its error across stored changes until Escape takes the latest value", async () => {
    const row = render(SettingsFixture.panelSize, 14, true);
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    field.value = "20";
    field.dispatchEvent(new Event("change"));
    fixture.detectChanges();
    for (const value of [undefined, 16]) {
      fixture.componentRef.setInput("value", value);
      fixture.detectChanges();
      expect([field.value, field.getAttribute("aria-invalid")]).toEqual(["20", "true"]);
    }
    field.focus();
    await userEvent.keyboard("{Escape}");
    fixture.detectChanges();

    expect([field.value, row.querySelector("[role=alert]"), changes]).toEqual(["16", null, []]);
  });

  it("explains a range with another step in its words", () => {
    const row = render(SettingsFixture.define("clock.ratio", "Ratio", "A ratio.", SettingType.number(0, 1, 0.25), 0.5, "Clock", "Ticks"));
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);

    field.value = "0.3";
    field.dispatchEvent(new Event("change"));
    fixture.detectChanges();

    expect(row.querySelector("[role=alert]")?.textContent?.trim()).toBe("Enter a number from 0 to 1 in steps of 0.25.");
  });

  it("draws a number that opts into a slider as a slider named by its title, over its range, and a number without the opt-in as a typed field", () => {
    const slider = render(opacity, 0.75);
    const thumb = DomFixture.one(slider, "[role=slider]");
    const drawn = [thumb.getAttribute("aria-label"), thumb.getAttribute("aria-valuemin"), thumb.getAttribute("aria-valuemax"), thumb.getAttribute("aria-valuenow"), slider.querySelector("input")];
    const shown = (value?: JsonValue): string | null => DomFixture.one(render(opacity, value), "[role=slider]").getAttribute("aria-valuenow");
    const others = [shown(), shown("half")];
    const typed = render(SettingsFixture.panelSize, 14);

    expect([drawn, others]).toEqual([["Opacity", "0", "1", "0.75", null], ["0.5", "0"]]);
    expect([typed.querySelector("[role=slider]"), typed.querySelector("input")?.type]).toEqual([null, "number"]);
  });

  it("offers Unlimited at the end of a number that may be unlimited, named with its title, saving null with it and the number shown before without it", async () => {
    const row = render(handOffs, 7);
    const field = DomFixture.oneOf(row, "input[type=number]", HTMLInputElement);
    const box = page.getByRole("checkbox", { name: "Unlimited Hand-offs" });
    const checkbox = DomFixture.oneOf(row, "nol-checkbox input", HTMLInputElement);
    const before = [DomFixture.one(row, "nol-checkbox").textContent?.trim(), checkbox.checked, field.disabled, field.value];

    await box.click();
    fixture.componentRef.setInput("value", null);
    fixture.detectChanges();
    const unlimited = [checkbox.checked, field.disabled, field.value];
    await box.click();

    expect(before).toEqual(["Unlimited", false, false, "7"]);
    expect(unlimited).toEqual([true, true, String.empty]);
    expect(changes).toEqual([null, 7]);
  });

  it("goes back from Unlimited to the default when no number was shown, or to the minimum when the default is unlimited too", async () => {
    const unlimitedByDefault = SettingsFixture.define("chat.depth", "Depth", "How deep work goes.", SettingType.number(2, 100, 1, false, true), null, "Chat", "Replies");

    render(handOffs, null);
    await page.getByRole("checkbox", { name: "Unlimited Hand-offs" }).click();
    render(unlimitedByDefault);
    await page.getByRole("checkbox", { name: "Unlimited Depth" }).click();

    expect(changes).toEqual([4, 2]);
  });

  it("goes back from Unlimited to the number the row showed last, whether the box, a reset or a new value turned Unlimited on", async () => {
    const depth = SettingsFixture.define("chat.depth", "Depth", "How deep work goes.", SettingType.number(2, 100, 1, false, true), null, "Chat", "Replies");
    const row = render(depth, 7);
    const box = page.getByRole("checkbox", { name: "Unlimited Depth" });
    const field = DomFixture.oneOf(row, "input[type=number]", HTMLInputElement);
    const shown = [20, undefined, 30, null];

    await box.click();
    fixture.componentRef.setInput("value", null);
    fixture.detectChanges();
    await box.click();
    fixture.componentRef.setInput("value", 7);
    fixture.detectChanges();
    field.value = "20";
    field.dispatchEvent(new Event("change"));
    for (const value of shown) {
      fixture.componentRef.setInput("value", value);
      fixture.detectChanges();
      if (!Object.isNumber(value))
        await box.click();
    }

    expect(changes).toEqual([null, 7, 20, 20, 30]);
  });

  it("shows the default for a null value of a number without the opt-in, as before Unlimited", () => {
    const row = render(SettingsFixture.panelSize, null);

    expect([DomFixture.oneOf(row, "input", HTMLInputElement).value, DomFixture.oneOf(row, "input", HTMLInputElement).disabled]).toEqual(["13", false]);
  });

  it("disables a slider while its number is unlimited, and offers no Unlimited for a number without the opt-in", () => {
    const slider = render(SettingsFixture.define("clock.glow", "Glow", "How far the glow reaches.", SettingType.number(0, 1, 0.25, true, true), 0.5, "Clock", "Face"), null);
    const disabled = [DomFixture.one(slider, "[role=slider]").getAttribute("aria-disabled"), DomFixture.oneOf(slider, "nol-checkbox input", HTMLInputElement).checked];
    const typed = render(SettingsFixture.panelSize, 14);
    const offered = [typed.querySelector("nol-checkbox"), DomFixture.oneOf(typed, "input", HTMLInputElement).disabled];

    expect([disabled, offered]).toEqual([["true", true], [null, false]]);
  });

  it("moves an opted-in number's slider by its declared step with the arrow, Page, Home and End keys, saving each new value once", async () => {
    const row = render(opacity, 0.5);
    DomFixture.oneOf(row, "[role=slider]", HTMLElement).focus();

    await userEvent.keyboard("{ArrowRight}{ArrowUp}{ArrowRight}{Home}{ArrowLeft}{ArrowUp}{End}{ArrowDown}{PageDown}");

    expect(changes).toEqual([0.75, 1, 0, 0.25, 1, 0.75, 0]);
  });

  it("takes a number, a text or an escape only from its own field", () => {
    const foreign = { target: document.createElement("div"), stopPropagation: () => {
      throw new Error("An escape from another element was handled.");
    } };
    const number = render(SettingsFixture.panelSize, 14);
    const numberField = fixture.debugElement.query(By.css("input"));
    numberField.triggerEventHandler("change", foreign);
    numberField.triggerEventHandler("keydown.escape", foreign);
    fixture.detectChanges();
    const numberShown = [number.querySelector("[role=alert]"), DomFixture.oneOf(number, "input", HTMLInputElement).value];
    render(SettingsFixture.greeting);
    fixture.debugElement.query(By.css("input")).triggerEventHandler("change", foreign);
    fixture.debugElement.query(By.css("input")).triggerEventHandler("input", foreign);
    fixture.debugElement.query(By.css("input")).triggerEventHandler("keydown.escape", foreign);

    expect(numberShown).toEqual([null, "14"]);
    expect([changes, drafts]).toEqual([[], []]);
  });

  it("leaves Enter to the input method while composing and skips Enter on an untouched field", async () => {
    const field = DomFixture.oneOf(render(SettingsFixture.greeting), "input", HTMLInputElement);
    field.focus();
    await userEvent.keyboard("{Enter}");
    field.value = "Midday";
    field.dispatchEvent(new Event("input"));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));

    expect(changes).toEqual([]);
    field.blur();
    expect(changes).toEqual(["Midday"]);
  });

  it("changes text when the field is committed", () => {
    const row = render(SettingsFixture.greeting);
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);

    field.value = "Midday";
    field.dispatchEvent(new Event("change"));

    expect([field.maxLength, changes]).toEqual([20, ["Midday"]]);
  });

  it("reports each text as it is typed, before it is committed", () => {
    const field = DomFixture.oneOf(render(SettingsFixture.greeting), "input", HTMLInputElement);

    for (const text of ["Noon!", "Noon!a"]) {
      field.value = text;
      field.dispatchEvent(new Event("input"));
    }

    expect([drafts, changes]).toEqual([["Noon!", "Noon!a"], []]);
  });

  it("refuses a text its check answers with a message, shows the message under the field, and saves and clears it once the entry is fixed", () => {
    const row = renderChecked("github.com");
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    const shown: string[][] = [];

    for (const value of ["git hub.com", "github.com,gitlab.com"]) {
      field.value = value;
      field.dispatchEvent(new Event("change"));
      fixture.detectChanges();
      const alert = row.querySelector("[role=alert]");
      const description = row.querySelector(".nol-setting-row-description")?.id;
      shown.push([field.value, alert?.textContent?.trim() ?? String.empty, String(field.getAttribute("aria-invalid")), String(field.getAttribute("aria-describedby") === `${description} ${alert?.id}`)]);
    }

    expect(shown).toEqual([
      ["git hub.com", "Enter hosts only.", "true", "true"],
      ["github.com,gitlab.com", String.empty, "null", "false"]
    ]);
    expect(changes).toEqual(["github.com,gitlab.com"]);
  });

  it("puts the stored text back with Escape, dropping a refused entry, its message and the draft, and lets Escape through when there is nothing to put back", async () => {
    const row = renderChecked("github.com");
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    const passed: string[] = [];
    const listen = (event: KeyboardEvent): number => passed.push(event.key);
    document.addEventListener("keydown", listen);
    let reverted: unknown[] = [];

    try {
      field.focus();
      await userEvent.keyboard("{Escape}");
      field.value = "git hub.com";
      field.dispatchEvent(new Event("change"));
      fixture.detectChanges();
      await userEvent.keyboard("{Escape}");
      fixture.detectChanges();
      reverted = [field.value, row.querySelector("[role=alert]"), field.getAttribute("aria-invalid")];
      field.value = "gitlab.com";
      field.dispatchEvent(new Event("input"));
      await userEvent.keyboard("{Escape}");
      fixture.detectChanges();
    } finally {
      document.removeEventListener("keydown", listen);
    }

    expect(reverted).toEqual(["github.com", null, null]);
    expect([field.value, passed, changes, drafts]).toEqual(["github.com", ["Escape"], [], ["git hub.com", undefined, "gitlab.com", undefined]]);
  });

  it("shows its check's message for a stored text the check refuses, without changing it, until the text is fixed", () => {
    const row = renderChecked("git hub.com");
    const shown = (): string => row.querySelector("[role=alert]")?.textContent?.trim() ?? String.empty;
    const stored = shown();
    fixture.componentRef.setInput("value", "github.com");
    fixture.detectChanges();

    expect([stored, shown(), changes]).toEqual(["Enter hosts only.", String.empty, []]);
  });

  it("saves any text when no check is supplied for it", () => {
    const row = render(checkedSites, "github.com");
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);

    field.value = "git hub.com";
    field.dispatchEvent(new Event("change"));
    fixture.detectChanges();

    expect([changes, row.querySelector("[role=alert]")]).toEqual([["git hub.com"], null]);
  });

  it("chooses modules with a checkbox each, keeping their order", async () => {
    render(SettingsFixture.mutedModules, ["notes"]);

    await page.getByRole("checkbox", { name: "Clock" }).click();
    fixture.componentRef.setInput("value", ["clock", "notes"]);
    fixture.detectChanges();
    await page.getByRole("checkbox", { name: "Notes" }).click();

    expect(changes).toEqual([["clock", "notes"], ["clock"]]);
  });

  it("checks the modules not chosen when inverse, so unchecking one chooses it", async () => {
    const row = render(SettingsFixture.mutedModules, ["notes"]);
    fixture.componentRef.setInput("isInverse", true);
    fixture.detectChanges();
    const checked = [...row.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].map(t => t.checked);

    await page.getByRole("checkbox", { name: "Clock" }).click();
    fixture.componentRef.setInput("value", ["clock", "notes"]);
    fixture.detectChanges();
    await page.getByRole("checkbox", { name: "Notes" }).click();

    expect(checked).toEqual([true, false]);
    expect(changes).toEqual([["clock", "notes"], ["clock"]]);
  });

  it("chooses spelling languages with a checkbox each, in the order offered, and leaves out one no longer offered", async () => {
    render(SettingsFixture.spellCheckLanguages, ["sv-SE"]);
    fixture.componentRef.setInput("languages", [new SelectOption("en-GB", "English (United Kingdom)"), new SelectOption("en-US", "English (United States)")]);
    fixture.detectChanges();
    const group = page.getByRole("group", { name: "Spelling languages" });

    await group.getByRole("checkbox", { name: "English (United States)" }).click();
    fixture.componentRef.setInput("value", ["en-US"]);
    fixture.detectChanges();
    await group.getByRole("checkbox", { name: "English (United Kingdom)" }).click();
    fixture.componentRef.setInput("value", ["en-GB", "en-US"]);
    fixture.detectChanges();
    await group.getByRole("checkbox", { name: "English (United States)" }).click();

    expect(changes).toEqual([["en-US"], ["en-GB", "en-US"], ["en-GB"]]);
  });

  it("describes its control by its note after its description, and by an error after both", () => {
    const row = render(SettingsFixture.panelSize, 14);
    const field = DomFixture.oneOf(row, "input", HTMLInputElement);
    const described = (): readonly string[] => (field.getAttribute("aria-describedby") ?? String.empty).split(" ").map(t => document.getElementById(t)?.textContent?.trim() ?? String.empty);
    fixture.componentRef.setInput("note", "Shows as 13:05");
    fixture.detectChanges();
    const noted = described();
    field.value = "20";
    field.dispatchEvent(new Event("change"));
    fixture.detectChanges();
    const description = SettingsFixture.panelSize.description;

    expect([noted, described()]).toEqual([[description, "Shows as 13:05"], [description, "Shows as 13:05", "Enter a whole number from 12 to 18."]]);
  });

  it("describes a checkbox by its note, also when the note comes, changes or goes later", () => {
    const row = render(SettingsFixture.define("notes.daily", "Daily backup", "Back up every day.", SettingType.boolean(), false, "Notes", "Backups"), false);
    const box = DomFixture.oneOf(row, "input[type=checkbox]", HTMLInputElement);
    const described: (string | null)[] = [];
    for (const note of [null, "Last backup: 8:45 PM", "Last backup: 9:05 PM", null]) {
      fixture.componentRef.setInput("note", note);
      fixture.detectChanges();
      const id = box.getAttribute("aria-describedby");
      described.push(id === null ? null : String(document.getElementById(id)?.textContent));
    }

    expect(described).toEqual([null, "Last backup: 8:45 PM", "Last backup: 9:05 PM", null]);
  });

  it("puts a note's button beside the note, described by the note's text, and tells when it is pressed", () => {
    const row = render(SettingsFixture.define("notes.daily", "Daily backup", "Back up every day.", SettingType.boolean(), false, "Notes", "Backups"), false);
    let runs = 0;
    fixture.componentInstance.noteRun.subscribe(() => runs++);
    fixture.componentRef.setInput("note", "An older backup is kept.");
    fixture.detectChanges();
    const alone = row.querySelector(".nol-setting-row-note button");
    fixture.componentRef.setInput("noteAction", new SettingNoteAction("Let it go", "notes.letGo"));
    fixture.detectChanges();
    const button = DomFixture.oneOf(row, ".nol-setting-row-note button", HTMLButtonElement);
    button.click();
    const whenUnavailable = runs;
    fixture.componentRef.setInput("canRunNote", true);
    fixture.detectChanges();
    button.click();
    const described = (t: Element): string | undefined => document.getElementById(String(t.getAttribute("aria-describedby")))?.textContent;

    expect(alone).toBeNull();
    expect([button.textContent?.trim(), whenUnavailable, runs]).toEqual(["Let it go", 0, 1]);
    expect([button, DomFixture.one(row, "input[type=checkbox]")].map(described)).toEqual(["An older backup is kept.", "An older backup is kept."]);
  });

  it("shows the note it is given about the spelling languages, under the languages offered or alone", () => {
    const row = render(SettingsFixture.spellCheckLanguages);

    expect(row.querySelector(".nol-setting-row-note")).toBeNull();
    fixture.componentRef.setInput("note", "No spelling languages are offered on this device.");
    fixture.detectChanges();
    expect(row.querySelector(".nol-setting-row-note")?.textContent).toBe("No spelling languages are offered on this device.");
    expect(row.querySelector("nol-checkbox")).toBeNull();
    fixture.componentRef.setInput("languages", [new SelectOption("en-US", "English (United States)")]);
    fixture.detectChanges();
    expect(row.querySelectorAll("nol-checkbox").length).toBe(1);
    expect(row.querySelector(".nol-setting-row-note")?.textContent).toBe("No spelling languages are offered on this device.");
  });

  it("marks a row with nothing to click or change, and no other row", () => {
    const marked = (definition: SettingDefinition, isSet: boolean, listed: readonly SelectOption[]): boolean => {
      const row = render(definition, undefined, isSet);
      fixture.componentRef.setInput(definition === SettingsFixture.mutedModules ? "modules" : "languages", listed);
      fixture.detectChanges();
      return row.classList.contains("nol-setting-row-static");
    };
    const english = [new SelectOption("en-US", "English (United States)")];
    const keys = SettingsFixture.define("desktop.keyBindings", "Keys", "The keys of commands.", SettingType.keyBindings(), {}, "Keyboard", "Keys");

    expect([
      marked(SettingsFixture.spellCheckLanguages, false, []), marked(SettingsFixture.spellCheckLanguages, true, []), marked(SettingsFixture.spellCheckLanguages, false, english),
      marked(SettingsFixture.mutedModules, false, []), marked(SettingsFixture.mutedModules, false, english), marked(keys, false, []), marked(keys, true, []),
      marked(SettingsFixture.doNotDisturb, false, []), marked(SettingsFixture.alarms, false, [])
    ]).toEqual([true, false, false, true, false, true, false, false, false]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`shows the hover background on a row with a control and none on a row with nothing to click, with and without forced colors, in the ${theme.id} theme in ${mode} mode`, async () => {
        const measureAsync = async (definition: SettingDefinition): Promise<readonly [string, string]> => {
          const row = render(definition, undefined, false, String.empty, theme, mode);
          const resting = getComputedStyle(row).backgroundColor;
          await userEvent.hover(row);
          return [resting, getComputedStyle(row).backgroundColor];
        };

        const [plain, plainControl] = [await measureAsync(SettingsFixture.spellCheckLanguages), await measureAsync(SettingsFixture.mode)];
        await MediaFixture.forceColorsAsync("active");
        try {
          const [forced, forcedControl] = [await measureAsync(SettingsFixture.spellCheckLanguages), await measureAsync(SettingsFixture.mode)];

          expect([plain[1], plainControl[1]]).toEqual([plain[0], AppearanceFixture.readColor(theme, mode, "hover")]);
          expect([forced[1] === forced[0], forcedControl[1] === forcedControl[0]]).toEqual([true, false]);
        }
        finally {
          await MediaFixture.forceColorsAsync("none");
        }
      });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes) {
      it(`puts a format's preview the space-2 gap beside its field, on the field text's baseline, at every panel size in the ${theme.id} theme in ${mode} mode`, () => {
        const measured = formats.flatMap(t => AppearanceFixture.panelSizes.map(size => [t[0].title, size, measureFormat(renderFormat(t, "Shows as 13:05", theme, mode, size))]));

        expect(measured).toEqual(formats.flatMap(t => AppearanceFixture.panelSizes.map(size => [t[0].title, size, { gap: 0, baseline: 0 }])));
      });

      it(`puts a checkbox's note under the checkbox's text, the space-1 gap below it, in a wide and a narrow row in the ${theme.id} theme in ${mode} mode`, () => {
        const measured = ["40rem", "14rem"].map(width => {
          const row = render(SettingsFixture.trayIcon, true, false, String.empty, theme, mode);
          fixture.componentRef.setInput("note", "Last backup: Dec 22, 2026, 8:45 PM, 588 KB.");
          fixture.detectChanges();
          row.style.width = width;
          const control = DomFixture.one(row, ".nol-setting-row-control").getBoundingClientRect();
          const text = DomFixture.one(row, ".nol-checkbox-text").getBoundingClientRect();
          const note = DomFixture.one(row, ".nol-setting-row-note");
          const box = note.getBoundingClientRect();
          return [Math.round(box.left + parseFloat(getComputedStyle(note).paddingInlineStart) - text.left), Math.round(box.top - text.bottom - AppearanceFixture.measureLook("space-1")),
            box.right <= control.right];
        });

        expect(measured).toEqual([[0, 0, true], [0, 0, true]]);
      });

      it(`puts a short and a long note on a line of its own, the control gap under a button, a choice, a slider or a number, in the ${theme.id} theme in ${mode} mode`, () => {
        const definitions = [SettingsFixture.alarms, SettingsFixture.mode, SettingsFixture.accent, SettingsFixture.windowOpacity, SettingsFixture.panelSize, handOffs];
        const notes = ["Done.", "Deleted Dec 25, 2026, 12:57 PM. An open page may look signed in until you reload it, and a page that shows nothing yet signs in again."];
        const measured = definitions.flatMap(definition => notes.map(text => {
          const row = render(definition, definition.defaultValue, false, String.empty, theme, mode);
          fixture.componentRef.setInput("note", text);
          fixture.detectChanges();
          row.style.width = "24rem";
          const control = DomFixture.one(row, ".nol-setting-row-control");
          const box = control.getBoundingClientRect();
          const note = DomFixture.one(row, ".nol-setting-row-note").getBoundingClientRect();
          const bottom = Math.max(...[...control.children].slice(0, -1).map(t => t.getBoundingClientRect().bottom));
          return [definition.title, Math.round(note.top - bottom - AppearanceFixture.measureLook(definition === handOffs ? "space-2" : "settings-item-control-gap")),
            Math.round(note.left - box.left), note.right <= box.right];
        }));

        expect(measured).toEqual(definitions.flatMap(t => notes.map(() => [t.title, 0, 0, true])));
      });

      it(`starts a note that stands alone where a control would start, in the ${theme.id} theme in ${mode} mode`, () => {
        const row = render(SettingsFixture.spellCheckLanguages, undefined, false, String.empty, theme, mode);
        fixture.componentRef.setInput("note", "No spelling languages are offered on this device.");
        fixture.detectChanges();
        const control = DomFixture.one(row, ".nol-setting-row-control").getBoundingClientRect();
        const note = DomFixture.one(row, ".nol-setting-row-note").getBoundingClientRect();

        expect([Math.round(note.top - control.top), Math.round(note.height - control.height)]).toEqual([0, 0]);
      });

      it(`keeps a note's button beside its text in a wide row and inside a narrow one in the ${theme.id} theme in ${mode} mode`, () => {
        const measured = ["40rem", "14rem"].map(width => {
          const row = render(SettingsFixture.trayIcon, true, false, String.empty, theme, mode);
          fixture.componentRef.setInput("note", "An older backup is kept.");
          fixture.componentRef.setInput("noteAction", new SettingNoteAction("Let it go", "notes.letGo"));
          fixture.detectChanges();
          row.style.width = width;
          const control = DomFixture.one(row, ".nol-setting-row-control").getBoundingClientRect();
          const text = DomFixture.one(row, ".nol-setting-row-note span").getBoundingClientRect();
          const button = DomFixture.one(row, ".nol-setting-row-note button").getBoundingClientRect();
          return [button.top < text.bottom && button.left >= text.right, button.right <= control.right];
        });

        expect(measured).toEqual([[true, true], [false, true]]);
      });

      it(`wraps a long preview under itself beside its field while the row has room for it in the ${theme.id} theme in ${mode} mode`, () => {
        const row = renderFormat(dateTimeFormat, "Shows as Saturday 31 October 2026, 23:49:05 Pacific Daylight Time", theme, mode);
        row.style.width = "32rem";
        const control = DomFixture.one(row, ".nol-setting-row-control");
        const note = DomFixture.one(row, ".nol-setting-row-note");
        const range = document.createRange();
        range.selectNodeContents(note);
        const lines = new Set([...range.getClientRects()].map(t => Math.round(t.top))).size;

        expect([measureFormat(row), lines > 1, note.getBoundingClientRect().right <= control.getBoundingClientRect().right, control.scrollWidth <= control.clientWidth])
          .toEqual([{ gap: 0, baseline: 0 }, true, true, true]);
      });

      it(`moves the whole preview under its field on the narrowest row, at panel sizes 12 and 18, in the ${theme.id} theme in ${mode} mode`, () => {
        const measured = [12, 18].map(size => {
          const row = renderFormat(dateTimeFormat, "Shows as 31 Oct 2026, 23:49", theme, mode, size);
          row.style.width = "10rem";
          const control = DomFixture.one(row, ".nol-setting-row-control").getBoundingClientRect();
          const field = DomFixture.oneOf(row, "input", HTMLInputElement).getBoundingClientRect();
          const note = DomFixture.one(row, ".nol-setting-row-note").getBoundingClientRect();
          return [size, Math.round(note.left - control.left), Math.round(note.width - control.width), note.top >= field.bottom, field.right <= control.right];
        });

        expect(measured).toEqual([[12, 0, 0, true, true], [18, 0, 0, true, true]]);
      });

      it(`puts Unlimited the space-3 gap after its number's field, centred on it, and fades the field while Unlimited is on, in the ${theme.id} theme in ${mode} mode`, () => {
        const limited = UnlimitedPlacement.of(render(handOffs, 4, false, String.empty, theme, mode), "input[type=number]", "input[type=number]");
        const unlimited = UnlimitedPlacement.of(render(handOffs, null, false, String.empty, theme, mode), "input[type=number]", "input[type=number]");
        const gap = Math.round(AppearanceFixture.measureLook("space-3"));

        expect([limited, unlimited]).toEqual([expect.objectContaining({ after: gap, centre: 0, opacity: "1", fits: true }),
          expect.objectContaining({ after: gap, centre: 0, opacity: "0.5", fits: true })]);
      });

      it(`puts Unlimited the space-3 gap after its number's slider, centred on it, fading the slider while Unlimited is on, and under the slider at the row's start in a narrow row, in the ${theme.id} theme in ${mode} mode`, () => {
        const placed = [4, null].flatMap(value => ["40rem", "14rem"].map(width => {
          const row = render(glow, value, false, String.empty, theme, mode);
          row.style.width = width;
          return UnlimitedPlacement.of(row, "nol-slider", ".nol-slider-track");
        }));
        const [after, below] = [Math.round(AppearanceFixture.measureLook("space-3")), Math.round(AppearanceFixture.measureLook("space-2"))];

        expect(placed).toEqual([expect.objectContaining({ after, centre: 0, opacity: "1", fits: true }), expect.objectContaining({ below, start: 0, opacity: "1", fits: true }),
          expect.objectContaining({ after, centre: 0, opacity: "0.5", fits: true }), expect.objectContaining({ below, start: 0, opacity: "0.5", fits: true })]);
      });

      it(`draws an opted-in number's slider the select's width from its description's start, and within a narrow row, in the ${theme.id} theme in ${mode} mode`, () => {
        const row = render(opacity, 0.5, false, String.empty, theme, mode);
        const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
        const measure = (): readonly (number | boolean)[] => {
          const end = row.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(row).paddingRight);
          const description = DomFixture.one(row, ".nol-setting-row-description").getBoundingClientRect();
          const slider = DomFixture.one(row, "nol-slider").getBoundingClientRect();
          return [Math.round((slider.left - description.left) / rem * 100) / 100, Math.round(slider.width / rem * 100) / 100, slider.right <= end + 0.5, row.scrollWidth <= row.clientWidth];
        };
        row.style.width = "40rem";
        const wide = measure();
        row.style.width = "14rem";
        const narrow = measure();

        expect([wide, narrow.slice(2)]).toEqual([[0, AppearanceFixture.measureLook("select-width") / rem, true, true], [true, true]]);
      });

      it(`puts a checked text's message under its field, from the field's start, in the ${theme.id} theme in ${mode} mode`, () => {
        const row = renderChecked("git hub.com", theme, mode);
        const field = DomFixture.oneOf(row, "input", HTMLInputElement).getBoundingClientRect();
        const message = DomFixture.one(row, "[role=alert]").getBoundingClientRect();

        expect([Math.round(message.left - field.left), message.top >= field.bottom, message.width > 0]).toEqual([0, true, true]);
      });

      it(`starts a list at its description's start, ends each item's Remove at the row's end beside Reset, and puts Edit the space-2 gap before Remove in the ${theme.id} theme in ${mode} mode`, () => {
        const ignored = SettingsFixture.define("notes.ignored", "Ignored files", "The files notes skip.", SettingType.list(80), [], "Notes", "Links");
        const row = render(ignored, ["*.log", "a much longer pattern that wraps onto a second line"], true, String.empty, theme, mode);
        row.style.width = "24rem";
        const style = getComputedStyle(row);
        const end = row.getBoundingClientRect().right - Number.parseFloat(style.paddingRight);
        const description = DomFixture.one(row, ".nol-setting-row-description").getBoundingClientRect();
        const list = DomFixture.one(row, "nol-setting-list").getBoundingClientRect();
        const reset = DomFixture.one(row, ".nol-setting-row-reset").getBoundingClientRect();
        const gap = AppearanceFixture.measureLook("space-2");
        const items = DomFixture.all(row, ".nol-setting-list-line").map(line => {
          const edit = DomFixture.one(line, ".nol-setting-list-edit").getBoundingClientRect();
          const remove = DomFixture.one(line, ".nol-setting-list-remove").getBoundingClientRect();
          return [Math.round(remove.right - end), Math.round(remove.left - edit.right - gap), Math.round(edit.top - remove.top)];
        });

        expect([Math.round(list.left - description.left), Math.round(reset.right - end), row.scrollWidth <= row.clientWidth]).toEqual([0, 0, true]);
        expect(items).toEqual([[0, 0, 0], [0, 0, 0]]);
      });

      it(`follows the component table in the ${theme.id} theme in ${mode} mode`, async () => {
        const row = render(SettingsFixture.mode, "Dark", true, String.empty, theme, mode);
        const style = getComputedStyle(row);
        const look = { top: style.paddingTop, side: style.paddingLeft, bottom: style.paddingBottom, radius: style.borderTopLeftRadius };
        const description = getComputedStyle(DomFixture.oneOf(row, ".nol-setting-row-description", Element)).marginTop;
        const control = getComputedStyle(DomFixture.oneOf(row, ".nol-setting-row-control", Element)).marginTop;
        await userEvent.hover(row);

        AppearanceFixture.expectLook(look.top, theme, "settings-item-padding", "padding-top", "padding");
        AppearanceFixture.expectLook(look.side, theme, "settings-item-padding", "padding-left", "padding");
        AppearanceFixture.expectLook(look.bottom, theme, "settings-item-padding", "padding-bottom", "padding");
        AppearanceFixture.expectLook(look.radius, theme, "radius-medium", "border-top-left-radius");
        AppearanceFixture.expectLook(description, theme, "settings-item-description-gap", "margin-top");
        AppearanceFixture.expectLook(control, theme, "settings-item-control-gap", "margin-top");
        expect(getComputedStyle(row).backgroundColor).toBe(AppearanceFixture.readColor(theme, mode, "hover"));
        expect(getComputedStyle(DomFixture.oneOf(row, ".nol-setting-row-title", Element)).color).toBe(AppearanceFixture.readColor(theme, mode, "setting-title"));
      });
    }

  it("shows a list's items with Add item, saves a removal as the row's change, and resets it", async () => {
    const ignored = SettingsFixture.define("notes.ignored", "Ignored files", "The files notes skip.", SettingType.list(80), ["*.tmp"], "Notes", "Links");
    const row = render(ignored, ["*.log", "dist"], true);
    const list = DomFixture.one(row, ".nol-setting-row-control nol-setting-list");

    await page.getByRole("button", { name: "Remove *.log" }).click();
    await page.getByRole("button", { name: "Reset Ignored files" }).click();

    expect([list.getAttribute("aria-label"), list.getAttribute("aria-describedby")?.split(" ")[0]]).toEqual(["Ignored files", DomFixture.one(row, ".nol-setting-row-description").id]);
    expect([changes, resets]).toEqual([[["dist"]], 1]);
  });

  it("checks a list's stored items one at a time, never the whole list, and shows no row message for it", () => {
    const ignored = SettingsFixture.define("notes.ignored", "Ignored files", "The files notes skip.", SettingType.list(80, true), [], "Notes", "Links");
    const asked: string[] = [];
    const row = render(ignored, ["dist", "a b"], true);
    fixture.componentRef.setInput("check", (text: string): string | null => {
      asked.push(text);
      return text.includes(" ") ? "Enter a pattern without spaces." : null;
    });
    fixture.detectChanges();

    expect(asked).toEqual(["dist", "a b"]);
    expect([DomFixture.all(row, "[role=alert]").length, DomFixture.one(row, "nol-setting-list [role=alert]").textContent?.trim()]).toEqual([1, "Enter a pattern without spaces."]);
  });

  it("treats a value that is not a list of names as no modules", () => {
    const row = render(SettingsFixture.mutedModules, "clock");

    expect([...row.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].map(t => t.checked)).toEqual([false, false]);
  });
});
