/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { DockSide } from "../../../src/app/enums/dock-side";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import type { Tab } from "../../../src/app/models/layout/tab";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { ViewPlace } from "../../../src/app/models/view-place";
import { DocumentPlace } from "../../../src/app/models/document-place";
import type { IDocumentPlacesOptions } from "../../../src/app/interfaces/i-document-places-options";
import { DocumentHeading } from "../../../src/app/models/document-heading";
import { DocumentHistoryService } from "../../../src/app/services/document-history.service";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";

describe("DocumentHistoryService", () => {
  const { files, search, terminal, plan, todo, settings } = LayoutFixture;
  const registry = LayoutFixture.createRegistry();
  let layout: LayoutService;
  let history: DocumentHistoryService;

  beforeEach(async () => {
    PreloadBridgeFixture.install();
    layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(plan));
    history = TestBed.inject(DocumentHistoryService);
    TestBed.tick();
  });

  afterEach(() => PreloadBridgeFixture.remove());

  function show(tab: Tab): void {
    layout.activate(tab);
    TestBed.tick();
  }

  function open(tab: DocumentTab): void {
    layout.openDocument(tab);
    TestBed.tick();
  }

  function go(step: number): string | undefined {
    history.go(step);
    TestBed.tick();
    return layout.layout().documents.active?.key;
  }

  function state(): readonly boolean[] {
    return [history.canGoBack(), history.canGoForward()];
  }

  function isShown(tab: ViewTab): boolean {
    const now = layout.layout();
    const dock = [DockSide.Left, DockSide.Right, DockSide.Bottom].map(t => now.dock(t)).find(t => t.root?.groups.some(u => u.tabs.some(v => v.equals(tab))) ?? false);
    return now.groups.some(t => t.active?.equals(tab) ?? false) && (Object.isUndefined(dock) || dock.isExpanded);
  }

  function listen(heard: string[], view: string = files.name): () => void {
    return history.onPlaceShown(view, (place, instance) => heard.push(`${place} ${instance ?? "-"} ${isShown(new ViewTab(view, instance ?? undefined))}`), {});
  }

  function record(place: string, view: string = files.name, instance: string | null = null): void {
    history.recordPlace(new ViewPlace(view, instance, place));
    TestBed.tick();
  }

  it("goes back and forward over the documents shown in turn, and has nowhere to go before any other was shown", () => {
    const first = state();
    open(todo);
    open(settings);
    const last = state();

    expect([first, last]).toEqual([[false, false], [true, false]]);
    expect([go(-1), state()]).toEqual([todo.key, [true, true]]);
    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
    expect([go(1), go(1), state()]).toEqual([todo.key, settings.key, [true, false]]);
  });

  it("stays on the current document when there is nothing that way", () => {
    open(todo);
    go(-1);

    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
    expect([go(1), go(1), state()]).toEqual([todo.key, todo.key, [true, false]]);
  });

  it("records a document only when it becomes the active one, not again for other layout changes or for views", () => {
    open(todo);
    layout.toggleDock(DockSide.Left);
    TestBed.tick();
    show(files);
    show(todo);

    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
  });

  it("drops the documents ahead once another document is shown after going back", () => {
    open(todo);
    go(-1);
    open(settings);

    expect(state()).toEqual([true, false]);
    expect([go(-1), go(-1)]).toEqual([plan.key, plan.key]);
  });

  it("opens a document closed since again as a preview, both ways, without recording it again", () => {
    open(todo);
    open(settings);
    go(-1);
    go(-1);
    layout.close(todo);
    TestBed.tick();
    const closed = state();

    expect([closed, go(1), layout.layout().documents.preview?.key, state()]).toEqual([[false, true], todo.key, todo.key, [true, true]]);
    expect([go(1), go(-1), go(-1), state()]).toEqual([settings.key, todo.key, plan.key, [false, true]]);
  });

  it("opens a closed document again with the title, breadcrumb and glyph it last had", () => {
    const labels = TestBed.inject(TabLabelService);
    open(todo);
    labels.setHeading(todo, new DocumentHeading("To do", ["Notes", "Work"], "folder"));
    layout.close(todo);
    TestBed.tick();
    const reopened = go(-1);
    const heading = labels.headingOf(todo);

    expect([reopened, layout.layout().documents.preview?.key, heading.title, heading.breadcrumb, heading.icon]).toEqual([todo.key, todo.key, "To do", ["Notes", "Work"], "folder"]);
  });

  it("opens a document replaced by the next preview again in its place", () => {
    layout.openDocument(todo, true);
    TestBed.tick();
    layout.openDocument(settings, true);
    TestBed.tick();
    const replaced = layout.layout().isOpen(todo);

    expect([replaced, go(-1), layout.layout().documents.preview?.key, layout.layout().isOpen(settings)]).toEqual([false, todo.key, todo.key, false]);
  });

  it("goes back to the shown document after it closes and the one before it is shown again", () => {
    open(todo);
    layout.close(todo);
    TestBed.tick();

    expect([layout.layout().documents.active?.key, ...state()]).toEqual([plan.key, true, false]);
    expect([go(-1), go(-1), state()]).toEqual([todo.key, plan.key, [false, true]]);
  });

  it("skips a forgotten document both ways, and forgetting the current one keeps the place before it", () => {
    open(todo);
    open(settings);
    history.forget(todo);
    const skipped = go(-1);
    const forgotten = state();
    go(1);
    open(todo);
    go(-1);
    history.forget(settings);

    expect([skipped, forgotten]).toEqual([plan.key, [false, true]]);
    expect([state(), go(1), go(-1)]).toEqual([[false, true], todo.key, plan.key]);
  });

  it("skips a document whose module no longer offers it", () => {
    open(todo);
    open(settings);
    layout.setRegistry(new ViewRegistry(registry.views, ["desktop.settings"]));
    TestBed.tick();

    expect(state()).toEqual([false, false]);
  });

  it("skips a closed document both ways while its module is off, still goes to an open one, and reopens the closed one once the module is back", () => {
    open(todo);
    open(settings);
    layout.close(todo);
    layout.setRegistry(new ViewRegistry(registry.views, ["desktop.settings"], new Map(), new Set(), new Map(), new Set(), new Set(), [], new Set(["notes.note"])));
    TestBed.tick();

    const off = [go(-1), layout.layout().isOpen(todo), go(1), layout.layout().isOpen(todo)];
    layout.setRegistry(registry);
    TestBed.tick();

    expect(off).toEqual([plan.key, false, settings.key, false]);
    expect([go(-1), go(-1), go(1)]).toEqual([todo.key, plan.key, todo.key]);
  });

  it("keeps the last 50 documents", () => {
    for (let index = 0; index < 60; index++)
      open(new DocumentTab("notes.note", `n${index}`));
    let steps = 0;
    while (history.canGoBack()) {
      go(-1);
      steps++;
    }

    expect([steps, layout.layout().documents.active?.instance]).toEqual([49, "n10"]);
  });

  it("goes back and forward over a view's places between documents, showing the view before telling its listener", () => {
    const heard: string[] = [];
    listen(heard);
    show(search);
    layout.hideDock(DockSide.Left);
    TestBed.tick();
    record("a");
    record("b");
    open(todo);
    const hidden = isShown(files);

    expect([hidden, state()]).toEqual([false, [true, false]]);
    expect([go(-1), go(-1), state()]).toEqual([todo.key, todo.key, [true, true]]);
    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
    expect([go(1), go(1), go(1), state()]).toEqual([plan.key, plan.key, todo.key, [true, false]]);
    expect(heard).toEqual(["b - true", "a - true", "a - true", "b - true"]);
  });

  it("goes back from a place to the document shown under it, skipping a document equal to the active one only between documents", () => {
    const heard: string[] = [];
    listen(heard);
    record("a");
    record("b");

    expect([go(-1), state()]).toEqual([plan.key, [true, true]]);
    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
    expect(heard).toEqual(["a - true"]);
  });

  it("ignores a place equal to the entry the person is on, so a view can record the place Back shows it", () => {
    const heard: string[] = [];
    history.onPlaceShown(files.name, place => {
      heard.push(place);
      history.recordPlace(new ViewPlace(files.name, null, place));
    }, {});
    record("a");
    record("a");
    record("b");
    go(-1);

    expect([state(), heard]).toEqual([[true, true], ["a"]]);
    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
  });

  it("drops the entries ahead once a place is recorded after going back", () => {
    open(todo);
    go(-1);
    listen([]);
    record("a");

    expect(state()).toEqual([true, false]);
    expect([go(-1), state()]).toEqual([plan.key, [false, true]]);
  });

  it("tells each listener of the view in turn, reporting one that throws, and stops telling one once removed, however often", () => {
    const errors = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    const failure = new Error("The listener failed.");
    const heard: string[] = [];
    const first = listen(heard);
    history.onPlaceShown(files.name, () => {
      throw failure;
    }, {});
    listen(heard);
    record("a");
    open(todo);
    go(-1);
    first();
    first();
    go(1);
    go(-1);

    expect(heard).toEqual(["a - true", "a - true", "a - true"]);
    expect(errors.mock.calls).toEqual([[failure], [failure]]);
  });

  it("removes only its own registration of a listener given twice, however often its remover runs", () => {
    const heard: string[] = [];
    const listener = (place: string): void => {
      heard.push(place);
    };
    const first = history.onPlaceShown(files.name, listener, {});
    history.onPlaceShown(files.name, listener, {});
    record("a");
    open(todo);
    go(-1);
    first();
    first();
    go(1);
    go(-1);

    expect(heard).toEqual(["a", "a", "a"]);
  });

  it("skips a place whose view has no listener, before one listens and once the last stops", () => {
    const heard: string[] = [];
    record("a");
    open(todo);
    const unheard = [go(-1), state()];
    go(1);
    const stop = listen(heard);
    const heardState = state();
    stop();
    stop();

    expect(unheard).toEqual([plan.key, [false, true]]);
    expect([heardState, state(), heard]).toEqual([[true, false], [true, false], []]);
    expect([go(-1), heard]).toEqual([plan.key, []]);
  });

  it("goes to a place of a view's instance while its tab is open, and skips it once the tab closes", () => {
    const heard: string[] = [];
    layout.openView(terminal);
    TestBed.tick();
    listen(heard, terminal.name);
    record("/home", terminal.name, "1");
    open(todo);
    go(-1);
    go(1);
    layout.close(terminal);
    TestBed.tick();

    expect([state(), go(-1)]).toEqual([[true, false], plan.key]);
    expect(heard).toEqual(["/home 1 true"]);
  });

  it("skips a forgotten place and the places of a view whose part deactivated", () => {
    const heard: string[] = [];
    listen(heard);
    listen(heard, terminal.name);
    layout.openView(terminal);
    TestBed.tick();
    record("a");
    record("/home", terminal.name, "1");
    record("b");
    history.forgetPlace(new ViewPlace(files.name, null, "a"));
    open(todo);
    history.dropPlaces(t => t.name === terminal.name);

    expect([go(-1), go(-1), state()]).toEqual([todo.key, plan.key, [false, true]]);
    expect(heard).toEqual(["b - true"]);
  });

  it("keeps the entry before a forgotten current place as the one the person is on", () => {
    listen([]);
    record("a");
    record("b");
    history.forgetPlace(new ViewPlace(files.name, null, "b"));

    expect([state(), go(-1), state()]).toEqual([[true, false], plan.key, [false, true]]);
  });

  it("keeps the last 50 entries, places and documents together", () => {
    listen([]);
    for (let index = 0; index < 30; index++) {
      open(new DocumentTab("notes.note", `n${index}`));
      record(`p${index}`);
    }
    let steps = 0;
    while (history.canGoBack()) {
      go(-1);
      steps++;
    }

    expect([steps, layout.layout().documents.active?.instance]).toEqual([49, "n5"]);
  });

  it("records nothing while no document is active, and keeps the closed one as a place", () => {
    layout.close(plan);
    TestBed.tick();
    const empty = state();
    open(todo);

    expect([empty, state(), go(-1), go(1)]).toEqual([[false, false], [true, false], plan.key, todo.key]);
  });

  describe("with places within documents", () => {
    let positions: Map<string, string>;
    let shown: string[];

    beforeEach(() => {
      positions = new Map();
      shown = [];
    });

    function follow(answer: (place: string) => unknown = () => undefined): () => void {
      return history.onPlaceShown(plan.name, (place, instance) => {
        shown.push(`${instance ?? "-"} ${place}`);
        const answered = answer(place);
        if (answered !== false)
          positions.set(instance ?? "-", place);
        return answered;
      }, { currentPlace: t => positions.get(t), isNear: (place, other) => Math.abs(Number(place) - Number(other)) < 10 });
    }

    function placeIn(tab: DocumentTab, place: string): DocumentPlace {
      return new DocumentPlace(tab.name, tab.instance ?? "-", place);
    }

    function scroll(tab: DocumentTab, place: string): void {
      positions.set(tab.instance ?? "-", place);
    }

    function jump(tab: DocumentTab, place: string): void {
      history.recordPlace(placeIn(tab, place));
      scroll(tab, place);
      TestBed.tick();
    }

    function where(): string {
      const active = layout.layout().documents.active;
      return `${active?.instance ?? active?.name ?? "-"} ${positions.get(active?.instance ?? "-") ?? "-"}`;
    }

    async function settleAsync(): Promise<void> {
      for (let turn = 0; turn < 20; turn++)
        await Promise.resolve();
      TestBed.tick();
    }

    async function moveAsync(step: number): Promise<string> {
      go(step);
      await settleAsync();
      return where();
    }

    it("returns within one document to where the person was before each jump, and forward to where they left", async () => {
      follow();
      scroll(plan, "5");
      jump(plan, "90");
      scroll(plan, "95");
      jump(plan, "200");
      const back = [await moveAsync(-1), await moveAsync(-1), state()];
      const forward = [await moveAsync(1), await moveAsync(1), state()];
      scroll(plan, "400");
      const scrolled = [await moveAsync(-1), await moveAsync(1)];

      expect(back).toEqual(["plan 90", "plan 5", [false, true]]);
      expect(forward).toEqual(["plan 90", "plan 200", [true, false]]);
      expect(scrolled).toEqual(["plan 90", "plan 400"]);
    });

    it("returns to where the person scrolled before a jump to the place they came from last, and adds nothing for a jump that starts there", async () => {
      follow();
      scroll(plan, "5");
      jump(plan, "90");
      jump(plan, "90");
      const still = [await moveAsync(-1), state(), await moveAsync(1)];
      scroll(plan, "200");
      jump(plan, "90");
      const jumped = [await moveAsync(-1), await moveAsync(1), state()];
      await moveAsync(-1);
      scroll(plan, "300");
      jump(plan, "200");
      const again = [await moveAsync(-1), await moveAsync(1), state(), await moveAsync(-1), await moveAsync(-1), state()];

      expect(still).toEqual(["plan 5", [false, true], "plan 90"]);
      expect(jumped).toEqual(["plan 200", "plan 90", [true, false]]);
      expect(again).toEqual(["plan 300", "plan 200", [true, false], "plan 300", "plan 5", [false, true]]);
    });

    it("returns from a jump into another document to the place it started from, not to where that document was before", async () => {
      follow();
      open(todo);
      scroll(todo, "300");
      show(plan);
      scroll(plan, "5");
      layout.openDocument(todo);
      jump(todo, "40");

      expect([await moveAsync(-1), await moveAsync(-1), await moveAsync(1), await moveAsync(1), state()]).toEqual(["plan 5", "todo 300", "plan 5", "todo 40", [true, false]]);
    });

    it("returns to where the person left each document between tabs, adding nothing for scrolling", async () => {
      follow();
      scroll(plan, "5");
      const scrolled = state();
      open(todo);
      scroll(todo, "40");
      open(settings);

      expect([scrolled, await moveAsync(-1), await moveAsync(-1), state()]).toEqual([[false, false], "todo 40", "plan 5", [false, true]]);
      expect([await moveAsync(1), await moveAsync(1), shown]).toEqual(["todo 40", "desktop.settings -", ["todo 40", "plan 5", "todo 40"]]);
    });

    it("counts places near each other as one, for a jump, before Back or Forward and when another tab comes in front", async () => {
      follow();
      scroll(plan, "5");
      jump(plan, "90");
      jump(plan, "95");
      const jumped = [await moveAsync(-1), state()];
      scroll(plan, "92");
      const moved = [await moveAsync(1), state()];
      jump(plan, "200");
      scroll(plan, "94");
      open(todo);

      expect([jumped, moved]).toEqual([["plan 5", [false, true]], ["plan 92", [false, false]]]);
      expect([await moveAsync(-1), state()]).toEqual(["plan 94", [false, true]]);
    });

    const failure = new Error("It can't tell.");
    it.each<[string, IDocumentPlacesOptions, number]>([
      ["gives none", {}, 0],
      ["gives undefined, such as while it loads", { currentPlace: () => undefined }, 0],
      ["gives a blank one", { currentPlace: () => " " }, 0],
      ["fails", {
        currentPlace: () => {
          throw failure;
        }
      }, 2]
    ])("returns to the tab as before when the document %s", (_, options, failures) => {
      const errors = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
      history.onPlaceShown(plan.name, place => shown.push(place), options);
      open(todo);

      expect([go(-1), state(), shown]).toEqual([plan.key, [false, true], []]);
      expect(errors.mock.calls).toEqual(Array.from({ length: failures }, () => [failure]));
    });

    it("keeps the entries ahead for a jump near the place the person went back to, and drops them for one further away", async () => {
      follow();
      scroll(plan, "5");
      jump(plan, "90");
      await moveAsync(-1);
      jump(plan, "8");
      const near = state();
      jump(plan, "300");

      expect([near, state(), await moveAsync(-1)]).toEqual([[false, true], [true, false], "plan 8"]);
    });

    it("reports a comparison that fails and counts the places as different", () => {
      const errors = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
      history.onPlaceShown(plan.name, place => shown.push(place), {
        isNear: () => {
          throw failure;
        }
      });
      jump(plan, "1");
      jump(plan, "2");
      go(-1);

      expect([shown, new Set(errors.mock.calls.flat())]).toEqual([["1"], new Set([failure])]);
    });

    it("reaches only the tab of a document nobody listens for, and its places again once somebody does", async () => {
      const stop = follow();
      scroll(plan, "5");
      jump(plan, "90");
      open(todo);
      stop();
      const unheard = [go(-1), state(), [...shown]];
      await settleAsync();
      follow();

      expect([unheard, state(), await moveAsync(-1)]).toEqual([[plan.key, [false, true], []], [true, true], "plan 5"]);
    });

    it("asks a closed document for its place as it opens again, and doesn't ask where the person is while it still works on that", async () => {
      const waiting: ((isShown: boolean) => void)[] = [];
      follow(() => new Promise<boolean>(resolve => waiting.push(resolve)));
      scroll(plan, "5");
      open(todo);
      scroll(todo, "40");
      open(settings);
      layout.close(todo);
      TestBed.tick();
      const reopened = [go(-1), layout.layout().documents.preview?.key, [...shown]];
      scroll(todo, "0");
      await settleAsync();
      await moveAsync(-1);
      await moveAsync(1);
      waiting.forEach(t => t(true));
      await settleAsync();
      scroll(todo, "300");
      await moveAsync(-1);
      await moveAsync(1);

      expect(reopened).toEqual([todo.key, todo.key, ["todo 40"]]);
      expect(shown).toEqual(["todo 40", "plan 5", "todo 40", "plan 5", "todo 300"]);
    });

    it.each<[string, () => unknown]>([["at once", () => false], ["later", () => Promise.resolve(false)]])("drops a place the document says %s is gone, and goes on the same way", async (_, answer) => {
      let gone = "50";
      follow(t => t === gone ? answer() : undefined);
      scroll(plan, "5");
      jump(plan, "50");
      jump(plan, "90");
      jump(plan, "200");
      const back = [await moveAsync(-1), await moveAsync(-1), state()];
      gone = "90";
      const forward = [await moveAsync(1), state(), await moveAsync(-1)];

      expect([back, forward]).toEqual([["plan 90", "plan 5", [false, true]], ["plan 200", [true, false], "plan 5"]]);
      expect(shown).toEqual(["plan 90", "plan 50", "plan 5", "plan 90", "plan 200", "plan 5"]);
    });

    it("stays in a document whose last place that way is gone, as its tab or where the person was in it", async () => {
      follow(t => t !== "5");
      scroll(plan, "5");
      open(todo);
      const other = [await moveAsync(-1), state()];
      scroll(plan, "300");
      await moveAsync(1);
      const again = [await moveAsync(-1), state()];
      scroll(plan, "5");
      jump(plan, "90");
      const same = [await moveAsync(-1), state()];

      expect([other, again, same]).toEqual([["plan 5", [false, true]], ["plan 300", [false, true]], ["plan 90", [false, false]]]);
      expect(shown).toEqual(["plan 5", "plan 300", "plan 5"]);
    });

    it.each<[string, () => unknown]>([["throws", () => {
      throw failure;
    }], ["rejects", () => Promise.reject(failure)]])("reports a listener that %s and keeps the place", async (_, answer) => {
      const errors = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
      follow(answer);
      scroll(plan, "5");
      open(todo);
      await moveAsync(-1);
      await moveAsync(1);
      await moveAsync(-1);

      expect([shown, state(), errors.mock.calls]).toEqual([["plan 5", "plan 5"], [false, true], [[failure], [failure]]]);
    });

    describe("whose answer comes late", () => {
      let answers: ((isShown: boolean) => void)[];

      beforeEach(async () => {
        answers = [];
        follow(t => t === "50" ? new Promise<boolean>(resolve => answers.push(resolve)) : true);
        scroll(plan, "5");
        jump(plan, "50");
        jump(plan, "90");
        open(todo);
        await moveAsync(-1);
        await moveAsync(-1);
      });

      it.each<[string, () => unknown, string]>([
        ["chose another tab", () => show(todo), "todo -"],
        ["just chose another tab", () => layout.activate(todo), "todo -"],
        ["jumped on in the document", () => jump(plan, "500"), "plan 500"],
        ["went on with Forward", () => moveAsync(1), "plan 90"],
        ["closed every document", () => {
          layout.close(todo);
          layout.close(plan);
        }, "- -"]
      ])("takes out a gone place without moving the person who %s", async (_, leave, place) => {
        await leave();
        answers.forEach(t => t(false));
        await settleAsync();
        const after = where();

        expect([after, await moveAsync(-1), state()]).toEqual([place, "plan 5", [false, true]]);
      });

      it("goes on from a gone place reached twice only for the last time it was reached", async () => {
        await moveAsync(1);
        await moveAsync(-1);
        answers[0]?.(false);
        await settleAsync();
        const first = [where(), [...shown].at(-1)];
        answers[1]?.(false);
        await settleAsync();

        expect([first, where(), state()]).toEqual([["plan 50", "plan 50"], "plan 5", [false, true]]);
      });
    });

    describe("whose answer is overtaken", () => {
      let answers: ((isShown: boolean) => void)[];

      beforeEach(async () => {
        answers = [];
        history.onPlaceShown(plan.name, (place, instance) => {
          shown.push(`${instance ?? "-"} ${place}`);
          return place === "50" ? new Promise<boolean>(resolve => answers.push(resolve)) : true;
        }, {});
        jump(plan, "5");
        jump(plan, "50");
        jump(plan, "90");
        await moveAsync(-1);
      });

      it.each([[[1, 0]], [[0, 1]]])("keeps a place reached twice whose second visit shows it, with the answers in the order %s", async order => {
        await moveAsync(1);
        await moveAsync(-1);
        for (const index of order) {
          answers[index]?.(index === 1);
          await settleAsync();
        }
        const stayed = state();
        await moveAsync(1);
        await moveAsync(-1);

        expect([stayed, shown]).toEqual([[true, true], ["plan 50", "plan 90", "plan 50", "plan 90", "plan 50"]]);
      });

      it("stays at a place the person jumps to while it is still being shown, with the entries beside it", async () => {
        jump(plan, "50");
        answers[0]?.(false);
        await settleAsync();
        const stayed = state();
        await moveAsync(-1);
        await moveAsync(1);

        expect([stayed, shown]).toEqual([[true, true], ["plan 50", "plan 5", "plan 50"]]);
      });

      it("keeps a place recorded again after the person went back from it", async () => {
        await moveAsync(-1);
        jump(plan, "50");
        answers[0]?.(false);
        await settleAsync();
        await moveAsync(-1);
        await moveAsync(1);

        expect(shown).toEqual(["plan 50", "plan 5", "plan 5", "plan 50"]);
      });

      it.each<[string, () => void]>([
        ["forgotten", () => history.forgetPlace(placeIn(plan, "50"))],
        ["dropped with its module's part", () => history.dropPlaces(t => t.name === plan.name)]
      ])("stays in the document, with the entries beside it, when the place was %s before the answer", async (_, take) => {
        open(todo);
        show(plan);
        jump(plan, "50");
        open(settings);
        await moveAsync(-1);
        take();
        answers.forEach(t => t(false));
        await settleAsync();

        expect([layout.layout().documents.active?.key, go(-1), go(1), go(1)]).toEqual([plan.key, todo.key, plan.key, settings.key]);
      });

      it("does nothing once the document was forgotten", async () => {
        open(todo);
        await moveAsync(-1);
        history.forget(plan);
        answers.forEach(t => t(false));
        await settleAsync();

        expect([layout.layout().documents.active?.key, state(), go(1), go(-1)]).toEqual([plan.key, [false, true], todo.key, todo.key]);
      });
    });

    it.each([["after", false], ["before", true]])("returns to where the person was when they jump on %s the answer about a place forgotten while it was being shown", async (_, isLate) => {
      const answers: ((isShown: boolean) => void)[] = [];
      follow(t => t === "50" ? new Promise<boolean>(resolve => answers.push(resolve)) : true);
      const refuseAsync = async (): Promise<void> => {
        answers.forEach(t => t(false));
        await settleAsync();
      };
      scroll(plan, "5");
      jump(plan, "50");
      jump(plan, "90");
      await moveAsync(-1);

      history.forgetPlace(placeIn(plan, "50"));
      scroll(plan, "200");
      if (!isLate)
        await refuseAsync();
      jump(plan, "300");
      if (isLate)
        await refuseAsync();

      expect([where(), await moveAsync(-1), await moveAsync(-1), state()]).toEqual(["plan 300", "plan 200", "plan 5", [false, true]]);
    });

    it("asks where the person is once they left and came back while the place is still being shown, and keeps the place when the document can't tell yet", async () => {
      const asked: string[] = [];
      let here: string | undefined;
      history.onPlaceShown(plan.name, (place, instance) => {
        shown.push(`${instance ?? "-"} ${place}`);
        return new Promise(() => undefined);
      }, {
        currentPlace: t => {
          asked.push(t);
          return t === plan.instance ? here : undefined;
        }
      });
      jump(plan, "90");
      open(todo);
      asked.length = 0;
      await moveAsync(-1);
      show(todo);
      const held = [...asked];
      show(plan);
      show(todo);
      const left = [...asked];
      await moveAsync(-1);
      await moveAsync(-1);
      await moveAsync(-1);
      const kept = [...shown];
      here = "300";
      show(todo);
      show(plan);
      show(todo);
      await moveAsync(-1);

      expect([held.includes("plan"), left.includes("plan")]).toEqual([false, true]);
      expect([new Set(kept), [...shown].at(-1)]).toEqual([new Set(["plan 90"]), "plan 300"]);
    });

    it("skips a forgotten place, keeps the tab of a forgotten current one, and forgets every place of a forgotten document", async () => {
      follow();
      scroll(plan, "5");
      jump(plan, "50");
      jump(plan, "90");
      history.forgetPlace(placeIn(plan, "50"));
      history.forgetPlace(placeIn(plan, "90"));
      const current = state();
      const back = await moveAsync(-1);
      open(todo);
      history.forget(plan);

      expect([current, back, state()]).toEqual([[true, false], "plan 5", [false, false]]);
    });

    it("keeps the tabs of the documents whose places are dropped", async () => {
      const stop = follow();
      scroll(plan, "5");
      jump(plan, "90");
      open(todo);
      jump(todo, "40");
      open(settings);
      stop();
      history.dropPlaces(t => t.name === plan.name);
      follow();
      positions.clear();

      expect([await moveAsync(-1), await moveAsync(-1), state(), shown]).toEqual(["todo -", "plan -", [false, true], []]);
    });

    it("ignores a place of a document neither open nor in the history, and adds one of a document closed since", () => {
      follow();
      jump(new DocumentTab(plan.name, "other"), "1");
      const unknown = state();
      open(todo);
      layout.close(todo);
      TestBed.tick();
      jump(todo, "40");
      const closed = [state(), go(-1)];

      expect([unknown, closed, go(1), go(1), shown]).toEqual([[false, false], [[true, false], todo.key], plan.key, todo.key, ["todo 40"]]);
    });

    it("keeps where the person is in the document beside a view's places, when it can tell", async () => {
      const heard: string[] = [];
      follow();
      listen(heard);
      record("a");
      jump(plan, "20");
      record("b");
      scroll(plan, "50");
      jump(plan, "90");

      expect([await moveAsync(-1), await moveAsync(-1), await moveAsync(-1), await moveAsync(-1), await moveAsync(-1), state()])
        .toEqual(["plan 50", "plan 50", "plan 20", "plan 20", "plan 20", [false, true]]);
      expect([heard, shown]).toEqual([["b - true", "a - true"], ["plan 50", "plan 20"]]);
    });

    it("keeps the last 50 entries, a document's places among them", async () => {
      follow();
      for (let index = 0; index < 60; index++)
        jump(plan, String(index * 20));
      let steps = 0;
      while (history.canGoBack()) {
        await moveAsync(-1);
        steps++;
      }

      expect([steps, where()]).toEqual([49, "plan 200"]);
    });
  });
});
