/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { RestoreState } from "../../../src/enums/restore-state.js";
import { RestoreUnfinishedException } from "../../../src/exceptions/restore-unfinished.exception.js";
import { DatabaseSet } from "../../../src/models/database-set.js";
import type { RestoreOutcome } from "../../../src/models/restore-outcome.js";
import { DatabaseRestore } from "../../../src/services/database/database-restore.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { MemoryFileFixture } from "../../fixtures/memory-file.fixture.js";
import { MemoryRestoreDriveFixture } from "../../fixtures/memory-restore-drive.fixture.js";
import { MemoryRestoreSourceFixture } from "../../fixtures/memory-restore-source.fixture.js";
import { ShortErrorsFixture } from "../../fixtures/short-errors.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class RestoreStatesTests {
  private static readonly LIVE: string = "/data/notes.sqlite";
  private static readonly STAMP: string = "20261002T080000Z";
  private static readonly DAMAGED: string = `${RestoreStatesTests.LIVE}-damaged-${RestoreStatesTests.STAMP}`;
  private static readonly COPY: string = `${RestoreStatesTests.LIVE}-restoring-${RestoreStatesTests.STAMP}`;
  private static readonly BACKUP: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly FAILURE: string = "a failure";
  private static readonly MOST_STARTS: number = 8;
  private static readonly PLACES: readonly string[] = [
    RestoreStatesTests.LIVE, `${RestoreStatesTests.LIVE}-wal`, `${RestoreStatesTests.DAMAGED}/notes.sqlite`, `${RestoreStatesTests.DAMAGED}/notes.sqlite-wal`,
    RestoreStatesTests.COPY, `${RestoreStatesTests.COPY}-wal`
  ];
  private static readonly KINDS: ReadonlyMap<string, readonly string[]> = new Map([
    [RestoreState.Asked, ["-", "-", "-hznt", "-t"]],
    [RestoreState.Moving, ["-ote", "-ote", "-cte", "-t"]],
    [RestoreState.Returning, ["-ote", "-ote", "-cte", "-t"]]
  ]);

  @TestMethod
  @TestData(RestoreState.Asked, true, true, "-o", "-o")
  @TestData(RestoreState.Asked, true, true, "-o", "te")
  @TestData(RestoreState.Asked, true, true, "te", "-o")
  @TestData(RestoreState.Asked, true, true, "te", "te")
  @TestData(RestoreState.Asked, true, false, "-ote", "-ote")
  @TestData(RestoreState.Moving, true, true, "-", "-")
  @TestData(RestoreState.Moving, true, true, "-", "o")
  @TestData(RestoreState.Moving, true, true, "-", "te")
  @TestData(RestoreState.Moving, true, true, "o", "-")
  @TestData(RestoreState.Moving, true, true, "o", "o")
  @TestData(RestoreState.Moving, true, true, "o", "te")
  @TestData(RestoreState.Moving, true, true, "c", "-")
  @TestData(RestoreState.Moving, true, true, "c", "o")
  @TestData(RestoreState.Moving, true, true, "c", "te")
  @TestData(RestoreState.Moving, true, true, "te", "-")
  @TestData(RestoreState.Moving, true, true, "te", "o")
  @TestData(RestoreState.Moving, true, true, "te", "te")
  @TestData(RestoreState.Moving, true, false, "-", "-")
  @TestData(RestoreState.Moving, true, false, "-", "o")
  @TestData(RestoreState.Moving, true, false, "-", "te")
  @TestData(RestoreState.Moving, true, false, "o", "-")
  @TestData(RestoreState.Moving, true, false, "o", "o")
  @TestData(RestoreState.Moving, true, false, "o", "te")
  @TestData(RestoreState.Moving, true, false, "c", "-")
  @TestData(RestoreState.Moving, true, false, "c", "o")
  @TestData(RestoreState.Moving, true, false, "c", "te")
  @TestData(RestoreState.Moving, true, false, "te", "-")
  @TestData(RestoreState.Moving, true, false, "te", "o")
  @TestData(RestoreState.Moving, true, false, "te", "te")
  @TestData(RestoreState.Moving, false, true, "-", "-o")
  @TestData(RestoreState.Moving, false, true, "-", "te")
  @TestData(RestoreState.Moving, false, true, "o", "-o")
  @TestData(RestoreState.Moving, false, true, "o", "te")
  @TestData(RestoreState.Moving, false, true, "c", "-o")
  @TestData(RestoreState.Moving, false, true, "c", "te")
  @TestData(RestoreState.Moving, false, true, "te", "-o")
  @TestData(RestoreState.Moving, false, true, "te", "te")
  @TestData(RestoreState.Returning, true, true, "-", "-")
  @TestData(RestoreState.Returning, true, true, "-", "o")
  @TestData(RestoreState.Returning, true, true, "-", "te")
  @TestData(RestoreState.Returning, true, true, "o", "-")
  @TestData(RestoreState.Returning, true, true, "o", "o")
  @TestData(RestoreState.Returning, true, true, "o", "te")
  @TestData(RestoreState.Returning, true, true, "c", "-")
  @TestData(RestoreState.Returning, true, true, "c", "o")
  @TestData(RestoreState.Returning, true, true, "c", "te")
  @TestData(RestoreState.Returning, true, true, "te", "-")
  @TestData(RestoreState.Returning, true, true, "te", "o")
  @TestData(RestoreState.Returning, true, true, "te", "te")
  @TestData(RestoreState.Returning, false, true, "-", "-o")
  @TestData(RestoreState.Returning, false, true, "-", "te")
  @TestData(RestoreState.Returning, false, true, "o", "-o")
  @TestData(RestoreState.Returning, false, true, "o", "te")
  @TestData(RestoreState.Returning, false, true, "c", "-o")
  @TestData(RestoreState.Returning, false, true, "c", "te")
  @TestData(RestoreState.Returning, false, true, "te", "-o")
  @TestData(RestoreState.Returning, false, true, "te", "te")
  public async keepsEveryFileAndNeverMixesTwoDatabasesFromAnyState(
    state: RestoreState, hasLog: boolean, isBackupGood: boolean, databases: string, logs: string): Promise<void> {
    using _traces = new ShortErrorsFixture();
    const seen = new Set<string>();
    const problems: string[] = [];
    let runs = 0;
    for (const files of RestoreStatesTests.combine([databases, logs, ...RestoreStatesTests.KINDS.get(state) ?? []])) {
      const steps = await RestoreStatesTests.tryAsync(state, files, hasLog, isBackupGood, "none", 0, problems, seen);
      runs++;
      if (files.includes("e") || (!hasLog && /^(?:.{2})*.o/u.test(files)))
        continue;
      for (let step = 1; step <= steps; step++)
        for (const disturbance of RestoreStatesTests.listDisturbances(state, files)) {
          await RestoreStatesTests.tryAsync(state, files, hasLog, isBackupGood, disturbance, step, problems, seen);
          runs++;
        }
    }

    const kinds = Map.groupBy(problems, t => t.split(": ")[1]);
    Assert.areEqual(String.empty, [...kinds.values()].map(t => `${t.length} times ${String(t[0])}`).join("\n"), `${problems.length} of ${runs}`);
    Assert.isTrue(runs > 100, String(runs));
  }

  @TestMethod
  @TestData(RestoreState.Moving, "restored")
  @TestData(RestoreState.Returning, "as it was")
  public async makesAFoundFolderAgainThatAPersonDeleted(state: RestoreState, expected: string): Promise<void> {
    const drive = await RestoreStatesTests.prepareAsync(state, state === RestoreState.Moving ? "t-ooc-" : "t-oo--", true);
    const theirs = drive.find(RestoreStatesTests.LIVE);
    const request = String(await drive.readAsync(`${RestoreStatesTests.LIVE}-restore`));
    drive.add(`${RestoreStatesTests.LIVE}-restore`, "request", `${request}found-1:live:${String(theirs?.print)}|||\n`);

    const outcome = await RestoreStatesTests.startAsync(drive, true, new Set());

    Assert.areEqual(expected, Object.isNull(outcome) ? "closed" : Object.isNull(outcome.failure) ? "restored" : "as it was");
    Assert.areEqual(theirs, drive.find(`${RestoreStatesTests.LIVE}-found-${RestoreStatesTests.STAMP}/notes.sqlite`));
  }

  @TestMethod
  @TestData(RestoreState.Asked, "ot----", true, "restored")
  @TestData(RestoreState.Asked, "oo----", true, "restored")
  @TestData(RestoreState.Asked, "oo----", false, "as it was")
  @TestData(RestoreState.Asked, "oo--h-", true, "restored")
  @TestData(RestoreState.Asked, "------", true, "restored")
  @TestData(RestoreState.Asked, "------", false, "closed")
  @TestData(RestoreState.Moving, "oo--c-", true, "restored")
  @TestData(RestoreState.Moving, "-oo-c-", true, "restored")
  @TestData(RestoreState.Moving, "--ooc-", true, "restored")
  @TestData(RestoreState.Moving, "ttooc-", true, "restored")
  @TestData(RestoreState.Moving, "c-oo--", true, "restored")
  @TestData(RestoreState.Moving, "ctoo--", true, "restored")
  @TestData(RestoreState.Moving, "ttoo--", true, "as it was")
  @TestData(RestoreState.Moving, "--oo--", true, "as it was")
  @TestData(RestoreState.Moving, "oo--c-", false, "as it was")
  @TestData(RestoreState.Moving, "-----t", true, "restored")
  @TestData(RestoreState.Returning, "-oo---", true, "as it was")
  @TestData(RestoreState.Returning, "tto---", true, "restored")
  @TestData(RestoreState.Returning, "ttoo--", true, "as it was")
  @TestData(RestoreState.Returning, "c-oo--", true, "as it was")
  @TestData(RestoreState.Returning, "tt-o--", true, "restored")
  public async endsWhereAPersonExpects(state: RestoreState, files: string, isBackupGood: boolean, expected: string): Promise<void> {
    const drive = await RestoreStatesTests.prepareAsync(state, files, true);

    let outcome: RestoreOutcome | null = null;
    for (let start = 0; start < 3 && Object.isNull(outcome); start++)
      outcome = await RestoreStatesTests.startAsync(drive, isBackupGood, new Set());

    const text = drive.files.get(RestoreStatesTests.LIVE)?.text;
    Assert.areEqual(expected, Object.isNull(outcome) ? "closed" : Object.isNull(outcome.failure) && text === "copy" ? "restored" : "as it was");
  }

  private static listDisturbances(state: RestoreState, files: string): readonly string[] {
    const listed = ["cut", "cut and tidied", "failure", "intruder at the target", "intruder as the database", "intruder as the log"];
    return state !== RestoreState.Asked && files.split("t").length > 2 ? listed : [...listed, "replaced", "edited"];
  }

  private static async tryAsync(
    state: RestoreState, files: string, hasLog: boolean, isBackupGood: boolean, disturbance: string, step: number,
    problems: string[], seen: Set<string>): Promise<number> {
    const drive = await RestoreStatesTests.prepareAsync(state, files, hasLog);
    const seeded = new Map(drive.files);
    const isIntruder = disturbance.startsWith("intruder");
    drive.disturbance = isIntruder ? "intruder" : String(disturbance.split(" ")[0]);
    drive.disturbedStep = step;
    drive.intruders = disturbance.endsWith("database") ? [RestoreStatesTests.LIVE] : disturbance.endsWith("log") ? [`${RestoreStatesTests.LIVE}-wal`] : [];
    let steps = 0;
    let outcome: RestoreOutcome | null = null;
    let before = String.empty;
    let isResting = false;
    const placed = new Map(seeded);
    const told = new Set<string>();
    for (let start = 1; start <= RestoreStatesTests.MOST_STARTS && Object.isNull(outcome) && !isResting; start++) {
      const started = drive.steps;
      const known = new Set(drive.files.values());
      outcome = await RestoreStatesTests.startAsync(drive, isBackupGood, told);
      if (start === 1)
        steps = drive.steps - started;
      for (const [name, file] of drive.files)
        if (file.owner === "intruder" && !known.has(file) && !placed.has(name))
          placed.set(name, file);
      if (drive.disturbance === "cut")
        drive.disturbance = "none";
      if (drive.isIdle || (start === 1 && disturbance === "cut and tidied" && !drive.tidy()))
        return steps;
      const after = RestoreStatesTests.describe(drive).replace(/\nAsked\n\d+ 7\n[\d ]*\n/u, "\nAsked\n");
      if (start === 1 && Object.isNull(outcome)) {
        const state = `${files} ${RestoreStatesTests.describeWhole(drive, placed, told)}`;
        if (seen.has(state))
          return steps;
        seen.add(state);
      }
      isResting = after === before;
      before = after;
    }
    const problem = Object.isNull(outcome) && !isResting ? "never ends" : RestoreStatesTests.findProblem(drive, hasLog, placed, outcome, told);
    if (!Object.isNull(problem))
      problems.push(`${files} ${disturbance} at ${step}: ${problem}: ${RestoreStatesTests.describe(drive)}`);
    return steps;
  }

  private static findProblem(drive: MemoryRestoreDriveFixture, hasLog: boolean, placed: ReadonlyMap<string, MemoryFileFixture>,
    outcome: RestoreOutcome | null, told: ReadonlySet<string>): string | null {
    const kept = new Set(drive.files.values());
    for (const [file, name] of drive.births)
      if (file.owner !== "request" && (file.owner !== "copy" || drive.edited.has(file)) && !drive.taken.has(file)
        && (!kept.has(file) || (file.version !== 1 && !drive.edited.has(file))))
        return `lost ${file.owner} of ${name}`;
    const sets = Map.groupBy([...drive.files].filter(([, file]) => file.owner !== "request"), ([name]) => RestoreStatesTests.baseOf(name));
    for (const [name, files] of sets) {
      const isMoved = files.some(([, file]) => RestoreStatesTests.baseOf(drive.births.get(file)) !== name);
      const isOneOwner = new Set(files.map(([, file]) => file.owner)).size === 1;
      const isOnePlace = new Set(files.map(([, file]) => RestoreStatesTests.baseOf(drive.births.get(file)))).size === 1;
      const isApart = files.some(([, file]) => file.owner === "old") && files.some(([, file]) => drive.late.has(file));
      const isOneSet = isOneOwner || (isOnePlace && !isApart);
      if (name !== RestoreStatesTests.LIVE && isMoved && !isOneSet && drive.taken.size === 0)
        return `mixed ${name}`;
      if (name.includes("-found-") && isMoved && !Object.isNull(outcome) && !told.has(path.posix.dirname(name)))
        return `untold ${name}`;
    }
    if (Object.isNull(outcome))
      return drive.files.has(`${RestoreStatesTests.LIVE}-restore`) ? null : "closed without its request";
    const live = drive.files.get(RestoreStatesTests.LIVE);
    const log = drive.files.get(`${RestoreStatesTests.LIVE}-wal`);
    if (Object.isUndefined(live))
      return "opens without a database";
    if (!told.has(RestoreStatesTests.FAILURE))
      return live.owner === "copy" && live.text === "copy" && Object.isUndefined(log) ? null : "opens something else than the restored database";
    const isUntouched = placed.get(RestoreStatesTests.LIVE) === live && placed.get(`${RestoreStatesTests.LIVE}-wal`) === log;
    if (isUntouched)
      return null;
    if (live.owner === "copy")
      return "opens the copy after a failure";
    return live.id === 1 ? log?.id === (hasLog ? 2 : undefined) ? null : "opens the old database with another log"
      : log?.owner === "old" ? "opens another database with the old log" : null;
  }

  private static baseOf(name: string | undefined): string {
    return String(name).replace(/-wal$/u, String.empty);
  }

  private static async startAsync(drive: MemoryRestoreDriveFixture, isBackupGood: boolean, told: Set<string>): Promise<RestoreOutcome | null> {
    const restore = new DatabaseRestore(
      RestoreStatesTests.LIVE, new MemoryRestoreSourceFixture(drive, isBackupGood), new AbortController().signal, new TextOutputFixture(), drive);
    try {
      const isAsked = drive.files.has(`${RestoreStatesTests.LIVE}-restore`);
      const outcome = await restore.runAsync();
      for (const folder of outcome.foundFolders)
        told.add(MemoryRestoreDriveFixture.nameOf(folder));
      if (isAsked && Object.isNull(outcome.failure))
        told.delete(RestoreStatesTests.FAILURE);
      if (!Object.isNull(outcome.failure))
        told.add(RestoreStatesTests.FAILURE);
      await restore.finishAsync();
      return outcome;
    }
    catch (error) {
      if (!(error instanceof RestoreUnfinishedException))
        throw error;
      return null;
    }
  }

  private static async prepareAsync(state: RestoreState, files: string, hasLog: boolean): Promise<MemoryRestoreDriveFixture> {
    const drive = new MemoryRestoreDriveFixture();
    drive.folders.add("/data");
    const old = new MemoryFileFixture(1, "old", "old");
    const log = new MemoryFileFixture(2, "old", "old log");
    const copy = new MemoryFileFixture(3, "copy", "copy");
    for (const [index, name] of RestoreStatesTests.PLACES.entries()) {
      const isLog = name.endsWith("-wal");
      const kind = files.charAt(index);
      if (kind === "o" && (!isLog || hasLog))
        drive.put(name, isLog ? log : old);
      if (kind === "c")
        drive.put(name, copy);
      if (kind === "h")
        drive.put(name, new MemoryFileFixture(3, "copy", "half"));
      if (kind === "z")
        drive.put(name, new MemoryFileFixture(3, "copy", String.empty));
      if (kind === "t")
        drive.add(name, `theirs ${path.posix.dirname(name)} ${String(index > 3)}`);
      if (kind === "n")
        drive.add(name, "theirs without content", String.empty);
      if (kind === "e")
        drive.add(name, `edited ${name}`);
    }
    if (state !== RestoreState.Asked)
      drive.folders.add(RestoreStatesTests.DAMAGED);
    const prints = new Map([[String.empty, old.print]]);
    if (hasLog)
      prints.set("-wal", log.print);
    const request = state === RestoreState.Asked
      ? new RestoreRequest(RestoreStatesTests.BACKUP, RestoreStatesTests.STAMP, state, copy.origin)
      : new RestoreRequest(RestoreStatesTests.BACKUP, RestoreStatesTests.STAMP, state, null, copy.print, new DatabaseSet(prints), "damaged-1");
    drive.add(`${RestoreStatesTests.LIVE}-restore`, "request", request.toString());
    if (state === RestoreState.Asked)
      drive.late.clear();
    return Promise.resolve(drive);
  }

  private static combine(kinds: readonly string[]): readonly string[] {
    return kinds.reduce<readonly string[]>((t, u) => t.flatMap(v => [...u].map(w => `${v}${w}`)), [String.empty]);
  }

  private static describeWhole(drive: MemoryRestoreDriveFixture, placed: ReadonlyMap<string, MemoryFileFixture>, told: ReadonlySet<string>): string {
    const files = [...drive.births].map(([file, name]) =>
      [file.id, name, file.owner, file.version, file.text, drive.edited.has(file), drive.taken.has(file), drive.late.has(file)].join());
    const places = [drive.files, placed].map(t => [...t].map(([name, file]) => `${name}=${file.id}`).sort().join());
    return [drive.steps < drive.disturbedStep ? drive.disturbance : String.empty, ...files.sort(), ...places, [...drive.folders].sort().join(), [...told].sort().join()].join("|");
  }

  private static describe(drive: MemoryRestoreDriveFixture): string {
    return [...drive.files]
      .map(([name, file]) => `${name.replace("/data/", String.empty)}=${file.owner === "request" ? file.text : `${file.id}/${file.owner}`}`)
      .sort().join(" ");
  }
}
