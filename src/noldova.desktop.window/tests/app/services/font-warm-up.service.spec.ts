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

  afterEach(() => {
    for (const face of added.splice(0))
      document.fonts.delete(face);
    vi.restoreAllMocks();
  });

  it("warms the fonts once the window is first idle, and stopping cancels the wait", () => {
    const idle: IdleRequestCallback[] = [];
    vi.spyOn(window, "requestIdleCallback").mockImplementation(t => {
      idle.push(t);
      return 7;
    });
    const cancel = vi.spyOn(window, "cancelIdleCallback").mockImplementation(() => undefined);
    const fonts = TestBed.inject(FontWarmUpService);
    const warm = vi.spyOn(fonts, "warmAsync").mockResolvedValue(undefined);

    const stop = fonts.listen();

    expect(warm).not.toHaveBeenCalled();
    idle.at(0)?.({ didTimeout: false, timeRemaining: () => 50 });
    expect(warm).toHaveBeenCalledTimes(1);
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it("loads every face the page declares that hasn't loaded, even when one of them fails", async () => {
    const failing = new FontFace("Warm Failing Face", "url(missing-warm-face.woff2)");
    const waiting = new FontFace("Warm Waiting Face", "url(missing-warm-face.woff2)");
    added.push(failing, waiting);
    document.fonts.add(failing);
    document.fonts.add(waiting);
    const failed = vi.spyOn(failing, "load").mockRejectedValue(new Error("The face's file is missing."));
    const loaded = vi.spyOn(waiting, "load").mockResolvedValue(waiting);

    await TestBed.inject(FontWarmUpService).warmAsync();

    expect(failed).toHaveBeenCalledTimes(1);
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it("lays out one hidden line of text in the system's fallback fonts, then removes it", async () => {
    const append = vi.spyOn(document.body, "append");
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    const children = document.body.childElementCount;

    await TestBed.inject(FontWarmUpService).warmAsync();

    const appended = append.mock.calls.at(0)?.at(0);
    const line = appended instanceof HTMLSpanElement ? appended : null;
    expect(append).toHaveBeenCalledTimes(1);
    expect(measure.mock.contexts).toEqual([line]);
    expect(line?.textContent).toBe(Resources.fallbackFontText);
    expect(line?.getAttribute("aria-hidden")).toBe("true");
    expect(line?.isConnected).toBe(false);
    expect(document.body.childElementCount).toBe(children);
  });
});
