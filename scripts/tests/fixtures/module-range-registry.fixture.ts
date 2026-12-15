/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ModuleRangeRegistryFixture {
  public readonly fields: Readonly<Record<string, object>>;
  public readonly versions: Readonly<Record<string, readonly string[]>>;
  public readonly failing: readonly string[];
  public readonly newest: Readonly<Record<string, string>>;
  public readonly forced: Readonly<Record<string, string>>;

  public constructor(fields: Readonly<Record<string, object>>, versions: Readonly<Record<string, readonly string[]>> = {}, failing: readonly string[] = [],
    newest: Readonly<Record<string, string>> = {}, forced: Readonly<Record<string, string>> = {}) {
    this.fields = fields;
    this.versions = versions;
    this.failing = failing;
    this.newest = newest;
    this.forced = forced;
  }

  public get published(): ReadonlyMap<string, string> {
    return new Map(Object.entries(this.versions).filter(([, versions]) => versions.length > 0).map(([name, versions]) => {
      const releases = versions.map(version => ({ name, version, ...this.fields[`${name}@${version}`] ?? this.fields[name] }));
      return [name, JSON.stringify(releases.length === 1 ? releases[0] : releases)];
    }));
  }
}
