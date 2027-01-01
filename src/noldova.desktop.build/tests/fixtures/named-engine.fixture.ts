/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { EngineSelection } from "../../src/services/desktop/engine-selection.js";
import { ContentHash } from "../../src/services/packages/content-hash.js";
import { FolderCreation } from "../../src/services/files/folder-creation.js";
import { SourceTreeFixture } from "./source-tree.fixture.js";
import { type IZipEntry, ZipArchiveFixture } from "./zip-archive.fixture.js";

export class NamedEngineFixture implements AsyncDisposable {
  public static readonly VERSION: string = "44.9.1+sample";
  public static readonly URL: string = "https://example.com/v{version}/electron-v{version}-{target}.zip";
  public static readonly ADDRESS: string = "https://example.com/v44.9.1%2Bsample/electron-v44.9.1%2Bsample-linux-x64.zip";

  private readonly tree: SourceTreeFixture;
  private readonly platform: string;
  private readonly architecture: string;

  public readonly archive: Buffer;
  public readonly checksum: string;
  public readonly requests: string[] = [];

  private constructor(tree: SourceTreeFixture, archive: Buffer, platform: string, architecture: string) {
    this.tree = tree;
    this.platform = platform;
    this.architecture = architecture;
    this.archive = archive;
    this.checksum = ContentHash.ofBytes(archive);
  }

  public static async createAsync(entries: readonly IZipEntry[] = NamedEngineFixture.listEntries(), platform: string = "linux", architecture: string = "x64"): Promise<NamedEngineFixture> {
    const tree = await SourceTreeFixture.createAsync({ "node_modules/electron/package.json": JSON.stringify({ name: "electron", version: "44.9.1" }) });
    const fixture = new NamedEngineFixture(tree, ZipArchiveFixture.create(entries), platform, architecture);
    await fixture.nameAsync({ version: NamedEngineFixture.VERSION, url: NamedEngineFixture.URL, checksums: { [`${platform}-${architecture}`]: fixture.checksum } });
    return fixture;
  }

  public static listEntries(version: string = NamedEngineFixture.VERSION, program: Buffer = NamedEngineFixture.elf(62), file: string = "electron", license: string = "license"): readonly IZipEntry[] {
    return [
      { name: file, content: program, mode: 0o100755 },
      { name: "version", content: version },
      { name: "LICENSE", content: license },
      { name: "LICENSES.chromium.html", content: license }
    ];
  }

  public static elf(machine: number): Buffer {
    const header = Buffer.alloc(64);
    header.writeUInt32LE(0x464c457f, 0);
    header[4] = 2;
    header[5] = 1;
    header.writeUInt16LE(machine, 18);
    return header;
  }

  public static pe(machine: number): Buffer {
    const file = Buffer.alloc(0x100);
    file.write("MZ", 0, "latin1");
    file.writeUInt32LE(0x80, 0x3c);
    file.write("PE", 0x80, "latin1");
    file.writeUInt16LE(machine, 0x84);
    return file;
  }

  public static mach(processor: number): Buffer {
    const header = Buffer.alloc(64);
    header.writeUInt32LE(0xfeedfacf, 0);
    header.writeUInt32LE(processor, 4);
    return header;
  }

  public get path(): string {
    return this.tree.path;
  }

  public get engines(): string {
    return path.join(this.tree.path, "_build", "electron");
  }

  public readonly download: typeof fetch = address => {
    this.requests.push(String(address));
    return Promise.resolve(new Response(new Uint8Array(this.archive)));
  };

  public async nameAsync(entry: unknown): Promise<void> {
    await this.tree.writeAsync({ "package.json": JSON.stringify({ name: "sample-app", version: "1.2.3", desktop: { electron: entry } }) });
  }

  public selectAsync(): Promise<EngineSelection> {
    return EngineSelection.readAsync(this.tree.path, this.platform, this.architecture);
  }

  public async writeAsync(files: Readonly<Record<string, string>>): Promise<void> {
    await this.tree.writeAsync(files);
  }

  public async makeFolderAsync(folder: string): Promise<void> {
    await FolderCreation.createAsync(folder);
  }

  public async removeAsync(folder: string): Promise<void> {
    await rm(folder, { recursive: true, force: true });
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.tree[Symbol.asyncDispose]();
  }
}
