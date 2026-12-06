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
import { ProductViewPlace } from "./product-view-place.ts";
import { Resources } from "../../resources.ts";

export class ProductLayout {
  public static readonly NONE: ProductLayout = new ProductLayout(new Map(), []);

  public readonly views: ReadonlyMap<string, ProductViewPlace>;
  public readonly collapsedDocks: readonly string[];

  public constructor(views: ReadonlyMap<string, ProductViewPlace>, collapsedDocks: readonly string[]) {
    this.views = views;
    this.collapsedDocks = collapsedDocks;
  }

  public static read(product: JsonReader): ProductLayout {
    if (!product.hasField(Resources.productLayoutField))
      return ProductLayout.NONE;
    ProductLayout.require(Object.isPlainObject(product.readValue(Resources.productLayoutField)), Resources.productLayoutField, Resources.productLayoutExpected);
    const layout = product.readObject(Resources.productLayoutField);
    ProductLayout.require(Object.keys(layout.toJson()).every(t => Resources.productLayoutFields.includes(t)), Resources.productLayoutField, Resources.productLayoutExpected);
    return new ProductLayout(ProductLayout.readViews(layout), ProductLayout.readCollapsedDocks(layout));
  }

  public toJson(): Readonly<Record<string, unknown>> {
    return { views: Object.fromEntries([...this.views].map(([name, place]) => [name, place.toJson()])), collapsedDocks: this.collapsedDocks };
  }

  private static readViews(layout: JsonReader): ReadonlyMap<string, ProductViewPlace> {
    const field = Resources.formatFieldPath(Resources.productLayoutField, Resources.productLayoutViewsField);
    if (!layout.hasField(Resources.productLayoutViewsField))
      return new Map();
    ProductLayout.require(Object.isPlainObject(layout.readValue(Resources.productLayoutViewsField)), field, Resources.productLayoutViewsExpected);
    const views = layout.readObject(Resources.productLayoutViewsField);
    return new Map(Object.keys(views.toJson()).map(name => [name, ProductLayout.readPlace(views, name)]));
  }

  private static readPlace(views: JsonReader, name: string): ProductViewPlace {
    const field = Resources.formatLayoutViewPath(name);
    ProductLayout.require(Resources.qualifiedNamePattern.test(name), field, Resources.productLayoutViewNameExpected);
    ProductLayout.require(Object.isPlainObject(views.readValue(name)), field, Resources.productLayoutViewExpected);
    const place = views.readObject(name);
    ProductLayout.require(Object.keys(place.toJson()).every(t => Resources.productLayoutPlaceFields.includes(t)), field, Resources.productLayoutViewExpected);
    return new ProductViewPlace(ProductLayout.readPlaceSide(place, name), ProductLayout.readPlaceNumber(place, name, Resources.productLayoutGroupField),
      ProductLayout.readPlaceNumber(place, name, Resources.productLayoutOrderField));
  }

  private static readPlaceSide(place: JsonReader, name: string): string | null {
    if (!place.hasField(Resources.productLayoutSideField))
      return null;
    const side = ProductLayout.sideOf(place.readValue(Resources.productLayoutSideField));
    ProductLayout.require(!Object.isNull(side), Resources.formatLayoutViewPath(name, Resources.productLayoutSideField), Resources.productLayoutSideExpected);
    return side;
  }

  private static readPlaceNumber(place: JsonReader, name: string, field: string): number | null {
    if (!place.hasField(field))
      return null;
    const value = place.readValue(field);
    ProductLayout.require(Number.isSafeInteger(value) && Number(value) >= 0, Resources.formatLayoutViewPath(name, field), Resources.productLayoutNumberExpected);
    return Number(value);
  }

  private static readCollapsedDocks(layout: JsonReader): readonly string[] {
    if (!layout.hasField(Resources.productLayoutCollapsedDocksField))
      return [];
    const field = Resources.formatFieldPath(Resources.productLayoutField, Resources.productLayoutCollapsedDocksField);
    const docks = layout.readValue(Resources.productLayoutCollapsedDocksField);
    if (!Array.isArray(docks))
      throw ProductLayout.invalid(field, Resources.productLayoutCollapsedDocksExpected);
    const entries: readonly unknown[] = docks;
    const sides = entries.flatMap(t => {
      const side = ProductLayout.sideOf(t);
      return Object.isNull(side) ? [] : [side];
    });
    ProductLayout.require(sides.length === entries.length && new Set(sides).size === sides.length, field, Resources.productLayoutCollapsedDocksExpected);
    return sides;
  }

  private static sideOf(value: unknown): string | null {
    return Object.isString(value) ? Resources.productLayoutSides.get(value) ?? null : null;
  }

  private static require(isValid: boolean, field: string, expected: string): void {
    if (!isValid)
      throw ProductLayout.invalid(field, expected);
  }

  private static invalid(field: string, expected: string): BuildException {
    return new BuildException(Resources.formatProductFieldInvalid(field, expected));
  }
}
