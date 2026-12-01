/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ClientClosure, ClientClosures, type Registration, WindowKeys } from "@noldova/desktop.runtime";

import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class WindowKeysTests {
  @TestMethod
  public callsNoListenerUntilTheMainProcessSendsTheKeys(): void {
    const keys = new WindowKeys(new ClientClosures(new TextOutputFixture()), new TextOutputFixture());
    const heard: string[] = [];
    keys.listen(t => {
      heard.push([...t].join(","));
    });

    keys.hear(1, "window-a");

    Assert.areEqual(0, heard.length);
  }

  @TestMethod
  public givesEachListenerTheSentKeysAndTheKeysTheConnectionsRequestsNamedBefore(): void {
    const keys = new WindowKeys(new ClientClosures(new TextOutputFixture()), new TextOutputFixture());
    const heard: string[] = [];
    keys.listen(t => {
      heard.push(`first ${[...t].join(",")}`);
    });
    keys.hear(1, "window-new");
    keys.hear(2, "window-other");

    keys.receive(1, ["main", "window-a"]);
    keys.listen(t => {
      heard.push(`later ${[...t].join(",")}`);
    });

    Assert.areEqual("first main,window-a,window-new|later main,window-a,window-new", heard.join("|"));
  }

  @TestMethod
  public skipsAListenerWhoseRegistrationAnEarlierListenerDisposedDuringTheSameKeys(): void {
    const keys = new WindowKeys(new ClientClosures(new TextOutputFixture()), new TextOutputFixture());
    const heard: string[] = [];
    let later: Registration | undefined;
    keys.listen(t => {
      heard.push(`first ${[...t].join(",")}`);
      later?.[Symbol.dispose]();
    });
    later = keys.listen(t => {
      heard.push(`later ${[...t].join(",")}`);
    });

    keys.receive(1, ["main"]);
    keys.receive(1, ["main", "window-a"]);

    Assert.areEqual("first main|first main,window-a", heard.join("|"));
  }

  @TestMethod
  public keepsTheSetCurrentWithAKeyHeardAfterItAndWithoutAForgottenWindowsKey(): void {
    const closures = new ClientClosures(new TextOutputFixture());
    const keys = new WindowKeys(closures, new TextOutputFixture());
    let live: ReadonlySet<string> = new Set();
    keys.listen(t => {
      live = t;
    });
    keys.receive(1, ["main", "window-a", "window-b"]);

    keys.hear(1, "window-new");
    closures.report(new ClientClosure(1, 4, "window-a", true));
    closures.report(new ClientClosure(1, 5, "window-b"));
    closures.report(new ClientClosure(1, 6, null, true));

    Assert.areEqual("main,window-b,window-new", [...live].join(","));
  }

  @TestMethod
  public forgetsWhatAClosedConnectionsRequestsNamed(): void {
    const closures = new ClientClosures(new TextOutputFixture());
    const keys = new WindowKeys(closures, new TextOutputFixture());
    const heard: string[] = [];
    keys.listen(t => {
      heard.push([...t].join(","));
    });
    keys.hear(1, "window-old");
    keys.hear(1, "window-gone");
    closures.report(new ClientClosure(1, 4, "window-gone", true));

    keys.receive(1, ["main"]);
    closures.report(new ClientClosure(1, null));
    keys.receive(1, ["main"]);

    Assert.areEqual("main,window-old|main", heard.join("|"));
  }

  @TestMethod
  public stopsCallingAListenerOnceItsRegistrationIsDisposedAndLogsOneThatFails(): Promise<void> {
    const diagnostics = new TextOutputFixture();
    const keys = new WindowKeys(new ClientClosures(new TextOutputFixture()), diagnostics);
    const heard: string[] = [];
    keys.listen(() => {
      throw new Error("first broke");
    });
    keys.listen(() => Promise.reject(new Error("second broke")));
    const third = keys.listen(t => {
      heard.push([...t].join(","));
    });

    keys.receive(1, ["main"]);
    third[Symbol.dispose]();
    keys.receive(1, ["main", "window-a"]);

    Assert.areEqual("main", heard.join("|"));
    return new Promise<void>(resolve => setImmediate(resolve)).then(() => Assert.areEqual(
      [
        "A part failed to hear the live window keys: Error: first broke",
        "A part failed to hear the live window keys: Error: first broke",
        "A part failed to hear the live window keys: Error: second broke",
        "A part failed to hear the live window keys: Error: second broke"
      ].join("|"),
      diagnostics.text.split("\n").filter(t => t.length > 0).sort().join("|")));
  }
}
