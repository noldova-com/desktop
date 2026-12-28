/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DataDirectory, DiagnosticRedactor, FolderCreation } from "@noldova/desktop.runtime";

import { KeptMainProcessLog } from "../../src/services/kept-main-process-log.js";
import { MainProcessLog } from "../../src/services/main-process-log.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";

@TestClass
export class KeptMainProcessLogTests {
  @TestMethod
  public async putsEveryLineInTheFileAlsoOneWrittenBeforeItOpensOnceItIsFlushed(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-kept-main-process-log-");
    try {
      const directory = new DataDirectory(path.join(folder, "data"));
      await mkdir(directory.root);
      const log = new MainProcessLog(directory, new FakeMainProcessEnvironment("linux").errorOutput, new DiagnosticRedactor(folder), () => new Date("2026-10-02T23:40:01.250Z"));
      const kept = new KeptMainProcessLog(log);

      kept.write("Before the file.");
      await log.openAsync();
      kept.write("In the file.");
      kept.flush();

      Assert.areEqual("2026-10-02T23:40:01.250Z Before the file.\n2026-10-02T23:40:01.250Z In the file.\n", await readFile(directory.mainProcessLog, "utf8"));
      await log.closeAsync();
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
