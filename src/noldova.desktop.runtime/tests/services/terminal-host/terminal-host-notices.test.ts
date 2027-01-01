/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { TerminalHostPlaceState } from "../../../src/enums/terminal-host-place-state.js";
import { KeyFolderNotPrivateException } from "../../../src/exceptions/key-folder-not-private.exception.js";
import { TerminalHostNameTakenException } from "../../../src/exceptions/terminal-host-name-taken.exception.js";
import { TerminalHostUnreachedException } from "../../../src/exceptions/terminal-host-unreached.exception.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { TerminalHostPlace } from "../../../src/models/terminal-host-place.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { TerminalHostNotices } from "../../../src/services/terminal-host/terminal-host-notices.js";

class NoticesFixture {
  private static readonly DATA: DataDirectory = new DataDirectory(path.resolve("/data"));

  private readonly texts: Map<string, string> = new Map<string, string>();

  public readonly notices: TerminalHostNotices;
  public readonly logged: string[] = [];
  public posts: number = 0;
  public dismissals: number = 0;
  public own: TerminalHostPlace[] = [];
  public foreign: TerminalHostPlace[] = [];
  public failure: Error | null = null;

  public constructor(hasWindow: boolean = true) {
    this.notices = new TerminalHostNotices({
      listHeldAsync: () => Object.isNull(this.failure) ? Promise.resolve([...this.own, ...this.foreign]) : Promise.reject(this.failure),
      isOfInstallation: t => this.own.includes(t)
    }, t => void this.logged.push(t), 10_000, 60_000, path.resolve("/home/me"));
    this.notices.center = {
      post: t => {
        this.posts++;
        const id = `${t.kind.text} ${String(t.key)}`;
        this.texts.set(id, `${t.title}|${String(t.text)}`);
        return id;
      },
      dismiss: t => {
        this.dismissals++;
        this.texts.delete(t);
      }
    };
    if (hasWindow)
      this.notices.openWindow();
  }

  public get shown(): string {
    return [...this.texts.values()].join("\n");
  }

  public static place(instance: string | null): TerminalHostPlace {
    return new TerminalHostPlace(new TerminalHostOptions(NoticesFixture.DATA, 1_000, undefined, instance), TerminalHostPlaceState.Unknown, null);
  }
}

@TestClass
export class TerminalHostNoticesTests {
  private static readonly SILENT: string = "Terminals can't be opened|The part of the app that runs them doesn't answer. Restart the computer to open terminals again.";

  @TestMethod
  public saysAfterTenSecondsOfWaitingThatNoTerminalOpensAndTakesItBackOnceOneDoes(): void {
    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      const fixture = new NoticesFixture();
      fixture.notices.begin();
      mock.timers.tick(6_000);
      fixture.notices.begin();
      mock.timers.tick(1_000);
      fixture.notices.fail(new TerminalHostUnreachedException(), false);
      mock.timers.tick(2_999);
      const before = fixture.shown;
      mock.timers.tick(1);
      const after = fixture.shown;
      fixture.notices.fail(new TerminalHostUnreachedException(), true);
      const afterFailure = fixture.posts;
      fixture.notices.begin();
      fixture.notices.succeed(false);
      const afterAnEmptyLook = fixture.shown;
      fixture.notices.begin();
      fixture.notices.succeed(true);

      Assert.areEqual("", before);
      Assert.areEqual(TerminalHostNoticesTests.SILENT, after);
      Assert.areEqual(1, afterFailure);
      Assert.areEqual(TerminalHostNoticesTests.SILENT, afterAnEmptyLook);
      Assert.areEqual("", fixture.shown);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public countsNoTimeInWhichNothingWaits(): void {
    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      const fixture = new NoticesFixture();
      fixture.notices.begin();
      mock.timers.tick(1_000);
      fixture.notices.fail(new TerminalHostUnreachedException(), false);
      mock.timers.tick(60_000);
      const whileNothingWaits = fixture.posts;
      fixture.notices.begin();
      mock.timers.tick(9_999);
      fixture.notices.begin();
      fixture.notices.succeed(true);
      mock.timers.tick(9_999);
      const afterOneAnswered = fixture.posts;
      mock.timers.tick(1);

      Assert.areEqual(0, whileNothingWaits);
      Assert.areEqual(0, afterOneAnswered);
      Assert.areEqual(TerminalHostNoticesTests.SILENT, fixture.shown);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public neverWarnsOfAHostThatAnswersInTime(): void {
    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      const fixture = new NoticesFixture();
      fixture.notices.begin();
      mock.timers.tick(9_999);
      fixture.notices.succeed(true);
      mock.timers.tick(60_000);

      Assert.areEqual(0, fixture.posts);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public saysWhatStandsInTheWayAtOnceWhenAStartFailsAndOnlyThen(): void {
    const errors: readonly (readonly [Error, string])[] = [
      [new KeyFolderNotPrivateException(path.resolve("/home/me/.noldova"), "r", false),
        `Move this folder back to its usual place, or to a disk that keeps files private: ~${path.sep}.noldova`],
      [new KeyFolderNotPrivateException(path.resolve("/home/me2/data"), "r", true),
        `This folder belongs to another account. Make your account its owner: ${path.resolve("/home/me2/data")}`],
      [new TerminalHostNameTakenException(path.resolve("/home/me/terminal-host.json"), false),
        `Move this file away, since terminals need its place: ~${path.sep}terminal-host.json`],
      [new TerminalHostNameTakenException(path.resolve("/home/me/terminal-host.sock"), true),
        `Move this folder away, since terminals need its place: ~${path.sep}terminal-host.sock`]
    ];
    for (const [error, text] of errors) {
      const fixture = new NoticesFixture();
      fixture.notices.begin();
      fixture.notices.fail(error, false);
      const afterALook = fixture.posts;
      fixture.notices.begin();
      fixture.notices.fail(error, true);

      Assert.areEqual(0, afterALook);
      Assert.areEqual(`Terminals can't be opened|${text}`, fixture.shown);
    }
  }

  @TestMethod
  public waitsForAWindowWithWhyNoTerminalOpensAndTellsOnlyWhatStillHolds(): void {
    const taken = new TerminalHostNameTakenException(path.resolve("/home/me/terminal-host.json"), false);
    const text = `Terminals can't be opened|Move this file away, since terminals need its place: ~${path.sep}terminal-host.json`;
    const fail = (fixture: NoticesFixture, error: Error): void => {
      fixture.notices.begin();
      fixture.notices.fail(error, true);
    };
    const solved = new NoticesFixture(false);
    fail(solved, taken);
    solved.notices.begin();
    solved.notices.succeed(true);
    solved.notices.openWindow();
    const fixture = new NoticesFixture(false);
    fail(fixture, new TerminalHostUnreachedException());
    fail(fixture, taken);
    const before = fixture.posts;
    fixture.notices.openWindow();
    fixture.notices.openWindow();
    const opened = fixture.shown;
    const posts = fixture.posts;
    fail(fixture, new TerminalHostUnreachedException());
    const changed = fixture.shown;
    const dismissals = fixture.dismissals;
    fixture.notices.begin();
    fixture.notices.succeed(true);

    Assert.areEqual(0, solved.posts);
    Assert.areEqual(0, before);
    Assert.areEqual(1, posts);
    Assert.areEqual(text, opened);
    Assert.areEqual(TerminalHostNoticesTests.SILENT, changed);
    Assert.areEqual(0, dismissals);
    Assert.areEqual("", fixture.shown);
  }

  @TestMethod
  public async tellsOfOtherVersionsAndOtherCopiesOnceEachAndTakesEachBackOnceItsTerminalsHaveEnded(): Promise<void> {
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      const fixture = new NoticesFixture();
      const used = NoticesFixture.place("aaaaaaaaaaaaaaaa");
      const older = NoticesFixture.place(null);
      const other = NoticesFixture.place("bbbbbbbbbbbbbbbb");
      const olderText = "Terminals of an earlier version may still be running|They can't be shown here and end when you restart the computer. New terminals open as usual.";
      const otherText = "Terminals are still running in another copy of this app|To use them, open the app from its old folder. New terminals open here.";
      const checkAsync = async (): Promise<string> => {
        mock.timers.tick(60_000);
        await new Promise<void>(resolve => setImmediate(resolve));
        return fixture.shown;
      };
      fixture.own = [used];
      await fixture.notices.tellHeldAsync(used);
      const alone = fixture.shown;
      fixture.own = [used, older];
      fixture.foreign = [other];
      await fixture.notices.tellHeldAsync(used);
      await fixture.notices.tellHeldAsync(used);
      const both = fixture.shown;
      const stillBoth = await checkAsync();
      fixture.failure = new Error("no look");
      const whenItCannotLook = await checkAsync();
      fixture.failure = null;
      fixture.own = [used];
      const withoutOlder = await checkAsync();
      fixture.foreign = [];
      const none = await checkAsync();
      fixture.failure = new Error("no look at a start");
      await fixture.notices.tellHeldAsync(used);

      Assert.areEqual("", alone);
      Assert.areEqual(`${olderText}\n${otherText}`, both);
      Assert.areEqual(both, stillBoth);
      Assert.areEqual(both, whenItCannotLook);
      Assert.areEqual(otherText, withoutOlder);
      Assert.areEqual("", none);
      Assert.areEqual(2, fixture.posts);
      Assert.areEqual("no look,no look at a start", fixture.logged.map(t => t.trim().split("Error: ")[1]).join(","));
    }
    finally {
      mock.timers.reset();
    }
  }
}
