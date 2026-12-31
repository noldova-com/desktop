/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import { UpdateFeed } from "../../services/packages/update-feed.ts";
import { ProductAbout } from "./product-about.ts";
import { ProductCategories } from "./product-categories.ts";
import { ProductDeviceFolders } from "./product-device-folders.ts";
import { ProductIconsPackage } from "./product-icons-package.ts";
import { ProductLayout } from "./product-layout.ts";
import { ProductTitleBar } from "./product-title-bar.ts";
import { ProductTrayItem } from "./product-tray-item.ts";
import { Resources } from "../../resources.ts";

export class ProductIdentity {
  public readonly name: string;
  public readonly publisher: string;
  public readonly slug: string;
  public readonly applicationId: string;
  public readonly developmentApplicationId: string;
  public readonly dataFolder: string;
  public readonly windowsDeviceFolder: string;
  public readonly macosDeviceFolder: string;
  public readonly linuxDeviceFolder: string;
  public readonly dataDirectoryVariable: string;
  public readonly icons: string;
  public readonly releaseRepository: string;
  public readonly macCategory: string;
  public readonly linuxCategory: string;
  public readonly windowsSigning: Readonly<Record<string, unknown>> | null;
  public readonly permissionsModule: string | null;
  public readonly about: ProductAbout;
  public readonly namedUpdateFeed: string | null;
  public readonly installFolder: string | null;
  public readonly titleBarName: string | null;
  public readonly titleBarIcon: string | null;
  public readonly isTitleBarDocumentTabs: boolean;
  public readonly titleBarTabStyle: string;
  public readonly hasTitleBarPanelActions: boolean;
  public readonly hasTitleBarLeftDock: boolean;
  public readonly hasTitleBarNavigation: boolean;
  public readonly tray: readonly ProductTrayItem[] | null;
  public readonly isManyWindows: boolean;
  public readonly iconsPackage: ProductIconsPackage | null;
  public readonly hasWindowOpacity: boolean;
  public readonly layout: ProductLayout;
  public readonly hiddenMenuGroups: readonly string[];
  public readonly hidesMacLayoutButton: boolean;
  public readonly hasStatusBar: boolean;
  public readonly browserModule: string | null;
  public readonly updateExplanation: string | null;
  public readonly microphoneModule: string | null;
  public readonly webCacheSize: number | null;

  public constructor(
    name: string,
    publisher: string,
    slug: string,
    applicationId: string,
    developmentApplicationId: string,
    dataFolder: string,
    deviceFolders: ProductDeviceFolders,
    dataDirectoryVariable: string,
    icons: string,
    releaseRepository: string,
    categories: ProductCategories = ProductCategories.DEFAULT,
    windowsSigning: Readonly<Record<string, unknown>> | null = null,
    permissionsModule: string | null = null,
    about: ProductAbout = ProductAbout.NONE,
    namedUpdateFeed: string | null = null,
    installFolder: string | null = null,
    titleBar: ProductTitleBar = ProductTitleBar.NONE,
    tray: readonly ProductTrayItem[] | null = null,
    isManyWindows: boolean = false,
    iconsPackage: ProductIconsPackage | null = null,
    hasWindowOpacity: boolean = false,
    layout: ProductLayout = ProductLayout.NONE,
    hiddenMenuGroups: readonly string[] = [],
    hidesMacLayoutButton: boolean = false,
    hasStatusBar: boolean = true,
    browserModule: string | null = null,
    webCacheSize: number | null = null,
    updateExplanation: string | null = null,
    microphoneModule: string | null = null) {
    const titleBarName = titleBar.name;
    const titleBarIcon = titleBar.icon;
    ProductIdentity.require(name.trim().length > 0 && !Resources.productUnsafeNamePattern.test(name), Resources.productNameField, Resources.productNameExpected);
    ProductIdentity.require(Resources.productFileNamePattern.test(name), Resources.productNameField, Resources.productFileNameExpected);
    ProductIdentity.require(publisher.trim().length > 0 && !Resources.productUnsafePublisherPattern.test(publisher), Resources.productPublisherField, Resources.productPublisherExpected);
    ProductIdentity.require(Resources.productSlugPattern.test(slug), Resources.productSlugField, Resources.productSlugExpected);
    ProductIdentity.require(Resources.productApplicationIdPattern.test(applicationId), Resources.productApplicationIdField, Resources.productApplicationIdExpected);
    ProductIdentity.require(Resources.productApplicationIdPattern.test(developmentApplicationId) && developmentApplicationId !== applicationId,
      Resources.productDevelopmentApplicationIdField, Resources.productDevelopmentApplicationIdExpected);
    ProductIdentity.requireRelativeFolder(dataFolder, Resources.productDataFolderField);
    ProductIdentity.requireRelativeFolder(deviceFolders.windows, Resources.productWindowsDeviceFolderPath);
    ProductIdentity.requireRelativeFolder(deviceFolders.macos, Resources.productMacosDeviceFolderPath);
    ProductIdentity.requireRelativeFolder(deviceFolders.linux, Resources.productLinuxDeviceFolderPath);
    ProductIdentity.requireRelativeFolder(icons, Resources.productIconsField);
    if (!Object.isNull(iconsPackage)) {
      ProductIdentity.require(Resources.productIconsPackagePattern.test(iconsPackage.name), Resources.productIconsPackagePath, Resources.productIconsPackageExpected);
      ProductIdentity.require(Resources.productIconsAppPattern.test(iconsPackage.app), Resources.productIconsAppPath, Resources.productIconsAppExpected);
      if (!Object.isNull(iconsPackage.folder))
        ProductIdentity.requireRelativeFolder(iconsPackage.folder, Resources.productIconsFolderPath);
    }
    ProductIdentity.require(Resources.productVariablePattern.test(dataDirectoryVariable), Resources.productDataDirectoryVariableField, Resources.productVariableExpected);
    ProductIdentity.require(Resources.productRepositoryPattern.test(releaseRepository), Resources.productReleaseRepositoryField, Resources.productRepositoryExpected);
    ProductIdentity.require(Resources.productMacCategoryPattern.test(categories.macos), Resources.productMacCategoryPath, Resources.productMacCategoryExpected);
    ProductIdentity.require(Resources.productLinuxCategoryPattern.test(categories.linux), Resources.productLinuxCategoryPath, Resources.productLinuxCategoryExpected);
    ProductIdentity.require(Object.isNull(about.description) || (about.description.trim().length > 0 && !Resources.productLineBreakPattern.test(about.description)),
      Resources.productDescriptionPath, Resources.productDescriptionExpected);
    ProductIdentity.requireSecureAddress(about.website, Resources.productWebsitePath);
    ProductIdentity.requireSecureAddress(about.releases, Resources.productReleasesPath);
    ProductIdentity.require(Object.isNull(about.licenses) || about.licenses.trim().length > 0, Resources.productLicensesPath, Resources.productLicensesExpected);
    ProductIdentity.require(Object.isNull(namedUpdateFeed) || UpdateFeed.isNamed(namedUpdateFeed), Resources.productUpdateFeedField, Resources.productUpdateFeedExpected);
    ProductIdentity.require(Object.isNull(installFolder) || Resources.productInstallFolderPattern.test(installFolder), Resources.productInstallFolderField,
      Resources.productInstallFolderExpected);
    ProductIdentity.require(Object.isNull(titleBarName) || (titleBarName.trim().length > 0 && !Resources.productLineBreakPattern.test(titleBarName)),
      Resources.productTitleBarNameField, Resources.productTitleBarNameExpected);
    ProductIdentity.require(Object.isNull(titleBarIcon) || ProductIdentity.isTitleBarIcon(titleBarIcon), Resources.productTitleBarIconField, Resources.productTitleBarIconExpected);
    ProductIdentity.require(hiddenMenuGroups.every((t, index) => Resources.shellMenuGroups.has(t) && hiddenMenuGroups.indexOf(t) === index),
      Resources.productHiddenMenuGroupsField, Resources.productHiddenMenuGroupsExpected);
    ProductIdentity.require(titleBar.tabStyle === Resources.panelTabStyle || (titleBar.tabStyle === Resources.browserTabStyle && titleBar.isDocumentTabs),
      Resources.productTitleBarTabStyleField, Resources.productTitleBarTabStyleExpected);
    tray?.forEach((t, index) => ProductIdentity.requireTrayItem(t, index, tray.slice(0, index)));

    this.name = name;
    this.publisher = publisher;
    this.slug = slug;
    this.applicationId = applicationId;
    this.developmentApplicationId = developmentApplicationId;
    this.dataFolder = dataFolder;
    this.windowsDeviceFolder = deviceFolders.windows;
    this.macosDeviceFolder = deviceFolders.macos;
    this.linuxDeviceFolder = deviceFolders.linux;
    this.dataDirectoryVariable = dataDirectoryVariable;
    this.icons = icons;
    this.releaseRepository = releaseRepository;
    this.macCategory = categories.macos;
    this.linuxCategory = categories.linux;
    this.windowsSigning = windowsSigning;
    this.permissionsModule = permissionsModule;
    this.about = about;
    this.namedUpdateFeed = namedUpdateFeed;
    this.installFolder = installFolder;
    this.titleBarName = titleBarName;
    this.titleBarIcon = titleBarIcon;
    this.isTitleBarDocumentTabs = titleBar.isDocumentTabs;
    this.titleBarTabStyle = titleBar.tabStyle;
    this.hasTitleBarPanelActions = titleBar.hasPanelActions;
    this.hasTitleBarLeftDock = titleBar.hasLeftDock;
    this.hasTitleBarNavigation = titleBar.hasNavigation;
    this.tray = tray;
    this.isManyWindows = isManyWindows;
    this.iconsPackage = iconsPackage;
    this.hasWindowOpacity = hasWindowOpacity;
    this.layout = layout;
    this.hiddenMenuGroups = [...hiddenMenuGroups];
    this.hidesMacLayoutButton = hidesMacLayoutButton;
    this.hasStatusBar = hasStatusBar;
    this.browserModule = browserModule;
    this.webCacheSize = webCacheSize;
    this.updateExplanation = updateExplanation;
    this.microphoneModule = microphoneModule;
  }

  public static async readAsync(root: string): Promise<ProductIdentity> {
    let manifest: JsonReader;
    try {
      manifest = JsonReader.parse(await readFile(path.join(root, Resources.packageManifestFileName), Resources.textEncoding));
    }
    catch (error) {
      throw new BuildException(Resources.productMissing, new ExceptionOptions(error));
    }
    return ProductIdentity.fromManifest(manifest);
  }

  public static fromManifest(manifest: JsonReader): ProductIdentity {
    const product = ProductIdentity.readRecord(ProductIdentity.readRecord(manifest, Resources.manifestDesktopField), Resources.productField);
    if (Object.isNull(product))
      throw new BuildException(Resources.productMissing);
    if (product.hasField(Resources.productWindowsPublisherField))
      throw new BuildException(Resources.productWindowsPublisherRemoved);
    const folders = ProductIdentity.readRecord(product, Resources.productDeviceFoldersField);
    const categories = ProductIdentity.readRecord(product, Resources.productCategoriesField);
    const about = ProductIdentity.readRecord(product, Resources.productAboutField);
    ProductIdentity.require(!product.hasField(Resources.productAboutField) || !Object.isNull(about), Resources.productAboutField, Resources.productAboutExpected);
    const tray = ProductIdentity.readTray(product);
    const isManyWindows = ProductIdentity.readFlag(product, Resources.productManyWindowsField, Resources.productManyWindowsExpected);
    const permissionsModule = ProductIdentity.readModule(product, Resources.productPermissionsModuleField);
    const iconsPackage = ProductIdentity.readIconsPackage(product);
    ProductIdentity.requireItemOffered(tray, Resources.productTrayNewWindowItem, isManyWindows, Resources.productTrayNewWindowExpected);
    ProductIdentity.requireItemOffered(tray, Resources.productTrayAgentsItem, !Object.isNull(permissionsModule), Resources.productTrayAgentsExpected);
    return new ProductIdentity(
      ProductIdentity.readText(product, Resources.productNameField),
      ProductIdentity.readText(product, Resources.productPublisherField),
      ProductIdentity.readText(product, Resources.productSlugField),
      ProductIdentity.readText(product, Resources.productApplicationIdField),
      ProductIdentity.readText(product, Resources.productDevelopmentApplicationIdField),
      ProductIdentity.readText(product, Resources.productDataFolderField),
      new ProductDeviceFolders(ProductIdentity.readText(folders, Resources.windowsTarget), ProductIdentity.readText(folders, Resources.macosTarget),
        ProductIdentity.readText(folders, Resources.linuxTarget)),
      ProductIdentity.readText(product, Resources.productDataDirectoryVariableField),
      Object.isNull(iconsPackage) ? ProductIdentity.readText(product, Resources.productIconsField) : Resources.productIconsBuildFolder,
      ProductIdentity.readText(product, Resources.productReleaseRepositoryField),
      new ProductCategories(ProductIdentity.readText(categories, Resources.macosTarget, Resources.productDefaultMacCategory),
        ProductIdentity.readText(categories, Resources.linuxTarget, Resources.productDefaultLinuxCategory)),
      ProductIdentity.readRecord(product, Resources.productWindowsSigningField)?.toJson() ?? null,
      permissionsModule,
      new ProductAbout(ProductIdentity.readOptionalText(about, Resources.productDescriptionField), ProductIdentity.readOptionalText(about, Resources.productWebsiteField),
        ProductIdentity.readOptionalText(about, Resources.productReleasesField), ProductIdentity.readOptionalText(about, Resources.productLicensesField)),
      ProductIdentity.readOptionalText(product, Resources.productUpdateFeedField),
      ProductIdentity.readOptionalText(product, Resources.productInstallFolderField),
      new ProductTitleBar(ProductIdentity.readOptionalText(product, Resources.productTitleBarNameField), ProductIdentity.readOptionalText(product, Resources.productTitleBarIconField),
        ProductIdentity.readFlag(product, Resources.productTitleBarDocumentTabsField, Resources.productTitleBarDocumentTabsExpected),
        ProductIdentity.readText(product, Resources.productTitleBarTabStyleField, Resources.panelTabStyle),
        ProductIdentity.readFlag(product, Resources.productTitleBarPanelActionsField, Resources.productTitleBarPanelActionsExpected, true),
        ProductIdentity.readFlag(product, Resources.productTitleBarLeftDockField, Resources.productTitleBarLeftDockExpected, true),
        ProductIdentity.readFlag(product, Resources.productTitleBarNavigationField, Resources.productTitleBarNavigationExpected, true)),
      tray,
      isManyWindows,
      iconsPackage,
      ProductIdentity.readFlag(product, Resources.productWindowOpacityField, Resources.productWindowOpacityExpected),
      ProductLayout.read(product),
      ProductIdentity.readHiddenMenuGroups(product),
      ProductIdentity.readFlag(product, Resources.productHideMacLayoutButtonField, Resources.productHideMacLayoutButtonExpected),
      ProductIdentity.readFlag(product, Resources.productStatusBarField, Resources.productStatusBarExpected, true),
      ProductIdentity.readModule(product, Resources.productBrowserModuleField),
      ProductIdentity.readWebCacheSize(product),
      ProductIdentity.readUpdateExplanation(product),
      ProductIdentity.readModule(product, Resources.microphoneModuleField));
  }

  public get updateFeed(): string {
    return this.namedUpdateFeed ?? UpdateFeed.ofRepository(this.releaseRepository);
  }

  public get checkoutVariable(): string {
    return `${this.slug.toUpperCase().replaceAll(Resources.kebabSeparator, Resources.snakeSeparator)}${Resources.checkoutVariableSuffix}`;
  }

  public isReleaseRepository(repository: string): boolean {
    return repository.toLowerCase() === this.releaseRepository.toLowerCase();
  }

  public formatDevelopmentApplicationId(checkout: string): string {
    const hash = createHash(Resources.hashAlgorithm).update(realpathSync(checkout)).digest(Resources.hashEncoding).slice(0, Resources.checkoutHashLength);
    return Resources.formatCheckoutApplicationId(this.developmentApplicationId, hash);
  }

  private static readModule(product: JsonReader, field: string): string | null {
    const name = product.hasField(field) ? product.readValue(field) : null;
    return Object.isString(name) ? name : null;
  }

  private static readUpdateExplanation(product: JsonReader): string | null {
    if (!product.hasField(Resources.productUpdateExplanationField))
      return null;
    const text = product.readValue(Resources.productUpdateExplanationField);
    if (Object.isString(text) && !String.isNullOrWhitespace(text) && text.length <= Resources.productUpdateExplanationLimit && !Resources.updateExplanationBreakPattern.test(text))
      return text;
    throw new BuildException(Resources.formatProductFieldInvalid(Resources.productUpdateExplanationField, Resources.productUpdateExplanationExpected));
  }

  private static readWebCacheSize(product: JsonReader): number | null {
    if (!product.hasField(Resources.productWebCacheSizeField))
      return null;
    const size = product.readValue(Resources.productWebCacheSizeField);
    if (Object.isNumber(size) && Number.isInteger(size) && size >= Resources.productWebCacheSizeLeast && size <= Resources.productWebCacheSizeMost)
      return size;
    throw new BuildException(Resources.formatProductFieldInvalid(Resources.productWebCacheSizeField, Resources.productWebCacheSizeExpected));
  }

  private static isRelativeFolder(folder: string): boolean {
    return folder.split(Resources.pathSegmentSeparator).every(t => t.length > 0 && t !== Resources.currentFolderSegment && t !== Resources.parentFolderSegment
      && !Resources.productUnsafeSegmentPattern.test(t));
  }

  private static requireRelativeFolder(folder: string, field: string): void {
    ProductIdentity.require(ProductIdentity.isRelativeFolder(folder), field, Resources.productFolderExpected);
  }

  private static requireSecureAddress(address: string | null, field: string): void {
    ProductIdentity.require(Object.isNull(address) || ProductIdentity.isSecureAddress(address), field, Resources.productAddressExpected);
  }

  private static isTitleBarIcon(icon: string): boolean {
    return Resources.productTitleBarIconDataPattern.test(icon) || (ProductIdentity.isRelativeFolder(icon) && Resources.productTitleBarIconFilePattern.test(icon));
  }

  private static readTray(product: JsonReader): readonly ProductTrayItem[] | null {
    if (!product.hasField(Resources.productTrayField))
      return null;
    const entries = product.readValue(Resources.productTrayField);
    if (!Array.isArray(entries))
      throw new BuildException(Resources.formatProductFieldInvalid(Resources.productTrayField, Resources.productTrayExpected));
    entries.forEach((t, index) => ProductIdentity.require(Object.isPlainObject(t), Resources.formatTrayFieldPath(index), Resources.productTrayEntryExpected));
    return product.readObjectArray(Resources.productTrayField).map((t, index) => ProductIdentity.readTrayItem(t, index));
  }

  private static requireItemOffered(tray: readonly ProductTrayItem[] | null, item: string, isOffered: boolean, expected: string): void {
    const index = tray?.findIndex(t => t.item === item) ?? -1;
    ProductIdentity.require(index < 0 || isOffered, Resources.formatTrayFieldPath(index, Resources.productTrayItemField), expected);
  }

  private static readTrayItem(entry: JsonReader, index: number): ProductTrayItem {
    if (entry.hasField(Resources.productTraySeparatorField)) {
      ProductIdentity.require(entry.readValue(Resources.productTraySeparatorField) === true && Object.keys(entry.toJson()).length === 1,
        Resources.formatTrayFieldPath(index, Resources.productTraySeparatorField), Resources.productTraySeparatorExpected);
      return ProductTrayItem.SEPARATOR;
    }
    return new ProductTrayItem(ProductIdentity.readOptionalText(entry, Resources.productTrayItemField), false, ProductIdentity.readOptionalText(entry, Resources.productTrayTextField),
      ProductIdentity.readOptionalText(entry, Resources.productTrayToggledTextField), ProductIdentity.readOptionalText(entry, Resources.productTrayCommandField), ProductIdentity.readOptionalText(entry, Resources.productTrayIconField),
      ProductIdentity.readOptionalText(entry, Resources.productTrayIconDarkField));
  }

  private static requireTrayItem(entry: ProductTrayItem, index: number, earlier: readonly ProductTrayItem[]): void {
    if (entry.isSeparator)
      return;
    const item = entry.item;
    const text = entry.text;
    const command = entry.command;
    if (Object.isNull(item)) {
      ProductIdentity.require(!Object.isNull(command) && Resources.qualifiedNamePattern.test(command), Resources.formatTrayFieldPath(index, Resources.productTrayCommandField),
        Resources.productTrayCommandExpected);
      ProductIdentity.require(!Object.isNull(text), Resources.formatTrayFieldPath(index, Resources.productTrayTextField), Resources.productTrayTextExpected);
    }
    else {
      ProductIdentity.require(Resources.productTrayItems.includes(item) && earlier.every(t => t.item !== item), Resources.formatTrayFieldPath(index, Resources.productTrayItemField),
        Resources.productTrayItemExpected);
      ProductIdentity.require(Object.isNull(command), Resources.formatTrayFieldPath(index, Resources.productTrayCommandField), Resources.productTrayCommandExpected);
    }
    const isTitled = !Object.isNull(item) && Resources.productTrayTitledItems.includes(item);
    ProductIdentity.require(!isTitled || Object.isNull(text), Resources.formatTrayFieldPath(index, Resources.productTrayTextField), Resources.productTrayTitledTextExpected);
    ProductIdentity.require(!isTitled || Object.isNull(entry.toggledText), Resources.formatTrayFieldPath(index, Resources.productTrayToggledTextField),
      Resources.productTrayTitledTextExpected);
    ProductIdentity.require(ProductIdentity.isLabel(text), Resources.formatTrayFieldPath(index, Resources.productTrayTextField), Resources.productTrayTextExpected);
    ProductIdentity.require(Object.isNull(entry.toggledText) || (!Object.isNull(item) && Resources.productTrayToggleItems.includes(item) && ProductIdentity.isLabel(entry.toggledText)),
      Resources.formatTrayFieldPath(index, Resources.productTrayToggledTextField), Resources.productTrayToggledTextExpected);
    ProductIdentity.requireTrayIcon(entry.icon, Resources.formatTrayFieldPath(index, Resources.productTrayIconField));
    ProductIdentity.requireTrayIcon(entry.iconDark, Resources.formatTrayFieldPath(index, Resources.productTrayIconDarkField));
  }

  private static isLabel(text: string | null): boolean {
    return Object.isNull(text) || (text.trim().length > 0 && !Resources.productLineBreakPattern.test(text));
  }

  private static requireTrayIcon(icon: string | null, field: string): void {
    ProductIdentity.require(Object.isNull(icon) || Resources.productTrayIconDataPattern.test(icon) || (ProductIdentity.isRelativeFolder(icon) && Resources.productTrayIconFilePattern.test(icon)),
      field, Resources.productTrayIconExpected);
  }

  private static isSecureAddress(address: string): boolean {
    return URL.canParse(address) && new URL(address).protocol === Resources.secureProtocol && !Resources.productWhitespacePattern.test(address);
  }

  private static readIconsPackage(product: JsonReader): ProductIconsPackage | null {
    if (!product.hasField(Resources.productIconsField) || Object.isString(product.readValue(Resources.productIconsField)))
      return null;
    const icons = ProductIdentity.readRecord(product, Resources.productIconsField);
    ProductIdentity.require(!Object.isNull(icons), Resources.productIconsField, Resources.productIconsExpected);
    return new ProductIconsPackage(ProductIdentity.readText(icons, Resources.productIconsPackageField), ProductIdentity.readText(icons, Resources.productIconsAppField),
      ProductIdentity.readOptionalText(icons, Resources.productIconsFolderField));
  }

  private static readRecord(value: JsonReader | null, field: string): JsonReader | null {
    if (Object.isNull(value) || !value.hasField(field))
      return null;
    const child = value.readValue(field);
    return Object.isPlainObject(child) ? value.readObject(field) : null;
  }

  private static readText(record: JsonReader | null, field: string, fallback: string = String.empty): string {
    return ProductIdentity.readOptionalText(record, field) ?? fallback;
  }

  private static readOptionalText(record: JsonReader | null, field: string): string | null {
    if (Object.isNull(record) || !record.hasField(field))
      return null;
    const value = record.readValue(field);
    return Object.isString(value) ? value : String.empty;
  }

  private static readHiddenMenuGroups(product: JsonReader): readonly string[] {
    if (!product.hasField(Resources.productHiddenMenuGroupsField))
      return [];
    const groups = product.readValue(Resources.productHiddenMenuGroupsField);
    if (!Array.isArray(groups) || !groups.every(t => Object.isString(t)))
      throw new BuildException(Resources.formatProductFieldInvalid(Resources.productHiddenMenuGroupsField, Resources.productHiddenMenuGroupsExpected));
    return groups;
  }

  private static readFlag(record: JsonReader, field: string, expected: string, fallback: boolean = false): boolean {
    if (!record.hasField(field))
      return fallback;
    const value = record.readValue(field);
    ProductIdentity.require(Object.isBoolean(value), field, expected);
    return value === true;
  }

  private static require(isValid: boolean, field: string, expected: string): void {
    if (!isValid)
      throw new BuildException(Resources.formatProductFieldInvalid(field, expected));
  }
}
