/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { OpenedFileStart } from "../../src/models/opened-file-start.js";
import { OpenedFilePolicy } from "../../src/services/opened-file-policy.js";
import { LinkedPathsFixture } from "../fixtures/linked-paths.fixture.js";
import { OpenedFileReaderFixture } from "../fixtures/opened-file-reader.fixture.js";

@TestClass
export class OpenedFilePolicyTests {
  private static readonly UNREAD: OpenedFileReaderFixture = new OpenedFileReaderFixture(null);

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
    const paths = new LinkedPathsFixture("darwin", { "/Drive/linked.pdf": "/Stick/report.pdf", "/Stick/report.pdf": 0o100700 }, { "/Stick/report.pdf": "/Volumes/Stick/report.pdf" });
    const readable = new OpenedFileReaderFixture(new OpenedFileStart(true, Buffer.from("%PDF"), true));
    const unreadable = new OpenedFileReaderFixture(null);

    const opened = await OpenedFilePolicy.checkAsync("/Drive/linked.pdf", "darwin", paths, readable);
    const refused = await OpenedFilePolicy.checkAsync("/Drive/linked.pdf", "darwin", paths, unreadable);

    Assert.areEqual(JSON.stringify({ path: "/Volumes/Stick/report.pdf", refusal: null }), JSON.stringify(opened));
    Assert.areEqual(JSON.stringify({ path: "/Volumes/Stick/report.pdf", refusal: "the file is marked executable, so it never opens." }), JSON.stringify(refused));
    Assert.areEqual("/Volumes/Stick/report.pdf,/Volumes/Stick/report.pdf", [...readable.read, ...unreadable.read].join(","));
  }

  @TestMethod
  public async readsNoFileThatIsNotMarkedExecutableOrWhoseNameIsRefused(): Promise<void> {
    const paths = new LinkedPathsFixture("darwin", { "/Stick/report.pdf": LinkedPathsFixture.fileMode, "/Stick/run.command": 0o100700 });
    const reader = new OpenedFileReaderFixture(new OpenedFileStart(true, Buffer.alloc(0), true));

    const answers = [await OpenedFilePolicy.checkAsync("/Stick/report.pdf", "darwin", paths, reader), await OpenedFilePolicy.checkAsync("/Stick/run.command", "darwin", paths, reader)];

    Assert.areEqual("true,false", answers.map(t => Object.isNull(t.refusal)).join(","));
    Assert.areEqual(0, reader.read.length);
  }

  @TestMethod
  public async refusesADocumentThatChangedWhileItWasRead(): Promise<void> {
    Assert.areEqual("the file changed while it was checked, so it doesn't open; ask again once it is saved.",
      await OpenedFilePolicyTests.findRefusalAsync("darwin", true, Buffer.from("%PDF"), false));
  }

  private static async findRefusalAsync(platform: string, storesNoPermissions: boolean, bytes: Uint8Array, isUnchanged: boolean = true): Promise<string | null> {
    const paths = new LinkedPathsFixture(platform, { "/Stick/report.pdf": 0o100700 });
    return (await OpenedFilePolicy.checkAsync("/Stick/report.pdf", platform, paths, new OpenedFileReaderFixture(new OpenedFileStart(storesNoPermissions, bytes, isUnchanged)))).refusal;
  }
}
