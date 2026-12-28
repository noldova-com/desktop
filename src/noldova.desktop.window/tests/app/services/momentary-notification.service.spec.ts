/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { NotificationPost, NotificationSeverity, QualifiedName } from "@noldova/desktop.protocol";

import { MomentaryNotificationService } from "../../../src/app/services/momentary-notification.service";

describe("MomentaryNotificationService", () => {
  const post = (kind: string, key: string | null, title: string): NotificationPost =>
    new NotificationPost(QualifiedName.parse(kind), key, title, null, NotificationSeverity.Info, null, [], null);
  let service: MomentaryNotificationService;

  const titles = (): readonly string[] => service.notifications().map(t => t.post.title);

  beforeEach(() => {
    service = TestBed.inject(MomentaryNotificationService);
  });

  it("puts one of the same kind and key in the place of the earlier, under its id, and keeps every other", () => {
    service.show(post("notes.archived", "archived", "First"));
    const id = service.notifications()[0]?.id;

    service.show(post("notes.archived", "archived", "Second"));
    const replaced = service.notifications().map(t => [t.id, t.post.title]);
    service.show(post("notes.archived", "other", "Other key"));
    service.show(post("notes.deleted", "archived", "Other kind"));
    service.show(post("notes.archived", null, "No key"));
    service.show(post("notes.archived", null, "No key again"));

    expect(replaced).toEqual([[id, "Second"]]);
    expect(titles()).toEqual(["Second", "Other key", "Other kind", "No key", "No key again"]);
    expect(new Set(service.notifications().map(t => t.id)).size).toBe(5);
  });

  it("closes the one a show put up, once, and never the one that took its place", () => {
    const closeFirst = service.show(post("notes.archived", "archived", "First"));
    const closeSecond = service.show(post("notes.archived", "archived", "Second"));

    closeFirst();
    const afterFirst = titles();
    closeSecond();
    closeSecond();

    expect([afterFirst, titles()]).toEqual([["Second"], []]);
  });

  it("removes one by its id up to a sequence, and leaves the others and a later one that took its place", () => {
    service.show(post("notes.archived", "archived", "First"));
    service.show(post("notes.deleted", "deleted", "Second"));
    const { id, sequence } = service.notifications()[0] ?? { id: String.empty, sequence: 0 };
    service.show(post("notes.archived", "archived", "Third"));

    service.remove(id, sequence);
    const afterEarlier = titles();
    service.remove(id, sequence + 2);

    expect([afterEarlier, titles()]).toEqual([["Second", "Third"], ["Second"]]);
  });
});
