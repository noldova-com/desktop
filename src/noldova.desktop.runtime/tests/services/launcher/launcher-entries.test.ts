/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, Event, FrameWriter, LauncherEntry, LauncherReport, QualifiedName, ShellEvents } from "@noldova/desktop.protocol";
import { LauncherEntries } from "@noldova/desktop.runtime";

@TestClass
export class LauncherEntriesTests {
  @TestMethod
  public listsTheEntriesInTheModulesOrderAndThenInEachModulesOwn(): void {
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);

    entries.set("notes", [LauncherEntriesTests.entry("notes.new")]);
    entries.set("terminal", [LauncherEntriesTests.entry("terminal.zsh"), LauncherEntriesTests.entry("terminal.bash")]);

    Assert.areEqual("terminal.zsh,terminal.bash,notes.new", LauncherEntriesTests.names(entries));
    Assert.areEqual(2, entries.report.sequence);
  }

  @TestMethod
  public replacesAModulesListAndTakesItAwayWithAnEmptyOne(): void {
    let changes = 0;
    const entries = new LauncherEntries(["notes"], () => changes++);
    const given = [LauncherEntriesTests.entry("notes.new")];

    entries.set("notes", given);
    given.push(LauncherEntriesTests.entry("notes.late"));
    const first = LauncherEntriesTests.names(entries);
    entries.set("notes", [LauncherEntriesTests.entry("notes.find")]);
    const second = LauncherEntriesTests.names(entries);
    entries.set("notes", []);
    entries.set("notes", []);
    entries.clear("notes");

    Assert.areEqual("notes.new|notes.find", `${first}|${second}`);
    Assert.areEqual(0, entries.report.entries.length);
    Assert.areEqual(3, changes);
    Assert.areEqual(3, entries.report.sequence);
  }

  @TestMethod
  public takesAwayOnlyTheEntriesOfTheModuleThatGoes(): void {
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);
    entries.set("terminal", [LauncherEntriesTests.entry("terminal.zsh")]);
    entries.set("notes", [LauncherEntriesTests.entry("notes.new")]);

    entries.clear("terminal");

    Assert.areEqual("notes.new", LauncherEntriesTests.names(entries));
  }

  @TestMethod
  public reportsTheFirstTenAndTheRestOnceThereIsRoom(): void {
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);
    entries.set("terminal", Array.from({ length: 9 }, (_, t) => LauncherEntriesTests.entry(`terminal.shell${t}`)));
    entries.set("notes", [LauncherEntriesTests.entry("notes.new"), LauncherEntriesTests.entry("notes.find")]);
    const full = entries.report.entries;

    entries.clear("terminal");

    Assert.areEqual(10, full.length);
    Assert.areEqual("notes.new", full[9]?.name.text);
    Assert.areEqual("notes.new,notes.find", LauncherEntriesTests.names(entries));
  }

  @TestMethod
  public fitsAFullListOfTheLongestEntriesInOneMessageAlsoOnceAnEarlierModuleGoes(): void {
    const frames: string[] = [];
    const writer = new FrameWriter();
    const entries: LauncherEntries = new LauncherEntries(["terminal", "notes"], () => frames.push(writer.write(new Event(ShellEvents.launcherEntries, entries.report.toJson()))));
    const list = (owner: string): readonly LauncherEntry[] => Array.from({ length: 10 }, (_, t) => LauncherEntriesTests.longest(`${owner}.entry${t}`));

    entries.set("terminal", list("terminal"));
    entries.set("notes", list("notes"));
    entries.set("terminal", list("terminal").slice(1));
    entries.clear("terminal");

    Assert.areEqual(4, frames.length);
    Assert.isTrue(frames.every(t => t.length > 10 * 65_536));
    Assert.areEqual(Array.from({ length: 10 }, (_, t) => `notes.entry${t}`).join(","), LauncherEntriesTests.names(entries));
  }

  @TestMethod
  public keepsItsOwnCopyOfAnEntrysArgumentsAlsoWhileTheEntryIsHidden(): void {
    const texts = ["short"];
    const entries = new LauncherEntries(["terminal", "notes"], () => undefined);
    entries.set("terminal", Array.from({ length: 10 }, (_, t) => LauncherEntriesTests.entry(`terminal.shell${t}`)));
    entries.set("notes", [LauncherEntriesTests.holding("notes.new", texts)]);

    texts.push("a".repeat(65_536));
    entries.clear("terminal");

    Assert.areEqual("notes.new", LauncherEntriesTests.names(entries));
    Assert.areEqual("[\"short\"]", JSON.stringify(LauncherReport.fromJson(entries.report.toJson()).entries[0]?.open.commandArguments));
  }

  @TestMethod
  public refusesAnEntryWhoseArgumentsHaveGrownTooLongAndKeepsTheListBefore(): void {
    let changes = 0;
    const texts = ["short"];
    const entries = new LauncherEntries(["notes"], () => changes++);
    const grown = LauncherEntriesTests.holding("notes.new", texts);
    entries.set("notes", [LauncherEntriesTests.entry("notes.find")]);

    texts.push("a".repeat(65_536));
    const refused = Assert.throws(() => entries.set("notes", [grown]), ArgumentException);

    Assert.areEqual("open", refused.parameterName);
    Assert.areEqual("notes.find", LauncherEntriesTests.names(entries));
    Assert.areEqual(1, changes);
  }

  @TestMethod
  public keepsAnEntrysIconFile(): void {
    const entries = new LauncherEntries(["notes"], () => undefined);

    entries.set("notes", [new LauncherEntry(QualifiedName.parse("notes.new"), "New", new CommandRun(QualifiedName.parse("notes.new"), null), null, "C:\\Notes\\new.ico")]);

    Assert.areEqual("C:\\Notes\\new.ico", entries.report.entries[0]?.iconFile);
  }

  private static holding(name: string, texts: string[]): LauncherEntry {
    return new LauncherEntry(QualifiedName.parse(name), "New", new CommandRun(QualifiedName.parse(name), texts));
  }

  private static longest(name: string): LauncherEntry {
    const create = (text: string): LauncherEntry => new LauncherEntry(QualifiedName.parse(name), "New", new CommandRun(QualifiedName.parse(name), { text }));
    return create("a".repeat(65_536 - JSON.stringify(create(String.empty).toJson()).length));
  }

  private static entry(name: string): LauncherEntry {
    return new LauncherEntry(QualifiedName.parse(name), "New", new CommandRun(QualifiedName.parse(name), null));
  }

  private static names(entries: LauncherEntries): string {
    return entries.report.entries.map(t => t.name.text).join(",");
  }
}
