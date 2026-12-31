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
  public readonly lose: () => void;
  private readonly calls: string[];
  private readonly paints: PromiseWithResolvers<void>[];

  public constructor(calls: string[], paints: PromiseWithResolvers<void>[], lose: () => void) {
    this.calls = calls;
    this.paints = paints;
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
    const paint = Promise.withResolvers<void>();
    this.paints.push(paint);
    return paint.promise;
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
  @TestData("prepare,loaded,show,painted", "load|show|true")
  @TestData("show,loaded", "load|false")
  @TestData("prepare,prepare,loaded,show,painted,show", "load|show|true|show|true")
  @TestData("prepare,loaded,show,show,painted", "load|show|show|true|true")
  @TestData("prepare,failed,show", "load|close|load|false")
  @TestData("prepare,loaded,show,hide", "load|show|hide|false")
  @TestData("prepare,loaded,show,hide,show,painted first,hide", "load|show|hide|false|show|hide|false")
  @TestData("prepare,loaded,show,hide,show,unpainted first,painted", "load|show|hide|false|show|true")
  @TestData("prepare,loaded,show,painted,hide,show,painted", "load|show|true|hide|show|true")
  @TestData("prepare,show,hide,loaded", "load|false")
  @TestData("prepare,loaded,hide", "load")
  @TestData("prepare,loaded,show,unpainted", "load|show|hide|false")
  @TestData("prepare,loaded,show,lost", "load|show|close|false")
  @TestData("prepare,loaded,show,lost,prepare,loaded,show,painted first,hide", "load|show|close|false|load|show|hide|false")
  @TestData("prepare,loaded,lost,lost,show", "load|close|load|false")
  @TestData("prepare,lost,prepare,loaded first,show", "load|close|load|false")
  public async answersOnceTheCoverIsOverTheWindowOrWontBeAsync(steps: string, expected: string): Promise<void> {
    const calls: string[] = [];
    const paints: PromiseWithResolvers<void>[] = [];
    const views: FakeCoverView[] = [];
    const cover = new WindowCover(lose => {
      const view = new FakeCoverView(calls, paints, lose);
      views.push(view);
      return view;
    });

    for (const step of steps.split(",")) {
      const [act, which] = step.split(" ");
      const index = which === "first" ? 0 : -1;
      if (act === "prepare")
        cover.prepare();
      else if (act === "show")
        void cover.showAsync().then(t => calls.push(`${t}`));
      else if (act === "hide")
        cover.hide();
      else if (act === "loaded")
        views.at(index)?.loaded.resolve();
      else if (act === "failed")
        views.at(index)?.loaded.reject(new Error("The page can't load."));
      else if (act === "painted")
        paints.at(index)?.resolve();
      else if (act === "unpainted")
        paints.at(index)?.reject(new Error("The page has gone."));
      else
        views.at(index)?.lose();
      await setImmediate();
    }

    Assert.areEqual(expected, calls.join("|"));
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
