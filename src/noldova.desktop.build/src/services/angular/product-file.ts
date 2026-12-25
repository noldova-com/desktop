/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { ProductIdentity } from "../../models/packages/product-identity.ts";
import { AboutLogo } from "./about-logo.ts";
import { TitleBarIcon } from "./title-bar-icon.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";

export class ProductFile {
  private readonly root: string;

  public constructor(root: string) {
    this.root = root;
  }

  public get file(): string {
    return path.join(this.root, ...Resources.productFileSegments);
  }

  public async writeAsync(isDocumentTabs: boolean, isBrowserTabs: boolean = false): Promise<void> {
    const product = await ProductIdentity.readAsync(this.root);
    await FolderCreation.createAsync(path.dirname(this.file));
    await writeFile(this.file, [
      Resources.licenseHeaderBlock,
      Resources.productAboutTypeImport,
      String.empty,
      Resources.formatProductNameLine(product.name),
      Resources.formatProductAboutLine({ ...product.about.toJson(), logo: AboutLogo.of(this.root, product)?.toJson() ?? null }),
      Resources.formatProductTitleBarLine({ name: product.titleBarName, icon: TitleBarIcon.of(this.root, product)?.address ?? null, documentTabs: isDocumentTabs || product.isTitleBarDocumentTabs,
        tabStyle: isBrowserTabs ? Resources.browserTabStyle : product.titleBarTabStyle, panelActions: !isBrowserTabs && product.hasTitleBarPanelActions,
        leftDock: !isBrowserTabs && product.hasTitleBarLeftDock, navigation: !isBrowserTabs && product.hasTitleBarNavigation }),
      Resources.formatProductLayoutLine(product.layout.toJson()),
      Resources.formatProductHiddenMenuGroupsLine(product.hiddenMenuGroups),
      Resources.formatProductHideMacLayoutButtonLine(product.hidesMacLayoutButton),
      Resources.formatProductStatusBarLine(!isBrowserTabs && product.hasStatusBar),
      Resources.formatProductIsBrowserAppLine(!Object.isNull(product.browserModule)),
      String.empty
    ].join(Resources.lineSeparator));
  }
}
