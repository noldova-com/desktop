/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { PathNotOpenedException } from "../../../src/app/exceptions/path-not-opened.exception";
import { PathOpenerTakenException } from "../../../src/app/exceptions/path-opener-taken.exception";
import { OpenPathService } from "../../../src/app/services/open-path.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("OpenPathService", () => {
  let errors: unknown[];
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    errors = [];
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }]
    });
    bridge = PreloadBridgeFixture.install();
  });

  it("gives the registered opener the window's path once, and takes it only once", async () => {
    const paths = TestBed.inject(OpenPathService);
    const opened: string[] = [];
    paths.register("files", t => opened.push(t));
    bridge.openPath = "/home/person/notes";

    await paths.takeAsync();
    bridge.openPath = "/home/person/later";
    await paths.takeAsync();

    expect(opened).toEqual(["/home/person/notes"]);
    expect(bridge.openPathTakes).toEqual([true]);
    expect(errors).toEqual([]);
  });

  it("tells the main process no part opens the path when none registered or the one that did withdrew", async () => {
    const paths = TestBed.inject(OpenPathService);
    const opened: string[] = [];
    paths.register("files", t => opened.push(t))();
    bridge.openPath = "/home/person/notes";

    await paths.takeAsync();

    expect(opened).toEqual([]);
    expect(bridge.openPathTakes).toEqual([false]);
  });

  it("reports the path as not opened when the opener withdraws while the window takes it", async () => {
    const paths = TestBed.inject(OpenPathService);
    const opened: string[] = [];
    const withdraw = paths.register("files", t => opened.push(t));
    bridge.openPath = "/home/person/notes";

    const taking = paths.takeAsync();
    withdraw();
    await taking;

    const reported = errors.filter((t): t is PathNotOpenedException => t instanceof PathNotOpenedException);
    expect(opened).toEqual([]);
    expect(bridge.openPathTakes).toEqual([true]);
    expect(errors).toHaveLength(1);
    expect(reported.map(t => [t.moduleId, t.message, t.cause instanceof Error ? t.cause.message : null])).toEqual([["files", "Its window part failed to open the path the app was launched with.",
      "Its window part withdrew its opener while the window took the path the app was launched with, so /home/person/notes didn't open."]]);
  });

  it("opens nothing when the window was opened without a path", async () => {
    const paths = TestBed.inject(OpenPathService);
    const opened: string[] = [];
    paths.register("files", t => opened.push(t));

    await paths.takeAsync();

    expect(opened).toEqual([]);
    expect(bridge.openPathTakes).toEqual([true]);
  });

  it("refuses a second opener until the first withdraws, and a stale withdrawal leaves the next one", async () => {
    const paths = TestBed.inject(OpenPathService);
    const opened: string[] = [];
    const withdrawFirst = paths.register("files", () => undefined);

    const refused = ((): PathOpenerTakenException | null => {
      try {
        paths.register("notes", () => undefined);
        return null;
      }
      catch (error) {
        if (error instanceof PathOpenerTakenException)
          return error;
        throw error;
      }
    })();
    withdrawFirst();
    paths.register("notes", t => opened.push(t));
    withdrawFirst();
    bridge.openPath = "/home/person/notes";
    await paths.takeAsync();

    expect(refused?.message).toBe("Another window part already opens the path the app was launched with.");
    expect(opened).toEqual(["/home/person/notes"]);
  });

  it("reports an opener that throws under its module", async () => {
    const paths = TestBed.inject(OpenPathService);
    const failure = new Error("The folder is gone.");
    paths.register("files", () => {
      throw failure;
    });
    bridge.openPath = "/home/person/notes";

    await paths.takeAsync();

    const reported = errors.filter((t): t is PathNotOpenedException => t instanceof PathNotOpenedException);
    expect(errors).toHaveLength(1);
    expect(reported.map(t => [t.moduleId, t.message, t.cause])).toEqual([["files", "Its window part failed to open the path the app was launched with.", failure]]);
  });
});
