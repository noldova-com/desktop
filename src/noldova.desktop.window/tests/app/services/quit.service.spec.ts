/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { KeptText } from "@noldova/desktop.protocol";

import { QuitChoice } from "../../../src/app/enums/quit-choice";
import { QuitQuestion } from "../../../src/app/models/quit-question";
import { QuitService } from "../../../src/app/services/quit.service";
import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { QuitFixture } from "../../fixtures/quit.fixture";

describe("QuitService", () => {
  let quit: QuitFixture;

  beforeEach(() => {
    quit = QuitFixture.start();
  });

  afterEach(async () => {
    await quit.endAsync();
  });

  it("follows the question the main process asks and passes on each answer", async () => {
    const service = TestBed.inject(QuitService);
    const initial = service.question();

    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false });
    await vi.waitFor(() => expect(service.question()).not.toBeNull());
    service.answer(QuitChoice.Stop, 0);

    expect(initial).toBeNull();
    expect(service.question()).toEqual(new QuitQuestion(["Indexing the project"], true, false));
    await vi.waitFor(() => expect(quit.bridge.quitAnswers).toEqual(["Stop"]));
  });

  it("keeps what the person last typed before it passes on that they quit now", async () => {
    TestBed.inject(UnsavedTextsService).register("notes", () => new KeptText("plan", "Your plan", "Ship it."));
    let answer: (isKept: boolean) => void = () => undefined;
    quit.bridge.keepAnswers.push(new Promise(resolve => {
      answer = resolve;
    }));

    TestBed.inject(QuitService).answer(QuitChoice.QuitNow, 0);
    const before = [...quit.bridge.quitAnswers];
    answer(true);
    await vi.waitFor(() => expect(quit.bridge.quitAnswers).toEqual(["QuitNow"]));

    expect([before, quit.bridge.textCalls.length]).toEqual([[], 1]);
  });

  it("says with the answer which question the person answered, also when a newer one comes before the text is kept", async () => {
    let answer: (isKept: boolean) => void = () => undefined;
    TestBed.inject(UnsavedTextsService).register("notes", () => new KeptText("plan", "Your plan", "Ship it."));
    quit.bridge.keepAnswers.push(new Promise(resolve => {
      answer = resolve;
    }));
    const tell = (number: number): void => quit.bridge.askToQuit({
      descriptions: [], isWaiting: false, isUpdate: false, number, notice: { title: "It can't quit yet", paragraphs: ["It's very busy."], quitText: "Quit now", losesText: true }
    });

    tell(4);
    await vi.waitFor(() => expect(document.querySelector("[data-nol-quit=QuitNow]")).not.toBeNull());
    DomFixture.oneOf(document, "[data-nol-quit=QuitNow]", HTMLButtonElement).click();
    tell(5);
    answer(true);
    await vi.waitFor(() => expect([quit.bridge.quitNumbers, document.querySelector("[data-nol-quit=QuitNow]")]).toEqual([[4], expect.any(HTMLButtonElement)]));
    DomFixture.oneOf(document, "[data-nol-quit=QuitNow]", HTMLButtonElement).click();

    await vi.waitFor(() => expect(quit.bridge.quitNumbers).toEqual([4, 5]));
  });

  it("tells the main process once that it shows the question, however often the work changes", async () => {
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });
    await vi.waitFor(() => expect(QuitFixture.findDialog()).not.toBeNull());
    quit.bridge.askToQuit({ descriptions: ["Indexing the project", "Saving the notes"], isWaiting: false, isUpdate: false });
    const first = quit.bridge.quitsShown;
    quit.bridge.askToQuit(null);
    const ended = quit.bridge.quitsShown;
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });

    expect([first, ended, quit.bridge.quitsShown]).toEqual([1, 1, 2]);
  });

  it("stops following the main process once listening stops", () => {
    const service = TestBed.inject(QuitService);

    quit.stopListening();
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });

    expect(service.question()).toBeNull();
    expect(QuitFixture.findDialog()).toBeNull();
  });

  it("closes when the main process takes the question away and returns focus to where it was", async () => {
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });
    await vi.waitFor(() => expect(QuitFixture.findDialog()).not.toBeNull());

    quit.bridge.askToQuit(null);
    quit.bridge.askToQuit(null);

    await vi.waitFor(() => expect(QuitFixture.findDialog()).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(quit.opener));
    expect(quit.bridge.quitAnswers).toEqual([]);
  });

  it("asks in a new dialog with the focus on Cancel once text would be lost, and on Quit now once none is", async () => {
    const notice = { title: "It can't quit yet", paragraphs: ["It's very busy."], quitText: "Quit now", losesText: false };
    const tell = (losesText: boolean): void => quit.bridge.askToQuit({ descriptions: [], isWaiting: false, isUpdate: false, notice: { ...notice, losesText } });
    const focused = (): string | null | undefined => document.activeElement?.textContent?.trim();
    tell(false);
    await vi.waitFor(() => expect(focused()).toBe("Quit now"));

    tell(true);
    await vi.waitFor(() => expect(focused()).toBe("Cancel"));
    tell(false);
    await vi.waitFor(() => expect(focused()).toBe("Quit now"));

    expect([quit.bridge.quitsShown, document.querySelectorAll("[role=dialog]").length]).toEqual([1, 1]);
  });
});
