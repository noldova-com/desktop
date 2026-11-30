/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Signal, type WritableSignal, computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { JsonValue } from "@noldova/context.json";

import { SettingsService } from "../../../src/app/services/settings.service";
import { TimeFormatService } from "../../../src/app/services/time-format.service";

class FakeSettingsService {
  public readonly values: WritableSignal<ReadonlyMap<string, JsonValue>> = signal(new Map());

  public value(name: string): Signal<JsonValue | undefined> {
    return computed(() => this.values().get(name));
  }

  public use(time: JsonValue, dateTime: JsonValue): void {
    this.values.set(new Map([["desktop.timeFormat", time], ["desktop.dateTimeFormat", dateTime]]));
  }
}

class FormatPart implements Intl.DateTimeFormatPart {
  public readonly type: Intl.DateTimeFormatPartTypes;
  public readonly value: string;

  public constructor(type: Intl.DateTimeFormatPartTypes, value: string) {
    this.type = type;
    this.value = value;
  }
}

class FormsFixture {
  private readonly settings: FakeSettingsService;
  private readonly times: TimeFormatService;

  public constructor(settings: FakeSettingsService, times: TimeFormatService) {
    this.settings = settings;
    this.times = times;
  }

  public shortForms(at: number, dateTime: string): readonly string[] {
    this.settings.use("h:mm a", dateTime);
    return [this.times.shortDateTime(at), this.times.date(at), this.times.shortDate(at)];
  }

  public secondsForms(at: number, time: string, dateTime: string): readonly string[] {
    this.settings.use(time, dateTime);
    return [this.times.timeWithSeconds(at), this.times.dateTimeWithSeconds(at)];
  }
}

describe("TimeFormatService", () => {
  const at = new Date(2026, 9, 22, 13, 5).getTime();
  let settings: FakeSettingsService;
  let times: TimeFormatService;

  beforeEach(() => {
    settings = new FakeSettingsService();
    TestBed.configureTestingModule({ providers: [{ provide: SettingsService, useValue: settings }] });
    times = TestBed.inject(TimeFormatService);
  });

  afterEach(() => vi.restoreAllMocks());

  it("writes in the 12-hour defaults until the settings load, then follows a change of each setting on its own", () => {
    const shown = computed(() => [times.time(at), times.dateTime(at), times.weekdayTime(at)]);
    const before = shown();
    settings.use("HH:mm", "MMM d, yyyy, h:mm a");
    const timeChanged = shown();
    settings.use("HH:mm", "d MMM yyyy, HH:mm");
    const dateTimeChanged = shown();
    settings.use("h:mm:ss a", "d MMM yyyy, HH:mm");

    expect([before, timeChanged, dateTimeChanged, shown()]).toEqual([
      ["1:05 PM", "Oct 22, 2026, 1:05 PM", "Thu 1:05 PM"],
      ["13:05", "Oct 22, 2026, 1:05 PM", "Thu 13:05"],
      ["13:05", "22 Oct 2026, 13:05", "Thu 13:05"],
      ["1:05:00 PM", "22 Oct 2026, 13:05", "Thu 1:05:00 PM"]]);
  });

  it("writes the shorter forms in the date-and-time format's order and separators, without the tokens each drops", () => {
    const forms = new FormsFixture(settings, times);
    const before = [times.shortDateTime(at), times.date(at), times.shortDate(at)];

    expect([before, forms.shortForms(at, "d MMM yyyy, HH:mm"), forms.shortForms(at, "yyyy-MM-dd HH:mm"), forms.shortForms(at, "EEE, dd/MM/yy 'at' HH:mm"),
      forms.shortForms(at, "HH:mm, d MMMM yyyy"), forms.shortForms(at, "HH:mm")]).toEqual([
      ["Oct 22, 1:05 PM", "Oct 22, 2026", "Oct 22"],
      ["22 Oct, 13:05", "22 Oct 2026", "22 Oct"],
      ["10-22 13:05", "2026-10-22", "10-22"],
      ["22/10 at 13:05", "Thu, 22/10/26", "22/10"],
      ["13:05, 22 October", "22 October 2026", "22 October"],
      ["13:05", "22 Oct 2026", "22 Oct"]]);
  });

  it("writes a time and a date and time with seconds after the minutes, with the format's own separator and clock, and keeps a format that has seconds or no minutes", () => {
    const seconds = new Date(2026, 10, 30, 14, 4, 7).getTime();
    const forms = new FormsFixture(settings, times);
    const before = [times.timeWithSeconds(seconds), times.dateTimeWithSeconds(seconds)];

    expect([before, forms.secondsForms(seconds, "HH:mm", "d MMM yyyy, HH:mm"), forms.secondsForms(seconds, "H.mm", "d.M.yyyy 'klo' H.mm"),
      forms.secondsForms(seconds, "HHmm", "mm 'past' h a"), forms.secondsForms(seconds, "h:mm:ss a", "h a, d MMM")]).toEqual([
        ["2:04:07 PM", "Nov 30, 2026, 2:04:07 PM"],
        ["14:04:07", "30 Nov 2026, 14:04:07"],
        ["14.04.07", "30.11.2026 klo 14.04.07"],
        ["140407", "0407 past 2 PM"],
        ["2:04:07 PM", "2 PM, 30 Nov"]]);
    expect([times.time(seconds), times.dateTime(seconds)]).toEqual(["2:04:07 PM", "2 PM, 30 Nov"]);
  });

  it("puts the locale's own separator before the seconds where the minutes follow letters or quoted text, and a colon where the locale has none to give", () => {
    const seconds = new Date(2026, 10, 30, 14, 4, 7).getTime();
    const forms = new FormsFixture(settings, times);
    const quoted = [forms.secondsForms(seconds, "H'h'mm", "d MMM, H 'h' mm"), forms.secondsForms(seconds, "H.mm", "d MMM H'h'mm")];
    const format = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
    format.mockReturnValue([new FormatPart("minute", "04"), new FormatPart("literal", "."), new FormatPart("second", "07")]);
    const dotted = forms.secondsForms(seconds, "H 'h' mm", "d MMM, H 'h' mm");
    format.mockReturnValue([new FormatPart("minute", "04"), new FormatPart("literal", " min "), new FormatPart("second", "07")]);
    const worded = forms.secondsForms(seconds, "H'h'mm", "d MMM H'h'mm");
    format.mockReturnValue([new FormatPart("second", "07")]);
    const bare = forms.secondsForms(seconds, "H 'h' mm", "d MMM, H 'h' mm");

    expect([quoted, dotted, worded, bare]).toEqual([
      [["14h04:07", "30 Nov, 14 h 04:07"], ["14.04.07", "30 Nov 14h04:07"]],
      ["14 h 04.07", "30 Nov, 14 h 04.07"],
      ["14h04:07", "30 Nov 14h04:07"],
      ["14 h 04:07", "30 Nov, 14 h 04:07"]]);
  });

  it("reads a moment given as an ISO 8601 text as it reads one given in milliseconds", () => {
    const text = new Date(at).toISOString();

    expect([times.time(text), times.dateTime(text), times.date(text)]).toEqual([times.time(at), times.dateTime(at), times.date(at)]);
  });

  it("keeps a format's default while its stored value is blank or not text", () => {
    settings.use(" ", 12);

    expect([times.time(at), times.dateTime(at), times.date(at)]).toEqual(["1:05 PM", "Oct 22, 2026, 1:05 PM", "Oct 22, 2026"]);
  });
});
