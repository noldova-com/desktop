/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { UserNamespaces } from "../../../src/services/desktop/user-namespaces.js";
import { ScriptedRunnerFixture } from "../../fixtures/scripted-runner.fixture.js";

@TestClass
export class UserNamespacesTests {
  @TestMethod
  public async findsNoRefusalWhenEverySettingAllowsThemOrIsAbsentAsync(): Promise<void> {
    const hosts: readonly Readonly<Record<string, string>>[] = [
      {},
      { "/proc/sys/kernel/apparmor_restrict_unprivileged_userns": "0\n", "/proc/sys/kernel/unprivileged_userns_clone": "1\n", "/proc/sys/user/max_user_namespaces": "63432\n" }
    ];

    for (const host of hosts)
      Assert.isNull(await UserNamespaces.findRefusalAsync(t => Promise.resolve(host[t] ?? null)), JSON.stringify(host));
  }

  @TestMethod
  public async namesTheFirstSettingThatRefusesThemAsync(): Promise<void> {
    const cases: readonly (readonly [Readonly<Record<string, string>>, string])[] = [
      [{ "/proc/sys/kernel/apparmor_restrict_unprivileged_userns": "1\n", "/proc/sys/user/max_user_namespaces": "0\n" }, "/proc/sys/kernel/apparmor_restrict_unprivileged_userns is 1"],
      [{ "/proc/sys/kernel/unprivileged_userns_clone": "0\n" }, "/proc/sys/kernel/unprivileged_userns_clone is 0"],
      [{ "/proc/sys/user/max_user_namespaces": "0" }, "/proc/sys/user/max_user_namespaces is 0"]
    ];

    for (const [host, refusal] of cases)
      Assert.areEqual(refusal, await UserNamespaces.findRefusalAsync(t => Promise.resolve(host[t] ?? null)));
  }

  @TestMethod
  public async entersOnlyWhenTheLaunchersProbeSucceedsAsync(): Promise<void> {
    const calls: string[] = [];
    const runs: readonly (() => Promise<number | null>)[] = [
      () => Promise.resolve(0),
      () => Promise.resolve(1),
      () => Promise.resolve(null),
      () => Promise.reject(new BuildException("\"unshare\" could not start."))
    ];

    const results: boolean[] = [];
    for (const run of runs)
      results.push(await UserNamespaces.canEnterAsync((command, commandArguments) => {
        calls.push([command, ...commandArguments].join(" "));
        return run();
      }));

    Assert.areEqual("true,false,false,false", results.join(","));
    Assert.areEqual("unshare -Ur true", [...new Set(calls)].join("|"));
  }

  @TestMethod
  public async asksFromTheProgramStartedAsNodeAsync(): Promise<void> {
    const calls: string[] = [];

    const entered = await UserNamespaces.canProgramEnterAsync("/app/sample-app", { PATH: "/usr/bin" }, (command, commandArguments, environment) => {
      calls.push(`${command} ${commandArguments.slice(2).join(" ")} ${environment["ELECTRON_RUN_AS_NODE"] ?? "unset"} ${environment["PATH"] ?? "unset"}`);
      return Promise.resolve(0);
    });

    Assert.isTrue(entered);
    Assert.areEqual("/app/sample-app unshare -Ur true 1 /usr/bin", calls.join("|"));
  }

  @TestMethod
  public async probesTheProgramWithTheRunnerInTheFolderWithinTheLimitAsync(): Promise<void> {
    const codes = [0, 1];
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(codes.shift() ?? 1, String.empty, String.empty));
    const probe = UserNamespaces.createProgramProbe(runner, "/work", { PATH: "/usr/bin" });

    const answers = [await probe("/app/sample-app"), await probe("/app/sample-app")];

    Assert.areEqual("true,false", answers.join(","));
    Assert.areEqual("sample-app unshare -Ur true", [...new Set(runner.captured.map(t => t.replace(/ -e .* unshare/, " unshare")))].join("|"));
    Assert.areEqual("/work,/work", runner.folders.join(","));
    Assert.areEqual(JSON.stringify({ PATH: "/usr/bin", ELECTRON_RUN_AS_NODE: "1" }), JSON.stringify(runner.environments.at(-1)));
  }

  @TestMethod
  public async passesOnTheProbesExitCodeOrOneWhenTheProbeCannotStartAsync(): Promise<void> {
    const probes: readonly (readonly string[])[] = [[process.execPath, "-e", "process.exit(3)"], [process.execPath, "-e", "process.exit(0)"], ["no-such-namespace-probe"]];
    const codes: (number | null)[] = [];

    for (const probe of probes)
      await UserNamespaces.canProgramEnterAsync(process.execPath, process.env, (command, commandArguments, environment) => {
        const run = spawnSync(command, [...commandArguments.slice(0, 2), ...probe], { env: { ...environment } });
        codes.push(run.status);
        return Promise.resolve(run.status);
      });

    Assert.areEqual("3,0,1", codes.join(","));
  }

  @TestMethod
  public async throwsAProbeFailureThatIsNotTheProcesssOwnAsync(): Promise<void> {
    const error = await Assert.throwsAsync(() => UserNamespaces.canEnterAsync(() => Promise.reject(new RangeError("broken"))), RangeError);

    Assert.areEqual("broken", error.message);
  }
}
