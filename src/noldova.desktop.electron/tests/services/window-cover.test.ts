/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { ICoverView } from "../../src/interfaces/i-cover-view.js";
import { WindowCover } from "../../src/services/window-cover.js";

class FakeCoverView implements ICoverView {
  public readonly loaded: PromiseWithResolvers<void> = Promise.withResolvers();
  public readonly painted: PromiseWithResolvers<void> = Promise.withResolvers();
  public readonly lose: () => void;
  private readonly calls: string[];

  public constructor(calls: string[], lose: () => void) {
    this.calls = calls;
    this.lose = lose;
  }

  public loadAsync(): Promise<void> {
    this.calls.push("load");
    return this.loaded.promise;
  }

  public show(): void {
    this.calls.push("show");
  }

  public paintAsync(): Promise<void> {
    return this.painted.promise;
  }

  public hide(): void {
    this.calls.push("hide");
  }

  public close(): void {
    this.calls.push("close");
  }
}

@TestClass
export class WindowCoverTests {
  @TestMethod
  @TestData("prepare,loaded,show,painted", "load|show", "true")
  @TestData("show,loaded", "load", "false")
  @TestData("prepare,prepare,loaded,show,painted,show", "load|show|show", "true,true")
  @TestData("prepare,failed,show", "load|close|load", "false")
  @TestData("prepare,loaded,show,hide,painted", "load|show|hide", "false")
  @TestData("prepare,loaded,show,hide,show,painted", "load|show|hide|show", "false,true")
  @TestData("prepare,show,hide,loaded", "load", "false")
  @TestData("prepare,loaded,hide", "load", "")
  @TestData("prepare,loaded,show,unpainted", "load|show", "false")
  @TestData("prepare,loaded,show,lost,painted", "load|show|close", "false")
  @TestData("prepare,loaded,lost,lost,show", "load|close|load", "false")
  @TestData("prepare,lost,prepare,loaded first,show", "load|close|load", "false")
  public async saysWhetherTheCoverIsOverTheWindowAsync(steps: string, expected: string, answers: string): Promise<void> {
    const calls: string[] = [];
    const views: FakeCoverView[] = [];
    const cover = new WindowCover(lose => {
      const view = new FakeCoverView(calls, lose);
      views.push(view);
      return view;
    });
    const given: Promise<boolean>[] = [];

    for (const step of steps.split(",")) {
      const view = views.at(-1);
      if (step === "prepare")
        cover.prepare();
      else if (step === "show")
        given.push(cover.showAsync());
      else if (step === "hide")
        cover.hide();
      else if (step === "loaded")
        view?.loaded.resolve();
      else if (step === "loaded first")
        views[0]?.loaded.resolve();
      else if (step === "failed")
        view?.loaded.reject(new Error("The page can't load."));
      else if (step === "painted")
        view?.painted.resolve();
      else if (step === "unpainted")
        view?.painted.reject(new Error("The page has gone."));
      else
        view?.lose();
      await setImmediate();
    }

    Assert.areEqual(expected, calls.join("|"));
    Assert.areEqual(answers, (await Promise.all(given)).join(","));
  }

  @TestMethod
  public async coversNothingInAWindowThatHasGoneAsync(): Promise<void> {
    const losses: (() => void)[] = [];
    const cover = new WindowCover(lose => {
      losses.push(lose);
      return null;
    });

    const isShown = await cover.showAsync();
    losses[0]?.();
    cover.hide();

    Assert.isFalse(isShown);
    Assert.areEqual(1, losses.length);
  }
}
