/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { EnvironmentInjector, type WritableSignal, createEnvironmentInjector, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { SearchAnswer } from "../../../src/app/models/search-answer";
import { SearchResult } from "../../../src/app/models/search-result";
import { SearchSourceContribution } from "../../../src/app/models/search-source-contribution";
import { PreloadBridgeService } from "../../../src/app/services/preload-bridge.service";
import { SearchService } from "../../../src/app/services/search.service";
import { ShellSearchSourcesService } from "../../../src/app/services/shell-search-sources.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";

describe("SearchService", () => {
  const source = (name: string, placeholderName: string, search: () => Promise<SearchAnswer> = () => Promise.resolve(new SearchAnswer([]))): SearchSourceContribution =>
    new SearchSourceContribution(name, placeholderName, placeholderName, placeholderName, null, "search", () => Promise.resolve([]), search);
  const commandQueries: string[] = [];
  const commands = new SearchSourceContribution("desktop.commands", "commands", "commands", "commands", null, "search", () => Promise.resolve([]), query => {
    commandQueries.push(query);
    return Promise.resolve(new SearchAnswer([]));
  });
  const settings = source("desktop.settings", "settings");
  let modules: WritableSignal<readonly SearchSourceContribution[]>;
  let changed: WritableSignal<readonly unknown[]>;
  let settingsChanged: WritableSignal<readonly unknown[]>;
  let logged: [string | null, string][];

  beforeEach(() => {
    modules = signal([]);
    changed = signal([]);
    settingsChanged = signal([]);
    logged = [];
    commandQueries.length = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: WindowPartHostService, useValue: { searchSources: modules } },
        { provide: PreloadBridgeService, useValue: { logError: (moduleId: string | null, text: string) => logged.push([moduleId, text]) } },
        { provide: ShellSearchSourcesService, useValue: { commandsSource: commands, settingsSource: settings, commandsChanged: changed, settingsChanged } }
      ]
    });
  });

  it("lists the modules' sources before Noldova Desktop's Commands and Settings, and names them all in the placeholder", () => {
    const search = TestBed.inject(SearchService);
    expect(search.placeholder()).toBe("Search commands and settings");

    const chats = source("chat.chats", "chats");
    const messages = source("chat.messages", "messages");
    modules.set([chats, messages]);

    expect([search.sources(), search.placeholder()]).toEqual([[chats, messages, commands, settings], "Search chats, messages, commands and settings"]);
  });

  it("starts a session over the current sources that logs a failed source to the window's log, under its module or under none for Noldova Desktop's own", async () => {
    modules.set([source("chat.chats", "chats", () => Promise.reject(new Error("The index is locked."))), source("chat.messages", "messages", () => Promise.reject("gone"))]);
    const failing = new SearchSourceContribution("desktop.settings", "settings", "settings", "settings", null, "search", () => Promise.resolve([]), () => Promise.reject(new Error("The settings did not load.")));
    TestBed.overrideProvider(ShellSearchSourcesService, { useValue: { commandsSource: commands, settingsSource: failing, commandsChanged: changed, settingsChanged } });
    const session = TestBed.runInInjectionContext(() => TestBed.inject(SearchService).createSession());

    session.search("term");
    await vi.waitFor(() => expect(logged).toHaveLength(3));
    session.close();

    expect(logged).toEqual([
      ["chat", "The search source chat.chats failed: The index is locked."],
      ["chat", "The search source chat.messages failed: gone"],
      [null, "The search source desktop.settings failed: The settings did not load."]
    ]);
  });

  it("drops a source withdrawn while the session is open: aborts its call, shows none of its results and asks it no more", async () => {
    const asked: string[] = [];
    const signals: AbortSignal[] = [];
    let answerLate: (answer: SearchAnswer) => void = () => undefined;
    const late = new Promise<SearchAnswer>(resolve => answerLate = resolve);
    const chats = new SearchSourceContribution("chat.chats", "chats", "chats", "chats", null, "search", () => Promise.resolve([]), (query, signal) => {
      asked.push(query);
      signals.push(signal);
      return late;
    });
    const notes = source("notes.notes", "notes", () => Promise.resolve(new SearchAnswer([])));
    modules.set([chats, notes]);
    const session = TestBed.runInInjectionContext(() => TestBed.inject(SearchService).createSession());

    session.search("plan");
    const waiting = session.isSearching();
    modules.set([notes]);
    TestBed.tick();
    const aborted = signals.map(t => t.aborted);
    answerLate(new SearchAnswer([new SearchResult("c1", "plan", String.empty, () => Promise.resolve())]));
    await Promise.resolve();
    session.search("plans");
    await vi.waitFor(() => expect(session.isSearching()).toBe(false));
    const filters = session.filters().map(t => t.source);
    session.close();

    expect([waiting, aborted, asked, filters, session.groups().flatMap(t => t.rows.map(u => u.result.id))])
      .toEqual([true, [true], ["plan"], [null, "notes.notes", "desktop.commands", "desktop.settings"], []]);
  });

  it("asks the commands again for the open query each time they change, not when it starts, and no more once its owner is gone", () => {
    const owner = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const session = runInInjectionContext(owner, () => TestBed.inject(SearchService).createSession());
    session.search(">tick");
    TestBed.tick();
    const started = [...commandQueries];

    changed.set([1]);
    TestBed.tick();
    const refreshed = [...commandQueries];
    owner.destroy();
    changed.set([2]);
    TestBed.tick();
    session.close();

    expect([started, refreshed, commandQueries]).toEqual([["tick"], ["tick", "tick"], ["tick", "tick"]]);
  });
});
