/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import "@noldova/context.core";

import { MicrophoneState } from "../../../src/app/enums/microphone-state";
import { MicrophoneService } from "../../../src/app/services/microphone.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("MicrophoneService", () => {
  let bridge: PreloadBridgeFixture;

  const paintAsync = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const createButton = (parent: HTMLElement = document.body): HTMLElement => {
    const button = document.createElement("button");
    button.setAttribute("style", "position: absolute; left: 10.4px; top: 20.6px; width: 32px; height: 32px; padding: 0; border: 0; box-sizing: border-box");
    parent.append(button);
    return button;
  };

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => {
    document.body.replaceChildren();
    PreloadBridgeFixture.remove();
  });

  it("shows the state the main process gives, first and then as it changes, and is silent unless it listens", async () => {
    bridge.microphone = Promise.resolve("Elsewhere");
    const service = TestBed.inject(MicrophoneService);
    const seen: unknown[] = [service.state()];
    await paintAsync();

    seen.push(service.state());
    bridge.changeMicrophone("Listening");
    bridge.hearMicrophone(0.5);
    seen.push(service.state(), service.loudness());
    bridge.changeMicrophone("Off");
    seen.push(service.state(), service.loudness());

    expect(seen).toEqual([MicrophoneState.Unavailable, MicrophoneState.Elsewhere, MicrophoneState.Listening, 0.5, MicrophoneState.Off, 0]);
  });

  it("keeps a state that came before the first answer", async () => {
    let answer = (_state: unknown): void => undefined;
    bridge.microphone = new Promise(resolve => {
      answer = resolve;
    });
    const service = TestBed.inject(MicrophoneService);

    bridge.changeMicrophone("Starting");
    answer("Off");
    await paintAsync();

    expect(service.state()).toBe(MicrophoneState.Starting);
  });

  it("reports an answer that fails and stays unavailable", async () => {
    const failure = new Error("Gone.");
    const handled: unknown[] = [];
    TestBed.overrideProvider(ErrorHandler, { useValue: { handleError: (error: unknown) => handled.push(error) } });
    bridge.microphone = Promise.reject(failure);

    const service = TestBed.inject(MicrophoneService);
    await paintAsync();

    expect([service.state(), handled]).toEqual([MicrophoneState.Unavailable, [failure]]);
  });

  it("tells the whole pixels inside its button, again as it moves with its surroundings, and nothing once it is taken away", async () => {
    const service = TestBed.inject(MicrophoneService);
    const surroundings = document.createElement("div");
    surroundings.setAttribute("style", "position: absolute; left: 0; top: 0; width: 100px; height: 100px");
    document.body.append(surroundings);
    const button = createButton(surroundings);

    const leave = service.placeButton(button);
    await paintAsync();
    const first = bridge.microphonePlaces.at(-1);
    surroundings.style.left = "50px";
    surroundings.style.width = "120px";
    await paintAsync();
    const moved = bridge.microphonePlaces.at(-1);
    surroundings.style.left = "60px";
    button.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    const entered = bridge.microphonePlaces.at(-1);
    surroundings.style.top = "5px";
    surroundings.dispatchEvent(new Event("scroll"));
    const scrolled = bridge.microphonePlaces.at(-1);
    leave();
    const count = bridge.microphonePlaces.length;
    leave();
    button.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    surroundings.dispatchEvent(new Event("scroll"));
    surroundings.style.width = "140px";
    await paintAsync();

    expect([first, moved, entered, scrolled]).toEqual([
      { x: 11, y: 21, width: 31, height: 31 }, { x: 61, y: 21, width: 31, height: 31 }, { x: 71, y: 21, width: 31, height: 31 }, { x: 71, y: 26, width: 31, height: 31 }
    ]);
    expect([bridge.microphonePlaces.at(-1), bridge.microphonePlaces.length]).toEqual([null, count]);
  });

  it("takes its place back once its button leaves the page", async () => {
    const service = TestBed.inject(MicrophoneService);
    const button = createButton();
    service.placeButton(button);
    await paintAsync();

    button.remove();
    await paintAsync();

    expect(bridge.microphonePlaces.at(-1)).toBeNull();
  });

  it("follows one button, and an earlier one's end leaves the later one", async () => {
    const service = TestBed.inject(MicrophoneService);
    const [earlier, later] = [createButton(), createButton()];
    later.style.left = "100px";
    const leaveEarlier = service.placeButton(earlier);
    service.placeButton(later);
    await paintAsync();

    earlier.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    leaveEarlier();

    expect(bridge.microphonePlaces.at(-1)).toEqual({ x: 100, y: 21, width: 32, height: 31 });
  });

  it("asks the main process to stop, and takes its button away with the window", () => {
    const service = TestBed.inject(MicrophoneService);
    service.placeButton(createButton());

    service.stop();
    TestBed.resetTestingModule();

    expect([bridge.microphoneStops, bridge.microphonePlaces]).toEqual([1, [null]]);
  });
});
