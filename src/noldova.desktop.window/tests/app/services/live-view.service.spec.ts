/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ApplicationRef, Component, DestroyRef, ElementRef, EnvironmentInjector, ErrorHandler, type Signal, type Type, type WritableSignal, afterRenderEffect, createComponent, effect, inject, signal,
  untracked, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { TabContentComponent } from "../../../src/app/components/tab-content/tab-content.component";
import { ContentPadding } from "../../../src/app/enums/content-padding";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { ContributionMatch } from "../../../src/app/models/contribution-match";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import type { Tab } from "../../../src/app/models/layout/tab";
import { TabDropTarget } from "../../../src/app/models/layout/tab-drop-target";
import { LayoutService } from "../../../src/app/services/layout.service";
import { LiveViewService } from "../../../src/app/services/live-view.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { MovedPageFixture } from "../../fixtures/moved-page.fixture";
import { WindowPartHostFixture } from "../../fixtures/window-part-host.fixture";

@Component({
  selector: "nol-test-page",
  template: "<textarea></textarea><p class=\"text\">{{ read() }}</p>"
})
class TestPageComponent {
  public static readonly text: WritableSignal<string> = signal("first");
  public static reads: number = 0;
  public static destroyed: number = 0;

  public constructor() {
    inject(DestroyRef).onDestroy(() => TestPageComponent.destroyed++);
  }

  protected read(): string {
    TestPageComponent.reads++;
    return TestPageComponent.text();
  }
}

@Component({
  selector: "nol-test-list",
  template: `<div #list class="list" style="overflow-y: auto; overflow-anchor: none" [style.height.px]="isFilling() ? null : 100" [style.flex]="isFilling() ? '1' : 'none'">
    <div [style.height.px]="above()"></div><div class="line" style="height: 20px"></div><div style="height: 1000px"></div>
  </div>`,
  host: { style: "display: flex; flex: 1; flex-direction: column; min-height: 0" }
})
class TestListComponent {
  public static readonly above: WritableSignal<number> = signal(200);
  public static readonly top: WritableSignal<number | null> = signal(200);
  public static readonly isFilling: WritableSignal<boolean> = signal(false);
  private readonly list: Signal<ElementRef<HTMLElement>> = viewChild.required<ElementRef<HTMLElement>>("list");
  private drawn: number = 0;
  private kept: number = 0;

  protected readonly above: Signal<number> = TestListComponent.above;
  protected readonly isFilling: Signal<boolean> = TestListComponent.isFilling;

  public constructor() {
    afterRenderEffect(() => {
      const list = this.list().nativeElement;
      const above = TestListComponent.above();
      const top = TestListComponent.top();
      if (!Object.isNull(top))
        list.scrollTop = top;
      else if (list.scrollTop === this.kept)
        list.scrollTop += above - this.drawn;
      this.drawn = above;
      this.kept = list.scrollTop;
    });
  }
}

@Component({
  selector: "nol-test-slot",
  template: "",
  host: { style: "display: flex; flex: 1; min-height: 0" }
})
class TestSlotComponent {
  public constructor() {
    const views = inject(LiveViewService);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(() => untracked(() => views.show(LayoutFixture.plan, element, false)));
  }
}

@Component({
  selector: "nol-test-group",
  template: "<ng-content />",
  host: { style: "display: flex; flex-direction: column", "[style.height.px]": "height" }
})
class TestGroupComponent {
  protected readonly height: number = 100;
}

@Component({
  selector: "nol-test-workspace",
  template: `<nol-test-group>
    @if (hasTab) {
      <nol-test-slot />
    }
  </nol-test-group>`,
  imports: [TestGroupComponent, TestSlotComponent]
})
class TestWorkspaceComponent {
  protected readonly hasTab: boolean = true;
}

class TestGate {
  private open: ((type: Type<unknown>) => void) | null = null;

  public readonly loaded: Promise<Type<unknown>>;

  public constructor() {
    this.loaded = new Promise(resolve => {
      this.open = resolve;
    });
  }

  public release(): void {
    if (Object.isNull(this.open))
      throw new Error("The gate has no waiting load.");
    this.open(TestPageComponent);
  }
}

describe("LiveViewService", () => {
  const { plan, todo } = LayoutFixture;
  const notes = Array.from({ length: 10 }, (_, index) => new DocumentTab("notes.note", `${index + 1}`));
  const firstNote = new DocumentTab("notes.note", "1");
  const secondNote = new DocumentTab("notes.note", "2");
  let host: WindowPartHostFixture;
  let views: LiveViewService;
  let application: ApplicationRef;
  let slots: HTMLElement[];

  beforeEach(async () => {
    PreloadBridgeFixture.install();
    host = new WindowPartHostFixture();
    for (const tab of [plan, todo, ...notes])
      host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    TestBed.configureTestingModule({ providers: [{ provide: WindowPartHostService, useValue: host }] });
    const registry = LayoutFixture.createRegistry();
    await LayoutServiceFixture.prepareAsync(registry, [plan, todo, ...notes].reduce((layout, tab) => layout.openDocument(tab), Layout.createDefault(registry)));
    views = TestBed.inject(LiveViewService);
    application = TestBed.inject(ApplicationRef);
    slots = Array.from({ length: notes.length }, () => document.createElement("div"));
    document.body.append(...slots);
    TestPageComponent.text.set("first");
    TestPageComponent.reads = 0;
    TestPageComponent.destroyed = 0;
    TestListComponent.isFilling.set(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    globalThis.desktopTabHoldLimit = undefined;
    for (const slot of slots)
      slot.remove();
    PreloadBridgeFixture.remove();
  });

  it("takes no input in a frozen tab, also when its view is made or shown again meanwhile, and gives the focus back after", async () => {
    const layout = TestBed.inject(LayoutService);
    const first = await showAsync(firstNote, 0);
    const field = first.element.appendChild(document.createElement("input"));
    field.focus();
    layout.freeze([firstNote, secondNote]);
    views.applyFrozen();
    const now = first.element.inert;
    const second = await showAsync(secondNote, 1);
    await vi.waitFor(() => expect(document.activeElement).toBe(document.body));
    const during = [now, first.element.inert, second.element.inert, (await showAsync(plan, 2)).element.inert];
    layout.thaw([firstNote, secondNote], true);
    TestBed.tick();

    expect(during).toEqual([true, true, true, false]);
    expect([first.element.inert, second.element.inert, document.activeElement === field]).toEqual([false, false, true]);
  });

  it("takes no input in the views of a module that is held, from the moment it is held and also in a view made meanwhile", async () => {
    const first = await showAsync(firstNote, 0);
    const other = await showAsync(LayoutFixture.files, 1);
    const field = first.element.appendChild(document.createElement("input"));
    field.focus();

    views.holdModules(new Set(["notes"]));
    const during = [first.element.inert, document.activeElement === document.body, other.element.inert, (await showAsync(secondNote, 2)).element.inert];
    views.holdModules(new Set());

    expect(during).toEqual([true, true, false, true]);
    expect([first.element.inert, document.activeElement === field]).toEqual([false, true]);
  });

  function slot(index: number): HTMLElement {
    return DomFixture.present(slots[index]);
  }

  async function showAsync(tab: Tab, index: number, isDocked: boolean = false): Promise<TabContentComponent> {
    const content = views.show(tab, slot(index), isDocked);
    await application.whenStable();
    return content;
  }

  function textOf(content: TabContentComponent): string | undefined {
    return content.element.querySelector(".text")?.textContent;
  }

  function gateOf(tab: Tab): TestGate {
    const gate = new TestGate();
    host.contributions.set(tab.key, new ContributionMatch(() => gate.loaded, null, ContentPadding.Default));
    return gate;
  }

  function stateOf(content: TabContentComponent, tab: Tab): boolean[] {
    return [content.element.classList.contains("nol-tab-content-painted"), views.shownTabs().has(tab.key)];
  }

  async function showInNewGroupAsync(): Promise<void> {
    const workspace = createComponent(TestWorkspaceComponent, { environmentInjector: TestBed.inject(EnvironmentInjector) });
    slot(1).append(workspace.location.nativeElement);
    application.attachView(workspace.hostView);
    await application.whenStable();
  }

  function lineOf(list: HTMLElement): number {
    return Math.round(DomFixture.one(list, ".line").getBoundingClientRect().top - list.getBoundingClientRect().top);
  }

  async function showMovedAsync(top: number | null, showAgainAsync: () => Promise<unknown>): Promise<HTMLElement> {
    TestListComponent.above.set(200);
    TestListComponent.top.set(200);
    host.contributions.set(plan.key, new ContributionMatch(() => Promise.resolve(TestListComponent), null, ContentPadding.Default));
    const content = await showAsync(plan, 0);
    const list = DomFixture.one(content.element, ".list");
    list.dispatchEvent(new Event("scroll"));
    expect([list.scrollTop, lineOf(list)]).toEqual([200, 0]);
    views.hide(plan, slot(0));
    await showAsync(todo, 0);

    views.hide(todo, slot(0));
    TestListComponent.above.set(600);
    TestListComponent.top.set(top);
    await showAgainAsync();
    return list;
  }

  it("creates one view for a tab and moves it between slots, keeping what was typed", async () => {
    const first = await showAsync(plan, 0);
    const field = DomFixture.oneOf(first.element, "textarea", HTMLTextAreaElement);
    field.value = "draft";

    const second = await showAsync(plan, 1);

    expect(second).toBe(first);
    expect([slot(0).children.length, first.element.parentElement, field.value, textOf(first)]).toEqual([0, slot(1), "draft", "first"]);
    expect(TestPageComponent.destroyed).toBe(0);
  });

  it("tells its listeners a view leaves its slot while the view is still there and enters one before it is there, but neither when it shows again there or a listener stopped", async () => {
    const left: unknown[][] = [];
    const entered: unknown[][] = [];
    let element: HTMLElement | null = null;
    const stop = views.onLeave(tab => left.push([tab.key, element?.parentElement === slot(0)]));
    const stopEntering = views.onEnter((tab, entering) => entered.push([tab.key, entering.isConnected]));
    const stopped: string[] = [];
    views.onLeave(tab => stopped.push(tab.key))();
    views.onEnter(tab => stopped.push(tab.key))();
    element = (await showAsync(plan, 0)).element;
    await showAsync(plan, 0);
    const shownAgain = [[...left], [...entered]];

    await showAsync(plan, 1);
    stop();
    stopEntering();
    await showAsync(plan, 0);

    expect([shownAgain, left, entered, stopped]).toEqual([[[], [[plan.key, false]]], [[plan.key, true]], [[plan.key, false], [plan.key, false]], []]);
  });

  it("keeps a view in its slot when it is shown there again and tells it whether it is docked", async () => {
    const content = await showAsync(plan, 0);

    const again = await showAsync(plan, 0, true);

    expect(again).toBe(content);
    expect([content.isDocked(), content.isShown(), content.element.parentElement]).toEqual([true, true, slot(0)]);
  });

  it("hides a view in its slot without destroying it, tells it that it is hidden and shows it again there as it was", async () => {
    const content = await showAsync(plan, 0);
    DomFixture.oneOf(content.element, "textarea", HTMLTextAreaElement).value = "draft";

    views.hide(plan, slot(0));
    const hidden = [content.element.parentElement, content.element.inert, content.element.classList.contains("nol-tab-content-concealed"), content.isShown(),
      views.shownTabs().has(plan.key), TestPageComponent.destroyed];
    views.hide(plan, slot(0));
    const shown = await showAsync(plan, 0);

    expect(hidden).toEqual([slot(0), true, true, false, false, 0]);
    expect(shown).toBe(content);
    expect([content.element.parentElement, content.element.inert, content.element.classList.contains("nol-tab-content-concealed"), content.isShown(),
      views.shownTabs().has(plan.key), DomFixture.oneOf(content.element, "textarea", HTMLTextAreaElement).value]).toEqual([slot(0), false, false, true, true, "draft"]);
  });

  it("keeps the view it hides painted and shown under its slot's next view while that content loads, and hides it once the content renders", async () => {
    const gate = gateOf(firstNote);
    const planned = await showAsync(plan, 0);

    views.hide(plan, slot(0));
    const loading = views.show(firstNote, slot(0), false);
    application.tick();
    const held = [...stateOf(planned, plan), planned.element.inert, loading.isLoaded()];
    gate.release();
    await application.whenStable();

    expect(held).toEqual([true, true, true, false]);
    expect([...stateOf(planned, plan), loading.isLoaded(), textOf(loading)]).toEqual([false, false, true, "first"]);
  });

  it("asks once for each restored document's instance and shows a ready page in the selecting render", async () => {
    const restored = TestBed.inject(LayoutService).layout().documents.tabs;
    const first = DomFixture.present(restored.find(t => t.equals(firstNote)));
    const second = DomFixture.present(restored.find(t => t.equals(secondNote)));
    const asked: (string | undefined)[] = [];
    const match = new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default, instance => {
      asked.push(instance);
    });
    for (const tab of [first, second])
      host.contributions.set(tab.key, match);
    await showAsync(first, 0);
    views.hide(first, slot(0));
    const next = views.show(second, slot(0), false);
    application.tick();
    expect([next.isLoaded(), textOf(next)]).toEqual([true, "first"]);
    views.hide(second, slot(0));
    await showAsync(first, 0);
    expect(asked).toEqual(["1", "2"]);
  });

  it("shows the first page without waiting when there is no page to keep", async () => {
    const gate = new TestGate();
    host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default,
      () => gate.loaded.then(() => undefined)));
    const first = await showAsync(firstNote, 0);
    expect([first.isLoaded(), textOf(first)]).toEqual([true, "first"]);
    gate.release();
  });

  for (const failure of ["throw", "reject", "reject after leaving"])
    it(`reports the module and cause once when the readiness check fails by ${failure}`, async () => {
      const report = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
      const error = new Error("Read failed");
      const gate = new TestGate();
      host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default, () => {
        if (failure === "throw")
          throw error;
        if (failure === "reject")
          return Promise.reject(error);
        return gate.loaded.then(() => Promise.reject(error));
      }));
      const previous = await showAsync(plan, 0);
      views.hide(plan, slot(0));
      const next = await showAsync(firstNote, 0);
      if (failure === "reject after leaving") {
        views.hide(firstNote, slot(0));
        await showAsync(plan, 0);
        gate.release();
        await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());
        expect(stateOf(previous, plan)).toEqual([false, true]);
      }
      else
        expect([...stateOf(previous, plan), next.isLoaded(), textOf(next)]).toEqual([false, false, true, "first"]);
      expect(report).toHaveBeenCalledOnce();
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ moduleId: "notes", cause: error }));
    });

  it("asks for the document once when its module registers after the view was created", async () => {
    host.contributions.delete(firstNote.key);
    const page = await showAsync(firstNote, 0);
    const ready = vi.fn();
    host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default, ready));
    host.revisions.set(new Map([[firstNote.key, 1]]));
    await application.whenStable();
    expect(textOf(page)).toBe("first");
    expect(ready).toHaveBeenCalledExactlyOnceWith("1");
  });

  for (const controlled of [plan, todo])
    it(`keeps the preceding page above the controlled ${controlled.key} while the new page waits`, async () => {
      const gate = new TestGate();
      host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default,
        () => gate.loaded.then(() => undefined)));
      const other = await showAsync(todo, 0);
      views.hide(todo, slot(0));
      const previous = await showAsync(plan, 0);
      views.paint(controlled.key, true);
      views.hide(plan, slot(0));
      const next = await showAsync(firstNote, 0);
      const layers = (): boolean[][] => [other, previous, next].map(t => [
        t.element.classList.contains("nol-tab-content-painted"), t.element.classList.contains("nol-tab-content-covering")
      ]);
      expect(layers()).toEqual([[controlled === todo, false], [true, true], [false, false]]);
      expect(getComputedStyle(previous.element).zIndex).toBe("1");
      gate.release();
      await vi.waitFor(() => expect(textOf(next)).toBe("first"));
      expect(layers()).toEqual([[controlled === todo, false], [controlled === plan, false], [false, true]]);
    });

  for (const reason of ["move", "stop module"])
    it(`ends the page wait when nothing remains to cover the slot after a ${reason}`, async () => {
      const gate = new TestGate();
      host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default,
        () => gate.loaded.then(() => undefined)));
      await showAsync(plan, 0);
      views.hide(plan, slot(0));
      const next = await showAsync(firstNote, 0);
      expect(next.isLoaded()).toBe(false);
      if (reason === "move") {
        views.show(firstNote, slot(1), false);
        views.hide(firstNote, slot(0));
        views.show(plan, slot(0), false);
      }
      else
        views.destroy(t => t.equals(plan));
      await application.whenStable();
      expect([next.isLoaded(), textOf(next)]).toEqual([true, "first"]);
    });

  it("gives a page one second to become ready even when its component is cached", async () => {
    const gate = new TestGate();
    const load = (): Promise<typeof TestPageComponent> => Promise.resolve(TestPageComponent);
    host.contributions.set(plan.key, new ContributionMatch(load, null, ContentPadding.Default));
    host.contributions.set(firstNote.key, new ContributionMatch(load, null, ContentPadding.Default, () => gate.loaded.then(() => undefined)));
    const previous = await showAsync(plan, 0);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    views.hide(plan, slot(0));
    const next = views.show(firstNote, slot(0), false);
    application.tick();
    vi.advanceTimersByTime(999);
    expect([...stateOf(previous, plan), next.isLoaded(), textOf(next)]).toEqual([true, true, false, undefined]);
    vi.advanceTimersByTime(1);
    application.tick();
    expect([...stateOf(previous, plan), next.isLoaded(), textOf(next)]).toEqual([false, false, true, "first"]);
    gate.release();
  });

  it("ignores the answer for a page replaced by another that is still waiting", async () => {
    const first = new TestGate();
    const second = new TestGate();
    const match = new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default,
      instance => (instance === "1" ? first : second).loaded.then(() => undefined));
    host.contributions.set(firstNote.key, match);
    host.contributions.set(secondNote.key, match);
    const previous = await showAsync(plan, 0);
    views.hide(plan, slot(0));
    await showAsync(firstNote, 0);
    views.hide(firstNote, slot(0));
    const next = await showAsync(secondNote, 0);
    first.release();
    await first.loaded;
    await application.whenStable();
    expect([...stateOf(previous, plan), next.isLoaded()]).toEqual([true, true, false]);
    second.release();
    await vi.waitFor(() => expect(textOf(next)).toBe("first"));
    expect(stateOf(previous, plan)).toEqual([false, false]);
  });

  it("ignores a late answer after its document closes", async () => {
    const gate = new TestGate();
    host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default,
      () => gate.loaded.then(() => undefined)));
    const previous = await showAsync(plan, 0);
    views.hide(plan, slot(0));
    const waiting = await showAsync(firstNote, 0);
    expect(stateOf(previous, plan)).toEqual([true, true]);
    TestBed.inject(LayoutService).close(firstNote);
    views.hide(firstNote, slot(0));
    await showAsync(plan, 0);
    gate.release();
    await gate.loaded;
    await application.whenStable();
    expect([waiting.element.isConnected, textOf(previous), ...stateOf(previous, plan)]).toEqual([false, "first", false, true]);
  });

  it("shows a view whose component an earlier one has loaded in the render that shows it, and hides the one it replaces with it", async () => {
    const loadAsync = (): Promise<typeof TestPageComponent> => Promise.resolve(TestPageComponent);
    for (const tab of [plan, firstNote])
      host.contributions.set(tab.key, new ContributionMatch(loadAsync, null, ContentPadding.Default));
    const planned = await showAsync(plan, 0);

    views.hide(plan, slot(0));
    const shown = views.show(firstNote, slot(0), false);
    application.tick();

    expect([...stateOf(planned, plan), shown.isLoaded(), textOf(shown), shown.element.classList.contains("nol-tab-content-padded")]).toEqual([false, false, true, "first", true]);
  });

  it("hides a kept view at once when a loaded view shows in its slot, and never keeps a view hidden before the last render", async () => {
    gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    const todos = await showAsync(todo, 1);
    views.hide(todo, slot(1));
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);

    views.hide(firstNote, slot(0));
    views.show(todo, slot(0), false);
    application.tick();
    const released = stateOf(planned, plan);
    views.hide(todo, slot(0));
    application.tick();
    views.show(secondNote, slot(0), false);
    application.tick();

    expect(released).toEqual([false, false]);
    expect([...stateOf(todos, todo), todos.element.parentElement]).toEqual([false, false, slot(0)]);
  });

  it("keeps the last view that had loaded under views that load one after the other, and hides it once the shown one renders, even when another loads first", async () => {
    const [first, second] = [gateOf(firstNote), gateOf(secondNote)];
    const planned = await showAsync(plan, 0);

    views.hide(plan, slot(0));
    const kept = views.show(firstNote, slot(0), false);
    views.hide(firstNote, slot(0));
    const shown = views.show(secondNote, slot(0), false);
    application.tick();
    const moved = [...stateOf(planned, plan), ...stateOf(kept, firstNote)];
    first.release();
    await vi.waitFor(() => expect(kept.isLoaded()).toBe(true));
    application.tick();
    const stillKept = [...stateOf(planned, plan), ...stateOf(kept, firstNote)];
    second.release();
    await application.whenStable();

    expect(moved).toEqual([true, true, false, false]);
    expect(stillKept).toEqual([true, true, false, false]);
    expect([...stateOf(planned, plan), ...stateOf(kept, firstNote), shown.isLoaded()]).toEqual([false, false, false, false, true]);
  });

  it("keeps the view it holds when the next one is replaced after its content loaded but before that rendered", async () => {
    const gate = gateOf(firstNote);
    gateOf(secondNote);
    const planned = await showAsync(plan, 0);
    views.hide(plan, slot(0));
    const loading = views.show(firstNote, slot(0), false);
    application.tick();

    gate.release();
    for (let turn = 0; turn < 100 && !loading.isLoaded(); turn++)
      await Promise.resolve();
    const drawn = [loading.isLoaded(), textOf(loading)];
    views.hide(firstNote, slot(0));
    views.show(secondNote, slot(0), false);
    application.tick();

    expect(drawn).toEqual([true, undefined]);
    expect([...stateOf(planned, plan), ...stateOf(loading, firstNote)]).toEqual([true, true, false, false]);
  });

  it("keeps the view it holds when that view's tab closes, and destroys it once the next view's content renders", async () => {
    const gate = gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();
    const held = stateOf(planned, plan);

    TestBed.inject(LayoutService).close(plan);
    application.tick();
    const closed = stateOf(planned, plan);
    gate.release();
    await application.whenStable();

    expect([held, closed]).toEqual([[true, true], [true, true]]);
    expect([planned.element.isConnected, views.shownTabs().has(plan.key), slot(0).querySelectorAll(".nol-tab-content-painted").length, TestPageComponent.destroyed])
      .toEqual([false, false, 0, 1]);
  });

  it("keeps the view of a tab that closes as it's left in sight without input until the next view's content renders, then destroys it", async () => {
    const gate = gateOf(firstNote);
    const planned = await showAsync(plan, 0);

    TestBed.inject(LayoutService).close(plan);
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();
    const held = [...stateOf(planned, plan), planned.element.inert, planned.element.ariaHidden, planned.element.parentElement === slot(0)];
    gate.release();
    await application.whenStable();

    expect(held).toEqual([true, true, true, "true", true]);
    expect([planned.element.isConnected, views.shownTabs().has(plan.key), TestPageComponent.destroyed]).toEqual([false, false, 1]);
  });

  it("destroys the view of a closed tab after a second while the next view's content still loads", async () => {
    gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    TestBed.inject(LayoutService).close(plan);
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();
    vi.advanceTimersByTime(999);
    const before = [planned.element.isConnected, TestPageComponent.destroyed];
    vi.advanceTimersByTime(1);

    expect([before, planned.element.isConnected, TestPageComponent.destroyed]).toEqual([[true, 0], false, 1]);
  });

  it("starts the limit again with each switch while the views still load", async () => {
    gateOf(firstNote);
    gateOf(secondNote);
    const planned = await showAsync(plan, 0);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();

    vi.advanceTimersByTime(900);
    views.hide(firstNote, slot(0));
    views.show(secondNote, slot(0), false);
    application.tick();
    vi.advanceTimersByTime(999);
    const before = stateOf(planned, plan);
    vi.advanceTimersByTime(1);

    expect([before, stateOf(planned, plan)]).toEqual([[true, true], [false, false]]);
  });

  it("makes a new view for a closed tab that opens again while its view is still kept", async () => {
    const layout = TestBed.inject(LayoutService);
    const gate = gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    DomFixture.oneOf(planned.element, "textarea", HTMLTextAreaElement).value = "draft";
    layout.close(plan);
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();
    const kept = [...stateOf(planned, plan), TestPageComponent.destroyed];

    layout.openDocument(plan);
    views.hide(firstNote, slot(0));
    const again = views.show(plan, slot(0), false);
    application.tick();
    gate.release();
    await application.whenStable();

    expect(kept).toEqual([true, true, 0]);
    expect(again).not.toBe(planned);
    expect([planned.element.isConnected, TestPageComponent.destroyed, again.isShown(), DomFixture.oneOf(again.element, "textarea", HTMLTextAreaElement).value]).toEqual([false, 1, true, String.empty]);
  });

  it("destroys the kept view of a closed tab that opens again behind another, once the shown one renders", async () => {
    const layout = TestBed.inject(LayoutService);
    const gate = gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    layout.close(plan);
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();

    layout.openDocument(plan, false, null, false);
    application.tick();
    const kept = [...stateOf(planned, plan), TestPageComponent.destroyed];
    gate.release();
    await application.whenStable();

    expect(kept).toEqual([true, true, 0]);
    expect([planned.element.isConnected, views.shownTabs().has(plan.key), TestPageComponent.destroyed]).toEqual([false, false, 1]);
  });

  it("destroys a kept view once when its window part deactivates before the next render", async () => {
    await showAsync(plan, 0);

    TestBed.inject(LayoutService).close(plan);
    views.hide(plan, slot(0));
    views.destroy(t => t.equals(plan));
    await application.whenStable();

    expect([TestPageComponent.destroyed, slot(0).children.length]).toEqual([1, 0]);
  });

  it("leaves only the last view after 100 tabs that each replace the one before, some faster than they load", async () => {
    const layout = TestBed.inject(LayoutService);
    const tabs = Array.from({ length: 101 }, (_, index) => new DocumentTab("notes.note", `preview-${index}`));
    for (const tab of tabs) {
      host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
      layout.openDocument(tab);
    }
    const [first, ...rest] = tabs;
    let shown = DomFixture.present(first);
    await showAsync(shown, 0);

    for (const [index, tab] of rest.entries()) {
      layout.close(shown);
      views.hide(shown, slot(0));
      views.show(tab, slot(0), false);
      shown = tab;
      application.tick();
      if (index % 3 === 0)
        await application.whenStable();
    }
    await application.whenStable();

    expect([slot(0).children.length, slot(0).querySelectorAll(".nol-tab-content-painted").length, [...views.shownTabs()]]).toEqual([1, 0, [shown.key]]);
    expect(slot(0).querySelector(".text")?.textContent).toBe("first");
  });

  it("releases the view it keeps when the loading tab closes and a loaded tab shows in its slot", async () => {
    gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    await showAsync(todo, 1);
    views.hide(todo, slot(1));
    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    application.tick();

    TestBed.inject(LayoutService).close(firstNote);
    views.hide(firstNote, slot(0));
    const stillKept = stateOf(planned, plan);
    views.show(todo, slot(0), false);
    application.tick();

    expect(stillKept).toEqual([true, true]);
    expect(stateOf(planned, plan)).toEqual([false, false]);
  });

  it("hides the view it keeps after a second while the next view's content still loads, leaving the slot to that view", async () => {
    gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    views.hide(plan, slot(0));
    const loading = views.show(firstNote, slot(0), false);
    vi.advanceTimersByTime(999);
    const before = stateOf(planned, plan);
    vi.advanceTimersByTime(1);

    expect([before, stateOf(planned, plan), loading.isLoaded()]).toEqual([[true, true], [false, false], false]);
  });

  it("keeps the view as long as a test's hold limit says, in place of a second", async () => {
    gateOf(firstNote);
    const planned = await showAsync(plan, 0);
    globalThis.desktopTabHoldLimit = 5000;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    views.hide(plan, slot(0));
    views.show(firstNote, slot(0), false);
    vi.advanceTimersByTime(4999);
    const before = stateOf(planned, plan);
    vi.advanceTimersByTime(1);

    expect([before, stateOf(planned, plan)]).toEqual([[true, true], [false, false]]);
  });

  it("keeps a paint asked for a tab before it has a view, and paints the view once it is hidden behind another", async () => {
    views.paint(todo.key, true);
    const todos = await showAsync(todo, 0);
    const shown = todos.element.classList.contains("nol-tab-content-painted");

    views.hide(todo, slot(0));
    await showAsync(plan, 0);

    expect([shown, todos.element.classList.contains("nol-tab-content-painted")]).toEqual([false, true]);
  });

  it("makes a view behind the shown one of its slot, hidden and without input, renders its changes there, and shows the same view later", async () => {
    await showAsync(todo, 0);
    views.request(plan);

    views.prepare(plan, slot(0), true);
    await application.whenStable();
    const element = DomFixture.oneOf(slot(0), `[data-tab-content="${plan.key}"]`, HTMLElement);
    const made = [element.inert, element.ariaHidden, element.classList.contains("nol-tab-content-concealed"), views.shownTabs().has(plan.key), element.querySelector(".text")?.textContent];
    TestPageComponent.text.set("second");
    await application.whenStable();
    const changed = element.querySelector(".text")?.textContent;
    views.hide(todo, slot(0));
    const shown = await showAsync(plan, 0, true);

    expect([made, changed]).toEqual([[true, "true", true, false, "first"], "second"]);
    expect([shown.element === element, element.inert, element.classList.contains("nol-tab-content-concealed"), shown.isShown(), shown.isDocked(), views.shownTabs().has(plan.key),
      TestPageComponent.destroyed]).toEqual([true, false, false, true, true, true, 0]);
  });

  it("makes the new view of a tab that closed and opened again behind another only once the slot no longer keeps its old one", async () => {
    const layout = TestBed.inject(LayoutService);
    await showAsync(plan, 0);
    const gate = gateOf(todo);
    views.hide(plan, slot(0));
    views.show(todo, slot(0), false);
    layout.close(plan);
    TestBed.tick();
    layout.openDocument(plan, false, null, false);
    views.request(plan);
    const requested = views.requestedTabs();

    const viewsOfPlan = (): NodeListOf<Element> => slot(0).querySelectorAll(`[data-tab-content="${plan.key}"]`);
    views.prepare(plan, slot(0), false);
    const kept = [views.requestedTabs(), viewsOfPlan().length, TestPageComponent.destroyed];
    gate.release();
    await application.whenStable();
    const gone = [views.requestedTabs(), viewsOfPlan().length, TestPageComponent.destroyed];
    views.prepare(plan, slot(0), false);
    await application.whenStable();

    expect([requested, kept, gone]).toEqual([[plan], [[plan], 1, 0], [[plan], 0, 1]]);
    expect([views.requestedTabs(), viewsOfPlan().length]).toEqual([[], 1]);
  });

  it("keeps one request for each open tab without a view until its view is made, the tab closes or its window part goes", async () => {
    const layout = TestBed.inject(LayoutService);
    const closedNote = new DocumentTab("notes.note", "closed");
    await showAsync(todo, 0);

    for (const tab of [todo, closedNote, plan, plan, firstNote, secondNote])
      views.request(tab);
    const requested = views.requestedTabs();
    await showAsync(plan, 1);
    const afterShown = views.requestedTabs();
    layout.close(firstNote);
    TestBed.tick();
    const afterClosed = views.requestedTabs();
    views.destroy(t => t.equals(secondNote));

    expect([requested, afterShown, afterClosed, views.requestedTabs()]).toEqual([[plan, firstNote, secondNote], [firstNote, secondNote], [secondNote], []]);
  });

  it("makes no view for a tab that closed and opened again at once without a new request, and gives it a new view when it shows", async () => {
    const layout = TestBed.inject(LayoutService);
    await showAsync(todo, 0);
    views.prepare(plan, slot(0), false);
    await application.whenStable();
    const old = DomFixture.oneOf(slot(0), `[data-tab-content="${plan.key}"]`, HTMLElement);
    views.request(firstNote);

    for (const tab of [plan, firstNote]) {
      layout.close(tab);
      layout.openDocument(tab, false, null, false);
    }
    const requested = views.requestedTabs();
    await application.whenStable();
    const left = [old.isConnected, TestPageComponent.destroyed];
    const shown = await showAsync(plan, 1);

    expect([requested, left, shown.element === old, textOf(shown)]).toEqual([[], [false, 1], false, "first"]);
  });

  it("asks a page made behind another for its data once, as it is made, and shows it at once when the person goes there while the data still comes", async () => {
    const asked: (string | undefined)[] = [];
    host.contributions.set(firstNote.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default, instance => {
      asked.push(instance);
      return new Promise(() => undefined);
    }));
    const todos = await showAsync(todo, 0);
    views.prepare(firstNote, slot(0), false);
    await application.whenStable();
    const before = [...asked];
    views.hide(todo, slot(0));

    const shown = views.show(firstNote, slot(0), false);
    const text = textOf(shown);
    await application.whenStable();

    expect([before, asked, text]).toEqual([["1"], ["1"], "first"]);
    expect([stateOf(todos, todo), stateOf(shown, firstNote)]).toEqual([[false, false], [false, true]]);
  });

  it("keeps a request for a tab that waits to open", () => {
    const waiting = new DocumentTab("notes.note", "waiting");
    vi.spyOn(TestBed.inject(LayoutService), "waitsToOpen").mockImplementation(t => t.equals(waiting));

    views.request(waiting);
    TestBed.tick();

    expect(views.requestedTabs()).toEqual([waiting]);
  });

  it("moves a view hidden in one slot into sight in another", async () => {
    const content = await showAsync(plan, 0);
    views.hide(plan, slot(0));

    await showAsync(plan, 1);

    expect([slot(0).children.length, content.element.parentElement, content.element.inert, content.element.classList.contains("nol-tab-content-concealed"),
      content.isShown(), TestPageComponent.destroyed]).toEqual([0, slot(1), false, false, true, 0]);
  });

  it("costs no change detection while ten views are hidden, even when what they show changes", async () => {
    const before = application.viewCount;
    const contents: TabContentComponent[] = [];
    for (const [index, tab] of notes.entries())
      contents.push(await showAsync(tab, index));
    const whileShown = application.viewCount;
    for (const [index, tab] of notes.entries())
      views.hide(tab, slot(index));
    TestPageComponent.reads = 0;

    TestPageComponent.text.set("second");
    for (let pass = 0; pass < 5; pass++)
      application.tick();
    await application.whenStable();

    expect([whileShown - before, application.viewCount - before]).toEqual([notes.length, notes.length]);
    expect(TestPageComponent.reads).toBe(0);
    expect(contents.every(t => t.element.isConnected)).toBe(true);
    expect(new Set(contents.map(textOf))).toEqual(new Set(["first"]));
  });

  it("renders at once a change made while a view was hidden when the view is shown again", async () => {
    const content = await showAsync(plan, 0);
    views.hide(plan, slot(0));
    TestPageComponent.text.set("second");
    application.tick();
    const whileHidden = textOf(content);

    views.show(plan, slot(0), false);
    application.tick();

    expect([whileHidden, textOf(content)]).toEqual(["first", "second"]);
  });

  it("leaves content whose height changed while it was hidden at the line it keeps, where it moves as it shows again", async () => {
    const list = await showMovedAsync(600, () => showAsync(plan, 0));

    expect([list.scrollTop, lineOf(list)]).toEqual([600, 0]);
  });

  it("leaves content whose height changed while it was hidden at its start, where it moves as it shows again", async () => {
    const list = await showMovedAsync(0, () => showAsync(plan, 0));

    expect([list.scrollTop, lineOf(list)]).toEqual([0, 600]);
  });

  it("leaves content whose height changed while it was hidden at the line it keeps, where it moves as it shows in another slot", async () => {
    const list = await showMovedAsync(null, () => showAsync(plan, 1));

    expect([list.scrollTop, lineOf(list)]).toEqual([600, 0]);
  });

  it("leaves content whose height changed while it was hidden at its start, where it moves as it shows in another slot", async () => {
    const list = await showMovedAsync(0, () => showAsync(plan, 1));

    expect([list.scrollTop, lineOf(list)]).toEqual([0, 600]);
  });

  it("leaves content whose height changed while it was hidden at the line it keeps, where it moves as it shows in a new group that gets its height in the same render", async () => {
    TestListComponent.isFilling.set(true);
    slot(0).style.cssText = "display: flex; height: 100px";

    const list = await showMovedAsync(null, showInNewGroupAsync);

    expect([list.clientHeight, list.scrollTop, lineOf(list)]).toEqual([100, 600, 0]);
  });

  it("destroys a hidden view once its tab closes, and a shown one once its slot lets it go", async () => {
    const layout = TestBed.inject(LayoutService);
    const planned = await showAsync(plan, 0);
    await showAsync(todo, 1);
    views.hide(plan, slot(0));

    layout.close(plan);
    await application.whenStable();
    const afterHidden = TestPageComponent.destroyed;
    layout.close(todo);
    await application.whenStable();
    const afterShown = TestPageComponent.destroyed;
    views.hide(todo, slot(1));
    const reopened = await showAsync(plan, 0);

    expect([afterHidden, afterShown, TestPageComponent.destroyed]).toEqual([1, 1, 2]);
    expect(reopened).not.toBe(planned);
  });

  it("destroys the views a test owns, shown or hidden, and tells the slots once", async () => {
    const before = views.destroyed();
    await showAsync(plan, 0);
    await showAsync(todo, 1);
    views.hide(todo, slot(1));

    views.destroy(t => t.name === "notes.note");
    const destroyed = views.destroyed();
    views.destroy(() => false);

    expect([destroyed - before, views.destroyed() - before, TestPageComponent.destroyed, slot(0).children.length]).toEqual([1, 1, 2, 0]);
  });

  it("ignores hiding a tab from a slot that doesn't show it, or a tab without a view", async () => {
    const content = await showAsync(plan, 0);

    views.hide(plan, slot(1));
    views.hide(todo, slot(0));

    expect([content.element.parentElement, content.isShown(), TestPageComponent.destroyed]).toEqual([slot(0), true, 0]);
  });

  it("destroys every view when the window goes", async () => {
    await showAsync(plan, 0);
    await showAsync(todo, 1);
    views.hide(todo, slot(1));

    TestBed.resetTestingModule();

    expect([TestPageComponent.destroyed, slot(0).children.length]).toEqual([2, 0]);
  });

  function moveAway(tab: Tab): LayoutService {
    const layout = TestBed.inject(LayoutService);
    layout.place(tab, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    return layout;
  }

  it("moves a view with a web page to its next slot without its page having left, telling no listener, while its first slot goes", async () => {
    const content = await showAsync(plan, 0);
    const page = MovedPageFixture.addTo(content.element);
    const told: string[] = [];
    views.onLeave(tab => told.push(`left ${tab.key}`));
    views.onEnter(tab => told.push(`entered ${tab.key}`));

    moveAway(plan);
    const waiting = [views.isMoving(plan), views.isMoving(todo)];
    slot(0).remove();
    await showAsync(plan, 1);

    expect([waiting, views.isMoving(plan), content.element.parentElement, page.calls, told]).toEqual([[true, false], false, slot(1), ["in", "moved", "moved"], []]);
  });

  it("leaves the web page of a tab that closed and opened again at once in its slot, as the new opening moves no page", async () => {
    const layout = TestBed.inject(LayoutService);
    const content = await showAsync(plan, 0);
    const page = MovedPageFixture.addTo(content.element);

    layout.close(plan);
    layout.openDocument(plan, false, null, false);

    expect([views.isMoving(plan), content.element.parentElement, page.calls]).toEqual([false, slot(0), ["in"]]);
  });

  it("puts a view with a web page back in its slot once the window has drawn its groups in another order", async () => {
    const [content, concealed] = [await showAsync(plan, 0), await showAsync(todo, 1)];
    const pages = [MovedPageFixture.addTo(content.element), MovedPageFixture.addTo(concealed.element)];
    const layout = moveAway(firstNote);
    await application.whenStable();
    views.hide(todo, slot(1));
    const [first, second] = layout.layout().documentGroups;

    layout.place(plan, new TabDropTarget(DomFixture.present(second).id, 0));
    layout.place(todo, new TabDropTarget(DomFixture.present(second).id, 0));
    const waiting = [views.isMoving(plan), views.isMoving(todo)];
    await application.whenStable();

    expect([first?.id === second?.id, waiting, views.isMoving(plan), views.isMoving(todo)]).toEqual([false, [true, true], false, false]);
    expect([content.element.parentElement, concealed.element.parentElement, concealed.element.inert]).toEqual([slot(0), slot(1), true]);
    expect(pages.map(t => t.calls)).toEqual([["in", "moved", "moved"], ["in", "moved", "moved"]]);
  });

  it("tells its listeners that a view with a web page leaves while it is still there, when its slot has gone and none shows it, or its next slot isn't in the window", async () => {
    const content = await showAsync(plan, 0);
    MovedPageFixture.addTo(content.element);
    const told: unknown[][] = [];
    views.onLeave(tab => told.push([tab.key, content.element.isConnected]));

    const layout = moveAway(plan);
    slot(0).remove();
    await application.whenStable();
    const gone = [[...told], views.isMoving(plan), content.element.isConnected];
    await showAsync(plan, 1);
    told.length = 0;
    layout.place(plan, new TabDropTarget(layout.layout().firstDocuments.id, 0));
    slot(2).remove();
    views.show(plan, slot(2), false);

    expect(gone).toEqual([[[plan.key, true]], false, false]);
    expect([told[0], views.isMoving(plan), content.element.parentElement]).toEqual([[plan.key, true], false, slot(2)]);
  });
});
