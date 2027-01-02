# Noldova Desktop

[![Build and test](https://github.com/noldova-com/desktop/actions/workflows/build-and-test.yml/badge.svg?branch=main)](https://github.com/noldova-com/desktop/actions/workflows/build-and-test.yml)
[![npm](https://badgen.net/npm/v/@noldova/desktop.runtime)](https://www.npmjs.com/package/@noldova/desktop.runtime)
[![License: MIT](https://badgen.net/static/license/MIT/blue)](LICENSE)

Noldova Desktop is the shell that Noldova's desktop apps are built on, on top of Electron.
It provides the window and the workspace, the runtime that hosts modules, the command line, and the tooling that builds, tests, packages and releases an app.
Noldova Desktop names no module.
[documents/ARCHITECTURE.md](documents/ARCHITECTURE.md) says how it is built and what it leaves to apps and modules.

It targets Windows, macOS and Linux on x64 and ARM64.
Every package is at `0.0.x` for now, and its API may change from one version to the next.
To report a bug or ask for a change, open an issue in this repository, as the organization's [contributing guide](https://github.com/noldova-com/.github/blob/main/CONTRIBUTING.md) says.
Report a security problem privately, as its [security policy](https://github.com/noldova-com/.github/blob/main/SECURITY.md) says.

## Getting started

An app is a folder with a `desktop` section in its `package.json`, its window app in a folder under `src/` whose name ends in `.window.app`, and its modules.
It installs the build as a dev dependency, and Electron at the version the package names as its peer:

```bash
npm install --save-dev --save-exact @noldova/desktop.build
```

The package's bin, `noldova-desktop-build`, then builds the app, starts it in development and packages it.
[documents/BUILD.md](documents/BUILD.md) says what an app declares, and [documents/MODULES.md](documents/MODULES.md) what a module declares and what it can contribute.

| Package | What it is |
|---|---|
| [`desktop.protocol`](src/noldova.desktop.protocol) | The local protocol between the parts. |
| [`desktop.runtime`](src/noldova.desktop.runtime) | The runtime, which hosts modules' runtime parts and keeps state. |
| [`desktop.electron`](src/noldova.desktop.electron) | The main process and its preload. |
| [`desktop.window`](src/noldova.desktop.window) | The window's interface in Angular. |
| [`desktop.cli`](src/noldova.desktop.cli) | The command line. |
| [`desktop.build`](src/noldova.desktop.build) | The app build. |

## Building from source

```bash
npm ci
npm run build
npm test
```

`npm ci` installs the exact versions the lockfile records, `npm run build` builds every package, and `npm test` runs every check but the [end-to-end specs](#end-to-end-specs), which `npm run test:ui` runs.
Context's packages, `@noldova/context.*`, and the interface kit, `@noldova/ui.components.angular`, come from the public npm registry.

## Starting an app in development

From a clean checkout, these three commands show the app:

```bash
npm ci
npm run build -- --test
npm start
```

`npm run build -- --test` builds the test build: every package, and the fixture modules in `src/noldova.desktop.electron/tests/e2e/fixtures/modules`, so the window has modules to show, with the modules from packages in its `packages` folder; `--without <module id>` leaves a module out, and `--document-tabs`, with `--output`, shows the document tabs in the window row as an app's `titleBarDocumentTabs` does, while `--browser-tabs`, in its place, shows them in the browser style, as an app's `titleBarTabStyle` of `"browser"` does, without the Panel actions, the left dock's button, Back, Forward, Settings and the status bar, as its `titleBarPanelActions`, `titleBarLeftDock`, `titleBarNavigation` and `statusBar` of `false` do.
After `npm run build`, `npm start` runs the app from your build.
It prepares a copy of Electron's program that carries the app's name, version and icon, taken from the root `package.json`, in `_build/development-app`, and starts it on `_build/development-package`, whose `package.json` gives Electron the app's name and version and names the built `@noldova/desktop.electron` main script, passing on the arguments that follow `npm start --`.
It prepares the copy again when Electron, the version, the product identity or the icons change, and installs Electron's binary first when it is missing, retrying a download that failed on the network.

Some Linux systems restrict unprivileged user namespaces, as Ubuntu does since 23.10.
Where that setting is on, `npm start` asks the system whether the development binary can enter one, by running `unshare -Ur true` from that binary started as Node, since an AppArmor profile may still allow it for that program.
Where it can't, Chromium's sandbox needs its helper owned by root with the setuid bit, and `npm start` stops and prints the commands instead of starting.
Run them once, and again after the copy is prepared again:

```bash
sudo chown root:root _build/development-app/chrome-sandbox && sudo chmod 4755 _build/development-app/chrome-sandbox
```

## Releases

The packages, `@noldova/desktop.protocol`, `.runtime`, `.electron`, `.cli`, `.window` and `.build`, are published to the public npm registry by the "Release npm packages" workflow, `.github/workflows/release-npm.yml`.
A member starts it by hand with the version, which the root `version.json` holds, and the full hash of the commit on `main` to release; the version changes in a pull request before its release, in `version.json` and the root `package.json` together, and that pull request writes the version's section in [CHANGELOG.md](CHANGELOG.md) from the pull requests merged since the previous version, since the build stamps the root `package.json`'s version on every package, and the Version file check fails while they differ.
Before a release, a member runs `window-opacity.spec.ts` on a Mac, as [End-to-end specs](#end-to-end-specs) says.
It calls the organization's shared npm release workflow, v2.61.0, whose README says what each job does, with the environment `release`, and it never deletes a published version.
It publishes through npm's trusted publishing, which names this repository, the workflow and the environment, so no npm token is stored.
It tags the commit first, so a workflow change merged while the release waits for its approval can't leave the version untagged; a version whose build or publish then fails keeps its tag, and a release of the same version at the same commit can still publish it.
Its build job runs `npm ci` and `npm run build`, which writes one archive per package under `src/` to `_packages/`, each holding `LICENSE`, the package's `license`, the version and the commit as its `gitHead`, and the organization's `pipelines` tool checks those archives against the list of copies `npm run build --silent -- --list-copies` prints, and publishes them.
After the release, its dependents job calls the organization's shared `update-dependents.yml`, v2.61.0, with the version and the commit, in the `version-updates` environment, which holds the version-updates App's key and deploys from `main` only.
Each repository the App's installation includes that pins Noldova Desktop's packages exactly at an older version, a module or an app, gets a pull request that moves the pins and refreshes its lock files; the shared workflow's README says how.

Noldova Desktop ships no installers of its own: an app releases its installers by calling `.github/workflows/release-app.yml`, as [documents/BUILD.md](documents/BUILD.md) says, and CI packages Noldova Desktop's own app unsigned through `.github/workflows/package-app.yml`.
A release builds each ARM64 target whose runner input is not empty; by default those are Linux, Windows and macOS arm64: the Windows and Linux x64 runners build Windows and Linux ARM64 too, and the organization's macOS ARM64 runner builds macOS ARM64, as the organization's `versions.yml` names them.
A failed release runs again whole, as a new run, which builds and checks the archives again.
A release keeps `desktop.build` as an artifact for 35 days, since an approval may wait up to 30; each target's release files, `release-<platform>-<architecture>`, and its package report, `report-<platform>-<architecture>`, for 2 days, so a release must publish within 2 days of its build; the internal update feed's files, `internal-feed`, for 1 day; and a failed smoke's virtual display log for 14 days.

## Checks

Every pull request into `main` must pass both checks before it merges.

| Check | What it verifies |
|---|---|
| Check / Linked issue | The organization's shared check, which `.github/workflows/require-linked-issue.yml` calls from its `check` job, named "Check": the PR description has a standalone `Issue: #N`, `Issue #N` or closing reference, such as `Closes #N`, that names an issue in this repository. |
| All targets | Every target's job and the package job passed, and for a pull request that changes more than documents and the callers of shared workflows, the end-to-end specs on Linux x64, and on Windows x64 the window, tray and taskbar specs for one that changes window, tray or taskbar code, and each end-to-end spec it adds or changes, as [End-to-end specs](#end-to-end-specs) says. |

The targets' jobs are the organization's shared build-and-test workflow, v2.61.0, which the `build-and-test` job calls for Linux, Windows and macOS, each on x64 and arm64, on the runners the shared workflow names; its README says what each step does.
macOS x64 runs as two jobs, "1 of 2" and "2 of 2", since GitHub's hosted Intel runners vary about twofold in speed and the slowest ran out the job's 30-minute limit: each builds only what its checks need, since the shared workflow gives the build step the part in `SHARD`, which `npm run build` passes on, then the first runs every check but the package tests, with Packages, so it builds every package the shared workflow's release check archives on the first part, and the second Packages and the package tests, through `npm test -- --shard=<part>/2`; each part's coverage gate is whole, so no merge job is needed, and "All targets" requires both.

A pull request runs every target whether it is a draft or ready, so a run that starts late never replaces another with a smaller one, and every run but one started by hand reports the required "All targets".
To run every target on a branch without a pull request, start Build and test by hand on it, from the repository's Actions tab or with `gh workflow run build-and-test.yml -R noldova-com/desktop --ref <branch>`; that run tests the branch as it is, not merged into `main`, and its summary job reports "All targets (by hand)", so it never stands in for the required check.

A target's job checks the toolchain against the Node.js and npm versions the root `package.json` pins in `engines` and `packageManager`, and the line endings of every tracked text file.
It then builds the packages with `npm run build` alone, as ui-components and context do: on a checkout without `node_modules` the build first installs the dependencies with `npm ci --ignore-scripts`, so no dependency's install script runs and node-pty loads from its prebuilds, and it installs Electron's binary and the headless Chromium of the Angular tests itself; it then runs every check with `npm test -- --skip-test-details --skip-coverage-details`, which leaves passed tests and fully covered files out of the log.
Since the call sets `publishes: true`, it then checks the archives in `_packages/` against the list of copies `npm run build --silent -- --list-copies` prints, builds again and checks that the second build's archives are identical, and checks that the build left every tracked file unchanged.
No workflow changes the kernel's setting for unprivileged user namespaces, which `ubuntu-24.04` restricts through AppArmor, as a default Ubuntu does.
On Linux the check that starts Electron from a test with Chromium's sandbox does so where the host allows user namespaces, and elsewhere checks that Electron refuses to start without them or `--no-sandbox` and starts with `--no-sandbox`, the AppImage's fallback.
The end-to-end workflow and the flake proof for app tests both run `test:ui:sandbox`.
Where a Linux runner refuses user namespaces, this step uses the commands above to give root ownership of the development copy's `chrome-sandbox` and set the setuid bit.
This requires passwordless `sudo`, which GitHub-hosted runners provide.
The end-to-end workflows install the dependencies with `npm ci`, and the range job of `end-to-end.yml` with `npm install` after it moves the versions; they then run the build's own install, `npm run build:install`, which records the install the build checks for and installs the headless Chromium, and download Electron's binary in a step of their own; the build then runs with Electron's and Playwright's download addresses set to an unreachable host, so it downloads nothing again.
The packaging workflow proves the sandbox on the installed Debian package, as [BUILD.md](documents/BUILD.md#publication) says.
The end-to-end workflow sets `kernel.core_pattern` to `core` so a crashed process ends at once, but only on GitHub-hosted runners, since the setting stays changed on the host; a self-hosted Linux runner should write a crashed process's core as a plain file rather than through systemd-coredump, or the specs that crash a web view's page may wait for the core to be collected.
A test class in the `Packaging` category packages with electron-builder for real, or runs a real system tool that needs that category's limit, such as the Windows process listing, which took up to 47 s on a Windows arm64 runner during the whole run, or npm installing a staged app, whose staging test's setup took 20 s before its install on a macOS x64 runner during the whole run, and runs in the whole run of `npm test`, in its own suite with its own limit, as the package tests' limits below say; such a test ends electron-builder's whole process tree when the run ends with the test still running.
Beside the targets, the `package` job calls `.github/workflows/package-app.yml` to package Noldova Desktop's own app unsigned on each target, on every target a release lists, then installs, starts and quits it on each, macOS x64 included on GitHub's hosted `macos-15-intel`, and each package's built files are checked to be its target's architecture alone, except that a Windows package's bundled programs outside its root and `.node` modules may be any machine Windows 11 runs on that architecture ([BUILD.md](documents/BUILD.md#publication)); the `package-without-folder` job calls it again for macOS arm64 alone with the app's `installFolder` taken out of its `package.json`, so the disk image of an app that names no folder is still packaged and smoked, and keeps its report as `report-macos-arm64-without-folder`; CI never signs, passes no secret and keeps no release files, only the package report.

`npm run build` runs the `install` and `build` commands of `@noldova/desktop.build` from the package's source, the build an app runs through the package's bin, as [BUILD.md](documents/BUILD.md#the-build-package) says.
`npm run build --silent -- --list-copies` runs `build --list-copies` alone, which builds nothing and lists each file the build copies unchanged into a package that the package's archive keeps, as the shared release workflow's archive check asks.
It compiles each package under `src/` with `tsc`, or runs the package's own `scripts/build.ts` when it has one, after the packages it depends on, into `_build/packages/<folder name>`, with the files of the package's `src/assets/` under `assets/`, packs it with `npm pack` into `_packages/` and installs it from there with `npm install --no-save`, printing each of those steps as it starts and running an install that stalls once more, as [BUILD.md](documents/BUILD.md#the-build-package) says; then it compiles each package's tests into `_build/tests/<folder name>`.
It then reads the modules the root `package.json` lists in `desktop.modules` from `src/modules/`, writes their declarations to `_build/modules/declarations.json` and generates the window parts' source in `_build/generated/`, with the product's name, About's details and the gallery.
The window app, `src/noldova.desktop.window.app`, starts the window from its `src/main.ts` with the installed `@noldova/desktop.window/build` and what the build generated, so the Window package holds nothing the build generates for an app.
The build bundles it from a start file of its own, `_build/generated/start.js`, which loads `@noldova/context.core` before `src/main.ts`.
A test imports what the package exports by the package's name, and the package's internal files by their path under `src/`; in the compiled tests that path leads to the installed package, so a test and the package share one copy of each file.
An Angular package, one whose `package.json` names `@angular/core` among its peer dependencies, such as Window, builds with the Angular compiler instead, from the one install at the root, which holds the window app's dependencies as a workspace of the root `package.json`.
`npm run build` first installs the root's dependencies with `npm ci --ignore-scripts` when `node_modules` is missing, since the build package's own command line needs them to start, and again when the root lockfile changed since its last install, and the headless Chromium the window's specs run in.
That first `npm ci` runs again, up to three more times, through `scripts/npm-ci.ts`, which takes the build package's `src/models/processes/npm-stall.ts` from its source, since nothing is installed yet, only when npm's debug log ends in `ETIMEDOUT` or `ECONNRESET` on a `read`, on a download npm logs as `network aborted` with no syscall, as a connection reset mid-body does (#434), in `EIDLETIMEOUT`, a registry connection that went idle (#490), or in `ENOTFOUND` on `getaddrinfo`, a registry name the runner's DNS couldn't look up (#526): npm retries a request until its response starts, but not a download that stalls after it, and each later run, 5, 30, then 60 seconds after the one before, reuses npm's cache, until the next would start more than 10 minutes after the first (#332); it first prints the last requests in that log, and any other failure ends the build at once.
After the other packages, it compiles each Angular package with the Angular compiler in partial compilation mode, carries the documentation of each `src/api/<entry>.d.ts` onto the compiled declarations with `scripts/carry-docs.ts`, packs it into `_packages/`, and installs it into the root `node_modules`.
A test build also builds the Angular packages of the fixture modules, such as the beacon module's window part, after the Window they build against, which it installs into the root `node_modules` first.
The Angular packages build before the build reads the modules, since a package that depends on one, such as the beacon module's package, builds and installs at the root after them; a regular build leaves such a fixture to the test build instead of type-checking it.
It installs the Angular packages and the package of each module with a window part into the same `node_modules`, as [MODULES.md](documents/MODULES.md) says, so the Noldova Desktop packages they depend on resolve from there.
So an Angular package lists Noldova Desktop's own packages and context's packages only among its peer dependencies, never among its dependencies.
The install holds one copy of each: the window, the kit and the window parts take `@noldova/desktop.protocol` and context's packages from the copies the runtime and the end-to-end tests load, so each loads once.
npm checks every peer range: the kit's peer dependencies on context's packages are met by the root's own, so they are never installed twice.
It rebuilds only what changed since the last build and says which packages it built and which it reused.
A package's `scripts/` folder is among its inputs, so a change to a package's own build script rebuilds that package.
The repository's own tooling lives in the root `scripts/`, as in context, and imports the build package's source by relative path, since it uses the package's internals, which aren't part of its public API.
`npm test` runs the same build as its Packages check, which reuses what is current, and its Package tests and coverage check runs every package's tests through `@noldova/context.testing`.
Those tests run as four processes side by side, each in its own temporary folder, one for each of the runners' four cores, shared out by their measured time:

- Runtime's two longest database tests, `daily-judgement-stories.test.ts` and `daily-judgement-states.test.ts`, which patch Node.js's `fs` module.
- Runtime's other tests with Electron's.
- Cli's, with Runtime's `services/process` and `services/client` tests and some of its others that patch the `fs` module or a `process` global, and with Build's `tests/services/files/file-routes.test.ts`, which replaces `TextFile.readAsync` and `ByteFile.readAsync` with recorders.
- The other packages', with Runtime's `restore-states.test.ts`, whose drive is in memory, and `runtime-program.test.ts`.

A process runs its packages in the order of their names.
Three of Runtime's database tests, which try every failure at every step, and its program's tests take long, so the second process leaves them to the others.
Each process runs two suites, each with one limit per test that only bounds a hang, and no test sets a limit of its own: every test but the `Packaging` category's has 40 s, and then the `Packaging` category's tests have 150 s.
The diagnostic redactor's tests end a cleaning that takes over 10 s, below that 40 s, since the limit can't interrupt a pattern that is still reading a text.
The runtime's log file and runtime log tests give a line written at once 60 s to wait for a write under way, above that 40 s, so a wait that would never end fails its test at the limit rather than passing late; the two values must stay in that order.
The 40 s are about twice the slowest of the other tests, 21.6 s in four whole runs on macOS x64, the slowest target, where the same test took 14.6 s in another of the runs; a test that comes near 40 s there is cut into smaller cases, never given a higher limit.
The 150 s are about two and a half times the slowest of the `Packaging` category's tests, 58.7 s in four whole runs, on Windows arm64: there the two tests that list Windows processes took 52-59 s during the whole run, since the runner's WMI answers slowly under that load, while alone on an idle runner the listing took 0.5 s and each test under 2 s; the runner prints each suite's ten slowest tests after its summary, so a later run shows how close a suite comes to its limit.
`NOLDOVA_TEST_TIMEOUT_MILLISECONDS` and `NOLDOVA_TEST_PACKAGING_TIMEOUT_MILLISECONDS` set the two limits for the runner's own specs only.
The runner sets `NOLDOVA_TEST_PACKAGING_TIMEOUT_MILLISECONDS` to the `Packaging` limit it applies, so a `Packaging` test that bounds its own waits by that limit reads it there.
A process stops before its next test once one reaches its limit, so a patch that a timed-out test leaves in force reaches no other test.
A test that can't release something at once, such as a disk image that a system service still holds after its volume is unmounted, publishes the release's promise on the `noldova.test-run.release` diagnostics channel; once the tests end, the runner waits for every such promise before it checks the run's temporary folder, and fails the run, naming the error, when one rejects.
A test that runs in steps, such as the macOS socket check of `MainProcessCheck`, names each step's start and end on the `noldova.test-run.step-started` and `noldova.test-run.step-ended` diagnostics channels through the runtime's `TestStepFixture`; when the test reaches its limit, the runner names the step still running and how long each earlier step took, or, with none running, how long ago the last one ended, as during a test's cleanup, so a hang shows where it is without a second limit.
The tests that start a real runtime wait until it holds its data directory or has ended, as the step `starting the runtime`, so a slow machine never ends a launch before the test's limit.
The process supervisor's tests wait the same way for a real program's exit, for the supervisor's list and for its records, through the runtime's `WaitFixture.reachAsync`, so a slow machine can't fail them and a hang names what never came.
A package split between processes runs each of its test files in exactly one of them, chosen by folder or by file; `scripts/checks/package-test-check.ts` holds the split.
A run without filters fails, naming the part, when a part's folders hold no test file, such as after a folder is renamed.
Runtime's tests stop real programs within limits measured on Windows arm64, the slowest target, over three runs of every package test (run 44692113089): a program asked to stop exited within 1,073 ms at most, and a killed one was gone within 260 ms at most, apart from four waits per run that ran out, each for a simulated process meant never to exit.
So the process supervisor that `SettingsFixture` gives every runtime test, and the process tests' own, have a 3.5 s grace and a 2 s end, at least three times each, and their sum stays below the 20 s that bounds a process test's hang and the 40 s limit of every test.
A test whose program exits at its stop keeps a 500 ms end, since the end starts only after a missed grace has already failed it, and a test whose grace or end runs out on purpose keeps 300 ms and 500 ms.
Each line a process prints appears as it comes, starting with the process's number, such as `[2] `, so a job cancelled at its time limit still shows each process's output so far; each process's whole log stays in `_build/package-tests-<n>.log`.
In the job summary, each process's table names its number and its packages.
Its Angular tests check runs the Angular packages' specs with `ng test`, through Vitest in headless Chromium, with their coverage.
`npm test` runs the checks that only read the repository's files first, from Documents to Package layout.
When one of them fails, it stops there, before the checks that build, compile or run tests, and names the ones it didn't run; the later checks run past each other's failures.
Declared dependencies checks that each package's production code imports only the packages its `package.json` declares in `dependencies`, `peerDependencies` or `optionalDependencies`.
Package layout checks that each package has `src/tsconfig.json`, `src/resources.ts` and `tests/tsconfig.json` beside its `package.json`.
Angular files checks the names and folders of the window's components and services, and fails on each `@Component` under `src/`, tests and fixtures included, that sets `changeDetection: ChangeDetectionStrategy.OnPush`, which Angular 22 makes the default.
It finds the decorator through its `@angular/core` import, renamed or through a namespace too, takes the key bare, quoted or shorthand, and takes `OnPush` as a member, an element, a bare name or its value `0`; it doesn't follow options passed in a variable.
Reserved names checks that the build's copy of the names no module may take and of the settings an app chooses, in its Resources, `src/noldova.desktop.build/src/resources.ts`, matches the command line's own commands and options, the runtime's Windows device names and the settings the runtime lets an app choose.
Web view names checks that the build's copy of the web view method and member patterns and its refused methods and domains, in its Resources, matches the protocol's.
Both read their owners' Resources with the TypeScript parser, never by importing another package's source.
Preload argument checks that the electron package's sandboxed preload, `src/noldova.desktop.electron/src/preload.cts`, which can import no file of its own, finds its settings by the same `--desktop-preload=` argument as the package's Resources.
Version file checks that the root `version.json`, which the release reads, holds the root `package.json`'s version, which the build stamps on every package, and fails, naming the file, when either is missing, isn't JSON or holds no version string.
Version file cases runs the Version file check on small roots in a temporary folder, one per case: the same version, versions that differ, no `version.json`, a `version.json` that isn't JSON, one without a version and one whose version isn't a string, and expects its result and line for each.
Release entry checks that desktop.build's release entry, `src/noldova.desktop.build/src/services/release-command-line.ts`, which an app's release runs from the package's archive without `npm ci`, and every file it imports, import only `node:` modules, the `@noldova` peers desktop.build's `package.json` declares, which the release and module-range jobs read from the archive and unpack beside it, and relative files.
Signing output runs the Authenticode check of signed Windows packages with a scripted PowerShell, and the package's publisher check on small archives, one per case.
It checks that the Authenticode script is exactly the copy it pins, so any change to that script fails until it is read and pinned again, that no failure or line prints the publisher or a signer's subject, and that each failure names `WINDOWS_PUBLISHER`.
Update test runs checks that `release-app.yml`'s publish job never runs with `update-feed` set, and that its publish step still passes `RELEASE_UPDATE_FEED`, that its build jobs pass `keep-release-files: true`, and that `package-app.yml` always writes a run's release files against its feed and keeps every package and its update information whenever its caller asks.
Script tests runs the specs in `scripts/angular/tests/`, `scripts/checks/tests/`, `scripts/tests/` and `src/noldova.desktop.window/scripts/angular/tests/` with Node.js's own test runner, `node --test`: they cover what no passing run shows, the logging and retry variable of the scripts' own Angular test runner, `scripts/angular/angular-test-project.ts`, and its one rerun when the browser never asks for its first file, how the package tests' runner, `scripts/checks/serial-test-run.ts`, names a test that reaches its time limit, runs the `Packaging` category after the other tests, under its own limit, prints each suite's ten slowest tests under its limit after the summary, and removes its temporary folder without entering another file system, such as a volume a test left mounted, which it names, the window tests' font log, their hang guard and their failed module request recorder, and the Dependency pins check's refusal of a peer between two of Noldova Desktop's packages in any form but the range the build stamps, of a peer on `@types/node` in any form but a range up to the next major that holds the root's pin, and of a peer on `@angular/cdk` in any form but a range up to the next minor that holds the window app's pin, which the repository's own valid peers never show, and the build's first `npm ci`, and `package-app.yml`'s install step run with bash and a fake npm, each running `npm ci` once more after a stalled read or a reset download but not after any other failure, which only a stalling or resetting registry shows, its set-version step run with bash and a fake npm, failing with the script's status or naming the version it left in the app's manifest, which only a release that sets its version shows, and its Linux steps run with bash and fake commands, skipping only the Debian package's smoke on a self-hosted runner and running no `sudo` there, which only a release on such a runner shows, and its packaging step's limits, which must give signed macOS packaging's own limit 15 more minutes, the job 15 minutes for its other steps and every other platform 40, and fit the disk image's notarization and every stapling attempt inside that limit, which only a slow notarization shows.
The font log, `src/noldova.desktop.window/scripts/angular/font-response-log.ts`, is a Vite plugin of the window tests' config: it warns, in the window test job's log, of each font request the test server answers with a failure, or that closes before the server finishes its answer, with its path, status and time, so a font that fails to load in a setup file shows what the server did.
A font request the server never received, such as one sent after it stopped or refused the connection, logs nothing.
When the run closes, the log writes "The font log watched N font requests to the test server": a run that loads the kit's fonts and shows 0 has the log detached from the server that serves them, so a missing warning then says nothing.
The hang guard, `src/noldova.desktop.window/scripts/angular/test-hang-guard.ts`, is a plugin of the same config that adds itself to Vitest's reporters, which run in Node.js outside the browser.
It watches each spec file from the time Vitest queues it until it ends, through its loading and collection, each test and each hook, and the whole run from its start until the last of its files ends, including the time between files; the coverage report that follows reports nothing to watch, so it runs unwatched.
A file that has ended is not watched again: Vitest sends a browser's task updates without waiting for the earlier ones and reports each one's events in turn, so a test result or hook from an earlier update can reach the reporters after its file's end.
When a file reports nothing for 60 s, it names that file and the test or hook it was in, or the last test it finished, while another file's reports never reset its watch.
When the run reports nothing for 60 s, it names every file that started and hasn't ended, or says the run stopped between files.
When nothing is reported before any file starts, the browser never asked for its first file: the guard says so, names each project's browser sessions, whether its browser provider started and how many of its pages connected, and exits with code 75, its own, and the Angular test check, through `scripts/angular/angular-test-project.ts`, runs the Angular tests once more, saying why; any other failure is not run again.
Any other stall ends the run with exit code 1.
The Angular tests' log, `_build/angular-tests.log`, also holds Vitest's own browser events, its `vitest:browser:pool`, `vitest:browser:api` and `vitest:browser:playwright` debug lines, beside Vite's `vite:deps`: the browser's launch, each page's context and readiness, each connection of a page's orchestrator or tester, and each file a page runs.
The tests run with `DEBUG_BREAK_LENGTH=Infinity` and `DEBUG_COMPACT=true`, which Vitest's `obug` passes to `util.inspect`, so an object an event logs stays on the event's one line, after its namespace.
Those debug lines go to the log alone: `scripts/checks/logged-process.ts` passes every other line of the Angular CLI's output on to the job's output as well, but keeps a standard error line that names one of those namespaces out of it, through `scripts/checks/log-only-lines.ts`.
So when the Angular tests fail without writing a report, the Angular test check prints the log's last 200 of those browser events into the job's output once, after the exit code, or says Vitest logged none.
This covers a hang that Vitest's own limits miss, such as a browser that stops answering, since Vitest's per-test limit runs in the browser and the default reporter prints a file only once it ends.
Every test start and result and every hook start and end resets the watch, so each silent stretch is at most one hook or one test body, within Vitest's 30 s browser hook limit and its 15 s browser test limit.
The guard's 60 s is twice the longer of those, so it fires only once Vitest's own limits should have, and over fifty times the slowest window test, which took 1.1 s on Windows x64 in three recent runs.
The same config sets `test.api` to port 24325 on host 127.0.0.1, which Angular's test builder gives its root server and its browser project, since the browser project keeps no `test.browser.api` of its own: the root takes 24325 and the browser project, finding it in use, moves on to 24326, where the test page loads from, with no name for the browser to resolve, as `src/noldova.desktop.window/tests/test-server-address.spec.ts` checks.
The port is below the dynamic range, where Windows can reserve a port and listening then fails with `EACCES`, and apart from the kit's 24315 and 24316.
On `localhost` the servers listened on `::1` alone, the address Node takes first for it on Windows, and on GitHub's Windows runners a module request was at times refused, a spec file then failing to import; the kit's tests saw the same, while Node, a moment later, connected on `::1` and was refused on 127.0.0.1, and which address the browser had tried isn't recorded.
The connection keeper, `src/noldova.desktop.window/scripts/angular/kept-connections.ts`, is a Vite plugin of the same config that keeps both servers' idle connections for 10 minutes, past any gap between a run's requests, where Node's default is 5 seconds, as `src/noldova.desktop.window/tests/test-server-connections.spec.ts` checks on the server the test page loads from.
With the default, the servers closed most of the browser's connections between spec files, and the browser opened new ones: a whole window run on Windows 11 opened 61, the server closing 40 of them about 6 s after their last request, where it now opens 30, all at the page's start.
On Windows 11 each new connection takes a random local port, which at times fails with `net::ERR_NO_BUFFER_SPACE`, and every spec file importing the module it was for then failed to import (#76).
Chromium closes a connection it has used after 5 minutes idle, so the servers never close one first.
The failed module request recorder, `src/noldova.desktop.window/scripts/angular/failed-module-requests.ts`, is a browser command of the same config, which the window tests' first setup file, `src/noldova.desktop.window/tests/failed-module-requests.setup.ts`, calls before each spec file's import.
A spec file the browser can't import fails before its tests run with Vitest's "Failed to fetch dynamically imported module", which doesn't say why, so the command listens once on each test page for the module requests the browser fails, and prints each in the window test job's log.
A request that ends in a network error prints "Failed module request at <time>: <network error> <URL>", such as `net::ERR_ABORTED` for a request the browser cancelled or `net::ERR_CONNECTION_RESET` for one the connection dropped.
When the first such error in a run says the machine ran out of socket buffers or ports, `net::ERR_NO_BUFFER_SPACE`, `net::ERR_INSUFFICIENT_RESOURCES` or `net::ERR_ADDRESS_IN_USE`, it then prints "Socket state at <time>, <seconds> s after it started at <start>: <count> TCP sockets, <state> <count>, ...; to or from port <port>: <state> <count>, ...; most held outside TIME_WAIT by process <id> (<count>), ...; dynamic ports from <first>, <count> of them", read on Windows with `netstat -ano -p tcp` and `netsh int ipv4 show dynamicport tcp`, the port being the failed request's; elsewhere, or when a read fails, it says why the state is unread.
Later errors of these kinds are only counted, and when the run closes it prints "Socket errors after the first, their state unread: <count>" (#544).
A request answered with an error status, or with a success whose type isn't JavaScript, prints "Failed module response at <time>: <status> <content type> <URL>"; a redirect or a 304 prints nothing, since the browser follows the one and runs its cached copy for the other.
A response printed this way is printed once, though the browser also cancels its request.
A request of any type, a stylesheet or a fetch too, still open 10 s after it started prints once "Stalled request at <time>: <type> <URL> open <seconds> s since <start>; <count> other requests open, oldest first: <type> <URL> open <seconds> s, ...", which lists the 20 oldest of the others and counts the rest, since a request can wait behind others for one of the browser's six connections to the test server; once it finishes or fails it prints "Stalled request ended at <time>: finished after <seconds> s, <type> <URL>", or "failed, <network error>" in place of "finished".
A timer checks every second, from the first call until the run closes.
A run prints its first 20 stalls and their ends, and once it closes, "Stalled requests not printed, past the first 20: <count>" if there were more; the stall lines go to the log only, and the command gives back only the failure lines.
Every run prints six such lines from its spec, `src/noldova.desktop.window/tests/failed-module-requests.setup.spec.ts`, which fails a module on purpose each way: four `net::ERR_UNSAFE_PORT` requests to port 1, one missing file's error status and one HTML page's `text/html`.
Playwright reports every request's end whether or not anything listens, so the cost is one command call per spec file: on a Windows x64 test machine, in three rounds that rotated which pass ran first, passes with the call took 1 to 6 s longer than without it, about one command round trip per spec file, within each side's spread of 4 to 7 s.
Each spec has 10 seconds, `--test-timeout=10000`: the slowest took 0.74 seconds, on macOS arm64, apart from the spec of `test:ui:ci`'s session bus that waits out its five-second stop, which has 20 seconds, and the one that waits out its start limit, set to 1 second there, which has 5 seconds, and a spec that hangs, such as one waiting on a run of the package tests' runner that never ends, fails by name within that limit instead of holding the job until its own limit ends it.
API declarations runs after the build and checks that each entry under a package's `src/api/` exports the same members, with the same types, as the `api/*.d.ts` declarations installed with the package.
The checks that read syntax trees, such as Concept files, parse each file with TypeScript 6.0.3's compiler API, and API declarations reads the types through a program of the same API, `scripts/api/api-program.ts`.
Window in Node.js runs next to last: it loads both entries of the Window package installed in the root `node_modules` in Node.js without a bundler, after `@angular/compiler`, which partially compiled components need when they load unbuilt, and type-checks them with NodeNext resolution and `skipLibCheck` off, from `src/noldova.desktop.window/scripts/node-load/`, so an app or a module's tests can load the published package as it is.
Declarations without types runs last: for each of the build, command-line, Electron and runtime packages installed in the root `node_modules`, it type-checks a consumer of its own that imports each of the package's entries, with NodeNext resolution, `skipLibCheck` off, the DOM library Electron's declarations need and no `types` setting, from `scripts/declarations/`; one program per package, since Electron's declarations reference Node's types for every file beside them, so an app or a module that names no `types` compiles against their declarations, which reference Node's types themselves.

"All targets" also runs on every push to `main`.

`npm test -- documents` runs only the document checks, and `npm run format:documents` puts each sentence of the Markdown documents on its own line.
`npm test -- scripts` runs only the script tests, and `npm test -- scripts <file>.test.ts...` only those files of them, each a path from the repository's root, without glob characters, under a script test folder; a file that is missing stops the run before any test, and a filtered run is not the complete gate either.
`npm test -- --filter <text>` runs the package tests that `@noldova/context.testing` selects by the text, `--repeat <count>` runs the selection that many times and stops at the first failure, and `--rerun-failed` runs failed tests once more and records those that pass in `_build/flaky-tests.json`, those of every package test process together once they have all ended.
`npm test -- --shard=1/2` runs every check but the package tests, with Packages, and `--shard=2/2` Packages and the package tests, after `npm run build` with `SHARD` set to the same option, which builds only what that part needs, or a whole build; it takes `--repeat`, `--rerun-failed` and the details options, but no `--filter`, and only both parts together are the complete gate.
`--skip-test-details` leaves passed tests out of the package tests' output, and `--skip-coverage-details` is accepted for the shared workflow, since the coverage report already leaves fully covered files out.

### End-to-end specs

`npm run test:ui -- [<Playwright argument>...]` builds the test build and its variants when they changed, a variant made for one spec, `without-clock` for `docking.spec.ts`, `update-feed` for `updates.spec.ts`, `document-tabs` for `title-bar-document-tabs.spec.ts`, and `browser-tabs` for `title-bar-browser-tabs.spec.ts`, only when the run includes that spec, as Playwright lists the run's specs, or the variant is already built, so a shard without it doesn't build it; before the packages are first built Playwright can't list them, so every such variant builds, then runs the end-to-end specs in `src/noldova.desktop.electron/tests/e2e` through Playwright; on Linux without a display, run it under `xvfb-run`.
On Windows, before and after Playwright, the runner removes the app's Start menu shortcut only if it points to the exact test executable, so the next run also cleans up after an interrupted one.
`npm run test:ui:build` builds them all, every variant, each build within 15 minutes, and prepares the development binary, then stops without running a spec, as a flake proof's job does once before its runs.
`npm run test:ui:ci -- [<Playwright argument>...]` runs them as the workflows do: on Linux, under `xvfb-run` on a 2560×1440 screen inside a session bus of their own, a `dbus-daemon --session` in the foreground as the run's child, ended and waited for once the specs end, and killed when it still runs five seconds after it is asked to stop, so no bus outlives the run; a bus that doesn't print its address within 30 seconds, or within the seconds `NOLDOVA_SESSION_BUS_START_SECONDS` gives, is stopped, and a bus that doesn't start fails the run with "The session bus did not start."; on that bus a tray host, `scripts/tray-host.py` on python3 with GObject's Gio, owns `org.kde.StatusNotifierWatcher` and `org.freedesktop.Notifications`, as a Linux desktop with a tray does, so the tray-quit specs run there rather than skip, as the [Electron package's README](src/noldova.desktop.electron/README.md) says; the run says once the host owns both names, stops the host once the specs end, and fails without running them, with its reason, when python3 has no Gio, which the `python3-gi` package gives, or when the host doesn't own both names within 5 seconds each.
The end-to-end job installs `python3-gi`, with `gdbus` and `dbus-daemon`, and `libnotify4`, which Electron's notifications load on Linux, on a Linux runner that lacks them.
`npm test` doesn't run them.
The harness starts the app with Chromium's random local ports on Windows off, `--disable-features=TcpPortRandomizationWin`, since Windows at times refuses such a connection with `net::ERR_NO_BUFFER_SPACE` and the page then doesn't load; the app itself keeps them on.
The harness starts the app with its [startup timings](documents/RUNTIME.md) on, so `main.log`, which a failed workflow attaches with the app's other logs, tells when the start reached each step; it attaches them too when only a line in the app's output fails the workflow.
On Windows, each run, and so each shard, first starts the app once, in `first-start.setup.ts`, and waits up to 2 minutes until its window has painted, however late: on GitHub's machines that start has taken over 10 seconds to paint, while later ones on the same machine took their usual time.
What holds it isn't established; it may be the system disk, which another program can keep busy while the start reads Windows' own files, which later starts find in memory.
So when that start was slow, even in a run that passes, the job's log keeps the start's steps and, for each second beside them, the processor, the system disk and the free memory.
The specs after it hold every start to the usual limits.
After a failed one on Linux and macOS the harness first prints and attaches `machine.txt`: the load averages, the free memory, the swap and the ten busiest programs, each with its processor share and time, its age, its memory and its name, without its arguments or folder; on Linux only the first word of the name, since npm puts its arguments into it.
So a spec that failed on a machine that became slow shows what took the machine, and a program's age tells one an earlier spec left running from one of the machine's own.
macOS gives a program's processor share over the last minute at most, and Linux over the program's whole life.
Reading it stops after 10 seconds, and a listing that failed says why in its place.
They run one at a time, with one Playwright worker, since every spec shares the machine's clipboard, focus, pointer and, on Windows, its notification history, which two specs at once would take from each other.
Each run keeps its test folders in a temporary folder of its own, a `ui-run-*` folder that holds the run's id, so the specs of two runs on one machine at the same time never see each other's folders.
On Linux and macOS that folder is in `/tmp`, since the runtime refuses a socket path over 103 bytes and the system's temporary folder can be long, such as macOS's `/var/folders/…/T/`; on Windows, where the runtime listens on TCP, it is in the system's temporary folder.
A page checks its spelling only once it's idle, and a menu opened on a word before that leaves the word unmarked until the text changes again, so a spec that types a misspelled word waits with `SpellingCheckFixture.SETTLED` before it opens the menu.
A child run that a spec starts keeps its folder inside its parent run's folder.
The set-up stops the run before its tests when the longest socket path one of its tests would get is over the limit, and names that path and its length.
A run removes that folder when it ends, and the next run's set-up stops what an ended run left there and removes its folder.
`.github/workflows/end-to-end-specs.yml` runs them on the targets its caller passes, and two workflows call it.
On each target it splits them into 5 shards by spec file, a job each, which runs `npm run test:ui:ci -- --shard=<n>/5`: a `--shard` alone splits the files by their measured time, `specSeconds` in `scripts/ui-workflows.resources.ts`, so the shards take about as long as each other, and a file without a time there counts as a short one.
Beside other arguments `--shard` is Playwright's own, which splits by the number of tests.
A spec file named in full, such as `quit.spec.ts`, runs only that file, not `tray-quit.spec.ts` too; anything else goes to Playwright as it came.
So does a name right after an option without `=`, such as `--grep quit.spec.ts`, since it may be the option's value.
It runs them in those 5 jobs, or, when its caller's `shards` is 1, in a single job, and it refuses any other number; a run passes only when every shard passes.
"Build and test" runs them on Linux x64 for every pull request that changes more than documents, since the test build they run builds every package; its "Code changes" job compares the pull request merged into `main` with `main`, and a pull request whose every changed file, with both the old and the new path of a renamed one, is under `documents/`, is Markdown, or is one of the callers of shared workflows, `require-linked-issue.yml`, `flake-proof.yml`, `release-npm.yml` and `board.yml` under `.github/workflows/`, skips the specs.
A change to any other workflow, `build-and-test.yml` and `end-to-end-specs.yml` among them, runs them; before it decides, the job checks its rule against each of those cases and fails when one gives the wrong answer.
`assets/` counts as code, since the app loads its fonts, icons and dictionaries from there.
The "End-to-end specs" workflow, `.github/workflows/end-to-end.yml`, runs them on `main` every night at 02:30 UTC on the runners the organization's `versions.yml` names: Linux x64 and Windows x64 in 5 shards each.
Pull requests run them on Linux x64, and a pull request that changes window, tray, taskbar, secret-store or certificate code also runs `taskbar.spec.ts`, `window-controls.spec.ts`, `modules-document.spec.ts`, `tray-quit.spec.ts`, `window-state.spec.ts`, `secrets.spec.ts` and `web-view-certificates.spec.ts` on Windows x64 in "End-to-end specs on Windows", since those specs' behaviour differs on Windows or needs its tray, and a Windows runner takes about three times as long for the whole set.
Its "Code changes" job decides it from the same changed files: a file under `src/noldova.desktop.electron/src/services/` named `main-process*`, `launch*`, `secret*`, `protected-storage.ts`, `terminal-relaunch.ts` or `web-view-contents-rules.ts`, or with `window`, `tray` or `taskbar` in its name, one under `src/models/` whose name starts with `window` or `taskbar`, under `src/enums/` with `tray`, or under `src/interfaces/` with `i-tray` or `i-window`, the end-to-end fixtures or those seven specs, or `build-and-test.yml` or `end-to-end-specs.yml`; it checks this rule against its cases too.
Every spec file the pull request adds or changes runs in that job too, also when nothing else asks for the job; a renamed one runs under its new name, and a removed one isn't asked for and doesn't start the job by itself.
When one of the seven is renamed or removed, the "Code changes" job fails until `.github/workflows/build-and-test.yml` names them anew, so none leaves the list unseen.
The specs run in one job, or in 5 when they are more than 20 files.
With the seven specs alone the job runs alongside the Linux shards and takes about 15 to 17 minutes, so it can end up to about 6 minutes after the slowest of them.
Each job keeps the browser for the Angular tests in `$RUNNER_TEMP/ms-playwright` with `actions/cache`, keyed by the runner's system and architecture, the browsers the build installs, Chromium's headless shell, and the `playwright-core` version `package-lock.json` locks; on a hit the install downloads nothing, so an outage of Playwright's download host doesn't fail the job, and a miss downloads it as before and keeps it once the job passes.
The targets' jobs of "Build and test", the packaging workflow's jobs, `.github/workflows/package-app.yml`, before they build the app, and the "Module range" workflow's job before it builds the module keep it the same way, under the same key, so every job on a system and architecture restores the one copy the first passing job kept; the packaging and module range jobs take the `playwright-core` versions of every tracked `package-lock.json`, so an app or module that locks none keeps nothing.
On Linux the job first sets the kernel's core pattern to a plain `core` file, since Ubuntu pipes each crashed process's core to systemd-coredump, which holds a crashed renderer in its exit for longer than the specs that crash a web view's page wait for it to end.
A member starts a run on `main` with `gh workflow run end-to-end.yml --ref main`.
No workflow runs the specs on macOS by itself, so a member runs a spec for macOS alone by hand.
`window-opacity.spec.ts` is one: run it on a Mac, with `npm run test:ui -- window-opacity.spec.ts`, for each change to a window's opacity or blur, and before each release of Noldova Desktop.
It reads the screen, so the program that starts it needs macOS's Screen Recording permission and the screen has to be unlocked; where it can't read the screen, it fails and says so.
A failed run keeps each failed shard's report and results as artifacts for 14 days, named by target and shard, and opens an issue titled "The end-to-end specs fail on main", or comments on the open one, with the run's link and each failed shard's failed specs.
The same workflow's range job builds Noldova Desktop on Linux x64 and runs its tests with the newest published context and kit inside the window package's peer ranges, as [documents/MODULES.md](documents/MODULES.md#context-and-kit-versions) says; on a nightly run a failure opens an issue titled "Noldova Desktop fails on the newest context or kit in its window package's ranges", or comments on the open one, with the run's link and the versions it chose.
The app runs with `ELECTRON_ENABLE_STACK_DUMPING=1`, so a process that crashes prints Chromium's stack.
When the main process ends by a signal the test didn't send, the harness reports the signal, the step (while it started, during the test or while it quit) and that stack, and attaches the report as `main-process-signal.txt`.
The report fails the test wherever the specs run.
A spec that raises a signal in the main process on purpose accepts that one end with `acceptFailures`, by the process, the signal and the step, so any other end still fails it.
A stack printed with no such end, such as a renderer's, is a `crash-output` annotation.
Before it closes the app, the harness records every process the app started, from the system's process list, besides those Electron lists; the runtime, and what the runtime runs, are recorded and stopped apart.
A test fails when one of those processes still runs 30 s after the app closed; a process that the system gave the same id since, with another start time, is not counted.
On Windows Node ends its own non-detached children when it exits, so there the spec of a process that outlives the app starts its own detached, and such a process ends by itself once its test is over, even one that failed or timed out, when the test's afterEach writes the release file it watches.
The app's close ends when its main process exits, even while such a process, holding descriptors it inherited from the main process, keeps Playwright's own close from ending.
When listing those processes fails, the test only notes it.
When the harness kills the app, because its main process stopped answering or its quit stopped at a question, it kills each of those processes that still has the start time it was recorded with: a process whose parent is killed keeps running, and Electron's own processes on Linux can outlive their main process.
On macOS the harness passes nothing to keep macOS from asking, after the app ends by a signal, whether to reopen its windows, a question that would hold the next launch until someone answers it: the app turns macOS's window restoration off itself, as [WINDOW.md](documents/WINDOW.md#several-windows) says, and `window-restoration.spec.ts` kills it three times with its window open and checks that each start shows the window.
Before a workflow, the harness moves the window off the real cursor, a shift that keeps it wholly on a display first.
On Linux, while a window manager runs, which the harness reads from `XDG_CURRENT_DESKTOP` being set, it tries only such shifts and fails at once when none clears the cursor, since KWin on X11 moves a window back onto the display after its bounds answer; under Xvfb, with no window manager, it also takes a spot past the display's edge.
On macOS and Windows the harness leaves a small gap between the window and the cursor, since the system rounds the cursor's place, and a cursor on the window's edge sends the page moves of its own, which end a test's drag.
After a workflow, the harness fails it when the real cursor is back inside the window or, on macOS and Windows, nearer to it than that gap.
The failure gives the system's idle time from Electron's `powerMonitor`.
When the system's last input came after the cursor was last clear of the window, it says the input came from outside the test, since the tests send the system no input; otherwise it says the window or a display moved under the still cursor.
A night can pass with no run and no issue: a newer run in the workflow's concurrency group replaces one still waiting, so the Actions tab is where a missing night shows.
A spec that clicks a tab and then uses that tab's content finds it inside the content with `TabContentFixture.openAsync`, which returns the tab's `[data-tab-content]` element.
The window keeps other tabs' content in the page, and two notes hold the same fields, so a locator over the whole window can resolve to the tab shown before the click, which the window then hides.

### Checking a module against its range

A module accepts a range of Noldova Desktop versions, its `noldovaDesktop` in `module.json`, as [MODULES.md](documents/MODULES.md#noldova-desktop-versions) says, but builds and tests against one exact version.
The reusable "Module range" workflow, `.github/workflows/module-range.yml`, checks the module against the newest published Noldova Desktop version inside that range, so a release that breaks it shows the night it ships, before an app moves to it.

- It refuses a module with no `noldovaDesktop`, one not of the one form, one whose range doesn't end below the next version that may break modules after its lowest: the next minor below 1.0, such as `>=0.0.71 <0.1.0`, and the next major from 1.0, such as `>=1.2.0 <2.0.0`, one whose root `package.json` can't be read or names a Noldova Desktop package at anything but one exact version, and one whose lowest version isn't that exact version for each Noldova Desktop package, so the module's own CI, at that pin, tests the range's lowest end.
  Desktop Build owns that rule, in its release entry's `module-range` command, which the workflow runs from desktop.build's archive at the Noldova Desktop version the module's root `package.json` pins, with the `@noldova` peers that archive's `package.json` declares unpacked beside it at the versions the module's lockfile holds, after checking each archive against the SHA-512 the registry gives for it and failing on a mismatch; its `noldova-desktop-range <version>` prints the range a module at that lowest version writes, for the tools that move modules to a new Noldova Desktop.
  So the module needs that pin to be a Noldova Desktop version whose desktop.build has these commands.
- It installs the module with `npm ci`, then, in each installed folder whose `package.json`, or one of whose workspaces', names a Noldova Desktop package, installs every Noldova Desktop package these name, and every one those need in turn, at the chosen version, and the kit and context's packages they name at the versions Noldova Desktop's packages pin at that version, without saving, the root first; it reads those pins only from desktop.build, the Noldova Desktop packages the module names and their Noldova Desktop dependencies, so it moves only what the module uses.
  The same install names every other package the folder's lockfile holds in the folder's own `node_modules`, and `npm ci` installed from the registry under its own name, at its locked version, so npm takes no package from the registry afresh, such as a peer published since the lockfile; a moved package that needs a newer version of a locked one fails the install, rather than move it.
  A workspace is part of the root's install, with or without a `node_modules` of its own.
  During the step, every exact pin of a moved package in the repository's `package.json` files names the new version, since npm would otherwise give a workspace a copy of its own of the version it pins, and a workspace pins each package the lockfile holds in its own `node_modules` at its locked version; the files are put back when the step ends, also when it fails.
  It fails when a folder or a workspace doesn't find the version it asked for, or the one the lockfile holds, and when an install holds two copies of a Noldova Desktop package anywhere, even of the same version, naming both.
- It then runs the module's build, which type-checks it, and its tests: `npm run build` and `npm test`, unless the caller names other commands.
- On a nightly run, the caller's `schedule` event, a failure opens an issue titled "The module fails on the newest Noldova Desktop in its range" in the module's repository, or comments on the open one, with the run's link, the range and the version.
  When the run tested an `@noldova` package at a version other than the one the root `package-lock.json` locks, such as a peer the caller's build moved, the issue also names each such package with its version, read from the root `node_modules` after the build, leaving out the packages whose `package.json` the module's repository holds; every run whose build ran writes that list to its log and its summary.

A module calls it on its pull requests and every night, with its `module.json` folder, and a runner when it needs one other than the organization's Linux x64 runner, and grants the issue permission the report needs:

```yaml
name: Module range

on:
  pull_request:
    branches: [main]
  schedule:
    - cron: '0 4 * * *'
  workflow_dispatch:

permissions: {}

jobs:
  module-range:
    uses: noldova-com/desktop/.github/workflows/module-range.yml@<commit> # <tag>
    permissions:
      contents: read
      issues: write
    with:
      module: src/modules/notes
```

### Flake proof

The "Flake proof" workflow, `.github/workflows/flake-proof.yml`, calls the organization's shared flake proof, which the `.github` repository's README describes under "Proving flakes", pinned to a full commit SHA; it runs `npm test`, or another npm script such as `test:ui:ci`, many times on GitHub's runners, to show that a fix holds a flaky test steady.
For app tests, each job runs `test:ui:sandbox` after `test:ui:build` to prepare Chromium's sandbox on Linux just as the end-to-end workflow does.
On macOS and Windows this step does nothing.
A fix is proven by 10 runs of the failing test, or of its file when its tests depend on each other, with no whole-suite runs.
A member starts it by hand, and each job builds once and then runs the tests in a loop:

```bash
gh workflow run flake-proof.yml --ref <branch> -f "filter=--filter <text>" -f runs=10 -f jobs=2 -f "targets=linux-x64 windows-x64"
```

An end-to-end spec runs through `test:ui:ci`, which starts the same screen and a session bus of its own, as the end-to-end job does, so the proof keeps `display` off; its filter is the spec's file and line as Playwright takes it:

```bash
gh workflow run flake-proof.yml --ref <branch> -f script=test:ui:ci -f "filter=<file>.spec.ts:<line>" -f runs=10 -f "targets=linux-x64 windows-x64 macos-arm64"
```

A script test runs through `npm test -- scripts`, whose filter is the test's file, since `--filter` selects only package and Angular tests:

```bash
gh workflow run flake-proof.yml --ref <branch> -f "filter=scripts scripts/tests/<file>.test.ts" -f runs=10 -f "targets=linux-x64"
```

| Input | What it takes | Default |
|---|---|---|
| `ref` | The branch, tag or commit to test. | The branch the run starts on. |
| `filter` | The arguments the script takes, separated by spaces, such as `--filter <text>` for `npm test`; empty runs the whole suite. | Empty. |
| `script` | The npm script each run runs, such as `test:ui:ci` for the end-to-end specs. | `test` |
| `prepare` | npm scripts each job runs once, after `npm run build` and before the runs, separated by spaces. With `script` `test:ui:ci`, the job runs `test:ui:build` and then `test:ui:sandbox` before any scripts listed here. This keeps the test build, its variants and the development binary out of each run. On macOS arm64 they took 3 min 05 s and 3 min 59 s in a proof's two jobs, more than a run's share of the job's time. Each of those builds has 15 minutes, over three times the slower whole step, and one that runs longer is stopped and named, failing the job's prepare step. Each run then adds `--require-current` to its filter, so a run that finds the builds not current stops with "The builds of the UI workflows are not current" instead of building inside its own time. | Empty. |
| `display` | On Linux, runs each run on a new Xvfb screen of 1920×1080 inside a session bus of its own, a `dbus-daemon --session`, with an unlocked keyring, all ended and waited for once the run ends, for a script that opens windows and starts no display of its own. An end-to-end proof keeps it off: `test:ui:ci` starts its own screen and session bus, as the end-to-end job does, and with `display` on it would run inside a second screen and bus, nested in the ones `test:ui:ci` starts. Windows and macOS runners have a display of their own; on GitHub's hosted ones, `display` sets the screen to 1920×1080 before the runs, and the job fails when it can't. | `false` |
| `runs` | The runs per target, 1 to 200, shared among the jobs, each of which stops after 120 minutes. | 10 |
| `jobs` | The parallel jobs per target, 1 to 4, so that CI keeps runners free. | 2 |
| `targets` | The targets, separated by spaces, from `linux-x64`, `linux-arm64`, `windows-x64`, `windows-arm64`, `macos-x64` and `macos-arm64`. | `linux-x64 windows-x64` |

Each job's summary gives its runs, passes and failures, its log shows the last 60 lines of each failed run, and the failed runs' logs are kept as the job's artifact for the days the shared settings name.

The flake-proof job's concurrency group is named by `ref` and the first 16 hex digits of the SHA-256 of `script`, `prepare`, `display` and `filter`, which a first job, "Concurrency group", works out, since GitHub refuses a run whose group is over 400 characters before it starts, as a filter that names several tests in full makes it.
Runs that differ in any of those go side by side, such as the whole `npm test` suite and the whole `test:ui:ci` suite on one `ref`; a second run of the same `ref` and the same four shows its first job done and waits at its flake-proof job until the first run ends.

### Coverage

`npm test` measures the coverage of every package, and fails below these requirements.

| Scope | Requirement |
|---|---|
| Every package under src/ but Window | 100% of executable production code but the files a package's `coverageExclusions` names, measured by the package tests through the coverage analyzer of `@noldova/context.testing`. Only Electron names any: `main.ts`, `services/electron-web-view-engine.ts`, `services/electron-web-view-contents.ts`, `services/electron-web-view-session.ts`, `services/product-app-adapter.ts` and `utility-entry.ts`, which load only inside Electron, each with its reason in the package's `package.json`. |
| `src/noldova.desktop.window` | 100% of executable production code, measured by the specs through the Angular unit-test builder, without the enum files and class-metadata calls that the Angular standard leaves out; the coverage plugin in the package's `scripts/angular/` marks those calls and reports how many it skipped. |

No package excludes any other file from coverage.

### Test files over 1 second

These runtime test files, under `src/noldova.desktop.runtime`, take over a second on Linux and macOS, each for the reason given, and the maintainers accept them.
The time is the highest of the latest Linux and macOS runs of these files alone, on x64 and arm64 alike, which is macOS x64 for most of them, the sum of the file's tests; the pauses some of them hold on purpose are in the Fixed pauses table below.

| File | Time | Why |
|---|---|---|
| `tests/services/database/daily-judgement-stories.test.ts` | 72.1 s | 64 cases play stories of losses, repairs and clock changes day by day on real databases, and end the app, or fail, at every single step of each day. |
| `tests/services/database/restore-states.test.ts` | 50.1 s | 80 cases make every combination of files a restore can meet in each of its states and disturb every single step of each, hundreds of thousands of cases on a drive in memory; the longest takes 1.9 s alone, on Linux x64, and up to 20.6 s on macOS x64 beside the other tests. |
| `tests/services/client/runtime-launcher.test.ts` | 47.6 s | 68 tests, many starting a real runtime process and stopping it, some two of them for a takeover or a handover; one waits past the launch timeout for an older runtime to stop, and three wait out a 1 s limit. |
| `tests/services/process/process-supervisor.test.ts` | 44.4 s | 58 tests start and end real programs and real pseudo-terminals. |
| `tests/services/runtime-program.test.ts` | 43.8 s | One test waits out the 3 s after which a stopped runtime's process is ended, which proves that default; two wait out the 5 s after which the log names a module that is still stopping, which prove that default; one lets a module take 3.5 s to stop and then ends by itself within those 3 s. The others wait out a limit of 1 s: one lets a module save for 1.6 s as it stops first, one holds a save's flush for 1.6 s first, and two only wait. |
| `tests/services/database/database-restore.test.ts` | 42.4 s | Two cases of one test end the app at, and fail, every single step of a restore of a real database, with real flushes. |
| `tests/services/process/posix-process-ender.test.ts` | 27.4 s | 35 tests start and end real programs; one waits out a 1 s grace before the kill. |
| `tests/services/database/daily-judgement-states.test.ts` | 20.4 s | Its tests play every order of three events, such as a loss, a damaged backup or a restore, day by day on real databases, and end the app at every file step of a daily backup. |
| `tests/services/process/windows-process-ender.test.ts` | 19.6 s | 24 tests start and end real programs. |
| `tests/models/left-program.test.ts` | 18.1 s | 22 tests, all but one of them starting real programs, most with a simulated process list or job so that what a program leaves can end, survive or be replaced at a set point; several wait out the shortened 300 ms grace and 500 ms end wait, and those on a simulated Windows job the real half second it gets to empty. |
| `tests/services/database/daily-backups.test.ts` | 16.7 s | 40 tests make real daily backups on real databases, most of them over several days, and check them in a process of their own. |
| `tests/services/client/leftover-runtime-ender.test.ts` | 15.1 s | 8 of its 20 tests start real runtime processes and end them; one waits out a 3 s stop timeout while a flush that never ends holds the close, and one waits out the client's real 1 s handshake limit twice for a runtime that never answers. |
| `tests/services/database/daily-judgement.test.ts` | 14.2 s | Each test makes several days of real backups, and one runs the check, the comparison and the digest in processes of their own. |
| `tests/services/lifetime/runtime-host.test.ts` | 10.7 s | 52 tests start a real runtime host with its database, lock and local socket, and wait for another holder to let go of the data directory. |
| `tests/services/ownership/ownership-lock.test.ts` | 10.0 s | Real processes load, then race together for the data directory's lock, and one owner is killed so the lock passes on. |
| `tests/services/endpoint/runtime-server.test.ts` | 9.5 s | 43 tests over real local sockets; four wait out the server's real 2 s close grace for a connection that does not end. |
| `tests/services/environment/line-process.test.ts` | 5.6 s | Real programs in their own process groups, started and ended. |
| `tests/services/database/database-backup.test.ts` | 5.5 s | 47 tests, most making real backups with a full integrity check; one holds the folder from another process, and one compares disk blocks on macOS. |
| `tests/fixtures/started-programs.fixture.test.ts` | 5.1 s | Real programs started, written to and ended. |
| `tests/services/database/migrated-database.test.ts` | 5.0 s | 52 tests on a fresh SQLite database each, with real flushes and real second openers; one waits 0.4 s for another connection to let go. |
| `tests/services/runtime-entry.test.ts` | 4.5 s | 20 tests run the entry, most of them in the test's own process; two run it as a real program, one of them until its 300 ms launch timeout, and one makes a second try to take the data directory over. |
| `tests/services/database/update-copy.test.ts` | 4.4 s | 15 tests make a real update's copy and migrate after it, comparing the two files in a process of their own. |
| `tests/services/database/background-saves.test.ts` | 4.1 s | 21 tests on a fresh SQLite database each, with real flushes, for which macOS empties the drive's cache; on Linux they take 1.6 s. |
| `tests/fixtures/rename-retry.fixture.test.ts` | 4.1 s | One test retries a held rename 40 times, 50 ms apart, as the runtime does. |
| `tests/services/modules/module-host.test.ts` | 4.0 s | 50 tests activate modules, most on a fresh SQLite database; one ends real programs that ignore the first signal, after the grace. |
| `tests/services/process/process-record-store.test.ts` | 3.9 s | Real programs run until the store has renewed when it last saw each, and while its saves are held or fail. |
| `tests/models/process-ending.test.ts` | 3.3 s | Real programs whose group outlasts them, ended by a signal and, past the grace, a kill. |
| `tests/services/database/database-comparison.test.ts` | 2.8 s | 9 tests compare files in processes of their own, one of them once for each of 29 changed bytes. |
| `tests/services/environment/login-shell-environment.test.ts` | 2.7 s | Real login shells read profiles under a real file-system watch; one waits out a 1.5 s limit for a shell that never answers. |
| `tests/models/watched-pseudo-terminal-handle.test.ts` | 2.7 s | Each test waits out a real 200 ms report window. |
| `tests/services/tools/tool-registry.test.ts` | 2.6 s | 81 tests, many waiting out a real 50 ms end grace or a call's deadline. |
| `tests/models/runtime-build.test.ts` | 2.5 s | Copies the runtime package and imports it in a new Node process. |
| `tests/services/modules/module-context.test.ts` | 2.4 s | 36 tests on a fresh SQLite database each, and real programs and pseudo-terminals started in a module's name. |
| `tests/services/discovery/discovery.reader.test.ts` | 2.2 s | One test retries a held read 40 times, 50 ms apart, as the runtime does; others start the reader as a real program. |
| `tests/services/files/file-renamer.test.ts` | 2.2 s | One test retries a held rename 40 times, 50 ms apart, as the runtime does. |
| `tests/services/discovery/discovery-publisher.test.ts` | 2.2 s | One test retries a failing rename 40 times, 50 ms apart, as the runtime does. |
| `tests/services/process/child-process-starter.test.ts` | 2.1 s | Real programs started through the native addon. |
| `tests/services/lifetime/update-preparation.test.ts` | 1.5 s | Each test starts a real runtime host and local socket, some a real program that holds the update. |
| `tests/services/files/mac-folder-watch.test.ts` | 1.5 s | On macOS alone, 13 tests: one compiles the folder watch's source for all with a header that stands in for the system's stream calls, about 0.5 s, and the others wait for real watches and programs to start and report. |
| `tests/services/database/update-backup.test.ts` | 1.3 s | 12 tests, most backing up real databases of the shell and modules with a full integrity check. |

These Electron test files, under `src/noldova.desktop.electron`, take over a second on Linux or macOS, each for the reason given, and the maintainers accept them.
The first one's time is the latest Linux x64 CI run's, and the second one's a run of the download tests alone on macOS arm64.

| File | Time | Why |
|---|---|---|
| `tests/services/feed-session.test.ts` | 4.6 s | One test starts a real Electron main process, which fetches a local feed 20 times through a real session, so it shows the guard sees each response's status before Electron's fetch rejects it. |
| `tests/services/web-view-download-registry.test.ts` | 1.2 s | 37 tests write, move and remove real files, most after the main process has started over a fake Electron, 40 to 90 ms each; on Windows they take 0.7 s. |

### Fixed pauses

Package tests and the window's end-to-end tests poll through a `WaitFixture` in their own `fixtures` folder, which checks a condition every 25 ms, or at the interval a test gives, until the test's limit; context's testing package has no wait of its own.
Angular specs poll with Vitest's `vi.waitFor`.
The Test waits check refuses a fixed pause in any test file this table doesn't list, and a listed file that no longer pauses.

| Test file | Why it pauses |
|---|---|
| `src/noldova.desktop.build/tests/fixtures/temporary-folder-runner.fixture.ts` | Given its test's end, the `Packaging` suite's limit after the test starts, 150 s unless the runner was given another, it lets an npm install run until 17 s before that end, 133 s after the start, then reports what npm was doing and stops it within those 17 s: listing its processes gets at most 5 s, or 11 s on Windows, which takes no sample, or until 6 s before the end, or a shorter wait the test gives, when the test gives the listing, and a macOS sample at most 6 s, each cut short to keep 6 s for the stop, and the stop waits for the install's exit after SIGTERM until 3 s before the end, or for that shorter wait, then 1 s at SIGKILL, and says which signal ended it from the exit itself. It turns Node.js's compile cache off for what it runs: npm turns that cache on in the temporary folder, which the fixture points at the test's own folder, and removing its hundreds of files with that folder kept a Windows test waiting on them until its 40 s limit. |
| `src/noldova.desktop.build/tests/fixtures/wait.fixture.ts` | Between checks of a polled condition, until the test's limit. |
| `src/noldova.desktop.cli/tests/fixtures/probe-build.fixture.ts` | Between bounded attempts to rename a probe's deaf or wait marker into place while Windows still holds the target open, as the probe's own rename retries. |
| `src/noldova.desktop.cli/tests/fixtures/wait.fixture.ts` | Between checks of a polled condition, until the test's limit. |
| `src/noldova.desktop.electron/tests/e2e/fixtures/wait.fixture.ts` | Between checks of a polled condition, until the test's limit. |
| `src/noldova.desktop.electron/tests/e2e/quit.spec.ts` | On macOS one test makes the close of a folder watch block the main process for good, as a system that never answers does, and expects the app to quit all the same; the app closes none, so the block only begins when it is broken. |
| `src/noldova.desktop.electron/tests/e2e/teardown.spec.ts` | Four workflows block the main process on purpose. Two test the harness's handling of a main process that stops answering; the first makes the main process pass on a layout write and hold back its answer just before the block, and expects the window's request to time out once the block ends. The third makes it fail first and blocks it on the next turn, before the failure's line can reach the main process log's file, so a request's failure is tested to carry the main-process failure the main process log wrote to its error output. The fourth restarts it first, so the report is tested to leave out the failures the earlier launch wrote. A fifth leaves work running, so a quit that stops at the question about it is reported as that question, with its window and text, and not as a silent main process. |
| `src/noldova.desktop.electron/tests/e2e/fixtures/modules/clock/runtime/src/runtime-part.ts` | Between bounded attempts to rename the fixture module's stopped marker into place while Windows still holds the target open. |
| `src/noldova.desktop.electron/tests/fixtures/wait.fixture.ts` | Between checks of a polled condition, until the test's limit. |
| `src/noldova.desktop.runtime/tests/fixtures/rename-retry.fixture.ts` | Between bounded attempts to rename a test's file into place while Windows still holds the target open, as the runtime's FileRenamer retries. |
| `src/noldova.desktop.runtime/tests/fixtures/virtual-time.fixture.test.ts` | Its waits run on the virtual clock it tests, so they end at once. |
| `src/noldova.desktop.runtime/tests/fixtures/virtual-time.fixture.ts` | It replaces the timers' `setTimeout` with a virtual clock, so a test can check how long an action's waits take without waiting them out: the clock moves to each pending wait's deadline in turn, earliest first, and an aborted wait leaves it; each step yields once through the real `setTimeout` for 0 ms, so the code under test still runs in order. Real work, such as I/O or a real timer, takes no virtual time and doesn't hold the clock, so the fixture fits code whose concurrent waits have no real work between them. |
| `src/noldova.desktop.runtime/tests/fixtures/wait.fixture.ts` | Between checks of a polled condition, until the test's limit. |
| `src/noldova.desktop.runtime/tests/models/pseudo-terminal-output-closer.test.ts` | One test blocks the event loop for 300 ms, three times the quiet time, while output waits in a socket, so output that came while the loop was busy is tested to be read before the output closes. |
| `src/noldova.desktop.runtime/tests/models/watched-pseudo-terminal-handle.test.ts` | One test blocks the event loop for 400 ms, twice the report window, while the library's exit report waits as I/O, so a report queued while the loop was busy past the window is tested to keep its code. |
| `src/noldova.desktop.runtime/tests/services/client/runtime-launcher.test.ts` | A runtime publishes itself 600 ms after the launcher starts, so the launcher's wait past its own timeout is tested; an older runtime releases its data directory 3 s after it is asked to stop, past a 2 s launch timeout, so the launcher's longer wait for it is tested; and a started runtime exits 400 ms after it starts, after the 200 ms launch timeout, so the launcher is tested to report the exit and not only the timeout. |
| `src/noldova.desktop.runtime/tests/services/database/background-saves.test.ts` | Another connection holds the write lock for 100 ms, so the saving thread waits for it when that connection commits a new `user_version`; nothing outside the thread shows when its wait has begun, and a slower thread only leaves the case untested in that run. |
| `src/noldova.desktop.runtime/tests/services/endpoint/runtime-server.test.ts` | One test blocks the event loop for 150 ms right after a client sends its handshake, past the server's 100 ms handshake time, so a handshake that arrived in time is tested to be answered after a stall. |
| `src/noldova.desktop.runtime/tests/services/lifetime/runtime-host.test.ts` | Another holder releases the data directory, or publishes discovery, 200 ms after the runtime starts, so the runtime's wait for either is tested; and a first client connects only after a 20 ms monitor of the test's own has ended, past the runtime's 20 ms idle grace, so a first connect that comes after the grace is tested. |

The check reads only a file's own code, so a pause inside the source a test writes for another process is outside it: the cli's `tests/fixtures/probe-build.fixture.ts`, listed above for its own rename retry, also writes a probe module whose runtime part and window part poll their marker files every 20 ms, and retry a rename every 50 ms while Windows holds the target, each until a limit.
The electron package's `tests/e2e/fixtures/system-mouse.ts` is another: the script it writes for the system's own mouse waits 50 ms after each move, press and release, so the system takes them as a person's, one after the other, and not as one burst.

The check treats these as fixed pauses, outside strings:

- importing `setTimeout`, `scheduler` or the whole module from `timers/promises`;
- `scheduler.wait(`, `Atomics.wait(`, `Atomics.waitAsync(` and `waitForTimeout(`;
- `setTimeout(` with a named callback or a number as its delay, and a `new Promise` whose executor starts with `setTimeout(`.

### Timing parameters

Production code takes no parameter only tests pass, except where no product boundary controls the code's timing, as the organization's testing standard allows.
Each such parameter defaults to the real value or operation, and no production caller passes it.

- `BuildStep`'s `startTimer`, in `scripts/build-step.ts`: the timer that stops a build step at the build's own limit, 15 minutes on CI; a step that never ends gives no other moment to stop it, so the test of a hung step passes a timer it fires once the step and its child have started, rather than racing a real one against them.
- `ThirdPartyPackage.prepareAsync`'s `limit`, in `src/noldova.desktop.build/src/models/packaging/third-party-package.ts`: how long one attempt at a tarball's download may take, 120 seconds; a registry's answer and its body arrive when the network delivers them, so the tests shorten it to reach the timeouts before and during the body, which are tried again, without waiting 120 seconds.
- `ThirdPartyPackage.prepareAsync`'s `pause`: how long it waits before it tries a tarball again, 15 seconds; nothing outside the download decides it, so the tests pass 0 to reach every retry and the last attempt's failure without sleeping a minute.
- `NpmCommand.installAsync`'s `pause`, in `src/noldova.desktop.build/src/services/toolchain/npm-command.ts`: how long a package install waits before it runs npm again, 5 seconds; nothing outside the install decides it, so the tests pass 0 to reach the second attempt and its failures without sleeping.
- `RuntimeAttacher`'s `now`, in `src/noldova.desktop.cli/src/services/runtime-attacher.ts`: the clock of the command line's wait for an update, 30 seconds; the wait counts from before its first try to connect, and nothing outside decides how long that try takes, so the test of the watch's fallback message passes a clock that stands still until the message is written, rather than racing a short wait against the try.
- `UpdateBarrierWatch`'s `now` and `schedule`, in `src/noldova.desktop.electron/src/services/update-barrier-watch.ts`: the clock and the timer of the barrier checks a main process runs again by itself after its runtime is lost, 0.1 s doubling to 0.8 s, for 5 s at most; nothing outside the watch decides when a check runs again, so the tests pass a fake clock to reach each delay, the limit and the 5 s deadline without waiting them out.
- `BackgroundSaves`' `busyTimeout`, in `src/noldova.desktop.runtime/src/services/database/background-saves.ts`: how long its thread waits for another connection before it leaves the log as it is, 1 second; when the thread asks for the lock is its own moment, so the tests shorten it to reach that answer without waiting a second each time, and lengthen it where another connection writes all the time.
- `DatabaseBackup.createAsync`'s `pauseMilliseconds`, in `src/noldova.desktop.runtime/src/services/database/database-backup.ts`, which it passes to `HeldFileRetry.runAsync`, in `src/noldova.desktop.runtime/src/services/files/held-file-retry.ts`: how long a backup waits before it tries again to remove a temporary file another program holds, 50 ms, for 40 tries at most; nothing outside the retry decides it, so the tests pass 0 to reach the last try without waiting 2 seconds.
- `ShellLog`'s `pauseMilliseconds`, in `src/noldova.desktop.runtime/src/services/database/shell-log.ts`: how long its thread waits before it tries again to copy what a reader kept in the log, 1 second; nothing outside the thread decides it, so the test of a reader that ends shortens it to reach the later copies without waiting a second for each.
- `ShellWriter`'s `pauseMilliseconds`, in `src/noldova.desktop.runtime/src/services/database/shell-writer.ts`: how long it waits after a failed flush before it writes over the change left in the log, 5 seconds; nothing outside it decides that, so the test shortens it to reach that write without waiting.
- `RememberedPermissionStore`'s `pauseMilliseconds`, in `src/noldova.desktop.runtime/src/services/permissions/remembered-permission-store.ts`: how long it waits before it tries a denial or removal it couldn't save again, 5 seconds; nothing outside it decides that, so the tests shorten it to reach the next try, and lengthen it where another moment must bring the try.
- `PermissionCenter`'s `saveWaitMilliseconds`, in `src/noldova.desktop.runtime/src/services/permissions/permission-center.ts`: how long an "allow always" waits to be saved, 30 seconds; the disk decides when it is, so the test of a disk that hangs passes 1 ms.
- `ThirdPartyPackage.prepareAsync`'s `download`: the `fetch` it downloads with; no server's answer can be timed to fail only once the attempt's limit has passed, so the test of a body cut by that limit passes a `fetch` whose body fails when the limit aborts it, rather than racing a real server against the limit, and the test of an answer that never starts passes the real `fetch` with the attempt's signal on its first attempt only, so the attempt meant to pass never races the test's short limit.
- `RuntimeProgram.runAsync`'s `limit`, in `src/noldova.desktop.runtime/src/services/runtime-program.ts`: how long a stopped runtime's process may still run, 3 seconds; nothing outside the runtime decides it, so the tests of what a held process does pass 1 second, one test of the entry script waits out the 3 seconds, and the test of the order of the guard's line and the kill passes `ExitGuard.start` 1 ms.
- `ModuleHost`'s `stopNoticeLimit`, in `src/noldova.desktop.runtime/src/services/modules/module-host.ts`: how long a module's stop takes before the log names the module, 5 seconds; nothing outside the host decides it, so the test of a stop that ends late passes 20 ms, and two tests of the real runtime wait out the 5 seconds.

### Casts the tests keep

Tests type their fakes like any other code; these casts and Object calls stay because no typed form compiles.
A patch of an overloaded function needs a cast because TypeScript checks a plain function against every overload, and a fake returns one type for all of them.

- `src/noldova.desktop.runtime/tests/fixtures/archive-switch.fixture.ts:17`: `Object.defineProperty` puts a setter on `process.noAsar`, the only way to see when the runtime sets it, and Node's types don't declare the property.
- `src/noldova.desktop.runtime/tests/fixtures/archive-switch.fixture.ts:27`: `Reflect.deleteProperty` removes that setter, since `delete` refuses a property the types don't declare.
- `src/noldova.desktop.runtime/tests/fixtures/descriptor-folder-patch.fixture.ts:36`: `fs.readdirSync` is overloaded, and the fake's string names don't match the overloads that return buffers or entries.
- `src/noldova.desktop.runtime/tests/fixtures/descriptor-folder-patch.fixture.ts:44`: `fs.readlinkSync` is overloaded, and the fake's string link doesn't match the overload that returns a buffer.
- `src/noldova.desktop.runtime/tests/fixtures/file-reads.fixture.ts:24`: `fs.promises.readFile` is overloaded, and the fake passes on the original's text or buffer.
- `src/noldova.desktop.runtime/tests/fixtures/file-system-patch.fixture.ts:40`: `fs.promises.readFile` is overloaded, and the fake returns text or the original's buffer.
- `src/noldova.desktop.runtime/tests/fixtures/held-read.fixture.ts:36`: `fs.promises.readFile` is overloaded, and the fake passes on the original's text or buffer.
- `src/noldova.desktop.runtime/tests/fixtures/unreadable-file.fixture.ts:25`: `fs.promises.readFile` is overloaded, and the fake passes on the original's text or buffer.
- `src/noldova.desktop.runtime/tests/models/tool-descriptor.test.ts:113`: the test passes risks outside the `ToolRisk` enum, as a JavaScript module can, and an enum type admits no other value.
- `src/noldova.desktop.window/tests/app/models/live-view.spec.ts:34`: `LiveView` takes the `ComponentRef` of a tab's content component, which renders a part through the window part host; the spec gives a ref whose instance holds only the element `LiveView` reads, so it measures scrolling and focus on an element it builds.
- `src/noldova.desktop.electron/tests/e2e/module-menus.spec.ts:32`: `Object.defineProperty` puts an accessor on the page's timer functions, so the fake clock's replacements still clear the native timers; only an accessor sees that assignment.
- `src/noldova.desktop.electron/tests/fixtures/linux-launch.fixture.ts:22`: `fs.promises.readdir` is overloaded, and the fake passes on the original's names, buffers or entries.
- `src/noldova.desktop.electron/tests/fixtures/spawn-patch.fixture.ts:25`: `child_process.spawn` is overloaded, its second argument is options in some overloads, and the fake child process has no typed streams for the overloads that promise them.

### nativeElement assertions

A component fixture's `nativeElement` is typed `any`, so a spec reads its host through `DomFixture.host(fixture)`, in `src/noldova.desktop.window/tests/fixtures/dom.fixture.ts`, which narrows it with `instanceof HTMLElement` and throws when the host is anything else.
The nativeElement assertions check, `scripts/checks/native-element-assertion-check.ts`, reads every test file under `src/` and fails on each line that takes `nativeElement` as a type unchecked, naming the file and line.
It refuses an assertion, `… .nativeElement as HTMLElement` or `<HTMLElement>….nativeElement`, and an expression that ends in `.nativeElement`, through members, calls and indexes such as `fixture.debugElement.query(By.css("button")).nativeElement` or `children[0].nativeElement`, when it is read into a declaration, a parameter's default or a typed arrow that names a type other than `unknown`, union types included, returned, or assigned to a variable or property declared before.
It also refuses a declaration that names a type and reads through a member of `nativeElement`, such as `const button: HTMLButtonElement | null = fixture.nativeElement.querySelector("button");`.
It refuses as well an assertion of a query's result on any root, `….querySelector(…) as HTMLElement` or, spread, `[...root.querySelectorAll(…)] as HTMLElement[]` and its tuple form, and a query under `nativeElement`, such as `fixture.nativeElement.querySelector(…)` or `[...fixture.nativeElement.querySelectorAll(…)]`, returned or read into a typed arrow, and an angle-bracket assertion of a query on any root, `(<HTMLElement>row.querySelector(…))`.
The typed generic, `querySelector<HTMLElement>(…)`, stays allowed.
A spec reads such an element through the same fixture instead: `DomFixture.one(root, selector)` and `DomFixture.oneOf(root, selector, HTMLInputElement)` return the first match checked with `instanceof` and throw when nothing matches or the match is of another class, `DomFixture.maybe` returns `null` where nothing matches for a spec that expects the element absent, `DomFixture.all` and `allOf` check every match, `DomFixture.closest` finds an ancestor and checks it, and `DomFixture.present` checks that an element a spec found in a list is there.
Code that runs in the page, inside a Playwright `evaluate`, can't reach the fixture, so it reads with the typed generic, `document.querySelector<HTMLElement>(…)`, and throws an error that names the selector when the result is `null`.
It reads one line at a time: it refuses an assertion that a line break splits from its expression, a line that starts with `as HTMLElement` or a code line that ends in `as`, but a read that a line break splits after its `=` passes, as does an untyped `nativeElement` passed to a typed parameter.

### Memory in window specs

A spec that checks that something left memory holds it through a `WeakRef`, calls `MemoryFixture.collectTwiceAsync()`, in `src/noldova.desktop.window/tests/fixtures/memory.fixture.ts`, and expects `deref()` to give `undefined`.
The fixture first lets the animation frame that is already queued pass: the CDK's overlay queues one as a dialog opens, and until it runs its callback holds that overlay, closed or not, and with it the element the focus goes back to.
This hides no leak, since what the app holds outlives a frame.
Then it always runs two full collections, one straight after the other, because one isn't always enough: on the Linux x64 CI runner a removed element was still there after the first in 10 of 84 tries, though nothing held it, and the second freed it every time.
The likely reason is a collection the engine had already begun: a forced collection then ends that cycle, which keeps what was in use when it was marked, and only the next full one frees it.
Two collections don't hide a leak, since what the app holds stays through any number of them, so a spec never repeats its check or waits for the memory to go itself.

### Window dates

Desktop's own window writes every date and time it shows, in About, the Modules list, the notifications popover and the toasts, through `TimeFormatService`, so each follows `desktop.timeFormat` and `desktop.dateTimeFormat` as they change, as a module's do ([MODULES.md](documents/MODULES.md#settings-and-their-scopes)).
The Window dates check, `scripts/checks/window-date-check.ts`, reads the script files and the `.html` templates under `src/noldova.desktop.window/src/`, but not the `.d.ts` declarations or the styles, naming the file and line of each line it refuses.
In a script it refuses `Intl.DateTimeFormat`, `toLocaleString`, `toLocaleDateString`, `toLocaleTimeString`, Angular's `formatDate` and `DatePipe`, and in a template the `date` pipe, such as `{{ at | date: "short" }}`.
It reads one line at a time and can't tell a date from a number: a type such as `Intl.DateTimeFormatOptions` passes, and `toLocaleString` on a number fails too, since a number takes `Intl.NumberFormat`.

## License

Noldova Desktop is licensed under the [MIT License](LICENSE).

It includes third-party material under its own licenses:

| What | Where | License | Obligations |
|---|---|---|---|
| Noldova Sans, derived from Inter by The Inter Project Authors | `assets/fonts/noldova-sans*.woff2` | SIL Open Font License 1.1, in `src/noldova.desktop.build/src/assets/licenses/fonts/INTER-OFL.txt` | Every copy carries the copyright notice and the license, a modified version is released only under the same license, the font is never sold by itself, and the authors' names are never used to promote a derived work. |
| Noldova Mono, derived from Inconsolata by The Inconsolata Project Authors | `assets/fonts/noldova-mono*.woff2` | SIL Open Font License 1.1, in `src/noldova.desktop.build/src/assets/licenses/fonts/INCONSOLATA-OFL.txt` | The same as Noldova Sans. |
| The en-US spelling dictionary, from SCOWL | `assets/dictionaries/` | The SCOWL license, in `assets/dictionaries/en-US-SCOWL.txt`, and the dictionaries' terms in `assets/dictionaries/HUNSPELL-DICTIONARIES-COPYING.txt` | Every copy keeps the copyright notices and the license text. |

## Trademarks

The code is under the MIT License, while the name "Noldova" and its logo are not: the MIT License grants no right to them.
The logo is the app icon in `assets/icons/`.
A build from this code that is published by anyone but Noldova uses another name and its own logo.
