/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, readFile, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPane } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { SavedPageLocation } from "../../src/models/saved-page-location.js";
import { ScrollPosition } from "../../src/models/scroll-position.js";
import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { WebViewSessionKey } from "../../src/models/web-view-session-key.js";
import { WebViewSessionRemoval } from "../../src/models/web-view-session-removal.js";
import { FilePresence } from "../../src/services/file-presence.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";
import { WebViewSessionStore } from "../../src/services/web-view-session-store.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FailingFileCallFixture } from "../fixtures/failing-file-call.fixture.js";
import { FakeSecretStorageHost } from "../fixtures/fake-secret-storage-host.fixture.js";

class StoreHarness {
  public readonly storage: FakeSecretStorageHost = new FakeSecretStorageHost();
  public readonly logs: string[] = [];
  public readonly root: string;

  public constructor(root: string) {
    this.root = root;
  }

  public create(platform: string = "linux", answerLimit?: number): WebViewSessionStore {
    return new WebViewSessionStore(() => this.root, new ProtectedStorage(this.storage, platform, answerLimit), t => this.logs.push(t));
  }

  public profile(name: string): string {
    return join(this.root, name);
  }

  public async filesAsync(profile: string = "main"): Promise<readonly string[]> {
    return await readdir(join(this.root, profile, "noldova-web-view-sessions")).catch(() => []);
  }
}

@TestClass
export class WebViewSessionStoreTests {
  @TestMethod
  public async onlyRestoresTheFileInsideItsOwnProtectedSessionAndDropsItWithHistory(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const key = WebViewSessionStoreTests.key();
      const folder = harness.profile("main");
      const path = join(harness.root, "report.html");
      await writeFile(path, "report");
      const location = new SavedPageLocation(pathToFileURL(path).href);
      Assert.isTrue(location.accept(await realpath(harness.root), await stat(path, { bigint: true }), true));
      const binding = JSON.stringify([key.window, key.pane.name.text, key.pane.instance, key.name, "main", folder]);
      const savedPage = location.save(binding);
      if (Object.isNull(savedPage))
        throw new Error("Expected a saved file.");
      const page = { url: location.display, title: "Report", pageState: "old address", savedPage };
      const session = new WebViewSavedSession(new WebViewHistory([page], 0), null);
      await harness.create().writeAsync(folder, key, session);
      const restored = await harness.create().readAsync(folder, key);
      Assert.areEqual(path, restored?.locationFor(binding)?.file);
      Assert.isUndefined(restored?.history.entries[0]?.pageState);
      Assert.areEqual(path, restored?.withoutStates().locationFor(binding)?.file);
      Assert.isNull(restored?.withoutFiles().locationFor(binding));
      Assert.isNull(restored?.locationFor(null));
      for (let index = 0; index < 6; index++) {
        const changed = [key.window, key.pane.name.text, key.pane.instance, key.name, "main", folder];
        changed[index] = "another";
        Assert.isNull(restored?.locationFor(JSON.stringify(changed)));
      }
      Assert.isTrue(await harness.create().removeAsync(folder, "browser", WebViewSessionRemoval.ofAll([location.display])));
      Assert.isNull(await harness.create().readAsync(folder, key));
      Assert.areEqual(0, (await harness.filesAsync()).length);
      Assert.isFalse(harness.logs.some(t => t.includes(path)));
    });
  }

  @TestMethod
  public async readsBackASessionAfterARestartFromAnEncryptedFileWhoseNameTellsNothing(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const key = WebViewSessionStoreTests.key();
      await harness.create().writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/secret"));
      const [file, ...others] = await harness.filesAsync();
      Assert.isDefined(file);

      const read = await harness.create().readAsync(harness.profile("main"), key);
      const other = await harness.create().readAsync(harness.profile("main"), WebViewSessionStoreTests.key("tab-2"));
      const bytes = await readFile(join(harness.profile("main"), "noldova-web-view-sessions", file), "utf8");

      Assert.areEqual("https://example.com/secret", read?.history.currentUrl);
      Assert.isNull(other);
      Assert.areEqual(0, others.length);
      Assert.isTrue(/^[0-9a-f]{32}-[0-9a-f]{32}-[0-9a-f]{32}-[0-9a-f]{32}\.session$/u.test(file), file);
      Assert.isTrue(bytes.startsWith(FakeSecretStorageHost.SEAL), bytes);
      Assert.areEqual(String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async dropsAndLogsARecordItCantRead(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const key = WebViewSessionStoreTests.key();
      const store = harness.create();
      await store.writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/"));
      await writeFile(join(harness.profile("main"), "noldova-web-view-sessions", key.fileName), "broken");

      const read = await store.readAsync(harness.profile("main"), key);
      await WebViewSessionStoreTests.settleAsync(store);

      Assert.isNull(read);
      Assert.areEqual(0, (await harness.filesAsync()).length);
      Assert.areEqual(1, harness.logs.length);
      Assert.isTrue(harness.logs[0]?.startsWith("A web view session of browser could not be read, so it was dropped:") === true, harness.logs[0]);
    });
  }

  @TestMethod
  public async readsNothingFromARecordWithoutACurrentPage(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(), new WebViewSavedSession(new WebViewHistory([], 0), null));

      const read = await store.readAsync(harness.profile("main"), WebViewSessionStoreTests.key());

      Assert.isNull(read);
      Assert.areEqual(1, (await harness.filesAsync()).length);
      Assert.areEqual(String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  @TestData("linux", true, true)
  @TestData("win32", false, false)
  public async keepsNothingAndLogsItOnceWhereTheSystemProtectsNoSecrets(platform: string, isAvailable: boolean, hasFixedKey: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.isAvailable = isAvailable;
      harness.storage.hasFixedKey = hasFixedKey;
      const store = harness.create(platform);
      await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://example.com/"));

      const read = await store.readAsync(harness.profile("main"), WebViewSessionStoreTests.key());

      Assert.isNull(read);
      Assert.areEqual(0, (await harness.filesAsync()).length);
      Assert.areEqual("This system protects no secrets, so no web view's session is kept for the next start.", harness.logs.join("|"));
    });
  }

  @TestMethod
  public async leavesAKeptSessionWhereItIsWhileTheKeyringDoesntAnswerAndReadsItOnceItDoes(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const key = WebViewSessionStoreTests.key();
      await harness.create().writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/"));
      harness.storage.hasFixedKey = true;
      const store = harness.create();

      const without = await store.readAsync(harness.profile("main"), key);
      await store.writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/later"));
      harness.storage.hasFixedKey = false;
      const read = await harness.create().readAsync(harness.profile("main"), key);

      Assert.isNull(without);
      Assert.areEqual("https://example.com/", read?.history.currentUrl);
      Assert.areEqual("This system protects no secrets, so no web view's session is kept for the next start.", harness.logs.join("|"));
    });
  }

  @TestMethod
  public async writesNothingOverASessionItCouldntReadInTimeUntilThatOneIsReadOrDropped(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const [key, other] = [WebViewSessionStoreTests.key(), WebViewSessionStoreTests.key("tab-2")];
      const profile = harness.profile("main");
      const earlier = harness.create();
      await earlier.writeAsync(profile, key, WebViewSessionStoreTests.session("https://example.com/first"));
      await earlier.writeAsync(profile, other, WebViewSessionStoreTests.session("https://example.com/other"));
      const keyring = Promise.withResolvers<boolean>();
      harness.storage.answer = keyring.promise;
      const store = harness.create("linux", 1);
      const late = [await store.readAsync(profile, key), await store.readAsync(profile, other)];
      const probes = harness.storage.probes;
      harness.storage.answer = null;
      keyring.resolve(true);
      await Condition.waitAsync(() => harness.storage.probes > probes);

      await store.writeAsync(profile, key, WebViewSessionStoreTests.session("https://example.com/later"));
      const kept = await store.readAsync(profile, key);
      await store.writeAsync(profile, key, WebViewSessionStoreTests.session("https://example.com/later"));
      const saved = await store.readAsync(profile, key);
      store.drop(profile, other);
      await store.writeAsync(profile, other, WebViewSessionStoreTests.session("https://example.com/new"));
      await store.writeAsync(profile, other, WebViewSessionStoreTests.session("https://example.com/newer"));
      const renewed = await store.readAsync(profile, other);

      Assert.areEqual(JSON.stringify([null, null]), JSON.stringify(late));
      Assert.areEqual("https://example.com/first https://example.com/later https://example.com/newer",
        [kept, saved, renewed].map(t => t?.history.currentUrl).join(" "));
    });
  }

  @TestMethod
  public async letsTheAppQuitWhenTheKeyringNeverAnswers(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.answer = Promise.withResolvers<boolean>().promise;
      const store = harness.create("linux", 1);
      const written = store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://example.com/"));

      await WebViewSessionStoreTests.settleAsync(store);
      await written;

      Assert.areEqual(0, (await harness.filesAsync()).length);
      Assert.areEqual("This system protects no secrets, so no web view's session is kept for the next start.", harness.logs.join("|"));
    });
  }

  @TestMethod
  public async keepsOnlyTheCurrentPagesAddressTitleAndScrollOfASessionOverTheLimit(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const entries = ["a", "b"].map(t => ({ url: `https://example.com/${t}`, title: t, pageState: "x".repeat(600_000) }));

      await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(), new WebViewSavedSession(new WebViewHistory(entries, 1), new ScrollPosition(0, 90)));
      const read = await store.readAsync(harness.profile("main"), WebViewSessionStoreTests.key());

      Assert.areEqual(JSON.stringify({ history: { entries: [{ url: "https://example.com/b", title: "b" }], index: 0 }, scroll: { x: 0, y: 90, anchor: null } }), JSON.stringify(read));
      Assert.areEqual("A web view session of browser is over 1048576 bytes, so only its current page's address, title and scroll position were kept.",
        harness.logs.join("|"));
    });
  }

  @TestMethod
  public async keepsTheSessionOfEveryOpenTabSoTheOneUsedLongestAgoStillGoesBackAfterARestart(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const [oldest, ...others] = Array.from({ length: 250 }, (_, index) => WebViewSessionStoreTests.tab(`tab-${index}`));
      Assert.isDefined(oldest);
      const panes = [oldest, ...others].map(t => t.pane);
      const history = new WebViewHistory(["first", "second"].map(t => ({ url: `https://example.com/${t}`, title: t })), 1);
      const first = harness.create();
      first.keepWindows(["main"]);
      first.keepPanes("main", panes);
      await first.writeAsync(harness.profile("main"), oldest, new WebViewSavedSession(history, null));
      await utimes(join(harness.profile("main"), "noldova-web-view-sessions", oldest.fileName), 1, 1);
      for (const key of others)
        await first.writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/"));

      const second = harness.create();
      second.keepWindows(["main"]);
      for (const key of others.slice(0, 2)) {
        await second.writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/later"));
        second.keepPanes("main", panes);
      }
      const read = await second.readAsync(harness.profile("main"), oldest);

      Assert.areEqual(250, (await harness.filesAsync()).length);
      Assert.areEqual(JSON.stringify(history), JSON.stringify(read?.history));
      Assert.areEqual(String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async keepsOnlyTheLastTwoHundredSessionsOfAModuleThatBelongToNoOpenTab(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const [open, notes] = [WebViewSessionStoreTests.key("open"), WebViewSessionStoreTests.key("tab-1", "gone", "notes.page")];
      const oldest = [WebViewSessionStoreTests.key("oldest", "gone"), WebViewSessionStoreTests.key("oldest", "dropped"), WebViewSessionStoreTests.tab("closed")];
      store.keepWindows(["main", "gone", "dropped"]);
      store.keepPanes("main", [open.pane]);
      store.keepPanes("gone", [notes.pane, WebViewSessionStoreTests.key("oldest", "gone").pane]);
      store.keepPanes("dropped", [WebViewSessionStoreTests.key("oldest", "dropped").pane]);
      store.keepWindows(["main", "dropped"]);
      store.dropWindow("dropped");
      for (const key of [open, notes, ...oldest]) {
        await store.writeAsync(harness.profile("old"), key, WebViewSessionStoreTests.session("https://example.com/"));
        await utimes(join(harness.profile("old"), "noldova-web-view-sessions", key.fileName), 1, 1);
      }

      for (let index = 0; index < 200; index++)
        await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(`tab-${index}`, "gone"), WebViewSessionStoreTests.session("https://example.com/"));

      Assert.areEqual([open.fileName, notes.fileName].toSorted().join(","), (await harness.filesAsync("old")).toSorted().join(","));
      Assert.areEqual(200, (await harness.filesAsync()).length);
    });
  }

  @TestMethod
  public async keepsACopyThatIsStillArrivingWhenAModuleHasTooManySessions(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const [own, copy] = [WebViewSessionStoreTests.key(), WebViewSessionStoreTests.key("tab-1", "window-2")];
      store.keepWindows(["main", "window-2"]);
      store.keepPanes("main", [own.pane]);
      store.keepPanes("window-2", []);
      await store.writeAsync(harness.profile("main"), own, WebViewSessionStoreTests.session("https://example.com/own"));
      Assert.isTrue(await store.copyPanesAsync("main", "window-2", [own.pane]));
      await utimes(join(harness.profile("main"), "noldova-web-view-sessions", copy.fileName), 1, 1);

      for (let index = 0; index <= 200; index++)
        await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(`tab-${index}`, "gone"), WebViewSessionStoreTests.session("https://example.com/"));

      const files = await harness.filesAsync();
      Assert.areEqual("202,true,true", [files.length, files.includes(own.fileName), files.includes(copy.fileName)].join(","));
    });
  }

  @TestMethod
  public async dropsTheSessionsOfAClosedViewAProfileAForgottenWindowAndAPaneThatIsntOpen(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const keys = {
        closed: WebViewSessionStoreTests.key("closed"),
        kept: WebViewSessionStoreTests.key("kept"),
        gone: new WebViewSessionKey("main", WebViewPane.fromJson({ name: "browser.page", instance: "gone" }), "kept"),
        other: WebViewSessionStoreTests.key("kept", "other"),
        third: WebViewSessionStoreTests.key("kept", "third")
      };
      for (const key of Object.values(keys))
        await store.writeAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/"));
      await store.writeAsync(harness.profile("cleared"), keys.kept, WebViewSessionStoreTests.session("https://example.com/"));

      store.drop(harness.profile("main"), keys.closed);
      store.keepPanes("main", [keys.kept.pane]);
      store.dropWindow("other");
      store.keepWindows(["main", "other"]);
      const isDropped = await store.dropProfileAsync(harness.profile("cleared"), "browser");

      Assert.areEqual(keys.kept.fileName, (await harness.filesAsync()).join(","));
      Assert.areEqual(0, (await harness.filesAsync("cleared")).length);
      Assert.isTrue(isDropped);
      Assert.areEqual(String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async logsAWriteThatFailsAndGoesOnWithTheNextAndRunsWhatWaitsForItAfterwardsOrAtOnceWhenNothingIsPending(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const order: string[] = [];
      store.settle(() => order.push("idle"));
      order.push("after idle");
      const failed = store.writeAsync(harness.profile("\0"), WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://example.com/"));
      store.settle(() => order.push("settled"));
      order.push("after write");
      await failed;
      await WebViewSessionStoreTests.settleAsync(store);
      await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://example.com/"));

      Assert.areEqual("idle,after idle,after write,settled", order.join(","));
      Assert.areEqual(1, harness.logs.length);
      Assert.isTrue(harness.logs[0]?.startsWith("A web view session of browser could not be written or dropped: ") === true, harness.logs[0]);
      Assert.areEqual(1, (await harness.filesAsync()).length);
    });
  }

  @TestMethod
  public async saysThatAProfilesSessionsWereNotDroppedLogsWhyAndGoesOnWithTheNext(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      await store.writeAsync(harness.profile("main"), WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://example.com/"));

      const answers = [await store.dropProfileAsync(harness.profile("\0"), "browser"), await store.dropProfileAsync(harness.profile("main"), "browser")];

      Assert.areEqual("false,true", answers.join(","));
      Assert.areEqual(1, harness.logs.length);
      Assert.isTrue(harness.logs[0]?.startsWith("A web view session of browser could not be written or dropped: ") === true);
      Assert.areEqual(0, (await harness.filesAsync()).length);
    });
  }

  @TestMethod
  public async takesASiteOutOfEverySessionOfAProfileAndDropsTheOnesThatShowItOrCantBeRead(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const removal = WebViewSessionRemoval.fromJson({ hosts: ["gone.example"] });
      const two = (first: string, second: string): WebViewSavedSession => new WebViewSavedSession(new WebViewHistory([{ url: first, title: "First" }, { url: second, title: "Second" }], 1), null);
      const keys = { back: WebViewSessionStoreTests.key("back"), shown: WebViewSessionStoreTests.key("shown"), other: WebViewSessionStoreTests.key("other"), broken: WebViewSessionStoreTests.key("broken") };
      await store.writeAsync(main, keys.back, two("https://gone.example/", "https://kept.example/"));
      await store.writeAsync(main, keys.shown, two("https://kept.example/", "https://gone.example/"));
      await store.writeAsync(main, keys.other, two("https://kept.example/", "https://kept.example/b"));
      const folder = join(main, "noldova-web-view-sessions");
      await writeFile(join(folder, keys.broken.fileName), "unsealed");
      await writeFile(join(folder, `${keys.back.fileName}.tmp`), "sealed:half");
      await writeFile(join(folder, "shapeless.session"), "sealed:{}");
      await store.writeAsync(harness.profile("second"), keys.shown, WebViewSessionStoreTests.session("https://gone.example/"));
      harness.storage.encrypted.splice(0);

      const isRemoved = await store.removeAsync(main, "browser", removal);
      const isRemovedFromNone = await store.removeAsync(harness.profile("third"), "browser", removal);

      Assert.areEqual("true,true", `${isRemoved},${isRemovedFromNone}`);
      Assert.areEqual([keys.back.fileName, keys.other.fileName].sort().join(","), [...await harness.filesAsync()].sort().join(","));
      Assert.areEqual("https://kept.example/ 0", await WebViewSessionStoreTests.describeAsync(store, main, keys.back));
      Assert.areEqual("https://kept.example/ https://kept.example/b 1", await WebViewSessionStoreTests.describeAsync(store, main, keys.other));
      Assert.areEqual(1, harness.storage.encrypted.length);
      Assert.areEqual(1, (await harness.filesAsync("second")).length);
      Assert.areEqual(String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async keepsTheSessionsItCantLookIntoYetWhenASiteIsTakenOutAndSaysSo(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.key();
      const removal = WebViewSessionRemoval.fromJson({ hosts: ["gone.example"] });
      await harness.create().writeAsync(main, key, WebViewSessionStoreTests.session("https://gone.example/"));
      await writeFile(join(main, "noldova-web-view-sessions", `${key.fileName}.tmp`), "sealed:half");
      harness.storage.isAvailable = false;

      const isRemoved = await harness.create().removeAsync(main, "browser", removal);
      const left = (await harness.filesAsync()).join(",");
      harness.storage.isAvailable = true;
      const isRemovedLater = await harness.create().removeAsync(main, "browser", removal);

      Assert.areEqual("false,true", `${isRemoved},${isRemovedLater}`);
      Assert.areEqual(key.fileName, left);
      Assert.areEqual(0, (await harness.filesAsync()).length);
      Assert.isTrue(harness.logs.at(-1)?.endsWith("The system's secret storage opens none of the kept sessions now.") === true, harness.logs.join("|"));
    });
  }

  @TestMethod
  @TestData("EIO")
  @TestData("ENOTDIR")
  public async saysThatASiteCouldNotBeTakenOutWhenTheSessionsCantBeListed(code: string): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const main = harness.profile("main");
      const store = harness.create();
      await store.writeAsync(main, WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://example.com/"));
      const removal = WebViewSessionRemoval.fromJson({ hosts: ["example.com"] });
      const answers: boolean[] = [];
      {
        using _failing = new FailingFileCallFixture("readdir", join(main, "noldova-web-view-sessions"), code);
        answers.push(await store.removeAsync(main, "browser", removal));
      }
      answers.push(await store.removeAsync(main, "browser", removal));

      Assert.areEqual("false,true", answers.join(","));
      Assert.areEqual(0, (await harness.filesAsync()).length);
    });
  }

  @TestMethod
  public async saysThatASiteCouldNotBeTakenOutOfOneSessionAndStillTakesItOutOfTheOthers(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      await store.writeAsync(main, WebViewSessionStoreTests.key(), WebViewSessionStoreTests.session("https://gone.example/"));
      await FolderCreation.createAsync(join(main, "noldova-web-view-sessions", "0-folder.session", "inner"));

      const isRemoved = await store.removeAsync(main, "browser", WebViewSessionRemoval.fromJson({ hosts: ["gone.example"] }));

      Assert.isFalse(isRemoved);
      Assert.areEqual("0-folder.session", (await harness.filesAsync()).join(","));
      Assert.areEqual(1, harness.logs.length);
    });
  }

  private static async describeAsync(store: WebViewSessionStore, profile: string, key: WebViewSessionKey): Promise<string> {
    const session = await store.readAsync(profile, key);
    return Object.isNull(session) ? "none" : `${session.history.entries.map(t => t.url).join(" ")} ${session.history.index}`;
  }

  @TestMethod
  public async keepsASleepingViewsSessionInItsFileOrOnceInMemoryWhereNothingMayBeWritten(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const key = WebViewSessionStoreTests.key();
      const store = harness.create();

      await store.writeAsleepAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/kept"));
      const files = (await harness.filesAsync()).length;
      const kept = [await store.readAsync(harness.profile("main"), key), await store.readAsync(harness.profile("main"), key)];
      harness.storage.hasFixedKey = true;
      const other = WebViewSessionStoreTests.key("tab-2");
      await store.writeAsleepAsync(harness.profile("main"), other, WebViewSessionStoreTests.session("https://example.com/held"));
      const held = [await store.readAsync(harness.profile("main"), other), await store.readAsync(harness.profile("main"), other)];

      Assert.areEqual("1,1", [files, (await harness.filesAsync()).length].join(","));
      Assert.areEqual("https://example.com/kept,https://example.com/kept", kept.map(t => String(t?.history.currentUrl)).join(","));
      Assert.areEqual("https://example.com/held,undefined", held.map(t => String(t?.history.currentUrl)).join(","));
    });
  }

  @TestMethod
  @TestData("site", "undefined,https://example.org/b,https://example.com/a")
  @TestData("profile", "undefined,undefined,https://example.com/a")
  @TestData("view", "undefined,https://example.org/b,https://example.com/a")
  @TestData("pane", "undefined,undefined,undefined")
  @TestData("window", "undefined,undefined,undefined")
  public async takesWhatThePersonRemovesOutOfTheSessionsItHoldsInMemory(way: string, expected: string): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = true;
      const store = harness.create();
      const [first, second] = [WebViewSessionStoreTests.key("tab-1"), WebViewSessionStoreTests.key("tab-2")];
      const [main, other] = [harness.profile("main"), harness.profile("other")];
      await store.writeAsleepAsync(main, first, WebViewSessionStoreTests.session("https://example.com/a"));
      await store.writeAsleepAsync(main, second, new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/a", title: "A" }, { url: "https://example.org/b", title: "B" }], 1), null));
      await store.writeAsleepAsync(other, first, WebViewSessionStoreTests.session("https://example.com/a"));

      if (way === "site")
        await store.removeAsync(main, "browser", new WebViewSessionRemoval(["example.com"], []));
      else if (way === "profile")
        await store.dropProfileAsync(main, "browser");
      else if (way === "view")
        store.drop(main, first);
      else if (way === "pane")
        store.keepPanes("main", []);
      else
        store.dropWindow("main");
      const read = [await store.readAsync(main, first), await store.readAsync(main, second), await store.readAsync(other, first)];

      Assert.areEqual(expected, read.map(t => String(t?.history.currentUrl)).join(","));
      Assert.areEqual(way === "site" ? 1 : 0, read[1]?.history.entries.filter(t => t.url === "https://example.org/b").length === 1 && read[1].history.entries.length === 1 ? 1 : 0);
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async copiesASessionThereAndBackBetweenWindowsThatNeverNamedTheirPanes(isInMemory: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = isInMemory;
      const store = harness.create();
      const profile = harness.profile("main");
      const panes = [WebViewPane.fromJson({ name: "browser.page", instance: "1" })];
      const keyOf = (window: string): WebViewSessionKey => new WebViewSessionKey(window, WebViewPane.fromJson({ name: "browser.page", instance: "1" }), "page");
      await store.writeAsleepAsync(profile, keyOf("main"), WebViewSessionStoreTests.session("https://example.com/1"));
      const moves: boolean[] = [];
      for (const [from, to] of [["main", "window-2"], ["window-2", "main"], ["main", "window-2"]] as const)
        moves.push(await store.copyPanesAsync(from, to, panes), await store.dropPanesAsync(from, panes));

      Assert.areEqual("true,true,true,true,true,true", moves.join(","));
      Assert.areEqual("https://example.com/1 0", await WebViewSessionStoreTests.describeAsync(store, profile, keyOf("window-2")));
      Assert.areEqual("none", await WebViewSessionStoreTests.describeAsync(store, profile, keyOf("main")));
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async copiesOnlyTheSessionsOfTheNamedPanesToAnotherWindowAndRemovesOnlyTheCopies(isInMemory: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = isInMemory;
      const store = harness.create();
      const [main, other] = [harness.profile("main"), harness.profile("other")];
      const keyOf = (window: string, instance: string): WebViewSessionKey => new WebViewSessionKey(window, WebViewPane.fromJson({ name: "browser.page", instance }), "page");
      const panes = [WebViewPane.fromJson({ name: "browser.page", instance: "1" })];
      const writeAsync = async (): Promise<void> => {
        for (const [profile, instance] of [[main, "1"], [main, "2"], [other, "1"]] as const)
          await store.writeAsleepAsync(profile, keyOf("main", instance), WebViewSessionStoreTests.session(`https://example.com/${instance}`));
      };
      const readAsync = async (): Promise<string> => {
        const read: string[] = [];
        for (const [profile, window, instance] of [[main, "window-2", "1"], [other, "window-2", "1"], [main, "window-2", "2"], [main, "main", "1"], [main, "main", "2"]] as const)
          read.push(await WebViewSessionStoreTests.describeAsync(store, profile, keyOf(window, instance)));
        return read.join(",");
      };
      store.keepPanes("window-2", []);
      await writeAsync();

      const isCopied = await store.copyPanesAsync("main", "window-2", panes);
      const copied = await readAsync();
      await store.dropPanesAsync("window-2", panes);
      await writeAsync();
      const isCopiedAgain = await store.copyPanesAsync("main", "window-2", panes);
      const isRemoved = await store.dropPanesAsync("window-2", panes);

      Assert.areEqual("true,true,true", [isCopied, isCopiedAgain, isRemoved].join(","));
      Assert.areEqual("https://example.com/1 0,https://example.com/1 0,none,https://example.com/1 0,https://example.com/2 0", copied);
      Assert.areEqual("none,none,none,https://example.com/1 0,https://example.com/2 0", await readAsync());
    });
  }

  @TestMethod
  @TestData("shown", false)
  @TestData("kept in a file", false)
  @TestData("kept in memory", true)
  public async neverReplacesTheSessionTheOtherWindowHasOfOneOfThePanes(way: string, isInMemory: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = isInMemory;
      const store = harness.create();
      const main = harness.profile("main");
      const [first, second] = [WebViewSessionStoreTests.tab("1"), WebViewSessionStoreTests.tab("2")];
      const [free, held] = [new WebViewSessionKey("window-2", first.pane, "page"), new WebViewSessionKey("window-2", second.pane, "page")];
      store.keepPanes("window-2", way === "shown" ? [held.pane] : []);
      await WebViewSessionStoreTests.settleAsync(store);
      for (const [key, name] of [[first, "first"], [second, "second"], ...way === "shown" ? [] : [[held, "held"] as const]] as const)
        await store.writeAsleepAsync(main, key, WebViewSessionStoreTests.session(`https://example.com/${name}`));

      const isCopied = await store.copyPanesAsync("main", "window-2", [first.pane, second.pane]);
      const read: string[] = [];
      for (const key of [first, second, free, held])
        read.push(await WebViewSessionStoreTests.describeAsync(store, main, key));

      Assert.isFalse(isCopied);
      Assert.areEqual(`https://example.com/first 0,https://example.com/second 0,none,${way === "shown" ? "none" : "https://example.com/held 0"}`, read.join(","));
    });
  }

  @TestMethod
  @TestData("stays", false, true)
  @TestData("stays", true, true)
  @TestData("is saved without its page", false, false)
  @TestData("is removed", false, false)
  @TestData("is removed", true, false)
  public async copiesOnlySessionsThatStillHoldThePageTheyWereSavedFor(way: string, isInMemory: boolean, expected: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = isInMemory;
      const store = harness.create();
      const main = harness.profile("main");
      const [first, second] = [WebViewSessionStoreTests.tab("1"), WebViewSessionStoreTests.tab("2")];
      const typed = new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/2", title: "Page", pageState: "typed" }], 0), null);
      const without = WebViewSessionStoreTests.session("https://example.com/2");
      await store.writeAsleepAsync(main, first, WebViewSessionStoreTests.session("https://example.com/1"));
      await store.writeAsleepAsync(main, second, typed);
      if (way === "is saved without its page")
        await store.writeAsync(main, second, without);
      else if (way === "is removed")
        store.drop(main, second);

      const isCopied = await store.copyPanesAsync("main", "window-2", [first.pane, second.pane], [join(main, "noldova-web-view-sessions", second.fileName)]);
      const left = await WebViewSessionStoreTests.describeAsync(store, main, new WebViewSessionKey("window-2", first.pane, first.name));

      Assert.areEqual(expected, isCopied);
      Assert.areEqual(expected ? "https://example.com/1 0" : "none", left);
    });
  }

  @TestMethod
  @TestData("sleeping", false)
  @TestData("sleeping", true)
  @TestData("shown", false)
  @TestData("shown", true)
  public async copiesAPageOnlyOnceItsNewestSessionIsOnTheDisk(way: string, hasOlderFile: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const [first, second] = [WebViewSessionStoreTests.tab("1"), WebViewSessionStoreTests.tab("2")];
      const typed = (text: string): WebViewSavedSession => new WebViewSavedSession(new WebViewHistory([{ url: `https://example.com/${text}`, title: "Page", pageState: text }], 0), null);
      const copyAsync = (): Promise<boolean> => store.copyPanesAsync("main", "window-2", [first.pane, second.pane], [join(main, "noldova-web-view-sessions", second.fileName)]);
      const saveAsync = (text: string): Promise<void> => way === "sleeping" ? store.writeAsleepAsync(main, second, typed(text)) : store.writeAsync(main, second, typed(text));
      const readAsync = async (window: string): Promise<string> => await WebViewSessionStoreTests.describeAsync(harness.create(), main, new WebViewSessionKey(window, second.pane, second.name));
      await store.writeAsync(main, first, WebViewSessionStoreTests.session("https://example.com/1"));
      if (hasOlderFile)
        await saveAsync("older");
      harness.storage.saveFailure = new Error("The disk is full.");
      await saveAsync("newer");

      const whileFull = [await copyAsync(), await readAsync("window-2"), await readAsync("main")];
      harness.storage.saveFailure = null;
      if (way === "shown")
        await saveAsync("newer");
      const afterwards = [await copyAsync(), await readAsync("window-2"), await readAsync("main")];

      Assert.areEqual(JSON.stringify([false, "none", hasOlderFile ? "https://example.com/older 0" : "none"]), JSON.stringify(whileFull));
      Assert.areEqual(JSON.stringify([true, "https://example.com/newer 0", "https://example.com/newer 0"]), JSON.stringify(afterwards));
    });
  }

  @TestMethod
  @TestData("sleeping", "is late")
  @TestData("sleeping", "fails to answer")
  @TestData("sleeping", "fails to encrypt")
  @TestData("sleeping", "protects nothing any more")
  @TestData("sleeping", "protects nothing, and can't say whether an older file is there")
  @TestData("shown", "is late")
  @TestData("shown", "fails to answer")
  @TestData("shown", "fails to encrypt")
  @TestData("shown", "protects nothing any more")
  @TestData("shown", "protects nothing, and can't say whether an older file is there")
  public async copiesNoPageThatStaysInMemoryUnlessTheSystemKeepsNoSessionAtAll(way: string, system: string): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create("linux", 1);
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.key();
      if (system === "protects nothing any more")
        await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/older"));
      harness.storage.hasFixedKey = system.startsWith("protects nothing");
      harness.storage.encryptFailure = system === "fails to encrypt" ? new Error("The keyring is gone.") : null;
      if (system === "is late")
        harness.storage.answer = Promise.withResolvers<boolean>().promise;
      if (system === "fails to answer") {
        harness.storage.answer = Promise.reject(new Error("The app isn't ready."));
        harness.storage.answer.catch(() => undefined);
      }
      const missing = system.endsWith("older file is there") ? mock.method(FilePresence, "isMissingAsync", () => Promise.resolve(false)) : null;
      const session = WebViewSessionStoreTests.session("https://example.com/newer");
      await (way === "sleeping" ? store.writeAsleepAsync(main, key, session) : store.writeAsync(main, key, session));

      const isCopied = await store.copyPanesAsync("main", "window-2", [key.pane]);
      missing?.mock.restore();
      Assert.isFalse(isCopied);
      Assert.areEqual(1, harness.logs.filter(t => t === "The tabs stayed in their window, since the newest session of a page isn't on the disk.").length);
      store.drop(main, key);
      Assert.isTrue(await store.copyPanesAsync("main", "window-2", [key.pane]));
    });
  }

  @TestMethod
  @TestData("looks whether the other window has one", "main/noldova-web-view-sessions", "EIO", 0)
  @TestData("looks whether the other window has one", "main/noldova-web-view-sessions", "EACCES", 0)
  @TestData("looks whether the other window has one", ".", "EIO", 0)
  @TestData("looks whether the other window has one", "main/noldova-web-view-sessions", "ENOTDIR", 0)
  @TestData("looks whether the other window has one", ".", "ENOTDIR", 0)
  @TestData("looks for the ones to copy", "main/noldova-web-view-sessions", "EIO", 1)
  @TestData("looks for the ones to copy", "main/noldova-web-view-sessions", "EACCES", 1)
  @TestData("looks for the ones to copy", ".", "EIO", 1)
  @TestData("looks for the ones to copy", "main/noldova-web-view-sessions", "ENOTDIR", 1)
  @TestData("looks for the ones to copy", ".", "ENOTDIR", 1)
  public async copiesNothingAndKeepsTheSavedSessionWhenAFolderCantBeListedOnce(_time: string, folder: string, code: string, listed: number): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.tab("1");
      await harness.create().writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/saved"));
      const store = harness.create();
      const copyAsync = (): Promise<boolean> => store.copyPanesAsync("main", "window-2", [key.pane]);
      const readAsync = (window: string): Promise<string> => WebViewSessionStoreTests.describeAsync(harness.create(), main, new WebViewSessionKey(window, key.pane, key.name));

      let isCopied: boolean;
      {
        using _failing = new FailingFileCallFixture("readdir", join(harness.root, folder), code, listed);
        isCopied = await copyAsync();
      }
      const refused = [isCopied, await readAsync("main"), await readAsync("window-2"), harness.logs.length > 0];
      const copied = [await copyAsync(), await readAsync("window-2")];

      Assert.areEqual(JSON.stringify([false, "https://example.com/saved 0", "none", true]), JSON.stringify(refused));
      Assert.areEqual(JSON.stringify([true, "https://example.com/saved 0"]), JSON.stringify(copied));
    });
  }

  @TestMethod
  public async copiesASleepingSessionBesideAProfileWithoutSessionsAndAFileThatIsNoProfile(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const key = WebViewSessionStoreTests.tab("1");
      const before = await store.copyPanesAsync("main", "window-3", [key.pane]);
      await store.writeAsleepAsync(harness.profile("main"), key, WebViewSessionStoreTests.session("https://example.com/saved"));
      await mkdir(harness.profile("empty"));
      await writeFile(harness.profile(".DS_Store"), "no profile");

      Assert.isTrue(before && await store.copyPanesAsync("main", "window-2", [key.pane]));
      Assert.areEqual(2, (await harness.filesAsync()).length);
      Assert.areEqual(String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async leavesASessionItCantOpenAsItIsAndWritesNothingOverItUntilItIsRead(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.tab("1");
      await harness.create().writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/saved"));
      const store = harness.create();

      let read: WebViewSavedSession | null;
      {
        using _failing = new FailingFileCallFixture("readFile", join(main, "noldova-web-view-sessions", key.fileName), "EIO");
        read = await store.readAsync(main, key);
      }
      await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/later"));

      Assert.isNull(read);
      Assert.isFalse(await store.copyPanesAsync("main", "window-2", [key.pane]));
      Assert.areEqual("https://example.com/saved 0", await WebViewSessionStoreTests.describeAsync(store, main, key));
      Assert.isTrue(harness.logs[0]?.startsWith("A web view session of browser could not be opened, so it stays as it is for the next start: ") === true, harness.logs[0]);
    });
  }

  @TestMethod
  public async savesASessionAlsoWhenItCantLookForOldOnesToRemove(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.tab("1");
      const store = harness.create();
      store.keepPanes("main", []);
      harness.storage.saveFailure = new Error("The disk is full.");
      await store.writeAsleepAsync(main, key, WebViewSessionStoreTests.session("https://example.com/older"));
      harness.storage.saveFailure = null;
      harness.logs.splice(0);
      {
        using _failing = new FailingFileCallFixture("readdir", harness.root, "EIO");
        await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/newer"));
      }

      Assert.areEqual("https://example.com/newer 0", await WebViewSessionStoreTests.describeAsync(store, main, key));
      Assert.areEqual(1, harness.logs.filter(t => t.startsWith("A web view session of browser could not be written or dropped: ")).length);
    });
  }

  @TestMethod
  public async readsTheNewerFileOnceAPageThatCouldNotBeSavedForAMoveIsSavedAgain(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.key();
      harness.storage.saveFailure = new Error("The disk is full.");
      await store.writeAsleepAsync(main, key, WebViewSessionStoreTests.session("https://example.com/older"));
      harness.storage.saveFailure = null;
      await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/newer"));

      Assert.areEqual("https://example.com/newer 0", await WebViewSessionStoreTests.describeAsync(store, main, key));
    });
  }

  @TestMethod
  public async asksForAPageOnlyInTheMoveThatNeedsIt(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const [first, second] = [WebViewSessionStoreTests.tab("1"), WebViewSessionStoreTests.tab("2")];
      await store.writeAsleepAsync(main, first, WebViewSessionStoreTests.session("https://example.com/1"));
      await store.writeAsleepAsync(main, second, new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/2", title: "Page", pageState: "typed" }], 0), null));
      store.drop(main, second);

      const together = await store.copyPanesAsync("main", "window-2", [first.pane, second.pane], [join(main, "noldova-web-view-sessions", second.fileName)]);
      const alone = await store.copyPanesAsync("main", "window-2", [second.pane]);
      const other = await store.copyPanesAsync("main", "window-2", [first.pane]);

      Assert.areEqual("false,true,true", [together, alone, other].join(","));
      Assert.areEqual("https://example.com/1 0", await WebViewSessionStoreTests.describeAsync(store, main, new WebViewSessionKey("window-2", first.pane, first.name)));
    });
  }

  @TestMethod
  @TestData("before", false)
  @TestData("before", true)
  @TestData("after", false)
  @TestData("after", true)
  public async bringsNoCopyBackWhenKeptHistoryIsRemovedAsAMoveIsUndone(time: string, isInMemory: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = isInMemory;
      const store = harness.create();
      const main = harness.profile("main");
      const own = WebViewSessionStoreTests.key();
      await store.writeAsleepAsync(main, own, WebViewSessionStoreTests.session("https://example.com/own"));
      const isCopied = await store.copyPanesAsync("main", "window-2", [own.pane]);

      const undo = (): Promise<boolean> => store.dropCopiesAsync("window-2", [own.pane]);
      const remove = (): Promise<boolean> => store.removeAsync(main, own.module, new WebViewSessionRemoval(["example.com"], []));
      const done = await Promise.all(time === "before" ? [remove(), undo()] : [undo(), remove()]);
      const left = [await WebViewSessionStoreTests.describeAsync(store, main, own), await WebViewSessionStoreTests.describeAsync(store, main, WebViewSessionStoreTests.key("tab-1", "window-2"))];

      Assert.areEqual("true,true,true", [isCopied, ...done].join(","));
      Assert.areEqual("none,none", left.join(","));
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async keepsACopyUntilItsWindowShowsThePaneAlsoWhenTheWindowTellsOthersMeanwhile(isInMemory: boolean): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      harness.storage.hasFixedKey = isInMemory;
      const store = harness.create();
      const main = harness.profile("main");
      const own = WebViewSessionStoreTests.key();
      const copy = WebViewSessionStoreTests.key("tab-1", "window-2");
      store.keepPanes("window-2", []);
      await store.writeAsleepAsync(main, own, WebViewSessionStoreTests.session("https://example.com/own"));

      const copying = store.copyPanesAsync("main", "window-2", [own.pane]);
      const isTwice = await store.copyPanesAsync("main", "window-2", [own.pane]);
      store.keepPanes("window-2", [WebViewSessionStoreTests.tab("9").pane]);
      const isCopied = await copying;
      store.keepPanes("window-2", []);
      store.keepPanes("window-2", [own.pane]);
      await WebViewSessionStoreTests.settleAsync(store);
      const shown = await WebViewSessionStoreTests.describeAsync(store, main, copy);
      await store.writeAsleepAsync(main, copy, WebViewSessionStoreTests.session("https://example.com/own"));
      store.keepPanes("window-2", []);

      Assert.areEqual("true,false", [isCopied, isTwice].join(","));
      Assert.areEqual("https://example.com/own 0,none", [shown, await WebViewSessionStoreTests.describeAsync(store, main, copy)].join(","));
    });
  }

  @TestMethod
  @TestData("before the copy", false, "https://example.com/its-own 0")
  @TestData("during the copy", false, "https://example.com/its-own 0")
  @TestData("after the copy", true, "https://example.com/its-own 0")
  @TestData("never", true, "none")
  public async takesBackOnlyCopiesTheOtherWindowHasNotOpenedItselfMeanwhile(way: string, isCopied: boolean, expected: string): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const own = WebViewSessionStoreTests.key();
      const other = WebViewSessionStoreTests.key("tab-1", "window-2");
      const open = (): void => {
        store.keepPanes("window-2", [own.pane]);
        void store.writeAsleepAsync(main, other, WebViewSessionStoreTests.session("https://example.com/its-own"));
      };
      store.keepPanes("window-2", []);
      await store.writeAsleepAsync(main, own, WebViewSessionStoreTests.session("https://example.com/own"));

      if (way === "before the copy")
        open();
      const copying = store.copyPanesAsync("main", "window-2", [own.pane]);
      if (way === "during the copy")
        open();
      const isDone = await copying;
      if (way === "after the copy")
        open();
      await store.dropCopiesAsync("window-2", [own.pane]);
      await WebViewSessionStoreTests.settleAsync(store);

      Assert.areEqual([isCopied, expected, "https://example.com/own 0"].join(","),
        [isDone, await WebViewSessionStoreTests.describeAsync(store, main, other), await WebViewSessionStoreTests.describeAsync(store, main, own)].join(","));
    });
  }

  @TestMethod
  public async dropsACopyWithItsWindow(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const own = WebViewSessionStoreTests.key();
      await store.writeAsleepAsync(main, own, WebViewSessionStoreTests.session("https://example.com/own"));

      const copies = [await store.copyPanesAsync("main", "window-2", [own.pane])];
      store.dropWindow("window-2");
      copies.push(await store.copyPanesAsync("main", "window-2", [own.pane]));

      Assert.areEqual("true,true", copies.join(","));
    });
  }

  @TestMethod
  public async leavesNoCopyWhenOneOfThemFails(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const keys = [WebViewSessionStoreTests.tab("1"), WebViewSessionStoreTests.tab("2")];
      for (const key of keys)
        await store.writeAsleepAsync(main, key, WebViewSessionStoreTests.session("https://example.com/own"));
      const folder = join(main, "noldova-web-view-sessions");
      await rm(join(folder, keys[1]?.fileName ?? String.empty));
      await mkdir(join(folder, keys[1]?.fileName ?? String.empty));

      const isCopied = await store.copyPanesAsync("main", "window-2", keys.map(t => t.pane));

      Assert.isFalse(isCopied);
      Assert.areEqual(2, (await harness.filesAsync()).length);
      Assert.areEqual(1, harness.logs.length);
    });
  }

  @TestMethod
  @TestData("a refused move", "readdir")
  @TestData("a refused move", "rm")
  @TestData("a copy that failed", "rm")
  @TestData("a move that went through", "readdir")
  @TestData("a move that went through", "rm")
  public async readsNoSessionAMoveCouldNotRemoveAndKeepsWhatIsSavedInItsPlace(way: string, call: "readdir" | "rm"): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const folder = join(main, "noldova-web-view-sessions");
      const own = [WebViewSessionStoreTests.key("tab-1"), WebViewSessionStoreTests.key("tab-2")];
      const other = [WebViewSessionStoreTests.key("tab-1", "window-2"), WebViewSessionStoreTests.key("tab-2", "window-2")];
      const [left, kept] = way === "a move that went through" ? [own, other] : [other, own];
      const panes = [WebViewSessionStoreTests.key().pane];
      const describeAsync = async (keys: readonly WebViewSessionKey[]): Promise<string> => {
        const texts: string[] = [];
        for (const key of keys)
          texts.push(await WebViewSessionStoreTests.describeAsync(store, main, key));
        return texts.join(",");
      };
      for (const key of own)
        await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/own"));
      const missing = join(folder, WebViewSessionStoreTests.tab("2").fileName);
      const isCopied = way === "a copy that failed" || await store.copyPanesAsync("main", "window-2", panes);

      const during: string[] = [];
      {
        using _failing = new FailingFileCallFixture(call, call === "rm" ? join(folder, left[0]?.fileName ?? String.empty) : folder, "EIO");
        const isDone = way === "a copy that failed" ? await store.copyPanesAsync("main", "window-2", panes, [missing])
          : await (way === "a refused move" ? store.dropCopiesAsync("window-2", panes) : store.dropPanesAsync("main", panes));
        during.push(String(isDone), await describeAsync(left));
        await store.writeAsync(main, WebViewSessionStoreTests.key("tab-1", left === own ? "main" : "window-2"), WebViewSessionStoreTests.session("https://example.com/later"));
      }
      const after = [await describeAsync([...left].reverse()), await describeAsync(left), await describeAsync(kept)];

      Assert.isTrue(isCopied);
      Assert.areEqual("false,none,none", during.join(","));
      Assert.areEqual("none,https://example.com/later 0|https://example.com/later 0,none|https://example.com/own 0,https://example.com/own 0", after.join("|"));
      Assert.areEqual(3, (await harness.filesAsync()).length);
    });
  }

  @TestMethod
  public async movesTabsAgainOnceWhatARefusedMoveLeftIsRemoved(): Promise<void> {
    await WebViewSessionStoreTests.runAsync(async harness => {
      const store = harness.create();
      const main = harness.profile("main");
      const key = WebViewSessionStoreTests.key();
      const copy = WebViewSessionStoreTests.key("tab-1", "window-2");
      const moveAsync = (from: string, to: string): Promise<boolean> => store.copyPanesAsync(from, to, [key.pane]);
      await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/own"));
      const moves = [await moveAsync("main", "window-2")];
      {
        using _failing = new FailingFileCallFixture("rm", join(main, "noldova-web-view-sessions", copy.fileName), "EIO");
        moves.push(await store.dropCopiesAsync("window-2", [key.pane]), await moveAsync("window-2", "window-3"), await moveAsync("main", "window-2"));
      }
      await store.writeAsync(main, key, WebViewSessionStoreTests.session("https://example.com/newer"));
      moves.push(await moveAsync("window-2", "window-3"), await moveAsync("main", "window-2"));

      Assert.areEqual("true,false,false,false,true,true", moves.join(","));
      Assert.areEqual("none", await WebViewSessionStoreTests.describeAsync(harness.create(), main, WebViewSessionStoreTests.key("tab-1", "window-3")));
      Assert.areEqual("https://example.com/newer 0", await WebViewSessionStoreTests.describeAsync(harness.create(), main, copy));
    });
  }

  private static settleAsync(store: WebViewSessionStore): Promise<void> {
    return new Promise(resolve => store.settle(resolve));
  }

  private static key(name: string = "tab-1", window: string = "main", pane: string = "browser.page"): WebViewSessionKey {
    return new WebViewSessionKey(window, WebViewPane.fromJson({ name: pane, instance: "1" }), name);
  }

  private static tab(instance: string): WebViewSessionKey {
    return new WebViewSessionKey("main", WebViewPane.fromJson({ name: "browser.page", instance }), "page");
  }

  private static session(url: string): WebViewSavedSession {
    return new WebViewSavedSession(new WebViewHistory([{ url, title: "Page" }], 0), null);
  }

  private static async runAsync(run: (harness: StoreHarness) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await run(new StoreHarness(folder));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
