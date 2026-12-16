/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { ICheckedPath } from "../../src/interfaces/i-checked-path.js";
import type { IOpenedFileReader } from "../../src/interfaces/i-opened-file.reader.js";
import { OpenedFilePolicy } from "../../src/services/opened-file-policy.js";
import { LinkedPathsFixture } from "../fixtures/linked-paths.fixture.js";

@TestClass
export class OpenedFilePolicyTests {
  private static readonly UNREAD: IOpenedFileReader = { readAsync: () => Promise.reject(new Error("No file is read.")) };

  @TestMethod
  @TestData("/Noldova/report.pdf", "/Noldova/report.pdf", null)
  @TestData("/Noldova/REPORT.PDF", "/Noldova/REPORT.PDF", null)
  @TestData("/Noldova/linked.md", "/Noldova/notes.txt", null)
  @TestData("/Noldova/run.sh", "/Noldova/run.sh", "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.")
  @TestData("/Noldova/.pdf", "/Noldova/.pdf", "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.")
  @TestData("/Noldova/script.md", "/Noldova/script.sh", "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.")
  @TestData("/Noldova/notes.md", "/Noldova/notes.md", "the file is marked executable, so it never opens.")
  @TestData("/Noldova/folder.pdf", "/Noldova/folder.pdf", "the path isn't a regular file; a folder, or a link to one, isn't opened.")
  @TestData("/Noldova/missing.pdf", "/Noldova/missing.pdf", "no file can be read at the path.")
  @TestData("/Noldova/unresolved.pdf", "/Noldova/unresolved.pdf", "no file can be read at the path.")
  @TestData("Noldova/report.pdf", "Noldova/report.pdf", "the path isn't absolute; on Windows only a path on a drive, such as C:\\, is opened, never a network or device path.")
  public async opensOnlyAListedRegularFileThatIsNotExecutableOffWindows(file: string, path: string, refusal: string | null): Promise<void> {
    const paths = new LinkedPathsFixture("linux", {
      "/Noldova/report.pdf": LinkedPathsFixture.fileMode,
      "/Noldova/REPORT.PDF": LinkedPathsFixture.fileMode,
      "/Noldova/linked.md": "notes.txt",
      "/Noldova/notes.txt": LinkedPathsFixture.fileMode,
      "/Noldova/script.md": LinkedPathsFixture.fileMode,
      "/Noldova/notes.md": 0o100744,
      "/Noldova/folder.pdf": LinkedPathsFixture.folderMode,
      "/Noldova/unresolved.pdf": LinkedPathsFixture.fileMode
    }, { "/Noldova/script.md": "/Noldova/script.sh", "/Noldova/unresolved.pdf": null });

    const checked = await OpenedFilePolicy.checkAsync(file, "linux", paths, OpenedFilePolicyTests.UNREAD);

    Assert.areEqual(JSON.stringify({ path, refusal }), JSON.stringify(checked));
  }

  @TestMethod
  @TestData("C:\\Noldova\\notes.txt", "C:\\Noldova\\notes.txt", null)
  @TestData("C:\\Noldova\\report.pdf:hidden.pdf", "C:\\Noldova\\report.pdf:hidden.pdf", "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.")
  @TestData("C:\\Noldova\\run.exe", "C:\\Noldova\\run.exe", "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.")
  @TestData("C:\\Noldova\\shared.pdf", "\\\\server\\share\\report.pdf", "a link in the path leads to a network or device path, which is never opened.")
  @TestData("Z:\\Noldova\\report.pdf", "\\\\server\\share\\Noldova\\report.pdf", "the path isn't absolute; on Windows only a path on a drive, such as C:\\, is opened, never a network or device path.")
  @TestData("\\\\server\\share\\report.pdf", "\\\\server\\share\\report.pdf", "the path isn't absolute; on Windows only a path on a drive, such as C:\\, is opened, never a network or device path.")
  public async opensOnWindowsWhateverTheExecuteBitsButNoStreamNorNetworkPath(file: string, path: string, refusal: string | null): Promise<void> {
    const paths = new LinkedPathsFixture("win32", {
      "C:\\Noldova\\notes.txt": 0o100755,
      "C:\\Noldova\\report.pdf:hidden.pdf": LinkedPathsFixture.fileMode,
      "C:\\Noldova\\run.exe": LinkedPathsFixture.fileMode,
      "C:\\Noldova\\shared.pdf": "\\\\server\\share\\report.pdf",
      "Z:\\Noldova\\report.pdf": LinkedPathsFixture.fileMode
    }, { "Z:\\Noldova\\report.pdf": "\\\\server\\share\\Noldova\\report.pdf" });

    const checked = await OpenedFilePolicy.checkAsync(file, "win32", paths, OpenedFilePolicyTests.UNREAD);

    Assert.areEqual(JSON.stringify({ path, refusal }), JSON.stringify(checked));
    Assert.isFalse(paths.looked.some(t => t.startsWith("\\\\")), paths.looked.join(" "));
  }

  @TestMethod
  @TestData("/Noldova/run.sh")
  @TestData("/Noldova/report")
  @TestData("/Noldova/\u0000report.pdf")
  public async looksAtNoFileForAPathItRefusesByItsText(file: string): Promise<void> {
    const paths = new LinkedPathsFixture("linux", { [file]: LinkedPathsFixture.fileMode });

    const checked = await OpenedFilePolicy.checkAsync(file, "linux", paths, OpenedFilePolicyTests.UNREAD);

    Assert.isNotNull(checked.refusal);
    Assert.areEqual(0, paths.looked.length);
  }

  @TestMethod
  @TestData("%PDF-1.7", null)
  @TestData("PK\u0003\u0004", null)
  @TestData("Plans for spring", null)
  @TestData("#", null)
  @TestData("", null)
  @TestData("#!/bin/sh", "the file holds a program or a script, so it never opens.")
  @TestData("#!", "the file holds a program or a script, so it never opens.")
  @TestData("MZ\u0090\u0000", "the file holds a program or a script, so it never opens.")
  @TestData("\u007fELF", "the file holds a program or a script, so it never opens.")
  public async decidesByAFilesFirstBytesOnAMacDriveThatStoresNoPermissions(text: string, refusal: string | null): Promise<void> {
    Assert.areEqual(refusal, await OpenedFilePolicyTests.findRefusalAsync("darwin", true, Buffer.from(text, "latin1")));
  }

  @TestMethod
  @TestData("feedface")
  @TestData("cefaedfe")
  @TestData("feedfacf")
  @TestData("cffaedfe")
  @TestData("cafebabe")
  @TestData("bebafeca")
  @TestData("cafebabf")
  @TestData("bfbafeca")
  public async refusesEachFormOfAMacProgramOnADriveThatStoresNoPermissions(start: string): Promise<void> {
    Assert.areEqual("the file holds a program or a script, so it never opens.", await OpenedFilePolicyTests.findRefusalAsync("darwin", true, Buffer.from(start, "hex")));
  }

  @TestMethod
  @TestData("darwin", false)
  @TestData("linux", true)
  public async refusesAnExecutableDocumentOnADriveThatStoresPermissionsAndAnywhereOnLinux(platform: string, storesNoPermissions: boolean): Promise<void> {
    Assert.areEqual("the file is marked executable, so it never opens.", await OpenedFilePolicyTests.findRefusalAsync(platform, storesNoPermissions, Buffer.from("%PDF")));
  }

  @TestMethod
  public async readsOnlyTheFileTheLinksLeadToAndRefusesOneItCannotRead(): Promise<void> {
    const read: string[] = [];
    const paths = new LinkedPathsFixture("darwin", { "/Drive/linked.pdf": "/Stick/report.pdf", "/Stick/report.pdf": 0o100700 }, { "/Stick/report.pdf": "/Volumes/Stick/report.pdf" });
    const check = (bytes: Uint8Array | null): Promise<ICheckedPath> => OpenedFilePolicy.checkAsync("/Drive/linked.pdf", "darwin", paths, {
      readAsync: t => {
        read.push(t);
        return Object.isNull(bytes) ? Promise.reject(new Error("EACCES")) : Promise.resolve({ storesNoPermissions: true, bytes });
      }
    });

    const opened = await check(Buffer.from("%PDF"));
    const unreadable = await check(null);

    Assert.areEqual(JSON.stringify({ path: "/Volumes/Stick/report.pdf", refusal: null }), JSON.stringify(opened));
    Assert.areEqual(JSON.stringify({ path: "/Volumes/Stick/report.pdf", refusal: "the file is marked executable, so it never opens." }), JSON.stringify(unreadable));
    Assert.areEqual("/Volumes/Stick/report.pdf,/Volumes/Stick/report.pdf", read.join(","));
  }

  @TestMethod
  public async readsNoFileThatIsNotMarkedExecutableOrWhoseNameIsRefused(): Promise<void> {
    const paths = new LinkedPathsFixture("darwin", { "/Stick/report.pdf": LinkedPathsFixture.fileMode, "/Stick/run.command": 0o100700 });
    const read: string[] = [];
    const reader: IOpenedFileReader = {
      readAsync: t => {
        read.push(t);
        return Promise.resolve({ storesNoPermissions: true, bytes: Buffer.alloc(0) });
      }
    };

    const answers = [await OpenedFilePolicy.checkAsync("/Stick/report.pdf", "darwin", paths, reader), await OpenedFilePolicy.checkAsync("/Stick/run.command", "darwin", paths, reader)];

    Assert.areEqual("true,false", answers.map(t => Object.isNull(t.refusal)).join(","));
    Assert.areEqual(0, read.length);
  }

  private static async findRefusalAsync(platform: string, storesNoPermissions: boolean, bytes: Uint8Array): Promise<string | null> {
    const paths = new LinkedPathsFixture(platform, { "/Stick/report.pdf": 0o100700 });
    return (await OpenedFilePolicy.checkAsync("/Stick/report.pdf", platform, paths, { readAsync: () => Promise.resolve({ storesNoPermissions, bytes }) })).refusal;
  }
}
