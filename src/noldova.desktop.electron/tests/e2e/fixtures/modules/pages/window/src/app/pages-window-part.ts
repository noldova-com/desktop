/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CommandContribution, DockSide, DocumentContribution, type IWindowPart, type IWindowPartContext, MenuRowContribution, ViewContribution } from "@noldova/desktop.window";

import { HandedLinks } from "./components/page/handed-links";

export class PagesWindowPart implements IWindowPart {
  private linkCount: number = 0;
  private soundingCount: number = 0;
  private isMarkAllowed: boolean = false;

  public readonly moduleId: string = "pages";

  public openBrowserLink?: (address: string, isStartup?: boolean, instance?: string) => void;

  public async activateAsync(context: IWindowPartContext): Promise<void> {
    let lastFile: { address: string; instance: string } | undefined;
    this.openBrowserLink = (address, isStartup, instance) => {
      if (instance !== undefined)
        lastFile = { address, instance };
      const opened = instance ?? `link-${++this.linkCount}`;
      const shown = HandedLinks.keep(opened, address);
      context.openDocument("pages.page", opened, isStartup ? `Startup ${shown}` : shown);
    };
    context.registerCommand(new CommandContribution("pages.repeatFile", "Repeat the file instance", null, null, async () => {
      if (lastFile !== undefined)
        context.openDocument("pages.page", lastFile.instance, lastFile.address);
      return null;
    }));
    context.registerDocument(new DocumentContribution("pages.page",
      () => import("./components/page/page.component").then(t => t.PageComponent)));
    context.onDocumentLeaving("pages.page", () => Promise.resolve());
    context.registerView(new ViewContribution("pages.side", "Side page", "web", DockSide.Right, false,
      () => import("./components/side/side.component").then(t => t.SideComponent), undefined, { hasInstances: true }));
    context.registerCommand(new CommandContribution("pages.openPage", "Open the page", null, null, async () => {
      context.openDocument("pages.page", "1", "Page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.showPageInDialog", "Show the page in a dialog", null, null, async () => {
      await context.showInDialogAsync("pages.page", { instance: "1", title: "Page" });
      return null;
    }));
    addEventListener("pages-open-sounding", event => {
      if (event instanceof CustomEvent && Object.isString(event.detail))
        context.openDocument("pages.page", `sounding-${++this.soundingCount}`, event.detail);
    });
    addEventListener("pages-open-behind", () => {
      context.openDocument("pages.page", "behind", "Behind", { activate: false });
      context.prepareDocument("pages.page", "behind");
    });
    context.registerCommand(new CommandContribution("pages.openSide", "Open the side page", null, null, async () => {
      context.openView("pages.side", "1", "Side page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.openSaving", "Open the saving page", null, null, async () => {
      context.openDocument("pages.page", "saving", "Saving page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.openAsking", "Open the asking page", null, null, async () => {
      context.openDocument("pages.page", "asking", "Asking page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.openWaiting", "Open the waiting page", null, null, async () => {
      context.openDocument("pages.page", "waiting", "Waiting page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.openKeeping", "Open the keeping page", null, null, async () => {
      context.openDocument("pages.page", "keeping", "Keeping page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.copyKeeping", "Copy the keeping page", null, null, async () => {
      context.openDocument("pages.page", "copy", "Copied page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.openInspecting", "Open the inspecting page", null, null, async () => {
      context.openDocument("pages.page", "inspecting", "Inspecting page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.openOther", "Open the other profile's page", null, null, async () => {
      context.openDocument("pages.page", "other", "Other profile's page");
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.mark", "Mark the page", null, "Mod+Shift+L", async () => {
      context.updateDocument("pages.page", "1", { title: "Marked page" });
      return null;
    }, () => this.isMarkAllowed));
    context.registerCommand(new CommandContribution("pages.allowMark", "Allow the mark", null, null, async () => {
      this.isMarkAllowed = true;
      context.updateDocument("pages.page", "1", { title: "Mark allowed" });
      return null;
    }));
    context.registerCommand(new CommandContribution("pages.find", "Find on the page", null, null, async () => {
      const field = document.createElement("input");
      field.id = "pages-find";
      document.body.append(field);
      await new Promise(resolve => requestAnimationFrame(resolve));
      field.focus();
      return null;
    }));
    context.provideMenuGroup("pages.pageFind", t => String(t["page"]).endsWith("/find") ? [new MenuRowContribution("pages.find", {})] : []);
  }

  public async reconnectAsync(): Promise<boolean> {
    return true;
  }

  public async deactivateAsync(): Promise<void> {
  }
}
