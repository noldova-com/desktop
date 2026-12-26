/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, LauncherEntry, QualifiedName } from "@noldova/desktop.protocol";

@TestClass
export class LauncherEntryTests {
  private static readonly NAME: QualifiedName = QualifiedName.parse("notes.newNote");
  private static readonly OPEN: CommandRun = new CommandRun(QualifiedName.parse("notes.create"), { kind: "list" });
  private static readonly IMAGE: string = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAAAAAA6mKC9AAAADUlEQVR4nGNgGAXIAAABEAABoJMRpQAAAABJRU5ErkJggg==";
  private static readonly LARGE_IMAGE: string = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAAAAABWESUoAAAAEklEQVR4nGNgGAWjYBSMAuwAAAQgAAGGsz1EAAAAAElFTkSuQmCC";

  @TestMethod
  public keepsItsFieldsOnTheWire(): void {
    const copy = LauncherEntry.fromJson(new LauncherEntry(LauncherEntryTests.NAME, "New note", LauncherEntryTests.OPEN, LauncherEntryTests.IMAGE).toJson());

    Assert.areEqual("notes.newNote", copy.name.text);
    Assert.areEqual("New note", copy.title);
    Assert.areEqual("{\"name\":\"notes.create\",\"arguments\":{\"kind\":\"list\"}}", JSON.stringify(copy.open.toJson()));
    Assert.areEqual(LauncherEntryTests.IMAGE, copy.image);
  }

  @TestMethod
  public hasNoImageOnTheWireWithoutOne(): void {
    const json = new LauncherEntry(LauncherEntryTests.NAME, "New note", LauncherEntryTests.OPEN).toJson();

    Assert.areEqual("name,title,open", Object.keys(json).join(","));
    Assert.isNull(LauncherEntry.fromJson(json).image);
    Assert.isNull(LauncherEntry.fromJson(json).iconFile);
  }

  @TestMethod
  public refusesABlankTitleAndAnImageThatIsNoSmallPng(): void {
    const create = (title: string, image: string | null): LauncherEntry => new LauncherEntry(LauncherEntryTests.NAME, title, LauncherEntryTests.OPEN, image);
    const pad = (length: number): string => `${LauncherEntryTests.IMAGE.slice(0, 54)}${"A".repeat(length - 74)}${LauncherEntryTests.IMAGE.slice(-20)}`;

    Assert.areEqual("title", Assert.throws(() => create(" ", null), ArgumentException).parameterName);
    for (const image of ["", "https://notes.example/icon.png", "data:image/svg+xml;base64,AAAA", "data:image/png;base64,", "data:image/png;base64,AAAA", LauncherEntryTests.LARGE_IMAGE,
      LauncherEntryTests.IMAGE.slice(0, -20), LauncherEntryTests.IMAGE.replace("AAAADUlE", "AAA\nDUlE"), pad(21_874)])
      Assert.areEqual("image", Assert.throws(() => create("New note", image), ArgumentException).parameterName);
    Assert.areEqual(21_870, create("New note", pad(21_870)).image?.length);
  }

  @TestMethod
  public refusesAnEntryWhoseWireFormIsTooLong(): void {
    const create = (text: string): LauncherEntry => new LauncherEntry(LauncherEntryTests.NAME, "New note", new CommandRun(QualifiedName.parse("notes.create"), { text }));
    const room = 65_536 - JSON.stringify(create(String.empty).toJson()).length;

    const longest = create("a".repeat(room));

    Assert.areEqual(65_536, JSON.stringify(longest.toJson()).length);
    Assert.areEqual("open", Assert.throws(() => create("a".repeat(room + 1)), ArgumentException).parameterName);
  }

  @TestMethod
  public keepsAFullPathOfAnIconFileAndRefusesAnyOther(): void {
    const create = (iconFile: string): LauncherEntry => new LauncherEntry(LauncherEntryTests.NAME, "New note", LauncherEntryTests.OPEN, null, iconFile);

    for (const iconFile of ["C:\\Apps\\note.ico", "\\\\share\\note.ICO", "/opt/app/note.ico"])
      Assert.areEqual(iconFile, LauncherEntry.fromJson(create(iconFile).toJson()).iconFile);
    for (const iconFile of ["", "note.ico", "C:\\Apps\\note.png", "https://notes.example/note.ico"])
      Assert.areEqual("iconFile", Assert.throws(() => create(iconFile), ArgumentException).parameterName);
  }

  @TestMethod
  public namesWhatIsInvalidOnTheWire(): void {
    const json = new LauncherEntry(LauncherEntryTests.NAME, "New note", LauncherEntryTests.OPEN).toJson();

    Assert.areEqual("$.name", Assert.throws(() => LauncherEntry.fromJson({ ...json, name: "Notes" }), JsonException).path);
    Assert.areEqual("$.title", Assert.throws(() => LauncherEntry.fromJson({ ...json, title: " " }), JsonException).path);
    Assert.areEqual("$.open.arguments", Assert.throws(() => LauncherEntry.fromJson({ ...json, open: { name: "notes.create" } }), JsonException).path);
    Assert.areEqual("$.image", Assert.throws(() => LauncherEntry.fromJson({ ...json, image: "icon.png" }), JsonException).path);
  }
}
