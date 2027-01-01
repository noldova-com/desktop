/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { NamedEngine } from "../../../src/models/packages/named-engine.js";

@TestClass
export class NamedEngineTests {
  private static readonly SUM: string = "0123456789abcdef".repeat(4);
  private static readonly URL: string = "https://example.com/v{version}/electron-v{version}-{target}.zip";
  private static readonly TOKENS: string = "url must be an address with both {version} and {target} in it, or with neither, and with no other name in braces.";
  private static readonly SECURE: string = "url must be an https address without spaces, a user name or a password.";
  private static readonly EXACT: string = "version must be one exact version, such as 1.2.3 or 1.2.3+build, without a range or a leading v.";
  private static readonly SUMS: string = "checksums must be an object with a SHA-256 of 64 small hex digits for at least one of ";

  @TestMethod
  public readsAnEntryAndFillsItsAddress(): void {
    const engine = NamedEngineTests.read({});

    Assert.areEqual("45.5.0+build.7", engine.version);
    Assert.areEqual(`https://example.com/v45.5.0%2Bbuild.7/electron-v45.5.0%2Bbuild.7-win32-x64.zip`, engine.formatAddress("win32-x64"));
    Assert.areEqual(NamedEngineTests.SUM, engine.findChecksum("win32-x64"));
  }

  @TestMethod
  public takesOneFixedFileForOneTarget(): void {
    const engine = NamedEngineTests.read({ url: "https://example.com/electron.zip", checksums: { "linux-arm64": NamedEngineTests.SUM } });

    Assert.areEqual("https://example.com/electron.zip", engine.formatAddress("linux-arm64"));
  }

  @TestMethod
  public refusesATargetWithoutAChecksum(): void {
    const error = Assert.throws(() => NamedEngineTests.read({}).findChecksum("linux-x64"), BuildException);

    Assert.areEqual("desktop.electron has no checksum for linux-x64, only for win32-x64, darwin-arm64, so the app can't be built for it.", error.message);
  }

  @TestMethod
  @TestData("version", "^45.5.0", "EXACT")
  @TestData("version", "45.5", "EXACT")
  @TestData("version", "45.x", "EXACT")
  @TestData("version", "latest", "EXACT")
  @TestData("version", "v45.5.0", "EXACT")
  @TestData("version", "045.5.0", "EXACT")
  @TestData("version", "45.5.0 ", "EXACT")
  @TestData("version", 45, "EXACT")
  @TestData("version", null, "EXACT")
  @TestData("url", "https://example.com/{version}.zip", "TOKENS")
  @TestData("url", "https://example.com/{target}.zip", "TOKENS")
  @TestData("url", "https://example.com/{version}/{target}/{arch}.zip", "TOKENS")
  @TestData("url", "https://example.com/{version}/{target}/{.zip", "SECURE")
  @TestData("url", "http://example.com/{version}/{target}.zip", "SECURE")
  @TestData("url", "https://person@example.com/{version}/{target}.zip", "SECURE")
  @TestData("url", "https://:word@example.com/{version}/{target}.zip", "SECURE")
  @TestData("url", "https://example.com/a b/{version}/{target}.zip", "SECURE")
  @TestData("url", "{version}{target}", "SECURE")
  @TestData("url", null, "SECURE")
  @TestData("checksums", null, "SUMS")
  @TestData("checksums", "none", "SUMS")
  @TestData("checksums", "{}", "SUMS")
  @TestData("checksums", "{\"linux-riscv64\":\"SUM\"}", "SUMS")
  @TestData("checksums", "{\"linux-x64\":\"abc\"}", "SUMS")
  @TestData("checksums", "{\"linux-x64\":7}", "SUMS")
  @TestData("checksums", "{\"linux-x64\":[\"SUM\"]}", "SUMS")
  public refusesAFieldOfAnotherForm(field: string, value: string | number | null, expected: "EXACT" | "TOKENS" | "SECURE" | "SUMS"): void {
    const isObject = Object.isString(value) && value.startsWith("{\"") || value === "{}";
    const given: unknown = isObject ? JSON.parse(String(value).replace("SUM", NamedEngineTests.SUM)) : value;

    const error = Assert.throws(() => NamedEngineTests.read({ [field]: given }), BuildException);

    Assert.isTrue(error.message.startsWith(`The root package.json's desktop.electron.${NamedEngineTests[expected]}`), error.message);
  }

  @TestMethod
  public refusesSeveralTargetsForOneFixedFile(): void {
    const error = Assert.throws(() => NamedEngineTests.read({ url: "https://example.com/electron.zip" }), BuildException);

    Assert.areEqual("The root package.json's desktop.electron.checksums must be one target's checksum, since the url names one file.", error.message);
  }

  @TestMethod
  public refusesAFieldItDoesNotKnow(): void {
    const error = Assert.throws(() => NamedEngineTests.read({ mirror: "https://example.com" }), BuildException);

    Assert.areEqual("The root package.json's desktop.electron holds mirror, which it has no use for; it takes version, url, checksums.", error.message);
  }

  private static read(changes: Readonly<Record<string, unknown>>): NamedEngine {
    return NamedEngine.read(JsonReader.parse(JSON.stringify({
      version: "45.5.0+build.7", url: NamedEngineTests.URL, checksums: { "win32-x64": NamedEngineTests.SUM, "darwin-arm64": NamedEngineTests.SUM }, ...changes
    })));
  }
}
