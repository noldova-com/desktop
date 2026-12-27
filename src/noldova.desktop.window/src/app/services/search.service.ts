/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, computed, effect, inject, untracked } from "@angular/core";

import { SearchSession } from "../models/search-session.js";
import type { SearchSourceContribution } from "../models/search-source-contribution.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { ShellSearchSourcesService } from "./shell-search-sources.service.js";
import { WindowPartHostService } from "./window-part-host.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class SearchService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly host: WindowPartHostService = inject(WindowPartHostService);
  private readonly shell: ShellSearchSourcesService = inject(ShellSearchSourcesService);

  public readonly sources: Signal<readonly SearchSourceContribution[]> = computed(() => [...this.host.searchSources(), this.shell.commandsSource, this.shell.settingsSource]);
  public readonly placeholder: Signal<string> = computed(() => Resources.formatSearchPlaceholder(this.sources().map(t => t.placeholderName)));

  public createSession(): SearchSession {
    let sources = this.sources();
    const session = new SearchSession(sources, Resources.commandsSearchSource, (source, error) =>
      this.bridge.logError(this.ownerOf(source), Resources.formatSearchSourceFailed(source.name, error)));
    let commands = this.shell.commandsChanged();
    let settings = this.shell.settingsChanged();
    effect(() => {
      const current = this.sources();
      if (current !== sources) {
        sources = current;
        untracked(() => session.follow(current));
      }
    });
    effect(() => {
      const changed = this.shell.commandsChanged();
      if (changed !== commands) {
        commands = changed;
        untracked(() => session.refresh(Resources.commandsSearchSource));
      }
    });
    effect(() => {
      const changed = this.shell.settingsChanged();
      if (changed !== settings) {
        settings = changed;
        untracked(() => session.refresh(Resources.settingsSearchSource));
      }
    });
    return session;
  }

  private ownerOf(source: SearchSourceContribution): string | null {
    return source === this.shell.commandsSource || source === this.shell.settingsSource ? null : source.name.slice(0, source.name.indexOf(Resources.contributionSeparator));
  }
}
