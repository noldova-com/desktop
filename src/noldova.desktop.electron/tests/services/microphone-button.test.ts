/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { MicrophonePlace } from "../../src/models/microphone-place.js";
import { MicrophoneButton } from "../../src/services/microphone-button.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

@TestClass
export class MicrophoneButtonTests {
  private static readonly DOWN: string = "mouseDown";
  private static readonly MOVE: string = "mouseMove";
  private static readonly UP: string = "mouseUp";

  @TestMethod
  public takesAPressThatStartsStaysAndEndsOnTheSettledButton(): void {
    Assert.areEqual(1, MicrophoneButtonTests.presses((t, wait) => {
      wait(1000);
      t(MicrophoneButtonTests.DOWN, 100, 200);
      t(MicrophoneButtonTests.MOVE, 131, 231);
      t(MicrophoneButtonTests.UP, 110, 210);
    }));
  }

  @TestMethod
  @TestData("mouseDown 99 200|mouseUp 110 210")
  @TestData("mouseDown 110 210|mouseUp 132 210")
  @TestData("mouseDown 110 210|mouseMove 110 232|mouseMove 110 210|mouseUp 110 210")
  @TestData("mouseUp 110 210")
  @TestData("mouseMove 110 210|mouseUp 110 210")
  @TestData("mouseDown 110 210|mouseDown 110 210|mouseUp 110 210")
  @TestData("mouseDown 110 210|mouseLeave 110 210|mouseUp 110 210")
  @TestData("mouseDown 110 210 right|mouseUp 110 210 right")
  @TestData("mouseDown 110 210|mouseUp 110 210 right")
  public takesNothingElseForAPress(inputs: string): void {
    Assert.areEqual(0, MicrophoneButtonTests.presses((t, wait) => {
      wait(1000);
      for (const [type = "", x, y, button] of inputs.split("|").map(u => u.split(" ")))
        t(type, Number(x), Number(y), button);
    }));
  }

  @TestMethod
  public waitsASecondAfterTheButtonCameMovedOrItsWindowDid(): void {
    Assert.areEqual(1, MicrophoneButtonTests.presses((t, wait, button) => {
      const press = (): void => {
        t(MicrophoneButtonTests.DOWN, 110, 210);
        t(MicrophoneButtonTests.UP, 110, 210);
      };
      wait(999);
      press();
      wait(1);
      button.tell(new MicrophonePlace(101, 200, 32, 32));
      press();
      wait(1000);
      button.settleAgain();
      press();
      wait(999);
      press();
      wait(1);
      button.tell(new MicrophonePlace(101, 200, 32, 32));
      press();
    }));
  }

  @TestMethod
  public losesAPressWhoseButtonMovesGoesOrIsDroppedUnderIt(): void {
    const changes: ((button: MicrophoneButton) => void)[] = [t => t.tell(new MicrophonePlace(101, 200, 32, 32)), t => t.tell(null), t => t.settleAgain(), t => t.dropPress()];

    for (const change of changes)
      Assert.areEqual(0, MicrophoneButtonTests.presses((t, wait, button) => {
        wait(1000);
        t(MicrophoneButtonTests.DOWN, 110, 210);
        change(button);
        t(MicrophoneButtonTests.UP, 110, 210);
      }));
  }

  @TestMethod
  public waitsANewSecondForAButtonThatWasGoneForAMomentAndCameBackToItsPlace(): void {
    for (const [waited, expected] of [[999, 0], [1000, 1]] as const)
      Assert.areEqual(expected, MicrophoneButtonTests.presses((t, wait, button) => {
        wait(5000);
        button.tell(null);
        wait(50);
        button.tell(new MicrophonePlace(100, 200, 32, 32));
        wait(waited);
        t(MicrophoneButtonTests.DOWN, 110, 210);
        t(MicrophoneButtonTests.UP, 110, 210);
      }));
  }

  @TestMethod
  public followsTheZoomAndTheSizeOfItsWindow(): void {
    const press = (window: FakeMainProcessWindow, x: number, y: number): number => MicrophoneButtonTests.presses((t, wait) => {
      wait(1000);
      t(MicrophoneButtonTests.DOWN, x, y);
      t(MicrophoneButtonTests.UP, x, y);
    }, window);
    const zoomed = new FakeMainProcessWindow({}, 1);
    zoomed.webContents.zoomFactor = 2;
    const far = new FakeMainProcessWindow({}, 1);
    far.webContents.zoomFactor = 3;
    const small = new FakeMainProcessWindow({}, 1);
    small.bounds = { x: 0, y: 0, width: 131, height: 800 };

    Assert.areEqual("1,0,0,0", [press(zoomed, 210, 410), press(zoomed, 110, 210), press(far, 310, 610), press(small, 110, 210)].join(","));
  }

  @TestMethod
  public waitsASecondAfterItsWindowZooms(): void {
    const window = new FakeMainProcessWindow({}, 1);

    Assert.areEqual(1, MicrophoneButtonTests.presses((t, wait, button) => {
      const press = (): void => {
        t(MicrophoneButtonTests.DOWN, 210, 410);
        t(MicrophoneButtonTests.UP, 210, 410);
      };
      wait(1000);
      window.webContents.zoomFactor = 2;
      press();
      wait(999);
      press();
      window.webContents.zoomFactor = 1;
      button.tell(new MicrophonePlace(100, 200, 32, 32));
      window.webContents.zoomFactor = 2;
      button.tell(new MicrophonePlace(100, 200, 32, 32));
      wait(999);
      press();
      wait(1);
      press();
    }, window));
  }

  @TestMethod
  public takesNoPressThatBeganWhileNothingCouldStart(): void {
    let canStart = false;

    const count = MicrophoneButtonTests.presses((t, wait) => {
      wait(1000);
      t(MicrophoneButtonTests.DOWN, 110, 210);
      canStart = true;
      t(MicrophoneButtonTests.UP, 110, 210);
      t(MicrophoneButtonTests.DOWN, 110, 210);
      t(MicrophoneButtonTests.UP, 110, 210);
    }, undefined, () => canStart);

    Assert.areEqual(1, count);
  }

  private static presses(act: (press: (type: string, x: number, y: number, button?: string) => void, wait: (milliseconds: number) => void, button: MicrophoneButton) => void,
    window: FakeMainProcessWindow = new FakeMainProcessWindow({}, 1), canStart: () => boolean = () => true): number {
    let time = 5000;
    let count = 0;
    const button = new MicrophoneButton(window, () => time, canStart, () => count++);
    button.tell(new MicrophonePlace(100, 200, 32, 32));
    act((type, x, y, pressed = "left") => button.note({ type, x, y, button: pressed }), t => time += t, button);
    return count;
  }
}
