/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { UiWorkflowBuild } from "./ui-workflow-build.ts";

export class UiWorkflowsResources {
  public static readonly playwrightCli: readonly string[] = ["node_modules", "playwright", "cli.js"];
  public static readonly playwrightConfig: string = "src/noldova.desktop.electron/tests/e2e/playwright.config.ts";
  public static readonly typeScriptCli: readonly string[] = ["node_modules", "typescript", "bin", "tsc"];
  public static readonly endToEndProject: string = "src/noldova.desktop.electron/tests/e2e";
  public static readonly projectOption: string = "--project";
  public static readonly testCommand: string = "test";
  public static readonly configOption: string = "--config";
  public static readonly recordSegments: readonly string[] = ["_build", "ui-builds.record"];
  public static readonly declarationsSegments: readonly string[] = ["_build", "modules", "declarations.json"];
  public static readonly productSegments: readonly string[] = ["_build", "product.json"];
  public static readonly documentTabsSpec: string = "title-bar-document-tabs.spec.ts";
  public static readonly browserTabsSpec: string = "title-bar-browser-tabs.spec.ts";
  public static readonly withoutClockSpec: string = "docking.spec.ts";
  public static readonly updateFeedSpec: string = "updates.spec.ts";
  public static readonly builds: readonly UiWorkflowBuild[] = [
    new UiWorkflowBuild(["--test", "--without", "notes", "--without", "alarm", "--without", "clock", "--without", "reminder", "--without", "beacon", "--without", "pages", "--output", "_build/variants/no-modules"],
      ["_build", "variants", "no-modules"]),
    new UiWorkflowBuild(["--test", "--without", "alarm", "--without", "clock", "--output", "_build/variants/without-clock"], ["_build", "variants", "without-clock"],
      UiWorkflowsResources.withoutClockSpec),
    new UiWorkflowBuild(["--test", "--update-feed", "http://127.0.0.1:47324/", "--output", "_build/variants/update-feed"], ["_build", "variants", "update-feed"],
      UiWorkflowsResources.updateFeedSpec),
    new UiWorkflowBuild(["--test", "--document-tabs", "--output", "_build/variants/document-tabs"], ["_build", "variants", "document-tabs"], UiWorkflowsResources.documentTabsSpec),
    new UiWorkflowBuild(["--test", "--browser-tabs", "--output", "_build/variants/browser-tabs"], ["_build", "variants", "browser-tabs"], UiWorkflowsResources.browserTabsSpec),
    new UiWorkflowBuild(["--test"], ["_build", "window"])
  ];
  public static readonly shardPattern: RegExp = /^--shard=([1-9]\d*)\/([2-9]|[1-9]\d+)$/;
  public static readonly openOptionPattern: RegExp = /^-[^=]*$/;
  public static readonly specFolder: string = `${UiWorkflowsResources.endToEndProject}/`;
  public static readonly specSuffix: string = ".spec.ts";
  public static readonly variantBuildSeconds: number = 20;
  public static readonly otherSpecSeconds: number = 7;
  public static readonly specSeconds: ReadonlyMap<string, number> = new Map([
    ["web-views.spec.ts", 584], ["web-view-forms.spec.ts", 220], ["gallery.spec.ts", 193], ["teardown.spec.ts", 185], ["settings.spec.ts", 123],
    ["document-groups.spec.ts", 90], ["web-view-cache.spec.ts", 88], ["quit.spec.ts", 87], ["docking.spec.ts", 78], ["web-view-pdf.spec.ts", 62],
    ["reconnecting.spec.ts", 60], ["web-view-sessions.spec.ts", 59], ["web-view-stuck.spec.ts", 59], ["web-view-boxes.spec.ts", 55],
    ["web-view-menu.spec.ts", 55], ["developer-tools.spec.ts", 54], ["one-search.spec.ts", 52], ["web-view-print.spec.ts", 44],
    ["notifications.spec.ts", 42], ["web-view-history.spec.ts", 42], ["harness.spec.ts", 40], ["web-view-removal.spec.ts", 38],
    ["web-view-downloads.spec.ts", 36], ["web-view-permissions.spec.ts", 35], ["modules-document.spec.ts", 33], ["toolbars.spec.ts", 32],
    ["dock-yield.spec.ts", 28], ["empty-window.spec.ts", 28], ["virtual-list.spec.ts", 26], ["web-view-sleep.spec.ts", 25],
    ["window-state.spec.ts", 25], ["menu-bar.spec.ts", 24], ["web-view-uploads.spec.ts", 24], ["window-look.spec.ts", 24],
    ["web-view-local.spec.ts", 23], ["web-view-sound.spec.ts", 22], ["zoom.spec.ts", 21], ["activity-bar.spec.ts", 20],
    ["title-bar-browser-tabs.spec.ts", 20], ["view-toolbars.spec.ts", 20], ["web-view-devices-ended.spec.ts", 19]
  ]);
  public static readonly listArguments: readonly string[] = ["--list", "--reporter=list"];
  public static readonly listTimeout: number = 300000;
  public static readonly notListed: string = "Playwright couldn't list the specs this run takes, as before the packages are first built, so every variant made for one spec builds too.\n";
  public static readonly current: string = "The builds of the UI workflows are current.\n";
  public static readonly requireCurrent: string = "--require-current";
  public static readonly buildOnly: string = "--build-only";
  public static readonly buildOnlyTimeout: number = 900000;
  public static readonly notCurrent: string = "The builds of the UI workflows are not current, and --require-current forbids building them here, so nothing ran.\n";
  public static readonly building: string = "Building the test build and its variants for the UI workflows...\n";

  public static formatSpecFilter(spec: string): string {
    return `[\\\\/]${`${UiWorkflowsResources.specFolder}${spec}`.split("/").map(t => RegExp.escape(t)).join("[\\\\/]")}$`;
  }

  public static formatShard(part: number, count: number, specs: readonly string[]): string {
    return `Shard ${part} of ${count}, split by measured time, runs ${specs.length} spec files: ${specs.join(", ")}\n`;
  }

  public static formatBuildTimedOut(buildArguments: readonly string[]): string {
    return `The UI workflows' build with ${buildArguments.join(" ")} didn't end within ${UiWorkflowsResources.buildOnlyTimeout / 60000} minutes, so it was stopped and nothing more was built.\n`;
  }
}
