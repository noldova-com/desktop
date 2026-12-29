/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { EditAction } from "@noldova/desktop.protocol";
import { Component, signal, untracked } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { ISelectionSource } from "../../../src/app/interfaces/i-selection-source";
import { EditTargetService } from "../../../src/app/services/edit-target.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { EditTargetFixture } from "../../fixtures/edit-target.fixture";

@Component({
  selector: "nol-test-update-step",
  template: "{{ run() }}"
})
class UpdateStepComponent {
  public readonly step = signal<(() => void) | null>(null);

  public run(): string {
    this.step()?.();
    return "";
  }
}

describe("EditTargetService", () => {
  let page: EditTargetFixture;
  let overlay: HTMLButtonElement;
  let elsewhere: HTMLButtonElement;

  beforeEach(() => {
    page = EditTargetFixture.create();
    overlay = page.find(".row", HTMLButtonElement);
    elsewhere = page.find(".elsewhere", HTMLButtonElement);
  });

  afterEach(() => page.remove());

  function actions(edits: EditTargetService): readonly EditAction[] {
    return Object.values(EditAction).filter(t => edits.canRun(t));
  }

  it("keeps the field and its selection while focus is in a menu, and restores both", async () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    field.focus();
    field.setSelectionRange(0, 7, "backward");

    overlay.focus();
    const enabled = actions(edits);
    const restored = await edits.restoreAsync();

    expect(enabled).toEqual(Object.values(EditAction));
    expect(restored).toBe(true);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd, field.selectionDirection]).toEqual([0, 7, "backward"]);
  });

  it("lets Copy follow text selected on the page once focus left the field and the source, and tells when the selection goes", async () => {
    const edits = TestBed.inject(EditTargetService);
    const terminal = page.find(".terminal", HTMLElement);
    edits.registerSource(terminal, { hasSelection: () => false, readSelection: () => "" });
    getSelection()?.selectAllChildren(page.find(".plain", HTMLElement));
    await vi.waitFor(() => expect(edits.hasPageSelection()).toBe(true));
    const onPage = actions(edits);
    terminal.focus();
    const inTerminal = [edits.hasPageSelection(), edits.canRun(EditAction.Copy)];
    terminal.blur();
    const afterTerminal = edits.hasPageSelection();
    getSelection()?.selectAllChildren(page.find(".rich", HTMLElement));
    await vi.waitFor(() => expect(edits.hasPageSelection()).toBe(false));
    getSelection()?.removeAllRanges();

    expect([onPage, inTerminal, afterTerminal]).toEqual([[EditAction.Copy], [false, false], true]);
  });

  it("leaves Copy to a web view while it has the focus, though the page's text stays selected, and takes it back once focus left", async () => {
    const edits = TestBed.inject(EditTargetService);
    const guest = page.find(".guest", HTMLElement);
    getSelection()?.selectAllChildren(page.find(".plain", HTMLElement));
    await vi.waitFor(() => expect(edits.hasPageSelection()).toBe(true));
    guest.focus();
    const inWebView = [edits.hasPageSelection(), edits.canRun(EditAction.Copy), getSelection()?.isCollapsed];
    guest.blur();
    const afterWebView = [edits.hasPageSelection(), edits.canRun(EditAction.Copy)];
    getSelection()?.removeAllRanges();

    expect([inWebView, afterWebView]).toEqual([[false, false, false], [true, true]]);
  });

  it("gives Copy to a web view a click went into, as the window's blur says, keeps it for a menu, and takes it back at a press on the page", async () => {
    const edits = TestBed.inject(EditTargetService);
    const plain = page.find(".plain", HTMLElement);
    const press = (element: HTMLElement): boolean => element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const read = (): readonly boolean[] => [edits.hasPageSelection(), edits.canRun(EditAction.Copy), edits.isEditFocused()];
    page.find(".field", HTMLInputElement).focus();
    window.dispatchEvent(new FocusEvent("blur"));
    const inField = edits.isEditFocused();
    elsewhere.focus();
    getSelection()?.selectAllChildren(plain);
    await vi.waitFor(() => expect(edits.hasPageSelection()).toBe(true));
    press(plain);
    const onPage = read();
    window.addEventListener("focusin", event => event.stopImmediatePropagation(), { capture: true, once: true });
    page.find(".guest", HTMLElement).focus();
    const untold = read();
    window.dispatchEvent(new FocusEvent("blur"));
    const inWebView = read();
    press(overlay);
    overlay.focus();
    const inMenu = read();
    press(plain);
    const afterPress = read();
    getSelection()?.removeAllRanges();

    expect(inField).toBe(true);
    expect([onPage, untold]).toEqual([[true, true, false], [true, true, false]]);
    expect([inWebView, inMenu, afterPress]).toEqual([[false, false, true], [false, false, true], [true, true, false]]);
  });

  it("allows only what a field can do: no copy or cut without a selection, and nothing that writes into a read-only field", () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    const locked = page.find(".locked", HTMLInputElement);

    field.focus();
    field.setSelectionRange(3, 3);
    overlay.focus();
    const collapsed = actions(edits);
    locked.focus();
    locked.setSelectionRange(0, 4);
    overlay.focus();
    const readOnly = actions(edits);

    expect(collapsed).toEqual([EditAction.Undo, EditAction.Redo, EditAction.Paste, EditAction.SelectAll]);
    expect(readOnly).toEqual([EditAction.Copy, EditAction.SelectAll]);
  });

  it("forgets the field when focus moves to something that is not editable outside the menus, or the field leaves the page", async () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);

    field.focus();
    elsewhere.focus();
    const afterElsewhere = [actions(edits), await edits.restoreAsync()];
    field.focus();
    overlay.focus();
    field.remove();

    expect(afterElsewhere).toEqual([[], false]);
    expect([actions(edits), await edits.restoreAsync()]).toEqual([[], false]);
  });

  it("restores a selection in editable rich text and in a text area, and treats a field without a selection range as selected", async () => {
    const edits = TestBed.inject(EditTargetService);
    const rich = page.find(".rich", HTMLElement);
    const notes = page.find(".notes", HTMLTextAreaElement);
    const count = page.find(".count", HTMLInputElement);
    rich.focus();
    const range = document.createRange();
    range.setStart(DomFixture.present(rich.firstChild), 0);
    range.setEnd(DomFixture.present(rich.firstChild), 4);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);

    overlay.focus();
    await edits.restoreAsync();
    const richSelection = document.getSelection()?.toString();
    notes.focus();
    notes.setSelectionRange(0, 4);
    overlay.focus();
    await edits.restoreAsync();
    const notesRestored = [document.activeElement === notes, notes.selectionStart, notes.selectionEnd];
    count.focus();
    overlay.focus();

    expect(richSelection).toBe("Rich");
    expect(notesRestored).toEqual([true, 0, 4]);
    expect(actions(edits)).toEqual(Object.values(EditAction));
  });

  it("treats rich text without a selection inside it as unselected, and ignores focus on an element that is not HTML", async () => {
    const edits = TestBed.inject(EditTargetService);
    const rich = page.find(".rich", HTMLElement);
    document.getSelection()?.removeAllRanges();

    rich.focus();
    document.getSelection()?.removeAllRanges();
    overlay.focus();
    const unselected = actions(edits);
    page.find(".drawing", SVGElement).focus();

    expect(unselected).toEqual([EditAction.Undo, EditAction.Redo, EditAction.Paste, EditAction.SelectAll]);
    expect(actions(edits)).toEqual(unselected);
    expect(await edits.restoreAsync()).toBe(true);
  });

  it("follows a part's own selection for Copy while focus is in its element, from before or after it registers, and the field there for the other edits", () => {
    const edits = TestBed.inject(EditTargetService);
    const terminal = page.find(".terminal", HTMLElement);
    const helper = page.find(".helper", HTMLTextAreaElement);
    let selected = true;
    const source: ISelectionSource = { hasSelection: () => selected, readSelection: () => "total 8" };

    helper.focus();
    edits.registerSource(terminal, source);
    overlay.focus();
    const whileSelected = [actions(edits), edits.readSelection()];
    selected = false;
    const unselected = [edits.canRun(EditAction.Copy), edits.readSelection()];
    terminal.focus();
    selected = true;
    const onElement = [actions(edits), edits.readSelection()];
    elsewhere.focus();

    expect(whileSelected).toEqual([Object.values(EditAction).filter(t => t !== EditAction.Cut), "total 8"]);
    expect(unselected).toEqual([false, null]);
    expect(onElement).toEqual([[EditAction.Copy], "total 8"]);
    expect([actions(edits), edits.readSelection()]).toEqual([[], null]);
  });

  it("follows the innermost source around the focus, whichever registered first", () => {
    const edits = TestBed.inject(EditTargetService);
    const panel = page.find(".panel", HTMLElement);
    const terminal = page.find(".terminal", HTMLElement);
    const helper = page.find(".helper", HTMLTextAreaElement);

    const removeInner = edits.registerSource(terminal, { hasSelection: () => true, readSelection: () => "inner" });
    const removeOuter = edits.registerSource(panel, { hasSelection: () => true, readSelection: () => "outer" });
    helper.focus();
    const innerFirst = edits.readSelection();
    removeInner();
    removeOuter();
    elsewhere.focus();
    edits.registerSource(panel, { hasSelection: () => true, readSelection: () => "outer" });
    edits.registerSource(terminal, { hasSelection: () => true, readSelection: () => "inner" });
    helper.focus();

    expect([innerFirst, edits.readSelection()]).toEqual(["inner", "inner"]);
  });

  it("names the innermost source holding an element, and none outside every source or once it unregisters", () => {
    const edits = TestBed.inject(EditTargetService);
    const panel = page.find(".panel", HTMLElement);
    const terminal = page.find(".terminal", HTMLElement);
    const helper = page.find(".helper", HTMLTextAreaElement);
    const removeInner = edits.registerSource(terminal, { hasSelection: () => false, readSelection: () => String.empty });
    edits.registerSource(panel, { hasSelection: () => false, readSelection: () => String.empty });

    const found = [edits.sourceOf(helper), edits.sourceOf(terminal), edits.sourceOf(elsewhere)];
    removeInner();

    expect(found).toEqual([terminal, terminal, null]);
    expect(edits.sourceOf(helper)).toBe(panel);
  });

  it("copies from a field inside a source while the source has nothing selected, and the source's selection once it has one", () => {
    const edits = TestBed.inject(EditTargetService);
    const helper = page.find(".helper", HTMLTextAreaElement);
    let selected = false;
    edits.registerSource(page.find(".terminal", HTMLElement), { hasSelection: () => selected, readSelection: () => "total 8" });
    helper.value = "ls -la";

    helper.focus();
    helper.setSelectionRange(0, 2);
    overlay.focus();
    const fromField = [edits.canRun(EditAction.Copy), edits.readSelection()];
    selected = true;

    expect(fromField).toEqual([true, null]);
    expect([edits.canRun(EditAction.Copy), edits.readSelection()]).toEqual([true, "total 8"]);
  });

  it("knows whether a field, editable text or an element inside a source has the focus, past a menu that takes it, until the focus leaves", () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    const terminal = page.find(".terminal", HTMLElement);

    field.focus();
    overlay.focus();
    const pastMenu = edits.isEditFocused();
    elsewhere.focus();
    const onButton = edits.isEditFocused();
    page.find(".rich", HTMLElement).focus();
    const onRich = edits.isEditFocused();
    field.focus();
    field.blur();
    const left = edits.isEditFocused();
    terminal.focus();
    const beforeSource = edits.isEditFocused();
    const remove = edits.registerSource(terminal, { hasSelection: () => false, readSelection: () => String.empty });
    const inSource = edits.isEditFocused();
    remove();

    expect([pastMenu, onButton, onRich, left, beforeSource, inSource]).toEqual([true, false, true, false, false, true]);
    expect(edits.isEditFocused()).toBe(false);
  });

  it("counts a field in a dialog over the page and a web view as edit focus, and a field that left the page without a focusout as none", () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);

    page.find(".dialog-field", HTMLInputElement).focus();
    const inDialog = edits.isEditFocused();
    elsewhere.focus();
    const onButton = edits.isEditFocused();
    page.find(".guest", HTMLElement).focus();
    const inWebView = edits.isEditFocused();
    field.focus();
    const onField = edits.isEditFocused();
    window.addEventListener("focusout", event => event.stopImmediatePropagation(), { capture: true, once: true });
    field.remove();

    expect([inDialog, onButton, inWebView, onField]).toEqual([true, false, true, true]);
    expect(edits.isEditFocused()).toBe(false);
  });

  it("knows whether the window's own page has the focus, as the window's focus and blur say", () => {
    const edits = TestBed.inject(EditTargetService);

    window.dispatchEvent(new FocusEvent("focus"));
    const focused = edits.hasFocus();
    window.dispatchEvent(new FocusEvent("blur"));

    expect([focused, edits.hasFocus()]).toEqual([true, false]);
  });

  it("stops following a source once it is removed, replaced or off the page, and a removal after a replacement keeps the new one", () => {
    const edits = TestBed.inject(EditTargetService);
    const terminal = page.find(".terminal", HTMLElement);
    const helper = page.find(".helper", HTMLTextAreaElement);
    const first = edits.registerSource(terminal, { hasSelection: () => true, readSelection: () => "first" });

    helper.focus();
    const followed = edits.readSelection();
    first();
    const removed = [edits.canRun(EditAction.Copy), edits.readSelection()];
    const second = edits.registerSource(terminal, { hasSelection: () => true, readSelection: () => "second" });
    first();
    const replaced = edits.readSelection();
    terminal.remove();
    const offPage = [edits.canRun(EditAction.Copy), edits.readSelection()];
    second();

    expect(followed).toBe("first");
    expect(removed).toEqual([false, null]);
    expect(replaced).toBe("second");
    expect(offPage).toEqual([false, null]);
  });

  function errorsDuring(step: () => void): unknown[] {
    const errors: unknown[] = [];
    const record = (event: ErrorEvent): void => {
      errors.push(event.error);
      event.preventDefault();
    };
    const fixture = TestBed.createComponent(UpdateStepComponent);
    fixture.detectChanges();
    window.addEventListener("error", record);
    try {
      fixture.componentInstance.step.set(step);
      fixture.detectChanges();
    }
    finally {
      window.removeEventListener("error", record);
      fixture.destroy();
    }
    return errors;
  }

  it("keeps where a paste goes while a menu in another document has the focus or a press", () => {
    const edits = TestBed.inject(EditTargetService);
    const frame = document.createElement("iframe");
    page.host.append(frame);
    const row = frame.contentDocument?.body.appendChild(document.createElement("button"));
    const targets: (HTMLElement | null)[] = [];
    for (const selector of [".field", ".guest"]) {
      page.find(selector, HTMLElement).focus();
      for (const event of [new FocusEvent("focusin", { bubbles: true }), new MouseEvent("mousedown", { bubbles: true })])
        document.body.dispatchEvent(Object.defineProperty(event, "target", { value: row }));
      targets.push(edits.pasteTarget());
    }

    expect(row).toBeInstanceOf(HTMLElement);
    expect(targets).toEqual([page.find(".field", HTMLElement), page.find(".guest", HTMLElement)]);
  });

  it("sends a paste to the field a module gives the focus to while the page isn't focused, which tells no focus", () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    elsewhere.focus();
    const quiet = new AbortController();
    window.addEventListener("focusin", event => event.stopImmediatePropagation(), { capture: true, signal: quiet.signal });
    try {
      field.focus();
      const whileFocused = edits.pasteTarget();
      vi.spyOn(document, "hasFocus").mockReturnValue(false);
      const targets = [edits.pasteTarget(), edits.pasteTarget()];

      expect([whileFocused, ...targets, edits.canRun(EditAction.Paste)]).toEqual([null, field, field, true]);
    }
    finally {
      quiet.abort();
      vi.restoreAllMocks();
    }
  });

  it("names the focused editable field or web view as where a paste goes, kept while a menu has the focus, and nothing else", () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    const targets = [edits.pasteTarget()];
    for (const selector of [".field", ".row", ".locked", ".elsewhere", ".guest"]) {
      page.find(selector, HTMLElement).focus();
      targets.push(edits.pasteTarget());
    }
    field.focus();
    field.blur();
    targets.push(edits.pasteTarget());
    field.focus();
    field.remove();

    expect([...targets, edits.pasteTarget()]).toEqual([null, field, field, null, null, page.find(".guest", HTMLElement), null, null]);
  });

  it("sends a paste to the focused field as it can be written to now, though that changed while it had the focus", () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    const text = page.host.appendChild(document.createElement("div"));
    text.tabIndex = 0;
    const targets: (HTMLElement | null)[] = [];
    for (const [element, set] of [
      [field, (t: boolean) => field.readOnly = !t],
      [text, (t: boolean) => text.contentEditable = String(t)]
    ] as const) {
      set(false);
      element.focus();
      for (const isWritable of [false, true, false, true]) {
        set(isWritable);
        targets.push(edits.pasteTarget());
      }
    }

    expect(targets).toEqual([null, field, null, field, null, text, null, text]);
  });

  it("holds the field with its selection as it is now, or as it was when a menu took the focus, and nothing without a field", async () => {
    const edits = TestBed.inject(EditTargetService);
    const field = page.find(".field", HTMLInputElement);
    const places: (readonly [boolean, number | null, number | null])[] = [];
    const none = edits.holdTarget();
    field.focus();
    for (const [end, isInMenu] of [[3, false], [7, true]] as const) {
      field.focus();
      field.setSelectionRange(0, end);
      if (isInMenu)
        overlay.focus();
      const held = DomFixture.present(edits.holdTarget());
      field.setSelectionRange(1, 1);
      places.push([await edits.runInFieldAsync(held, () => Promise.resolve(true)), field.selectionStart, field.selectionEnd]);
    }

    expect([none, places]).toEqual([null, [[true, 0, 3], [true, 0, 7]]]);
  });

  it("gives the focus back, with its caret, when the field is locked as it takes the focus, and keeps it in no locked field", async () => {
    const edits = TestBed.inject(EditTargetService);
    const parent = DomFixture.present(page.find(".field", HTMLInputElement).parentElement);
    const other = parent.appendChild(document.createElement("input"));
    other.value = "elsewhere";
    const gone = parent.appendChild(document.createElement("button"));
    const drawing = page.find(".drawing", SVGElement);
    const runAsync = vi.fn(() => Promise.resolve(true));
    const leaves: readonly (readonly [() => void, () => void, Element])[] = [
      [() => elsewhere.focus(), () => undefined, elsewhere],
      [() => {
        other.focus();
        other.setSelectionRange(2, 5);
      }, () => undefined, other],
      [() => elsewhere.focus(), () => overlay.focus(), overlay],
      [() => drawing.focus(), () => undefined, document.body],
      [() => DomFixture.present(edits.holdTarget()).element.blur(), () => undefined, document.body],
      [() => {
        parent.append(gone);
        gone.focus();
      }, () => gone.remove(), document.body]
    ];
    const places: unknown[] = [];
    for (const kind of ["input", "div"] as const)
      for (const [leave, move, place] of leaves) {
        const field = parent.appendChild(document.createElement(kind));
        const isInput = field instanceof HTMLInputElement;
        if (!isInput)
          field.contentEditable = "true";
        field.tabIndex = 0;
        field.focus();
        const held = DomFixture.present(edits.holdTarget());
        leave();
        field.addEventListener("focus", () => {
          if (isInput)
            field.readOnly = true;
          else
            field.contentEditable = "false";
          move();
        });
        places.push([await edits.runInFieldAsync(held, runAsync), document.activeElement === place, held.isWritable]);
        field.remove();
      }

    expect(places).toEqual(Array.from({ length: 2 * leaves.length }, () => [false, true, false]));
    expect([other.selectionStart, other.selectionEnd, runAsync.mock.calls.length]).toEqual([2, 5, 0]);
  });

  it("follows a focus change made inside a template update without writing a signal inside it", () => {
    const edits = TestBed.inject(EditTargetService);
    page.find(".field", HTMLInputElement).focus();

    const errors = errorsDuring(() => elsewhere.focus());

    expect(errors).toEqual([]);
    expect(document.activeElement).toBe(elsewhere);
    expect([edits.isEditFocused(), actions(edits)]).toEqual([false, []]);
  });

  it("follows the window's blur and focus fired inside a template update without writing a signal inside it", () => {
    const edits = TestBed.inject(EditTargetService);
    const seen: boolean[] = [];

    const errors = errorsDuring(() => {
      window.dispatchEvent(new Event("blur"));
      seen.push(untracked(edits.hasFocus));
      window.dispatchEvent(new Event("focus"));
      seen.push(untracked(edits.hasFocus));
    });

    expect(errors).toEqual([]);
    expect(seen).toEqual([false, true]);
  });

  it("stops following the focus and the window's focus once it is destroyed", () => {
    const edits = TestBed.inject(EditTargetService);
    page.find(".field", HTMLInputElement).focus();
    const hasFocus = edits.hasFocus();

    TestBed.resetTestingModule();
    elsewhere.focus();
    window.dispatchEvent(new Event(hasFocus ? "blur" : "focus"));

    expect([edits.isEditFocused(), edits.hasFocus()]).toEqual([true, hasFocus]);
  });
});
