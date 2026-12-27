/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { crc32 } from "node:zlib";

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

    Assert.areEqual("title", Assert.throws(() => create(" ", null), ArgumentException).parameterName);
    for (const image of ["", "https://notes.example/icon.png", "data:image/svg+xml;base64,AAAA", "data:image/png;base64,", "data:image/png;base64,AAAA", LauncherEntryTests.LARGE_IMAGE,
      LauncherEntryTests.IMAGE.slice(0, -20), LauncherEntryTests.IMAGE.replace("AAAADUlE", "AAA\nDUlE")])
      Assert.areEqual("image", Assert.throws(() => create("New note", image), ArgumentException).parameterName);
  }

  @TestMethod
  public takesAnImageOnlyWithWholeChunksImageDataAndNothingAfterItsEnd(): void {
    const create = (...parts: readonly Buffer[]): LauncherEntry =>
      new LauncherEntry(LauncherEntryTests.NAME, "New note", LauncherEntryTests.OPEN, `data:image/png;base64,${Buffer.concat(parts).toString("base64")}`);
    const whole = Buffer.from(LauncherEntryTests.IMAGE.slice(LauncherEntryTests.IMAGE.indexOf(",") + 1), "base64");
    const [head, data, end] = [whole.subarray(0, 33), whole.subarray(33, -12), whole.subarray(-12)];
    const damaged = Buffer.from(data);
    damaged.writeUInt8(damaged.readUInt8(12) ^ 1, 12);
    const packed = data.subarray(8, -4);
    const [first, second] = [LauncherEntryTests.chunk("IDAT", packed.subarray(0, 5)), LauncherEntryTests.chunk("IDAT", packed.subarray(5))];
    const text = LauncherEntryTests.chunk("tEXt", Buffer.from("Comment\0a", "latin1"));

    for (const parts of [
      [head, end], [head, LauncherEntryTests.chunk("IDAT", Buffer.alloc(0)), end], [head, Buffer.alloc(300), end], [head, damaged, end], [head, data], [head, data, end.subarray(0, -1)],
      [head, Buffer.alloc(12, 0xff), data, end], [head, data, end, Buffer.alloc(3)], [head, data, LauncherEntryTests.chunk("IEND", Buffer.alloc(0)), end],
      [head, data, LauncherEntryTests.chunk("IEND", Buffer.from("a"))], [head, head.subarray(8), data, end], [head, first, text, second, end],
      [head, LauncherEntryTests.chunk("IDAT", Buffer.alloc(0)), text, data, end]])
      Assert.areEqual("image", Assert.throws(() => create(...parts), ArgumentException).parameterName);
    Assert.areEqual(LauncherEntryTests.IMAGE, create(head, data, end).image);
    Assert.isNotNull(create(head, text, first, second, text, end).image);
  }

  @TestMethod
  public takesAnImageOfAtMost16384Bytes(): void {
    const whole = Buffer.from(LauncherEntryTests.IMAGE.slice(LauncherEntryTests.IMAGE.indexOf(",") + 1), "base64");
    const pad = (length: number): string => `data:image/png;base64,${Buffer.concat([
      whole.subarray(0, -12), LauncherEntryTests.chunk("tEXt", Buffer.concat([Buffer.from("Comment\0", "latin1"), Buffer.alloc(length - whole.length - 20, "a")])), whole.subarray(-12)]).toString("base64")}`;
    const create = (image: string): LauncherEntry => new LauncherEntry(LauncherEntryTests.NAME, "New note", LauncherEntryTests.OPEN, image);

    Assert.areEqual(pad(16_384), create(pad(16_384)).image);
    Assert.areEqual(pad(16_384).length, pad(16_386).length);
    for (const length of [16_385, 16_386, 16_387])
      Assert.areEqual("image", Assert.throws(() => create(pad(length)), ArgumentException).parameterName);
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

  private static chunk(type: string, data: Buffer): Buffer {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  }
}
