/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, computed, inject } from "@angular/core";

import "@noldova/context.core";
import { DatePattern } from "@noldova/desktop.protocol";

import { DatePatternPart } from "../models/date-pattern-part.js";
import { Resources } from "../../resources.js";
import { TimeFormatsService } from "./time-formats.service.js";

@Injectable({ providedIn: "root" })
export class TimeFormatService {
  private readonly formats: TimeFormatsService = inject(TimeFormatsService);
  private readonly shortDateTimePattern: Signal<string> = computed(() => TimeFormatService.shorten(this.formats.dateTime(), Resources.yearAndWeekdayTokens,
    Resources.defaultShortDateFormat));
  private readonly shortDatePattern: Signal<string> = computed(() => TimeFormatService.shorten(this.formats.dateTime(),
    [...Resources.yearAndWeekdayTokens, ...Resources.timeTokens], Resources.defaultShortDateFormat));
  private readonly datePattern: Signal<string> = computed(() => TimeFormatService.shorten(this.formats.dateTime(), Resources.timeTokens,
    Resources.defaultDateFormat));
  private readonly weekdayTimePattern: Signal<string> = computed(() => Resources.formatWeekdayTimePattern(this.formats.time()));
  private readonly timeWithSecondsPattern: Signal<string> = computed(() => TimeFormatService.withSeconds(this.formats.time()));
  private readonly dateTimeWithSecondsPattern: Signal<string> = computed(() => TimeFormatService.withSeconds(this.formats.dateTime()));

  public time(at: string | number): string {
    return DatePattern.format(new Date(at), this.formats.time());
  }

  public dateTime(at: string | number): string {
    return DatePattern.format(new Date(at), this.formats.dateTime());
  }

  public timeWithSeconds(at: string | number): string {
    return DatePattern.format(new Date(at), this.timeWithSecondsPattern());
  }

  public dateTimeWithSeconds(at: string | number): string {
    return DatePattern.format(new Date(at), this.dateTimeWithSecondsPattern());
  }

  public shortDateTime(at: string | number): string {
    return DatePattern.format(new Date(at), this.shortDateTimePattern());
  }

  public date(at: string | number): string {
    return DatePattern.format(new Date(at), this.datePattern());
  }

  public shortDate(at: string | number): string {
    return DatePattern.format(new Date(at), this.shortDatePattern());
  }

  public weekdayTime(at: string | number): string {
    return DatePattern.format(new Date(at), this.weekdayTimePattern());
  }

  private static shorten(pattern: string, dropped: readonly string[], fallback: string): string {
    const parts = TimeFormatService.partsOf(pattern);
    for (let at = TimeFormatService.findDropped(parts, dropped); at >= 0; at = TimeFormatService.findDropped(parts, dropped)) {
      const before = parts[at - 1]?.isToken === false;
      const after = parts[at + 1]?.isToken === false;
      parts.splice(before ? at - 1 : at, before || after ? 2 : 1);
    }
    return parts.some(t => t.isToken) ? parts.map(t => t.text).join(String.empty) : fallback;
  }

  private static withSeconds(pattern: string): string {
    const parts = TimeFormatService.partsOf(pattern);
    const minutes = parts.findLastIndex(t => t.isToken && t.text === Resources.minutesToken);
    if (minutes < 0 || parts.some(t => t.isToken && t.text === Resources.secondsToken))
      return pattern;
    const before = parts[minutes - 1];
    const separator = before?.isToken === false ? before.text : String.empty;
    parts.splice(minutes + 1, 0, new DatePatternPart(TimeFormatService.isPlainSeparator(separator) ? separator : TimeFormatService.localeSecondsSeparator(), false),
      new DatePatternPart(Resources.secondsToken, true));
    return parts.map(t => t.text).join(String.empty);
  }

  private static localeSecondsSeparator(): string {
    const parts = new Intl.DateTimeFormat(undefined, Resources.minutesAndSecondsFormat).formatToParts(new Date(0));
    const literal = parts[parts.findIndex(t => t.type === "second") - 1];
    return literal?.type === "literal" && TimeFormatService.isPlainSeparator(literal.value) ? literal.value : Resources.defaultSecondsSeparator;
  }

  private static isPlainSeparator(text: string): boolean {
    return !text.includes(Resources.datePatternQuote) && Resources.plainSeparator.test(text);
  }

  private static partsOf(pattern: string): DatePatternPart[] {
    const parts: DatePatternPart[] = [];
    pattern.split(Resources.datePatternToken).forEach((text, index) => {
      const isToken = index % 2 === 1 && !text.startsWith(Resources.datePatternQuote);
      const last = parts.at(-1);
      if (!isToken && !Object.isUndefined(last) && !last.isToken)
        parts.splice(-1, 1, new DatePatternPart(last.text + text, false));
      else if (isToken || text.length > 0)
        parts.push(new DatePatternPart(text, isToken));
    });
    return parts;
  }

  private static findDropped(parts: readonly DatePatternPart[], dropped: readonly string[]): number {
    return parts.findIndex(t => t.isToken && dropped.includes(t.text));
  }
}
