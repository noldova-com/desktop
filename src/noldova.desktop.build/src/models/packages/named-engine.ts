/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import { PackageTarget } from "../packaging/package-target.ts";
import { Resources } from "../../resources.ts";

export class NamedEngine {
  public readonly version: string;
  public readonly url: string;
  public readonly checksums: ReadonlyMap<string, string>;

  public constructor(version: string, url: string, checksums: ReadonlyMap<string, string>) {
    const targets = PackageTarget.listAll().map(t => t.addonTarget);
    const tokens: readonly string[] = url.match(Resources.engineUrlTokenPattern) ?? [];
    const namesEach = tokens.includes(Resources.engineVersionToken) && tokens.includes(Resources.engineTargetToken);
    NamedEngine.require(Resources.engineVersionPattern.test(version), Resources.engineVersionField, Resources.engineVersionExpected);
    NamedEngine.require(tokens.every(t => t === Resources.engineVersionToken || t === Resources.engineTargetToken) && (namesEach || tokens.length === 0),
      Resources.engineUrlField, Resources.engineUrlTokensExpected);
    NamedEngine.require(NamedEngine.isSecure(NamedEngine.fill(url, version, String(targets[0]))), Resources.engineUrlField, Resources.engineUrlExpected);
    NamedEngine.require(checksums.size > 0 && [...checksums].every(([target, checksum]) => targets.includes(target) && Resources.sourceFileSha256Pattern.test(checksum)),
      Resources.engineChecksumsField, Resources.formatEngineChecksumsExpected(targets));
    NamedEngine.require(namesEach || checksums.size === 1, Resources.engineChecksumsField, Resources.engineOneChecksumExpected);

    this.version = version;
    this.url = url;
    this.checksums = checksums;
  }

  public static read(entry: JsonReader): NamedEngine {
    const unknown = Object.keys(entry.toJson()).find(t => !Resources.engineFields.includes(t));
    if (!Object.isUndefined(unknown))
      throw new BuildException(Resources.formatEngineFieldUnknown(unknown, Resources.engineFields));
    const checksums = entry.hasField(Resources.engineChecksumsField) ? entry.readValue(Resources.engineChecksumsField) : null;
    return new NamedEngine(NamedEngine.readText(entry, Resources.engineVersionField), NamedEngine.readText(entry, Resources.engineUrlField),
      new Map(Object.isPlainObject(checksums) ? Object.entries(checksums).map(([target, checksum]) => [target, Object.isString(checksum) ? checksum : String.empty]) : []));
  }

  public static isSecure(address: string): boolean {
    if (!URL.canParse(address) || Resources.engineUrlRefusedPattern.test(address))
      return false;
    const { protocol, username, password } = new URL(address);
    return protocol === Resources.secureProtocol && username.length === 0 && password.length === 0;
  }

  public findChecksum(target: string): string {
    const checksum = this.checksums.get(target);
    if (Object.isUndefined(checksum))
      throw new BuildException(Resources.formatEngineTargetMissing(target, [...this.checksums.keys()]));
    return checksum;
  }

  public formatAddress(target: string): string {
    return NamedEngine.fill(this.url, this.version, target);
  }

  private static fill(url: string, version: string, target: string): string {
    return url.replaceAll(Resources.engineVersionToken, encodeURIComponent(version)).replaceAll(Resources.engineTargetToken, target);
  }

  private static readText(entry: JsonReader, field: string): string {
    const value = entry.hasField(field) ? entry.readValue(field) : null;
    return Object.isString(value) ? value : String.empty;
  }

  private static require(isValid: boolean, field: string, expected: string): void {
    if (!isValid)
      throw new BuildException(Resources.formatEngineFieldInvalid(field, expected));
  }
}
