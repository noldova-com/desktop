/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { FontWarmUpService } from "../../../src/app/services/font-warm-up.service";
import { Resources } from "../../../src/resources";

describe("FontWarmUpService", () => {
  const added: FontFace[] = [];
  const idle: IdleRequestCallback[] = [];
  const deadline: IdleDeadline = { didTimeout: false, timeRemaining: () => 50 };
  const cancel = vi.fn<typeof cancelIdleCallback>();

  beforeEach(() => {
    vi.spyOn(window, "requestIdleCallback").mockImplementation(t => idle.push(t));
    vi.spyOn(window, "cancelIdleCallback").mockImplementation(cancel);
  });

  afterEach(() => {
    for (const face of added.splice(0))
      document.fonts.delete(face);
    idle.splice(0);
    cancel.mockClear();
    vi.restoreAllMocks();
  });

  it("loads every face that hasn't loaded at the first idle, even when one fails, and lays out the hidden line at the next idle", async () => {
    const failing = new FontFace("Warm Failing Face", "url(missing-warm-face.woff2)");
    const waiting = new FontFace("Warm Waiting Face", "url(missing-warm-face.woff2)");
    added.push(failing, waiting);
    document.fonts.add(failing);
    document.fonts.add(waiting);
    const failed = vi.spyOn(failing, "load").mockRejectedValue(new Error("The face's file is missing."));
    const loaded = vi.spyOn(waiting, "load").mockResolvedValue(waiting);
    const append = vi.spyOn(document.body, "append");
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    const children = document.body.childElementCount;
    const stop = TestBed.inject(FontWarmUpService).listen();

    expect(failed).not.toHaveBeenCalled();
    idle.at(0)?.(deadline);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(loaded).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(idle).toHaveLength(2));
    expect(append).not.toHaveBeenCalled();
    idle.at(1)?.(deadline);
    stop();

    const appended = append.mock.calls.at(0)?.at(0);
    const line = appended instanceof HTMLSpanElement ? appended : null;
    expect(append).toHaveBeenCalledTimes(1);
    expect(measure.mock.contexts).toEqual([line]);
    expect(line?.textContent).toBe(Resources.fallbackFontText);
    expect(line?.getAttribute("aria-hidden")).toBe("true");
    expect(line?.isConnected).toBe(false);
    expect(document.body.childElementCount).toBe(children);
  });

  it("cancels the first idle wait when the window closes before it", () => {
    const face = new FontFace("Warm Closed Face", "url(missing-warm-face.woff2)");
    added.push(face);
    document.fonts.add(face);
    const load = vi.spyOn(face, "load").mockResolvedValue(face);

    TestBed.inject(FontWarmUpService).listen()();

    expect(cancel).toHaveBeenCalledWith(1);
    expect(load).not.toHaveBeenCalled();
  });

  it("cancels the hidden line when the window closes between the two idle waits", async () => {
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    const stop = TestBed.inject(FontWarmUpService).listen();

    idle.at(0)?.(deadline);
    await vi.waitFor(() => expect(idle).toHaveLength(2));
    stop();

    expect(cancel).toHaveBeenCalledWith(2);
    expect(measure).not.toHaveBeenCalled();
  });

  it("cancels the hidden line when the person presses a key before the line's idle wait, after the faces load", async () => {
    const face = new FontFace("Warm Pressed Face", "url(missing-warm-face.woff2)");
    added.push(face);
    document.fonts.add(face);
    const load = vi.spyOn(face, "load").mockResolvedValue(face);
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    const stop = TestBed.inject(FontWarmUpService).listen();

    idle.at(0)?.(deadline);
    await vi.waitFor(() => expect(idle).toHaveLength(2));
    document.dispatchEvent(new KeyboardEvent(Resources.keyDownEvent, { key: "a" }));
    const pressed = [...cancel.mock.calls];
    stop();

    expect(load).toHaveBeenCalledTimes(1);
    expect(pressed).toEqual([[2]]);
    expect(measure).not.toHaveBeenCalled();
  });

  it("lays out no line and asks for no second idle wait when the person presses a key before the faces have loaded", async () => {
    const face = new FontFace("Warm Early Face", "url(missing-warm-face.woff2)");
    added.push(face);
    document.fonts.add(face);
    const loads = [...document.fonts].filter(t => t.status === Resources.unloadedFontStatus).map(t => vi.spyOn(t, "load"));
    vi.mocked(face.load).mockResolvedValue(face);
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    const stop = TestBed.inject(FontWarmUpService).listen();

    document.dispatchEvent(new KeyboardEvent(Resources.keyDownEvent, { key: "a" }));
    idle.at(0)?.(deadline);
    await Promise.allSettled(loads.flatMap(t => t.mock.results.map(u => u.value)));
    stop();

    expect(loads.map(t => t.mock.calls.length)).toEqual(loads.map(() => 1));
    expect(idle).toHaveLength(1);
    expect(measure).not.toHaveBeenCalled();
  });
});
