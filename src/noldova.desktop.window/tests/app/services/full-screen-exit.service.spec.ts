/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { FullScreenExitService } from "../../../src/app/services/full-screen-exit.service";
import { FullScreenFixture } from "../../fixtures/full-screen.fixture";

describe("FullScreenExitService", () => {
  let service: FullScreenExitService;
  let fullScreen: FullScreenFixture;
  let ran: string[];

  beforeEach(() => {
    service = TestBed.inject(FullScreenExitService);
    fullScreen = new FullScreenFixture();
    ran = [];
  });

  afterEach(() => {
    fullScreen.clear();
    vi.restoreAllMocks();
  });

  it("asks the document once to leave, and runs what came meanwhile after it has left, in order and each once", async () => {
    service.runOutside(() => ran.push("first"));
    service.runOutside(() => ran.push("second"));
    service.leave();
    const during = [...ran];
    fullScreen.clear();
    service.runOutside(() => ran.push("third"));
    const beforeReport = [...ran];
    await FullScreenFixture.reportAsync();
    const after = [...ran];
    await FullScreenFixture.reportAsync();
    service.runOutside(() => ran.push("fourth"));

    expect([during, beforeReport, after, ran]).toEqual([[], [], ["first", "second", "third"], ["first", "second", "third", "fourth"]]);
    expect(fullScreen.exits).toHaveBeenCalledTimes(1);
  });

  it("runs at once while the window is hidden, whose document reports no change, and leaves its full screen alone", () => {
    fullScreen.setHidden(true);

    service.runOutside(() => ran.push("hidden"));

    expect(ran).toEqual(["hidden"]);
    expect(fullScreen.exits).not.toHaveBeenCalled();
  });

  it("goes on when the window is hidden before the document has left", async () => {
    service.runOutside(() => ran.push("first"));

    await fullScreen.hideAsync();

    expect(ran).toEqual(["first"]);
  });

  it("goes on when the engine refuses to leave, as when the page has gone already", async () => {
    fullScreen.exits.mockRejectedValue(new TypeError("Not in full screen."));

    service.runOutside(() => ran.push("first"));

    await vi.waitFor(() => expect(ran).toEqual(["first"]));
  });

  it("asks again when another page has taken over the full screen", async () => {
    service.runOutside(() => ran.push("first"));
    await FullScreenFixture.reportAsync();
    const whileTaken = [...ran];
    const asked = fullScreen.exits.mock.calls.length;
    await fullScreen.endAsync();

    expect([whileTaken, asked, ran]).toEqual([[], 2, ["first"]]);
  });

  it("waits anew in a later full screen, where a late answer to an earlier request changes nothing and nothing runs again", async () => {
    let refuse: (reason: Error) => void = () => undefined;
    const late = new Promise<void>((_, reject) => {
      refuse = reject;
    });
    fullScreen.exits.mockReturnValueOnce(late);
    service.runOutside(() => ran.push("first"));
    await fullScreen.endAsync();
    fullScreen.enter();
    service.runOutside(() => ran.push("second"));
    refuse(new TypeError("Not in full screen."));
    await late.catch(() => undefined);
    await Promise.resolve();
    const afterRefusal = [...ran];
    service.runOutside(() => ran.push("third"));
    await fullScreen.endAsync();

    expect([afterRefusal, ran]).toEqual([["first"], ["first", "second", "third"]]);
  });

  it("runs nothing more once the app has gone", async () => {
    service.runOutside(() => ran.push("first"));

    TestBed.resetTestingModule();
    await fullScreen.endAsync();

    expect(ran).toEqual([]);
  });
});
