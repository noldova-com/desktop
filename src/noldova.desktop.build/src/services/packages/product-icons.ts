/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, cp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BuildException } from "../../exceptions/build.exception.ts";
import { ProductIdentity } from "../../models/packages/product-identity.ts";
import type { ProductIconsPackage } from "../../models/packages/product-icons-package.ts";
import { Resources } from "../../resources.ts";
import { FolderCreation } from "../files/folder-creation.ts";

export class ProductIcons {
  private readonly root: string;

  public constructor(root: string) {
    this.root = root;
  }

  public async writeAsync(): Promise<void> {
    const product = await ProductIdentity.readAsync(this.root);
    if (Object.isNull(product.iconsPackage))
      return;
    const source = product.iconsPackage;
    const files = new Map<string, string>();
    for (const [name, suffix] of Resources.productPackageIconFiles)
      files.set(name, this.locate(source, Resources.formatProductPackageIcon(source.app, suffix)));
    for (const state of Resources.productPackageTrayStates)
      for (const suffix of Resources.productPackageTraySuffixes)
        files.set(Resources.formatProductTrayIcon(state, suffix), this.locate(source, Resources.formatProductPackageTrayIcon(source.app, state, suffix)));
    if (!Object.isNull(source.folder) && !existsSync(this.resolve(source.folder)))
      throw new BuildException(Resources.formatProductIconsFolderMissing(source.folder));
    const folder = path.join(this.root, ...product.icons.split(Resources.pathSegmentSeparator));
    await rm(folder, { recursive: true, force: true });
    await FolderCreation.createAsync(path.join(folder, Resources.productTrayFolder));
    for (const [name, file] of files)
      await copyFile(file, path.join(folder, ...name.split(Resources.pathSegmentSeparator)));
    if (!Object.isNull(source.folder))
      await cp(this.resolve(source.folder), folder, { recursive: true, force: true });
  }

  private resolve(folder: string): string {
    return path.join(this.root, ...folder.split(Resources.pathSegmentSeparator));
  }

  private locate(source: ProductIconsPackage, file: string): string {
    try {
      return createRequire(path.join(this.root, Resources.packageManifestFileName)).resolve(Resources.formatProductPackageIconSpecifier(source.name, file));
    }
    catch (error) {
      throw new BuildException(Resources.formatProductPackageIconMissing(source.name, source.app, file), new ExceptionOptions(error));
    }
  }
}
