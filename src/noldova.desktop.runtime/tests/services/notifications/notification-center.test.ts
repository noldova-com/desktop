/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { type NotificationList, NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";
import { NotificationCenter, NotificationKindChangedException } from "@noldova/desktop.runtime";

@TestClass
export class NotificationCenterTests {
  @TestMethod
  public keepsNotificationsNewestFirstUnreadAndTimedAndReportsEachChange(): void {
    const { center, published } = NotificationCenterTests.create();

    const first = center.post(NotificationCenterTests.post("clock.alarm", null, "First"));
    const second = center.post(NotificationCenterTests.post("notes.saved", null, "Second"));

    Assert.areEqual("1,2", [first, second].join(","));
    Assert.areEqual("2:Second:00:00:02:false,1:First:00:00:01:false", NotificationCenterTests.describe(center.list));
    Assert.areEqual("1,2", published.map(t => t.notifications.length).join(","));
  }

  @TestMethod
  public replacesTheSameKindAndKeyAtTheTopWithItsIdButNeverAKeylessOne(): void {
    const { center } = NotificationCenterTests.create();
    const morning = center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up"));
    center.post(NotificationCenterTests.post("clock.alarm", "evening", "Wind down"));
    center.post(NotificationCenterTests.post("clock.alarm", null, "Keyless"));
    center.post(NotificationCenterTests.post("clock.alarm", null, "Keyless"));

    const again = center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up now"));
    center.post(NotificationCenterTests.post("notes.saved", "morning", "Other kind"));

    Assert.areEqual(morning, again);
    Assert.areEqual(
      "5:Other kind:00:00:06:false,1:Wake up now:00:00:05:false,4:Keyless:00:00:04:false,3:Keyless:00:00:03:false,2:Wind down:00:00:02:false",
      NotificationCenterTests.describe(center.list));
  }

  @TestMethod
  public givesEachPostAndRePostTheNextSequenceWhichAnUpdateKeeps(): void {
    const { center } = NotificationCenterTests.create();
    const before = center.sequence;
    const alarm = center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up"));
    center.post(NotificationCenterTests.post("notes.saved", null, "Saved"));
    center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up now"));
    center.update(alarm, NotificationCenterTests.post("clock.alarm", "morning", "Awake"));
    center.markAllRead();

    Assert.areEqual(0, before);
    Assert.areEqual("1:3,2:2|3", `${center.list.notifications.map(t => `${t.id}:${t.sequence}`).join(",")}|${center.sequence}`);
  }

  @TestMethod
  public changesAndRemovesOnlyThePostItIsAskedForOnceALaterOneReplacedIt(): void {
    const { center, published } = NotificationCenterTests.create();
    const alarm = center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up"));
    const first = center.sequence;
    center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up now"));
    const second = center.sequence;
    const reports = published.length;

    const isLate = center.update(alarm, NotificationCenterTests.post("clock.alarm", "morning", "Too late"), first);
    center.dismiss(alarm, first);
    const afterLate = [center.list.notifications.map(t => t.post.title).join(","), published.length - reports];
    const isCurrent = center.update(alarm, NotificationCenterTests.post("clock.alarm", "morning", "Awake"), second);
    const updated = center.list.notifications.map(t => t.post.title).join(",");
    center.dismiss(alarm, second);

    Assert.areEqual("false|Wake up now,0|true|Awake|0", [isLate, afterLate.join(","), isCurrent, updated, center.list.notifications.length].join("|"));
  }

  @TestMethod
  public namesTheWindowOfTheLatestPostThroughAnUpdateAndARead(): void {
    const { center } = NotificationCenterTests.create();
    const windows: string[] = [];
    const alarm = center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up"), "main");
    const note = (): number => windows.push(String(center.find(alarm)?.windowKey));

    note();
    center.update(alarm, NotificationCenterTests.post("clock.alarm", "morning", "Awake"));
    note();
    center.markAllRead();
    note();
    center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up now"), "window-2");
    note();
    center.post(NotificationCenterTests.post("clock.alarm", "morning", "Wake up again"));
    note();

    Assert.areEqual("main,main,main,window-2,null", windows.join(","));
  }

  @TestMethod
  public updatesInPlaceKeepingItsTimeButRefusesAnotherKindAndReportsAMissingOne(): void {
    const { center, published } = NotificationCenterTests.create();
    const id = center.post(NotificationCenterTests.post("clock.sync", null, "Syncing", 0.25));
    center.post(NotificationCenterTests.post("notes.saved", null, "Saved"));

    const isUpdated = center.update(id, NotificationCenterTests.post("clock.sync", null, "Synced", 1));
    const changed = Assert.throws(() => center.update(id, NotificationCenterTests.post("notes.saved", null, "Saved")), NotificationKindChangedException);

    Assert.isTrue(isUpdated);
    Assert.areEqual("2:Saved:00:00:02:false,1:Synced:00:00:01:false", NotificationCenterTests.describe(center.list));
    Assert.areEqual(1, center.list.notifications[1]?.post.progress);
    Assert.areEqual("Notification 1 is of the kind clock.sync, which an update keeps.", changed.message);
    Assert.isFalse(center.update("9", NotificationCenterTests.post("clock.sync", null, "Gone")));
    Assert.areEqual(3, published.length);
  }

  @TestMethod
  public dismissesOneOrAModulesAndReportsOnlyARealChange(): void {
    const { center, published } = NotificationCenterTests.create();
    const alarm = center.post(NotificationCenterTests.post("clock.alarm", null, "Alarm"));
    center.post(NotificationCenterTests.post("clock.sync", null, "Sync"));
    center.post(NotificationCenterTests.post("notes.saved", null, "Saved"));

    center.dismiss(alarm);
    center.dismiss(alarm);
    center.dismissOwnedBy("clock");
    center.dismissOwnedBy("calendar");

    Assert.areEqual("3:Saved:00:00:03:false", NotificationCenterTests.describe(center.list));
    Assert.areEqual(5, published.length);
  }

  @TestMethod
  public marksEveryNotificationReadAndClearsAllButWorkInProgressReportingOnlyARealChange(): void {
    const { center, published } = NotificationCenterTests.create();
    center.post(NotificationCenterTests.post("clock.sync", null, "Syncing", NotificationPost.indeterminate));
    center.post(NotificationCenterTests.post("clock.sync", "half", "Half", 0.5));
    center.post(NotificationCenterTests.post("notes.saved", null, "Saved"));
    center.post(NotificationCenterTests.post("clock.sync", "done", "Done", 1));

    center.markAllRead();
    center.markAllRead();
    center.post(NotificationCenterTests.post("notes.saved", "new", "New"));
    center.markAllRead();
    const read = center.list.notifications.map(t => t.isRead);
    center.clearFinished();
    center.clearFinished();

    Assert.areEqual("true,true,true,true,true", read.join(","));
    Assert.areEqual("Half,Syncing", center.list.notifications.map(t => t.post.title).join(","));
    Assert.areEqual(8, published.length);
  }

  @TestMethod
  public tellsOfEachNotificationThePersonReadDismissedOrClearedButOfNoneAModuleRemoved(): void {
    const { center } = NotificationCenterTests.create();
    const others: string[] = [];
    const seen: string[] = [];
    const registration = center.onSeen(t => seen.push(t.post.title));
    center.onSeen(t => others.push(t.post.title));
    center.post(NotificationCenterTests.post("notes.saved", null, "Read"));
    center.markAllRead();
    center.markAllRead();
    const dismissed = center.post(NotificationCenterTests.post("notes.saved", null, "Dismissed"));
    center.dismiss(dismissed);
    center.dismiss(dismissed);
    center.post(NotificationCenterTests.post("clock.alarm", null, "Removed"));
    center.dismissOwnedBy("clock");
    center.post(NotificationCenterTests.post("notes.saved", null, "Cleared"));

    center.clearFinished();

    Assert.areEqual("Read,Dismissed,Cleared,Read", seen.join());

    registration[Symbol.dispose]();
    center.post(NotificationCenterTests.post("notes.saved", null, "Later"));
    center.clearFinished();

    Assert.areEqual("Read,Dismissed,Cleared,Read", seen.join());
    Assert.areEqual("Read,Dismissed,Cleared,Read,Later", others.join());
  }

  @TestMethod
  public keepsAHundredDroppingTheOldestFinishedButNeverWorkInProgress(): void {
    const { center } = NotificationCenterTests.create();
    center.post(NotificationCenterTests.post("clock.sync", "a", "Indeterminate", NotificationPost.indeterminate));
    center.post(NotificationCenterTests.post("clock.sync", "b", "Half", 0.5));
    center.post(NotificationCenterTests.post("clock.sync", "c", "Done", 1));
    for (let index = 0; index < 98; index++)
      center.post(NotificationCenterTests.post("notes.saved", null, `Saved ${index}`));

    const titles = center.list.notifications.map(t => t.post.title);

    Assert.areEqual(100, titles.length);
    Assert.areEqual("Saved 97,Half,Indeterminate", [titles[0], titles.at(-2), titles.at(-1)].join(","));
    Assert.isFalse(titles.includes("Done"));
  }

  @TestMethod
  public goesPastAHundredWhenEveryOldOneIsStillInProgress(): void {
    const { center } = NotificationCenterTests.create();

    for (let index = 0; index < 101; index++)
      center.post(NotificationCenterTests.post("clock.sync", null, `Working ${index}`, NotificationPost.indeterminate));

    Assert.areEqual(101, center.list.notifications.length);
  }

  @TestMethod
  public givesEachNewNotificationARandomIdThatAnotherRunNeverGives(): void {
    const first = new NotificationCenter(() => undefined, () => new Date(), randomUUID);
    const second = new NotificationCenter(() => undefined, () => new Date(), randomUUID);

    const ids = [
      first.post(NotificationCenterTests.post("clock.alarm", null, "Alarm")),
      first.post(NotificationCenterTests.post("clock.alarm", null, "Alarm")),
      second.post(NotificationCenterTests.post("clock.alarm", null, "Alarm"))
    ];

    Assert.areEqual(3, new Set(ids).size);
    Assert.isTrue(ids.every(t => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(t)));
  }

  private static create(): { center: NotificationCenter; published: NotificationList[] } {
    const published: NotificationList[] = [];
    let seconds = 0;
    let ids = 0;
    const center = new NotificationCenter(t => published.push(t), () => new Date(Date.UTC(2026, 9, 3, 0, 0, ++seconds)), () => String(++ids));
    return { center, published };
  }

  private static post(kind: string, key: string | null, title: string, progress: number | typeof NotificationPost.indeterminate | null = null): NotificationPost {
    return new NotificationPost(QualifiedName.parse(kind), key, title, null, NotificationSeverity.Info, null, [], progress);
  }

  private static describe(list: NotificationList): string {
    return list.notifications.map(t => `${t.id}:${t.post.title}:${t.postedAt.slice(11, 19)}:${String(t.isRead)}`).join(",");
  }
}
