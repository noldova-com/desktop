/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Notification, NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";

@TestClass
export class NotificationTests {
  private static readonly POST: NotificationPost = new NotificationPost(QualifiedName.parse("clock.alarm"), null, "Alarm", null, NotificationSeverity.Info, null, [], null);
  private static readonly TIME: string = "2026-10-03T08:00:00.000Z";

  @TestMethod
  public pinsItsWireForm(): void {
    const text = "{\"id\":\"n7\",\"sequence\":12,\"post\":{\"kind\":\"clock.alarm\",\"title\":\"Alarm\",\"severity\":\"Info\",\"actions\":[]},\"postedAt\":\"2026-10-03T08:00:00.000Z\",\"isRead\":true}";

    const notification = Notification.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(["n7", 12, "Alarm", NotificationTests.TIME, true].join("|"), [notification.id, notification.sequence, notification.post.title, notification.postedAt, notification.isRead].join("|"));
    Assert.areEqual(text, JSON.stringify(notification.toJson()));
  }

  @TestMethod
  public namesTheWindowThatPostedItOnlyWhenOneDid(): void {
    const read = (windowKey: string | null): Notification => Notification.fromJson(new Notification("n1", 1, NotificationTests.POST, NotificationTests.TIME, false, windowKey).toJson());

    Assert.areEqual("main", read("main").windowKey);
    Assert.areEqual("main", read("main").toJson()["windowKey"]);
    Assert.isNull(read(null).windowKey);
    Assert.isFalse("windowKey" in read(null).toJson());
  }

  @TestMethod
  public refusesABlankIdASequenceBelowOneOrFractionalATimeThatIsNotADateAndAWindowKeyThatIsBlankOrTooLong(): void {
    Assert.areEqual(
      "id,id,sequence,sequence,postedAt,windowKey,windowKey",
      [
        () => new Notification(String.empty, 1, NotificationTests.POST, NotificationTests.TIME, false),
        () => new Notification(" ", 1, NotificationTests.POST, NotificationTests.TIME, false),
        () => new Notification("n1", 0, NotificationTests.POST, NotificationTests.TIME, false),
        () => new Notification("n1", 2.5, NotificationTests.POST, NotificationTests.TIME, false),
        () => new Notification("n1", 1, NotificationTests.POST, "soon", false),
        () => new Notification("n1", 1, NotificationTests.POST, NotificationTests.TIME, false, " "),
        () => new Notification("n1", 1, NotificationTests.POST, NotificationTests.TIME, false, "w".repeat(65))
      ].map(t => Assert.throws(t, ArgumentException).parameterName).join(","));
  }

  @TestMethod
  public refusesMissingInvalidAndUnknownFields(): void {
    const valid = new Notification("n1", 1, NotificationTests.POST, NotificationTests.TIME, false).toJson();

    Assert.areEqual("$.isRead", Assert.throws(() => Notification.fromJson({ id: "n1", sequence: 1, post: NotificationTests.POST.toJson(), postedAt: NotificationTests.TIME }), JsonException).path);
    Assert.areEqual("$.sequence", Assert.throws(() => Notification.fromJson({ id: "n1", post: NotificationTests.POST.toJson(), postedAt: NotificationTests.TIME, isRead: false }), JsonException).path);
    Assert.areEqual("$.post.title", Assert.throws(() => Notification.fromJson({ ...valid, post: { kind: "clock.alarm", severity: "Info", actions: [] } }), JsonException).path);
    Assert.areEqual("$.windowKey", Assert.throws(() => Notification.fromJson({ ...valid, windowKey: 1 }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => Notification.fromJson({ ...valid, extra: 1 }), JsonException).path);
  }
}
