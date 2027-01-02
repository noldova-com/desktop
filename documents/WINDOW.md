# Window

**Scope:** The app's window and its main process: the boundary between them, the workspace, keys and menus, several windows, running as administrator on Windows, Settings and the Modules document, what the window does while the runtime is away, notifications on screen, the tray, and closing.
The window's look follows the organization's UI standard, `https://github.com/noldova-com/.github/blob/main/standards/UI.md`, and its parts come from `@noldova/ui.components.angular`.
The window's own layout and look, such as the window row, the docks and the cards it shows, arrive here with the Window package.
The Window package keeps its strings and numbers in its `src/resources.ts`, as every package does.

## The boundary

- The window shows confirmed state and keeps only transient state itself; durable state goes to its owner in [RUNTIME.md](RUNTIME.md#state) after a pause in changes and when the window closes.
  A layout change still waiting on its pause when the page hides, as a reload does, is sent at once, and the main process answers the reloaded page's read of the layout only once every write sent before it has landed or failed.
  A write that doesn't answer fails after its five-second limit and the connection's five-second grace for a late answer, so it holds the read for about ten seconds at most; a write that failed or went unanswered may leave the layout kept before it, though one that went unanswered can still land before the read, and the read writes a line to the main process log saying so.
- Every privileged request crosses the preload bridge and the main process's authenticated connection to the runtime.
  Window parts get no token, socket, process or file handle.
- The main process sends each window's requests with the window's id, which a reload keeps, passes it only the events for it or for every window, and tells the runtime when the window closes, as [RUNTIME.md](RUNTIME.md#messages) says; a closed window's late requests go nowhere.
- The window listens to the preload's events once and converts each event's payload once, however many listen.
  It passes the event to the window's own services that take every event, and to the window parts' listeners of that event's name alone, so every listener of an event gets the same payload.
- The renderer stays sandboxed and context-isolated, as the organization's Electron standard, `https://github.com/noldova-com/.github/blob/main/standards/stacks/ELECTRON.md`, says.
- No page gets a web permission: the main process refuses every permission request and check, and turns Web Bluetooth off before ready, by adding `WebBluetooth` to any `--disable-blink-features` value already given, so a page has no `navigator.bluetooth` and the system is never asked for Bluetooth; every web contents also cancels a Bluetooth device choice, with `preventDefault()` and an empty device id.
- No page has shared workers: the main process turns them off before ready in the same way, with `SharedWorker`, so a module's window part uses a worker of its own.
- No page has `showSaveFilePicker`, `showOpenFilePicker` and `showDirectoryPicker`: the main process turns them off before ready in the same way, with `FileSystemAccessLocal`.
- The sandboxed preload loads no file of its own, so the main process hands it, in one `--desktop-preload=` argument, the bridge's name, the limit on pasted bytes, the window's last appearance and each IPC channel's name, all from the electron package's `Resources`; the preload refuses to start without them, and refuses an answer other than `true` or `false` to a question the window asks as yes or no.
- External content is never rendered as markup that can reach the bridge.
- The window and its frames never navigate away from its page, and it never opens another window; all it can open is its [layer for menus](#menus-above-a-native-view).
- The window names the app by the product name the app passes in: the app's entry gives `WindowApplication.startAsync` its `desktop.product.name`, as [BUILD.md](BUILD.md#an-apps-inputs) says.
  The page's title, the macOS application menu, the startup, about and quit texts and the window's messages show that name; the Window package carries no name of its own and refuses to start without one.
- Links open through one path, the context's `openLinkAsync`, which a click on a link that no part handled takes too, with the click's gesture: a plain click, one with Ctrl or Cmd held, or the middle button, the UI kit's `LinkGesture`.
  One window part at a time may be the in-app browser, through the context's `registerInAppBrowser`: it places each `http` or `https` link by its gesture, in the app or in the system's browser, unless the part opening the link gives the place, and opens the ones it places in the app.
  It is never asked about any other scheme, and every link opens in the system's own application while no part is the in-app browser; when it throws or fails to open a link, the link opens in the system's browser, and only the failure's kind, such as `TypeError`, goes to its module's log.
  The main process takes the request only from the window's own page, opens only well-formed `http`, `https` and `mailto` links without credentials, and logs each link it refuses.
  The in-app browser gets a link only when the same `LinkPolicy`, from `@noldova/desktop.protocol`, allows it, and in its normalized form; any other link goes to the main process, which refuses it.
- A browser app accepts system links only for HTTP and HTTPS, without credentials.
  It keeps pending web addresses in its profile before a second launch hands over to the running app.
  The main process holds pending [saved web pages](WEB-VIEWS.md) in memory only and gives the window a display name and a fresh tab instance for each file.
  The last active window's browser module takes them after restoring its layout.
  On macOS a link opens a window if none is open.
  A link received while the app is quitting waits for the next start.
  While the app blocks sites because the sandbox is off, pending links stay in the profile.
- A web link's menu, which the context's `showLinkMenu` shows at the pointer and a right-click on a link that no part handled shows too, offers "Open in" the product's name while a part is the in-app browser, then "Open in your browser", or "Open in your default browser" in an app that names a `browserModule`, as [BUILD.md](BUILD.md#an-apps-inputs) says; it is the `desktop.link` menu place, with the commands `desktop.openLinkInApp` and `desktop.openLinkInBrowser`, which take the link as `url`.
  Neither command is offered for a link `LinkPolicy` refuses, and each opens the link in its normalized form.
- Selected text's menu opens on a right click on the selected text, and at the selection with the menu key or Shift+F10; it is the `desktop.selection` menu place and offers Copy and Copy as Markdown.
  A right click beside the selection, or with nothing selected, doesn't open it, on macOS too, where such a click selects no word in the window.
  The Edit menu's Copy takes the selected text too, but not while focus is in a web view, which has a selection of its own, or in an element with a selection source.
  Text fields, and elements a part gave a selection source, such as a terminal, keep their own menu, and on a web link inside the selection the link's rows follow.
  A row of the place gets the selection's `length` in characters when the menu opens, and the link's address, as its `href` says it, as `url` when the click was on one, so its command can say whether it applies; it gets the selected `text`, and the same text as `markdown`, only when the person presses it.
  A part that draws only some of what is selected, such as a long log that draws the lines in view, answers the browser's `copy` event on its element: it sets the whole text as `text/plain` on the event's `clipboardData` and calls `preventDefault`.
  Copy, Copy as Markdown and every other row of the place then give that text, since Desktop raises the same event, with a `clipboardData` of its own, where the selection starts, as the menu opens and as a row is pressed; `text/markdown`, when the part sets it too, is what the rows get as Markdown.
  So the listener only answers: it writes to no clipboard itself and shows nothing, as nothing may have been copied.
  A part that can't give the whole text calls `preventDefault` and sets none: nothing is copied then and the menu doesn't open, rather than giving only the lines in view.
  Where no part answers, the rows read the page's own selection.
- A window part shows a file or a folder, selected in its parent folder, in the system's file manager through the context's `showInFolderAsync`, which never opens or runs the file and never opens the folder itself.
  The main process takes the request only from the window's own page and checks the path when the request arrives: it shows only an absolute path to an existing regular file or folder, or a link to one, and on Windows only a path on a drive.
  A network or device path is refused before it is looked at.
  The main process follows each link in the path in turn, reading the link without looking at where it leads, and refuses a path with a link to a network or device path before looking at that path; a mapped drive and a network mount on macOS and Linux can still reach another machine.
  A `..` in the path, or in a link's text, goes back from where the links before it led, as macOS and Linux do; on Windows it drops the part before it by its text first, as Windows does.
  The file manager is given the path the walk reached, with no link left in it, not the path as the part gave it, so it shows what was checked.
  The check and the showing are two steps, so a file replaced between them is shown as it is then.
  It refuses a missing or relative path, text with a null character and a request from anywhere but the window's own page, logs the reason without the path or the sender's address, and the part's promise rejects with that reason.
- A window part opens a document or text file in the system's default app through the context's `openFileAsync`, which never opens a program or a script.
  The main process checks the path as it does for showing, but refuses a folder, then the file's kind by its name and by the name of the file the path leads to, against the one list of kinds that open, `openedFileExtensions` in the Electron package's resources: PDF, office and OpenDocument files without macros, and plain text and data files such as `.txt`, `.md`, `.csv`, `.json`, `.log`, `.yaml` and `.xml`.
  Every other file is refused, and so is a file marked executable for anyone, whatever its name: on Linux always, and on macOS unless its drive stores no permissions, as below; on Windows a name with a stream, such as `run.exe:notes.txt`, is refused too.
  A path is checked, and a kind by its name, before the file is looked at.
  On macOS, a drive that stores no permissions, such as an exFAT or FAT32 stick, makes every file look executable.
  Where macOS itself says so of the drive, a network drive included, the file's first bytes decide instead: a script that starts with `#!` and a program for macOS, Linux or Windows are refused, and a document opens.
  Desktop reads both from the file its links lead to, opened once, and refuses the file when it can't read either, or when the file changes or is replaced while it reads them.
  On a drive that stores permissions it reads only the drive's flag, never the file's contents, and refuses the file at once.
  A script without `#!` in a file of a kind that opens, such as `.txt`, opens there as text, as it does elsewhere when it isn't marked executable.
  Then the path the file is at, once its links are followed and with its drive followed too, is checked the same way: on Windows a mapped or substituted drive that leads to a network path is refused, while a network mount on macOS and Linux can still reach another machine.
  The default app is given that checked path, not the path as the part gave it.
  The check and the opening are two steps, so a file replaced between them is opened as it is then.
  It logs each refusal, and a failure of the system to open the file, without the path, and the part's promise rejects with the reason; the part can show a refused file in its folder instead.
- A window part has the person choose a folder through the context's `chooseFolderAsync`: the main process takes the request only from the window's own page and shows the system's own folder chooser attached to that window.
  The part may name the folder the chooser starts in, `chooseFolderAsync({ folder })`, such as the folder it shows; the main process starts the chooser there only when that folder exists, and where the system starts it otherwise, without an error, and refuses a folder that isn't absolute or holds a control character.
  The part gets the chosen folder's path, or null when the person cancels or the window closes while the chooser is open; it gets no other access to the folder, which its runtime part reaches by that path.
  A window shows one file or folder chooser or save dialog at a time; the main process logs and refuses another request meanwhile.
- A window part has the person choose one file by its path through the context's `chooseFilePathAsync`, in the same way: the part gets the chosen file's absolute path or null, and no other access to the file.
  It may limit the choice to up to 32 extensions of letters and digits and name an absolute starting folder; the context rejects other extensions, and a folder that is not absolute on the window's platform or holds a control character, and the main process logs and refuses such options again.
- A window part asks for files the person gives it through the context: `chooseFilesAsync` shows the system's own file chooser attached to the window, and `grantFilesAsync` takes the files the person drops or pastes on its pane.
  The main process takes either only from the window's current page, follows a link to the file it names, refuses a folder, a FIFO, a socket and a device, and grants each other file to the part's module for that page, as [RUNTIME.md](RUNTIME.md#file-grants) says; it never opens the file.
  A dropped file is granted by the path the preload reads with Electron's `webUtils.getPathForFile`, and a pasted one without a path by its bytes, which the main process stages, at most 64 MiB in one call and 256 MiB staged in all.
  The part gets each file's grant, name, media type and size, never its path, and a sentence for each file it didn't get, naming it and why; it passes the grants to its runtime part, which redeems them at once.
  The context ends the part's grants when the part discards them or is withdrawn, and the main process ends a page's grants when the next page names itself or its renderer goes away.
- A window part loads a file its runtime part shares with it by address, with no bytes passing as text: the runtime part answers the share's grant, and the context's `fileAddressOf` turns it into `desktop-file://<grant>/`, which the page loads as an image's source or reads with `fetch`.
  The context holds the share as it holds a grant, so `discardFileGrants` ends it, and withdrawing the part ends it at once.
  The window's content security policy lets images and connections, and nothing else, load from that scheme, and allows no connection to any other.
- A window part saves bytes to a file the person chooses through the context's `saveFileAsync`, with a plain file name to suggest: the main process takes the request only from the window's own page, refuses a name with a folder in it or one that some system cannot hold, and more than 512 MiB of bytes, shows the system's own save dialog attached to that window, starting in the system's Downloads folder with the suggested name, or, when that folder can't be found or isn't a folder, where the system last was, with the reason logged, which asks before replacing a file, and writes the bytes itself.
  It writes them to a new file beside the chosen one and renames it over that file, so a failed write leaves an existing file as it was.
  The part learns only whether the file was saved, cancelled (also when the window closes while the dialog is open) or failed, never the chosen path; the main process logs each refusal and failed write.
- The window provides the kit's `ClipboardWriter` from the preload bridge, so the kit's own copy actions and a window part's components, which inject it, write text and images through the main process.
  The main process takes text only from the window's own page, at most 33,554,432 characters (32 Mi UTF-16 code units), enough for a selection across a long scrollback, and refuses longer text and anything that isn't text, leaving the clipboard as it was.
  An image goes as its file's bytes, at most 64 MiB, to `writeImageAsync`.
  The window reads the image's size from its header, a GIF's from its screen and its first frame, and refuses one of more than 16384 pixels a side or 50 million in all (200 MB decoded) before decoding it, so a small file that declares a huge image never reaches a decoder.
  It passes PNG bytes on as they are, draws JPEG, GIF (its first frame) and WebP images on a canvas and passes them on as PNG, so the main process never encodes an image, and refuses any other bytes.
  It copies one image at a time and refuses another meanwhile.
  The main process takes the request only from the window's own page, one image at a time for each window.
  It refuses bytes that aren't a PNG file's, more than 64 MiB, or a header that declares more than 16384 pixels a side or 50 million in all.
  It writes the bytes as they are once Electron has decoded them, so a refused image leaves the clipboard as it was.
  The part learns only whether the image was copied; the main process logs each refusal and failed copy.
- The window provides the kit's time formats, through `provideTimeFormats`, from `desktop.timeFormat` and `desktop.dateTimeFormat` written with `DatePattern`, so the kit's messages and permission cards in a window part show their times in the person's formats, with the 12-hour defaults, `h:mm a` and `MMM d, yyyy, h:mm a`, until the settings load, and redraw them on a change; an entry's own `provideTimeFormats`, which comes after the window's providers, takes its place.
- The window's root injector holds `TimeFormatService`, which writes a window part's dates and times in the same two patterns, as [MODULES.md](MODULES.md#settings-and-their-scopes) says; a part's components reach it through the part's injector, whose parent is the window's.
  Desktop's own window writes its dates through it too, in About, the Modules list, the notifications popover and the toasts, and the Window dates check refuses `Intl.DateTimeFormat`, `toLocale*String`, `formatDate`, `DatePipe` and the `date` pipe in its source, as [README.md](../README.md#window-dates) says.
- The Edit commands act on the text field or editable text that had focus before a menu took it, restoring it and its selection first, and run only what that field allows.
  A window part whose element keeps a selection of its own, such as a terminal's, registers it with the context's `registerSelectionSource`: while focus is in that element, the Edit menu's and the text field menu's Copy is enabled when the source has a selection and copies its text through the preload bridge, which the main process takes only from the window's own page, as `ClipboardWriter` writes, with no web permission.
  Copy follows the innermost registered element around the focus, and acts on a field inside it while the source has nothing selected; registering an element again replaces its source.
  A right-click inside a registered element that isn't on a field opens the text field menu at the pointer for whatever has the focus inside that element, such as a terminal's helper text area, so its Copy follows the source and its Paste goes there; while the focus is outside the element, the right-click opens no menu.
  A copy the main process refuses leaves the clipboard as it was; the main process logs the refusal and the window logs that the selection wasn't copied, neither with the text.
  The other Edit commands, and Copy anywhere else, act on the field as before; deactivation removes a part's sources, and a part removes the source of an element it discards.
- A window part with an undo of its own, such as a Git client's last write, gives it to the window with the context's `provideUndo`, one provider for each window, from whichever module; a second is refused with `UndoProviderTakenException`.
  While the window's page has the focus and it is on none of a text field, an editable element and an element inside a registered selection source, Edit → Undo and Mod+Z run the provider's `undoAsync`, and Undo is greyed while its `canUndo` is `false`; otherwise they run the native undo, as without a provider, so a web view's page and a field keep theirs.
  On macOS the menu bar's own Undo row takes Cmd+Z while the provider takes Undo, and the native row comes back when it doesn't; on Windows and Linux the window takes Ctrl+Z, except inside an element that keeps Ctrl keys, such as a terminal.
  Withdrawing the provider, or deactivating its part, brings back the native undo.

## Workspace

- The workspace has docks at the sides and the bottom and, in the middle, document groups that can be split.
  An open dock keeps at least its minimum size, 10 rem in the default look, and a dock the window is too small for closes to its strip.
  The side docks give way so the document area keeps 30 rem, or a width the person left it by dragging a dock, or, while the active tab of the active document group is a document or view that declares a `preferredWidth`, that width: each shrinks to its minimum, the right one first, then closes to its strip, the right one first, and comes back past a 2 rem margin once the window has room or a tab without that width is in front; on a 1440×900 window a document that declares 60 rem gets at least 60 rem with both docks open.
  A side dock the person drags while that tab is in front keeps its size, and the tab's docks give way to the width the drag leaves, until Reset layout gives the tab its declared width again.
  A side dock a view grows while that tab is in front keeps its size the same way until the growth is released, or until the person drags a dock, whose width then holds instead; the latest growth holds while several do.
  The bottom dock opens at its default height, 12.5 rem in the default look, in a workspace at least 46.5 rem high, the default 1280×800 window's; in a shorter one that height gives way in proportion, down to the minimum, so a 905×616 window's bottom dock is 10 rem, and a height the person chose stays as it is.
  A dock opened from its strip or its toggle, or by showing one of its views, opening an instance in it or moving a view into it, whether the person or a window part does it, opens anyway, at what the document's minimum leaves, down to its groups' own minimum, such as 6.25 rem for a bottom dock of one group, and stays closed when even that doesn't fit.
  The window keeps one such dock open at a time, so opening another lets it close the one before, and it stops keeping it once the window has room for it.
- Showing a dock that has no tab, by its button, its shortcut, the command palette or a menu, opens the view that was closed there last, in front, wherever the app puts that view at first.
  When that view can't open there now, since its module is gone or failed or the view is open elsewhere, the one closed before it opens, and after those the first view the app has for that side, by its group and order.
  A view with instances, such as a terminal, doesn't count, as only its module can open one, and neither does Tabs, which its setting shows.
  The command is disabled while the dock has no tab and there is no such view, and it is checked exactly while the dock shows, so not while the dock's only tab is shown in a dialog.
  Each dock's closed views are saved with the window's layout, and Reset the layout forgets them.
- A view shows in a dock or in the middle, and a document in a tab of a document group.
- A window part may ask for an accent edge on the group that holds one of its module's tabs, with the context's `showViewAccentEdge` for a view's tab or `showDocumentAccentEdge` for a document's, naming one or more sides, `Top`, `End`, `Bottom` or `Start`, each once; it gets a function that ends the ask.
  The group draws the accent colour, or the system's highlight colour under forced colors, over its card's border on those sides, with the card's corners and width, while that tab is the group's shown tab; `Start` and `End` follow the writing direction.
  An optional reach, `Card` by default, says how far up the sides run: `Card` takes them up beside the tab row to the card's rounded top corners, and `Content` starts them at the content's top below the tab row with corners rounded at the small radius there, which meet the rounded top a view draws, where `Top` then marks the line between the tab row and the content, so a view or a document can frame its content alone.
  The edge is drawn inside its group, so a tab's drop guides stand above it while a tab is dragged.
  The ask ends when its function runs, when the tab closes or moves to another group, or when the part is deactivated, and a later ask for the same tab replaces it; a group that moves whole to another place, such as a lone tab dragged to another side, keeps it.
- A window part may ask for a translucent window with the context's `requestTranslucentWindow`, and gets a function that withdraws that request alone; a second run of it does nothing.
  The window is translucent while any request from any part holds and the system can draw it, and the context's `isWindowTranslucent` says whether it is; the part's requests end when it is deactivated.
  While it is, the page's root carries `nol-window-translucent`, the shell's own surfaces keep their look, and Desktop leaves the area behind the asking module's tabs unpainted, so a view that paints its background with alpha shows the system's material through it.
  A view takes that background from the `--nol-view-surface` token, the opaque color Desktop would have painted behind it: the panel color in the middle and the window color in a dock.
  Desktop clears a group's card behind its content only while the group's shown tab belongs to a module that asks, and keeps painting the group's tab row in that color, so another module's tabs keep their opaque card.
  The window's ground stays painted everywhere else: the workspace draws it with a hole the size and rounded corners of each such card, bound to the same layout frame as the card, so the hole moves with it in the same render through a window resize, a split drag or a dock resize; the window row's strip, the toolbar band and the status bar keep the window color, and the page's body is cleared.
- An app whose product turns on `windowOpacity`, as [BUILD.md](BUILD.md) says, offers Window opacity, `desktop.windowOpacity`, on the Appearance page's Theme group: a device setting from 0 to 100 in steps of 5, drawn as a slider, 100 by default; other apps offer none, and neither does a system that can't draw a window translucent.
  On macOS and Windows a switch stands beside it, Blur, `desktop.windowBlur`, a device setting that is on by default and shows only below 100: with it, the system's material blurs what is behind the window, and without it, what is behind shows clear.
  Both settings apply to every open window at once, and to a window's first frame; in a Wayland session on Linux there is no blur, so what is behind always shows clear and there is no switch.
  While a see-through macOS window is minimized, and until 0.3 seconds after it comes back, it has the solid window color behind its page, as the system draws neither the blur nor any ground behind a window it brings back from the Dock.
  A macOS window that shows clear has no shadow: the system draws a see-through window's shadow under it too, from all it shows, and on some computers keeps a trace of what it showed before.
  Below 100, where the system can draw it, every window of the app is translucent and Desktop draws its own surfaces at that opacity over the system's material, one layer each: the window row, from its title bar color, the toolbar band, the status bar, the workspace's ground, now cut behind every card, and each group's card, whose `--nol-view-surface` then carries the opacity, and, while the app starts, the area around the startup card; the tab rows, their actions, the actions of the tab row in the window row, a view's toolbar band and a closed dock's strip are cleared over what they sit on, and text keeps its full color.
  The cover a group's shown tab draws over a hidden view that an agent controls stays opaque, so the hidden page never shows through.
  The tabs of a row that is full end at its actions there, rather than pass beneath them, and nothing is painted under the actions.
  The title bar color the window reports for the system's caption buttons is clear, since the row already paints its faded color beneath them, and the window draws its first frame at the opacity the device kept with its appearance, before the settings load.
  The page's root then carries `nol-window-faded`, the opacity as `--nol-window-opacity`, such as `60%`, and the faded window color as `--nol-window-faded`, so a part sees the slider move as a change of the root's style; `isWindowTranslucent` is true, and a part reads the faded colors, not the number.
  A part's own request keeps clearing its module's cards as above, and a view that paints nothing behind itself shows the card's single faded layer; under forced colors the window stays opaque, at 100, and `isWindowTranslucent` stays false, whatever the setting or a part asks.
- Closing a group's active tab makes active the tab of that group that was active most recently and is still open, as the usual editors do, so closing a page opened from another page returns to that page; only when no tab of the group was active before, it makes the next tab active, or the last.
  Each group keeps the order its tabs were active in through a saved layout, and a layout saved without it starts that order again from its active tabs.
- A group's tabs keep their width, and its tab row scrolls sideways when they don't all fit, as an editor's does, its buttons staying at its end; "Show all tabs" lists every tab of the group.
  The mouse wheel scrolls the row across, a wheel down toward the row's end in either direction, and a thin thumb laid over the row's bottom edge, taking none of its height, shows while the pointer is over the row and can be dragged.
  Whenever the active tab changes, by a click, the keyboard, "Show all tabs" or a command, it scrolls into view whole, between the row's start and its buttons, as does any tab of the row that takes the focus; the row scrolls and nothing around it does.
  A tab that anything else scrolls into view, such as the kit while the person renames it, stops between the row's start and its buttons too.
  When the buttons change width, the active tab scrolls into view again; when a tab changes size, an active tab that lay whole stays whole, and a row the person scrolled it out of stays where it is.
  While a group's card is open the row doesn't scroll by itself, so the card stays at its name, and the focus that comes back to the name as the card closes doesn't scroll it either; once the card is closed the active tab scrolls into view as above, unless the person scrolled the row meanwhile, which closes the card.
  This holds for the documents' groups as for the docks', and the arrow keys, Home and End move along every tab of the group, making the tab they reach the active one, which scrolls into view and takes the focus.
  A tab is never wider than the row's room before those buttons, even as buttons come and go, so a longer title ends with an ellipsis and shows whole as its tooltip.
- A dock's tab row ends with Panel actions, a button that maximizes the dock and a button that hides it.
  A maximized dock fills the workspace: the documents area hides, keeping its tabs, and each other open dock folds to its strip on its edge.
  The documents' pages stay in the window meanwhile, hidden and inert at the size they have beside the restored dock, so a web page doesn't load again.
  The button then restores the dock's size, its label and tooltip saying which it does, and the saved layout keeps the dock maximized across a reload.
  Hiding the dock, showing another dock, such as from its strip, or showing a document or a view in the documents area ends the maximize.
  While the row scrolls, the maximize button moves into "Show all tabs" with Panel actions, so the tabs keep the room.
  The command `desktop.maximizeDock` does what the button does, for the dock its arguments name, `{ "dock": "Left" }`, `"Right"` or `"Bottom"`, as a window part's `viewDockOf` gives it, for the dock that holds a tab, `{ "tab": "<key>" }`, or with no arguments for the dock that holds the current group, so a key run from a docked view acts on that view's dock.
  A `dock` that names none of the three sides, an empty one included, leaves it disabled rather than taking the current group's dock, and a window part may name only a tab of its own module or of a module it depends on.
  It is enabled while that dock is open and shown, and checked while it is maximized.
  Its default key is `Mod+Shift+Quote`, Ctrl+Shift+' on Windows and Linux and Shift+Cmd+' on macOS, which an app or the person binds to another key through `desktop.keyBindings`; the View menu lists it after the docks, as "Maximize or restore the dock", and search finds it among the commands.
- `Auto-hide`, in the menu of a dock's views and its Panel actions, keeps that dock closed to its strip, and is off until the person turns it on for the dock.
  A press on a view in the strip, the dock's toggle or anything else that shows a view then opens the dock over the document area, beside its strip, so nothing else changes its size or place.
  The dock slides out and back, at once for a person who asks for less motion, and lies above a web page too, which gets no pointer or key where the dock covers it.
  It closes on a press or the focus outside it, a press in a web page included, on Escape from inside it that nothing there handled, never on one from a page or a field outside it that kept the focus while the pointer opened the dock, on a second press on the view it shows, and on the dock's toggle, and gives the focus back to where it was.
  A press or the focus on a button in the window's row, the status bar or a toolbar that runs the dock's toggle doesn't close it by itself: the toggle does, once the button is released, and it does what the button said when the press began, however long it is held.
  It stays open while the press or the focus is in a menu or a dialog, and while the focus only moved without the person's press or key.
  Its edge resizes it as any dock's, and the window's layout keeps which docks have it.
  Turning it on slides an open dock shut once, from where it stands, with the documents at their full size under it from the start; turning it off slides the dock open from its strip, or keeps an open one, at the same size, and the documents follow under its edge.
  A switch in the middle of a movement goes on from where the dock is.
  The command is `desktop.autoHideDock`, for the dock its arguments name as `desktop.maximizeDock` takes them, checked while it is on.
- Escape restores a maximized dock when it comes from inside one of the dock's groups and nothing there handled it: a handler inside that calls `preventDefault`, such as a field's own Escape, keeps the dock maximized, and so does Escape with a modifier or while a composition is open.
  A page in a web view keeps its keys, so Escape inside one never reaches the dock.
- A window part reads which dock is maximized from its context's `maximizedDock`, a signal of the `DockSide`, or null while no dock is, so a view can tell whether the dock that holds it fills the workspace.
- A window part reads whether any document's tab is open in its window from its context's `hasDocuments`, a signal that a view moved into the middle leaves as it is, and closes the window as its close button does with `closeWindowAsync`, so a document's close check and text that isn't saved can still keep it open, and what the app does without a window is its own.
  It names no other window, and a call while the window closes does nothing.
  A part may call it as it hears that its last document closed.
- Each open tab has one live view, made the first time the tab shows, or before that when the part asks with `prepareDocument`, and kept until the tab closes or its window part deactivates, so typed text, a selection or a scroll position stays when the person switches tabs, moves a tab or collapses its dock.
  A view behind another tab of its group stays in the page, hidden by `visibility` and `opacity` and inert, so it takes no pointer or focus and a module's web view keeps its page; a view with a web view whose tab moves to another group or a dock never leaves the page, so its web view keeps its page there too; any other view that moves, and one that goes into a dialog or whose dock collapses, leaves the page until it shows in its new place, where a web view gets a new page, which after a dialog restores its form fields and scroll but not its script's state, as [WEB-VIEWS.md](WEB-VIEWS.md#the-window-bridge) says, and after a collapse loads its address again.
  `prepareDocument` makes the page of one of the part's open documents while its tab stays behind, such as a web page the person opened in a tab behind.
  The page lies in its place at its full size, as hidden and inert as one the person has left, so a web view in it loads, and the tab in front keeps the focus; showing the tab shows the same page.
  Until then the page goes on rendering its changes, unlike one the person has left, since it may still be making its content.
  While a dock is maximized the page is made too, out of sight where the documents show again.
  Closing the tab ends the call, so a tab opened again needs a new one.
  Without the call nothing is made before the tab shows, and tabs restored from last time are no exception.
  A ready tab whose component an earlier tab has already loaded shows its page in the frame that selects it, also when it shows for the first time.
  A module can give `DocumentContribution` a `whenReady` function in its options to read a document's initial data.
  The window calls it on the first showing of each tab, including a restored tab, with the document's instance or `undefined` for a document without one.
  For a page made with `prepareDocument` it calls it as the page is made instead, and going to the tab later neither calls it again nor waits for its data.
  Return immediately if the data is ready, or return a promise that settles when the data arrives.
  The new tab and its title show at once while the previous page stays in view for up to one second in total for the component and the data.
  A throw or rejection ends the data wait and the window reports the error with the module's name and the original cause.
  Leaving the tab or losing the previous page ends the wait, and a late answer cannot switch the page back.
  If the module restarts, the window asks again when the document's registration returns.
  With no previous page the window shows the component as soon as it loads.
  A tab left for one whose component still has to load, such as the first of its kind, stays in sight, its web view included, until that content renders, and goes in the frame that draws it, so a switch never shows an empty group; after a second without that content, it goes and the group shows the new tab as it loads.
  That is so too for a tab that closes as it's left, such as a preview that the next one replaces: its view, and the web view in it, go for good only once the next tab's content renders, or after that second.
  A closed tab that opens again in that time gets a new view.
  Where tabs change faster than they load, the last one that had loaded stays in sight.
  Such a view, and any view behind another tab, is `aria-hidden` as well as inert, so neither assistive technology nor a test's role query finds its fields, even while it stays in sight under the tab that replaced it.
- A page's components read signals of `WindowPartTokens`: `shown`, true while the page is in view, so a hidden page can pause its timers and stop its endless animations, and `activeDocument`, true while the page is the window's active document, the active tab of the active document group.
  With documents side by side in several groups, each is shown and only one is the active document; the signal follows the active group as the person moves between groups by pointer or by keyboard, and as a saved layout restores, so a module that keeps one current item for the window, such as a selected record another of its views highlights, follows the person rather than the page that showed last.
  A settings page, the placeholder of an empty document group and a palette are never the active document, and a layer over a web view is while its view's tab is.
  A module's settings page is shown while the Settings document is, so it reads false with the Settings tab behind another document.
  A third signal, `windowInFront`, is about the app's window and not the page: true while the system gives that window the person's keys, so false while another window or app is in front or this one is minimized or hidden.
  On macOS a sheet or a panel of the app over the window, such as its file dialog, takes the keys and leaves the signal true, since the window stays the app's main one.
  It comes from the main process, since the page's own `focus` and `blur` events also come as the focus moves between the window and a web view in it.
  A hidden view tells its part it is hidden; when it shows again, it renders what changed and its focus and scroll positions come back.
  A hidden view keeps the position its content has by then, such as one it moved to because its lines wrap differently, also when its tab moves to another group; the positions noted before are written back only where the browser had lost them before the view rendered again.
  Positions are read before a change of the layout reaches the page, so a group that gets narrower in the same step, whose text then wraps into more lines, doesn't pass for content that moved.
  A view that moves to another place, such as another tab group, gets them back once that place has its size, before the content's own work after the render, so the content moves on from there; a position its content was too short for is written again after that work, unless the content has moved meanwhile.
- Choosing a document's or a view's tab with the pointer moves the focus into its content, to the element it last held there, else to the module's web view it shows, else to its first focusable element; until the content shows one, such as while its part activates, the focus stays on the tab and moves in once it does, for up to 10 seconds, unless first the focus moves elsewhere, the person clicks or presses a key outside the tab and its content, or another tab of that group is chosen.
  A module's web view counts as an element of the content: the window doesn't see a press in its page, but takes the page for the person's last place once the page has the keyboard, so a browser's tab comes back to its page or to its address field, whichever the person was in.
  When the web view shows only after the focus went to another element of the content, or to the tab, the focus moves on into it for up to 10 seconds, unless first the person presses a key or the pointer or the focus moves.
  Choosing a tab with the keyboard in its tab row keeps the focus on the tab.
  The keys that show the next or previous tab, and closing the tab in front of another, by its button while the focus is in its group, or by a key or a menu, move the focus to the element the shown tab's content last held, while the content still holds it and it can take the focus, else to the module's web view the content shows, else to the tab, except that closing by a key or a menu while the focus is in the closed tab's page moves it to the element the shown tab's content last held, else to the content's first element in the tab order once the content shows one; closing a view dialog puts the focus on its tab.
  A tab the person drops, or moves with the keyboard or a menu, keeps the focus on the tab, in its new place.
  While a tab is dragged, its drop guides stand above every group's content: each group is its own stacking context, so a view's positioned element with a `z-index`, such as a renderer's layer, never covers a guide or takes its pointer.
  Pressing a view's button in a dock's strip with the pointer, when the press shows the view, with instances or without, moves the focus into the view the same way, waiting the same way for a view that shows its focusable element later; a keyboard press on the button, or a press that hides the dock, leaves the focus where it is, except that a keyboard press that opens a dock with no rail, whose strip then goes away, moves the focus to the view's tab.
  The same holds wherever a control that holds the focus goes away: a setting's Reset moves the focus to its row's control, the one Tab reaches, Remove or Reset of a shortcut whose row goes with its key to the next row's key, else the previous row's, else the page list, a search result's Open page to the opened page's first control Tab reaches once the page loads, or to the page list when it has none, unless the person moved the focus or picked or searched for another page meanwhile, and a notification's Dismiss to the next row's Dismiss, else the previous row's, else the popover.
  Escape on a control of a view's toolbar band gives the focus back where it was in the view before it entered the band, while that element is still in the view and can take the focus; otherwise to the view's first control outside the band in the tab order, else to the view's tab.
  It takes the key before the control's own tooltip does, so one press is enough, and leaves it to a control whose menu is open, so the first Escape closes the menu and the next one leaves the band; Escape with a modifier, or while a composition is open, stays with the control.
- While no document is open, the document group shows the placeholder one window part registers, such as a start page with ways to begin, padded like a document; without one, it shows what the first document in the modules' order declares for that with `loadWhenNone`, whose tab-row place then stays in the empty group's tab row, such as a browser's new-tab button.
  Without either, and with no view registered, it shows the product's name, with "No modules" below it only in an app without modules; while a module's part has failed it says that the window can't show its content and what the person can do, and the log has the failure.
  A placeholder or a `loadWhenNone` component that fails to load says the same.
  It shows nothing of this before the window's parts have loaded.
  The placeholder goes when a document opens and comes back when the last one closes.
  When the last document closes and takes the focus with it, the focus moves to the placeholder's first focusable element once the placeholder shows; otherwise the placeholder leaves the focus where it is, at startup too.
  When a key or a menu closes the last tab, nothing has the focus after it and no window part registers a placeholder, the focus moves to the region that now stands where the closed tab's region stood, its group when that still has a stop, else the region F6 reaches next.
- F6 and `Mod+F6`, `desktop.focusNextRegion`, and Shift+F6 and `Mod+Shift+F6`, `desktop.focusPreviousRegion`, move the focus through the window's regions in the order they stand in the page: the window row, the window's toolbar band, the docks' strips, each group and the status bar, and around again.
  They pass over the documents' groups while a maximized dock hides them.
  The focus lands back on the element of the region that last had it, while that element is still in the region and can take the focus; otherwise it lands on the region's first element in the tab order, a group's in its active tab's content before its tab strip.
  A dock's sash is no stop, so an expanded dock is reached through its groups, and a region with no element in the tab order is passed over.
  In a group that shows a module's web view, the view is a stop of its own after the rest of the group, such as the pane's toolbar, so the focus moves between the page and its toolbar with the same keys; a view hidden behind another tab is no stop, and neither is one without a page yet.
  Pressed in a view, the keys run the commands as in the window, unless the module declares them for its pane, as [WEB-VIEWS.md](WEB-VIEWS.md#keys-from-a-view) says.
  While a module's window part has the focus, a default key of that module's own on F6 or Shift+F6 runs its command instead, as [MODULES.md](MODULES.md#commands-and-keys) says; `Mod+F6` and `Mod+Shift+F6` move the focus from anywhere, such a part included: Ctrl+F6 and Ctrl+Shift+F6 on Windows and Linux, and Cmd+F6 and Cmd+Shift+F6 on macOS, where Control+F6 is the system's "Move focus to the floating window".
  The keyboard shortcuts list shows every key of each command, both of these among them, and notes under F6 and Shift+F6 that a focused part that uses the key itself takes it.
  Both commands can be bound like any other and are enabled while a region has an element in the tab order.
- A window part can show its own views and documents, its dependencies' and Noldova Desktop's in a large modal dialog, and the dialog's title bar offers to open the view in the main window.
  A view already open in a tab moves into the dialog as the same live view and returns to its tab when the dialog closes.
  A window part can close the dialog while it shows one of the part's own views or documents, as the person's close does; asked about one shown in a tab or not shown, it does nothing.
- While agent control is stopped, every open view and document of a module that declares tools shows a bar above it, laid out so it covers nothing: "Agents are stopped" and Resume, which runs `desktop.resumeAgentControl`.
  An app that names no permissions module has no such command and shows no bar.
  The bar sits on a surface unlike the view's in both modes, the panel's in a dock and the raised one in the middle, with no line; when agent control resumes, from any bar, the tray or a command, every bar goes and each view has its whole height back.
- Noldova Desktop pads every view and document the same way, by where it shows; a page that runs edge to edge, such as a terminal, turns the padding off for its module, its declaration or the page itself, the most specific choice winning.
- A new layout, on a first start with no saved layout and after Reset the layout, opens each view shown by default on its side, in the group and at the place in its tab row that it names, and shows each group's first tab.
  A side's groups go in number order, top to bottom on the left and right and left to right at the bottom, and share the side equally; a number no shown view uses leaves no gap.
  Tabs go lowest order first, across modules; views without an order follow, in module order and then registration order, as views with the same order do, so views that name neither give one group per side, as before.
  An app places its modules' views itself with its product's `layout`, as [BUILD.md](BUILD.md#an-apps-inputs) says: a view it names opens on the side, in the group and at the order the app gives, each field over the one its module asks for, and the docks the app names start collapsed to their strips of tab icons.
  An app that names no `layout` gets the modules' own places, and a name no module registers changes nothing.
  The layout is saved after any change, and a saved layout keeps its groups and tabs: a person who already has one keeps it until Reset the layout.
  A saved layout the window can't read, such as one a newer version wrote, gives way to a new layout, which the next change saves over it, and the window's log says why, without the layout's names or titles.
  Reset the layout gives the layout of a first start with no saved layout: every open view not shown by default closes, instances included, and the open documents stay, in their order, with the active one.
  Before any view closes, the reset runs the save steps of each part that owns one of those views, as on closing, and again for a view opened while they run; a step that rejects leaves the layout as it was, with a notification naming the module, so the person can reset again once it saves.
  The reset saves at most three times: when the third pass's save steps open another view still, it stops as if a step had rejected, naming the module that owns that view.
- The saved layout restores the person's workspace, its toolbars, each view's and document's toolbar band and its docks, without opening unrelated content as a side effect, and keeps the place of a tab whose module is absent.
  Such a tab doesn't show, and the tab commands, a drop and the focus after a close go by the tabs that show: no command selects, passes or closes it, and Move to lists and numbers the groups that show.
  When the active tab closes or moves away, the most recently active tab that shows becomes active, and is saved so.
  The same holds for the tab that shows in the place of an absent active one.
  A tab saved under a document's former name reopens as that document, as [MODULES.md](MODULES.md#former-names) says.
  It keeps each open document's title, so a restored or background tab shows its title before its module titles it again; a title the module gives wins.
  Documents the person, the shell or a module asks for while the saved layout loads open once it has loaded, in the order they were asked for, so the last one asked for ends in front, as when the layout was already there.
- A window part opens one of its documents at the end of the active document group, or right after another open instance of the same document that it names, in that instance's group, such as a page opened from another page.
  A preview replaces that group's preview, and opens right after the named instance only when the group has none; a document already open only activates where it is.
- A window part can open a document without activating it, such as a page an agent opens beside the one the person reads: it joins its group's tabs where an active one would, the active tab, the active group and the focus stay as they were, and its tab doesn't scroll into view or close a view dialog; a document already open stays where it is, behind the active tab, and a preview tab of it is kept unless it opens as a preview again.
  Such a preview replaces the group's preview only when that preview isn't the active tab, which otherwise stays open as an ordinary tab; in an empty group the document becomes the active tab.
- When the window first loads its layout, documents that parts open while they activate show only where the saved layout holds them, and never change which tab is active; documents the person opened before the layout loaded, and those a part opened once its own activation ended while a later part still activated, open again after them.
- While modules switch or the window reconnects to the runtime, a document a part that keeps running opens waits for the switch or the reconnect to end, then opens as at any other time, active unless the part asked otherwise; one that a part the switch or the reconnect starts again opens while it activates joins the layout without changing which tab is active.
- A window part can close one of its own documents: its tab closes as when the person closes it, the view dialog showing it closes, and a close asked for before the layout loads applies once it has.
  It forgets a document whose subject is gone, such as a deleted note, which also closes it and takes it out of Back and Forward; a forget asked for before the layout loads applies once it has, so Back can't reach a document the saved layout showed.
  A new title or breadcrumb for a document, with a glyph before the breadcrumb if the part gives one, a tab in the background included, given before the layout loads applies once it has; a later close or open of the document, also before the load, drops it.
  The part hears when the person closes one of its document tabs, a preview another preview replaces included, and never when the part closes or forgets one itself, the part deactivates or the window goes away.
  A close the person makes while no listener of the document is registered, such as while its part is inactive or reactivating, waits: the part's next activation leaves that tab closed even when it reopens the instance, and the document's listeners hear the close when that activation ends; the part opening the instance after an activation drops the waiting close.
  The part can list the instances of a document whose tabs are open, so it can drop what it keeps for one with no tab; asked while it activates, the list comes once that activation ends, with the saved layout's tabs in place.
- A view with instances, such as a terminal, opens one tab for each instance its window part opens, titled and labelled by the part, and never opens in a new layout.
  It opens in the group the part names, else the current group when it holds one of the view's tabs, else the first group that holds one, else the view's dock.
  An instance the part closed itself and opens again, such as a terminal it hides while another chat shows, goes back where it was: to the group it left, while that group is still on the same side, else to a group of the view's on that side, else to that dock or the documents; a dock collapsed meanwhile stays collapsed when the part asks not to reveal it.
  An instance the part closed for good, with `keepPlace: false`, such as a terminal whose shell exited, keeps no place, nor does one the person closed or one closed when the part's activation ends without keeping it; each opens as before.
  The part may give an instance a breadcrumb, under the same rules as a document's.
  - Its activation ends when the promise its part's `activateAsync` returned resolves.
    Until then, an instance tab the saved layout holds takes the part's title and glyph where it is, without activating; the saved instance tabs the part has not reopened by then close quietly, and one it opens afterwards opens as new.
  - The part may give a group's front back after its open brought an instance's tab forward, such as a detail view it showed for a document the person leaves: the tab in front before that open shows again, without moving the focus or the group the tab commands act on.
    A later open while the instance's tab is still in front keeps that earlier tab to give back.
    Nothing changes when no open brought the tab forward, or since then the person chose a tab in that group, moved, closed or added a tab there, or another open changed the group.
  - The part hears when the person closes one of its instance tabs, and never when the part closes one itself, a saved tab closes at the end of activation, the part deactivates or the window goes away.
    A close the person makes while no listener of the view is registered, such as while its part is inactive or reactivating, waits: the part's next activation leaves that tab closed even when it reopens the instance, and the view's listeners hear the close when that activation ends.
  - A view may name a plain menu place whose rows show as icon buttons, with the rows' titles as their names, in the tab row of each group that holds one of its tabs, after the tabs and before the group's own buttons; a submenu row opens its place as a menu, and every row's command, its submenus' included, gets the group's id as `tabGroup`.
    The view's part reads which group holds one of its tabs with `viewGroupOf(name, instance?)`, a signal of that same id, or `null` while the tab isn't open; it follows the tab as it moves to another group and as groups split, merge or are restored, so the part can tell which of its views a row's command acts on.
    It reads the same of one of its documents with `documentGroupOf(name, instance)`, which follows the document's tab the same way.
- A document's tab may show, before its title: a marker glyph in the accent colour with its own tooltip, such as where it was opened from; then one of the spinner while it is marked working, a status glyph in its tone's status colour, such as `error` for a page that can't be reached, or a `data:image` image, 0.875rem square, such as a favicon, with its glyph in its place while it is missing, loading or failed and in forced colours; else its glyph.
  The status's description and the marker's tooltip join the tab's accessible name, in that order, after its title.
  It may also have a tooltip of its own, for a short title whose place the person should still see: it shows even while the title fits, on the tab and on its row in the list of all tabs, and a screen reader reads it after the tab's name; it shows in place of a cut title's own tooltip, so it should say the title too; without one, the title is the tooltip, only while it is cut.
  It may be dimmed for a reason, such as "asleep" for a page that gave its memory back: its image, glyph and title are drawn at 60 %, its Close isn't, and the reason joins the tab's accessible name right after its title.
  It may have a button before its Close, such as a speaker that mutes a page: a press runs a command of the module's for that tab, doesn't select the tab and starts no drag; what the button tells of the tab joins the tab's accessible name.
  The module gives the command a row in the tab's menu too, by which the keyboard reaches it, and may keep the button's room while there is none, so nothing in the row moves when it comes or goes.
  A folded panel of tabs, which shows their images alone, shows no button but its glyph, small and on a round ground at the lower right corner of the tab's image, or the lower left one in a right-to-left window; it only tells, so a press there selects the tab, and the tab's accessible name keeps what the button tells.
  A layout that is restored brings no tab back dimmed.
  A working document's tab keeps Close at its end; a view's tab shows the spinner in Close's place.
- A document may ask for the kit tab's work dot, `showsWorkDot` in its options, so its tabs show a 0.5rem dot before the title in place of the spinner and the waiting hand: pulsing in the ok colour while marked working, and still in the warning colour while marked waiting.
  Every other document and every view keeps the spinner and the hand; the tab's accessible name, with its "waiting for your answer", and its busy mark stay as they are.
- A window part may note a tab of its own with `markNote`, for something that can wait for the person, such as a question that blocks nothing: the tab shows the kit tab's dot in the accent colour, still, or pulsing while it is marked working, where the work dot stands, with `showsWorkDot` or without, and its accessible name ends with the part's text; a view's tab shows it in Close's place.
  The waiting mark comes before the note, and the note before the plain working look; of several notes, the latest one still set is said.
  In the list of all tabs, the row of a tab that shows a dot, green, yellow or blue, shows the same dot in place of its glyph, pulsing or still as on the tab, and says the same after its title; a tab that shows the spinner or the hand keeps its glyph there.
  The note stays while the tab moves to another group, until the part takes it back or is withdrawn; Desktop keeps none across a restart, so the part sets it again when it activates.
  Like the working and waiting marks, a note belongs to its window: where the person opens the same document in another window, the module's part there marks the tab itself.
- A document may name a plain menu place in the same way, in the `DocumentContribution`'s options, whose rows show as icon buttons in the tab row of each group that holds one of its tabs, such as a browser's new tab; a group holding tabs of several views and documents shows each place once, views' places first; a document's place's rows also get, while the group's active tab is a document of that place's module, its name and instance as `document` and `instance`, which never reach a view's place or another module's.
- A view with instances, or a document, may declare its tabs renamable, `isRenamable` in its options.
  On such a tab, the tab menu's Rename (`desktop.renameTab`), F2 on the focused tab and a double-click edit the title in place; on any other tab a double-click keeps a preview tab open, as before.
  In a group's own row the tab grows and shrinks with the typed title, up to its largest width; in a row that sets its tabs' widths, as the browser-style one does, it keeps its width.
  Enter or leaving the field keeps the title, trimmed, and Escape cancels; the part hears a kept title that differs from the one shown, or an empty one for its automatic title, through `onTabRenamed`, and applies it with `updateView` or `updateDocument`, so the tab shows its old title until it does.
- A window part can show one of its views without instances, such as a bottom panel: a view that is not open opens in its dock, as the layout menu's `desktop.toggleView` opens it, an open one activates where it is, wherever the person moved it, and the dock that holds it shows, even when it was hidden or the window was too narrow or too short for it.
  It moves the focus into the view as choosing the view's tab with the pointer does: to the element it last held there, else its first focusable element; until the view shows one, such as while its part still loads, the focus stays on the tab and moves in once it does, for up to 10 seconds, unless first the focus moves elsewhere, the person clicks or presses a key outside the tab and the view, or another tab of that group is chosen.
  Opening an instance only activates it, and `desktop.toggleView` leaves the focus on the tab; a view asked for while the part activates shows once the window has loaded its layout.
  Opening an instance expands its dock when the dock is collapsed to its strip, unless the part passes `revealDock: false`: then the instance's tab comes to the front of its group, whether it was open or is new, and the dock stays collapsed, such as for a commit's details opened as the person clicks through a history, and a dock that has never held a group starts collapsed to its strip, such as for a view a module opens on an app's first start, while a dock whose tabs were closed, at startup too, keeps the state the person left it in, except that a layout saved before empty docks started collapsed collapses each of its empty docks once, as it loads; showing a view, and the opens the person asks for, still expand it.
- A window part can hide the dock that holds one of its view tabs, with instances or without, as the dock's toggle command hides it, keeping its tabs, so showing the view shows it there again.
  If the focus was in the dock, it goes back where it was before it entered the dock, or to the active document once that element is gone or hidden, as when the person hides the dock or a narrow window closes it, so a hidden dock never leaves the focus, or a tooltip, on its strip; otherwise it stays where it is.
  A dock the window was too narrow or too short for, or kept open for the part, hides the same way and stays hidden once the window has room; its strip, its toggle or showing the view opens it again in one press.
  Nothing changes for a tab that is not open, a tab outside a dock, such as among the documents, or a dock already hidden.
- A window part can ask that one of its view tabs, with instances or without, show at least a length in rem along its dock's axis, such as a terminal that needs a number of rows, until it releases the ask.
  The dock grows once, when the tab's page first shows in a dock shorter than that, by what it lacks and no further than the window allows; a page already long enough grows nothing, and a later resize by the person stands.
  The release puts the dock's earlier size back, unless the person or another ask resized the dock since; a new ask for the same tab takes the place of the one before.
- A window part can read which dock holds one of its view tabs, with instances or without, as a signal that follows the tab as the person or the part moves, opens or closes it: the bottom dock, the left or the right one, or none while the tab is outside a dock, such as among the documents, or not open.
  A hidden dock keeps its tabs, so the side stays while it is hidden.
- A part that loads a snapshot reconciles it with the events that arrive meanwhile, so an old answer never replaces a newer selection.

## Keys and menus

- The window keeps one keyboard listener on the page, after every element's own.
  A key that a field, an editor or a terminal handled, a key during text composition and a repeated key are left alone; a key bound to an enabled command runs it and goes no further.
- On Windows and Linux, an element marked with `nolKeepsCtrlKeys`, such as a terminal, keeps the Ctrl keys it uses: inside it, a Ctrl+Shift+key with no binding of its own runs the command its Ctrl+key is bound to, while one bound to a disabled command, or to one a dialog holds, runs nothing; the Edit commands' keys, with or without Shift, stay with the element, neither run nor prevented.
  A window part asks `findWindowCommand` which command the window would run for a key, with the person's bindings and this rule, before its element handles it; the element leaves its own module's commands and every Ctrl+Shift key to the window and keeps its other Ctrl keys by preventing their default.
  On macOS nothing changes, since Cmd is the window's.
- While a modal dialog is open, only the Edit commands run from keys, and a view's dialog adds its own module's commands.
- On macOS the main process builds the native menu bar from the rows the window gives it, keeping the system's own items; choosing a row runs it in the window, and the window's key handling stays the only one.
  It shows the rows only of the window that has the focus: rows a window sends while it doesn't are kept and shown once it has the focus again.
  Once the window whose rows it shows closes, the main process puts back the standard menu bar it starts with, the app, Edit and Window menus with the system's items, so no row is left that runs nowhere.
- An app that gives the window `titleBar`, as [BUILD.md](BUILD.md#an-apps-inputs) says, shows its icon and name, each only when given, at the very start of the window row, after the traffic lights on macOS: the icon 1rem square, the name 0.25rem after it in the row's own text, both level with the row's buttons and 0.5rem before the menus or the buttons that follow.
  They stay in the row's drag region and never fold the menus: the name takes only the room that leaves the search field its full width in the window's centre, cut with an ellipsis and hidden below 3rem, and the icon stays until the field is down to its 12rem.
- While a menu, a submenu, a popover or a list is open, the row is no drag region: the system keeps each press on a drag region to itself, so the page would never hear of it.
  A press on the row then closes what is open, as one anywhere else does, and the next one drags the window or is the first of a double-click.
  `OpenPanesService` knows of each open pane, also of one a module's window part opens; a dialog, a tooltip and a card that shows only while the pointer or the focus is on it leave the row as it is.
  A press in a web page closes what is open too, as [WEB-VIEWS.md](WEB-VIEWS.md#closing-something-open-over-a-page) says.
- An app whose `titleBar` sets `documentTabs`, as [BUILD.md](BUILD.md#an-apps-inputs) says, shows the tab row of its first document group in reading order, the top-start one, in the window row, after the row's buttons and 6rem of drag region before the search field, which then stands after the tabs at its 27.5rem, down to 12rem, instead of in the window's centre; every app that leaves it out keeps the centred field and every group its own tab row.
  The row's tabs are that group's own, so selecting, closing, renaming, dragging, the group's actions and the overflow list work as in the group, and once the group closes the next group in reading order takes its place.
  The group's actions follow its last tab, as in a title bar's tab group, and the row stays a drag region from them to the search field.
  The row stays a drag region between and around the tabs, and only the tabs and buttons leave it: on Windows the row ends before the system's controls, on macOS it starts after the traffic lights and the app's name and icon, and on Linux the window's own controls stay at its end.
  Every other document group keeps its tab row, except in the browser style below, and a module that needs something else in the row than tabs has no place for it yet.
- An app whose `titleBar` also sets `tabStyle` to `"browser"` draws that row as a browser's: every tab takes an equal share of the row up to the kit's tab width, 16rem, and shrinks down to 4.5rem, and only then does the row overflow and scroll, with the overflow list.
  Every tab shows its close button at rest too, except where a marker, such as unsaved, waiting for an answer or a view at work, takes the button's place until the tab is hovered or focused.
  The new-tab button and the group's other row commands follow the last tab, and stay in sight at the row's end while it overflows, instead of folding into the overflow list; the tabs scroll only up to them, never under them.
  Those buttons, the overflow list and the Panel actions are as high as the tabs, 1.5rem square with the tabs' corners, and take the fill of a tab that isn't selected under the pointer.
  The search field leaves the row, and the command list still opens with its key and from the menu; in its place the row keeps 6rem of drag region after the group's actions, before the row's own actions and the window's controls, that the tabs never cover, and the empty part of the tab row after the new-tab button drags the window too.
  In a split window, every document group that touches the window row shows its tab row there, above its own page: the first one starts after the menus or the system's buttons, each other one exactly at its page's left edge, and each ends with its page, or before the drag region for the last, also while the gap between two pages is dragged.
  The drag region is 2rem there, and it stays however narrow the last group is; a group with room for less than 5rem shows only the list of its tabs, which takes the focus of the tabs it stands for, and a new tab still opens with its key; the menus fold into their button before they would leave a first group less than 10rem.
  An update, the bell and the modules that didn't start stay whole before the window's controls: where a narrow last page has no room for them, its list of tabs moves toward the page before it until they are gone.
  A group lower down keeps its tab row in its own panel, drawn the same way: equal tabs up to 16rem, the new-tab button right after the last one, and the first tab's icon in line with the first button of a toolbar below it.
  Such an app's window has no margin around its pages, docks and dock icons: what stands at the window's left, right or bottom edge touches it, with no border and no rounded corner there, with one page as with several, and the gap stays only between two pages.
  A dock, open or folded, stands right beside the pages there, with no gap and no line between them: its background, the shell's, and the pages' own keep them apart.
  Under forced colors, where both have the system's one background, the dock keeps its line.
  Its sash lies over that edge, as wide as the gap between two pages, three quarters of it on the dock.
  It shows nothing at rest, and the kit's blue bar while the pointer rests on it, while it is dragged or while it has the keyboard focus; under forced colors its dots always show at rest, on the dock and never over a page; a maximized dock has none.
  With no status bar the pages end at the window's bottom edge, without the margin that stands in for the bar elsewhere.
- In such an app the person may move the tabs into a panel, with the shared setting `desktop.tabsSide`, Tabs in Settings, Appearance, Layout: `Top`, the default, keeps them in the window row, and `Panel` shows them in the view Tabs, `desktop.tabs`, at the left until the person moves it to another dock; it never stands among the pages.
  Every other app has neither the setting nor the view, and a window whose tabs stay on top looks as before.
  The panel lists the tabs of the document area, the views split beside a page included, below each other, each as wide as the panel, with their row's commands below them; Up, Down, Home and End walk them, a tab dragged over the upper or the lower half of another lands above or below it, and the selected tab of the group with the focus scrolls into sight when it is selected, reached with a key or moved.
  It keeps listing them while a dock is maximized.
  In a split page the list has a part for each group, titled by its place, such as Left and Right or Top left, else Pane 1, Pane 2 and so on in reading order, and the selected tab of a group without the focus is drawn muted.
  A folded panel shows the tabs as their images in the dock's strip, each with its title as its tooltip, below each other at a side and beside each other at the bottom.
  With `Auto-hide` on, the pointer resting on that strip opens the panel over it, each tab exactly where its image is, as does the panel's own icon; a finger, a held button and a press on an image don't.
  The pointer alone leaves the keyboard where it is, so typing in a page goes on; a press on the panel's icon or the dock's command gives the panel the focus.
  After Auto-hide is turned on, the pointer opens the panel again only once it has left the whole place where the panel stood.
  It goes away when the pointer leaves it or a tab is chosen, and stays while a menu, a rename or a drag is open.
  Closing the panel sets the setting back to `Top`; while the choice can't be kept, the panel opens again and the failure is logged.
  The tabs show in the window row again whenever the panel doesn't show them, such as while another view covers it in its dock, also in a maximized one, so they are never out of sight.
  While that dock is maximized the row shows every group of a split page, a lower one too, each in an equal part of the row, and closing the panel or choosing `Top` ends the maximize.
- While the panel shows the tabs and no toolbar stands below the window row, the window row is 2.5rem high and the panels and pages at the window's top reach into it, up to the window's edge.
  The header of a dock at the top stands in the row, beside the traffic lights, the app's name and icon, the menus and the window's controls, or below them where it would keep less than 11rem; its free part drags the window as the row does, and its tabs and buttons don't.
  A dock's icon strip at the top starts below those buttons, with its own ground above it.
  A document that draws the row, `drawsWindowRow` in its options, starts at the window's edge and keeps `--nol-document-row-start` and `--nol-document-row-end` free in its own first row for the window's buttons; every other document starts below the row.
  The traffic lights stand in the middle of the row's height at every text size.
- In an app with browser-style tabs the person may put tabs of the document area into groups, each with a name, one of six colors and a place in the row or the panel, where its tabs always stand together.
  The group shows as one tinted piece that starts with its name and a dot in its color; a click on the name folds the group to that name and the number of its tabs, which a group without a name shows in the name's place alone, beside the selected tab when the group holds it, and another opens it.
  A tab's menu makes a group, adds the tab to one or takes it out again; a tab dropped on the middle of a tab without a group makes a group of the two, one dropped between two tabs of a group or on its name joins it, and a group dragged by its name moves whole.
  A tab that opens after a tab of a group joins that group, and a group goes with its last tab.
  A new group made from a tab's menu opens its card by itself once the row stands still.
  A right click or F2 on the name opens the group's card with its name, its color, the rows modules add at the menu place `desktop.tabSet`, Ungroup and Close; the arrow keys of the row or the panel stop at the name too, and Show all tabs lists the tabs under their groups.
  A row whose command is disabled shows so and leaves the card open.
  A view that stands among the documents can be in a group as a document's tab can; one in a dock can't.
  Closing a group asks every one of its tabs first, and when one stays open the whole group does.
  A tab whose module is off keeps its place in its group: the group shows and closes only the tabs the person sees, and the hidden one is back in it with its module.
  The groups are saved with the window's layout; a layout saved without groups opens as before, and one whose groups can't be read opens its tabs without them and logs why.
- An app whose `titleBar` sets `panelActions` to false leaves the Panel actions, the group's menu button and its place in the overflow list, out of the window row's tab group, whichever tab is active; the tab's actions stay on its context menu and in the View menu, and every other group keeps its Panel actions.
- An app whose `titleBar` sets `leftDock` to false shows no button for the left dock in the window row, and one that sets `navigation` to false shows no Back, Forward and Settings there, as [BUILD.md](BUILD.md#an-apps-inputs) says; each is its own choice.
  Their commands, keys and menu rows stay, so the dock still opens with its key and Settings from the app's menu on macOS and with its key everywhere; an app that hides the menus too on Windows and Linux offers Settings in a menu of its own module.
- An app that sets `statusBar` to false, as [BUILD.md](BUILD.md#an-apps-inputs) says, ends the window with the panels' margin instead of the status bar, or with the panels themselves in the browser style.
  The window row then shows at its end, before the window's controls, what the bar's own items say, each only while there is something to say: an update, the bell while a notification is unread, and the modules that didn't start.
  The bell stays while its list is open or it has the focus, and opens its list below it.
  With nothing unread, Notifications in the View menu shows the bell and opens its list, with Do not disturb in it; an app with a status bar has no such row, since its bell always shows.
  The row runs `desktop.showNotifications`, "Show notifications" in the command list, which opens the list in every app, from the status bar's bell where there is one.
  Where the row is too narrow for them beside tabs in the browser style, their text is cut with an ellipsis, shown whole in a tooltip, and the icons stay, so the drag region and the window's controls keep their room.
  Tabs in the browser style keep their widths while the pointer is over them, so none moves under it as one of these comes or goes: the drag region gives or takes the room down to 2rem, which always stay free for dragging, and only then do the tabs give way; they share the row again once the pointer leaves them or the window is resized.
  The modules' status bar items show nowhere, and F6 passes over the missing bar.
- The View menu lists every panel the layout button lists, each view without instances, in the same order and checked while it is open, so opening or closing a panel anywhere changes the check in both.
  They stand under the docks' rows, in a submenu, Panels, or in View itself, as the shared setting `desktop.viewPanels`, Panels in the View menu, chooses: `Submenu`, the default, or `List`.
- On Windows and Linux the menus show at the start of the window row, as a menu bar or a menu button, or not at all, as the shared setting `desktop.menuBar` chooses.
  F10 or a lone Alt focuses the first menu or the menu button, and Alt with a menu's access letter opens that menu with its first row focused, or its checked row as ArrowDown does, from the menu button's list when the bar is folded or a button, from anywhere in the window, a field in a document's page included; Escape closes the menu, and Escape again gives the focus back to where it was.
  A `&` before a letter or digit in a menu place's title marks its access letter, `&&` shows one `&` and any other `&` stays as it is; a menu without a mark, or whose letter a menu before it in the bar already marks, takes the first letter or digit of its title that no marked menu and no menu before it holds, and Desktop's own menus mark the F of File, the E of Edit, the V of View, the W of Window and the H of Help.
  A layout without Latin letters opens a menu by the Latin letter on the same key, as on a US layout; a key the page's own handler took, an app's shortcut on the same key, or a menu hidden by the setting opens nothing, and the menus show no underline.
- The window row shows the search field in its middle and no heading: the window takes the title of the document area's active tab when that tab is a document or a view's instance, and a tab in a dock never names it, whichever group has focus.
  A document's title shows in its tab, and its part draws its title and breadcrumb in its own content where it wants them; the window keeps the breadcrumb but shows it nowhere.
- After the menus, the window row shows a button that shows or hides the left dock, Back and Forward, the modules' actions placed at the start, the layout menu and Settings, in reading order; each button's tooltip names its command's key.
  The menus come first on Windows and Linux, after the app's name and icon, as a system's own title bar puts them, and fold into the menu button while the row can't keep 6rem for dragging and 12rem for the search field.
- A module's action whose command has a checked state, on the window row as on a tab row, is a toggle button: marked `aria-pressed` and drawn as the kit's pressed button while its command is checked, and unpressed while it isn't, such as a terminal's broadcast input; a command with no checked state draws a plain button.
- A row button whose command can't run stays in the tab order, marked `aria-disabled` and drawn as the kit's unavailable button; its tooltip shows why on keyboard focus as on hover, and a click, Enter or Space runs nothing.
  A module's action names why in its title, which is also its name; Back, Forward and Settings keep their names and show and are described by a reason instead of their key: "No earlier document to go back to", "No later document to go forward to", and "Settings opens once the window has started", since Settings can't run only until the modules' parts have started.
  The left dock's button is the exception: while it is disabled, its tooltip keeps its name and its command's key.
- Back and Forward step through the last 50 documents shown in the middle and places that views and documents add to them, such as a list's items, a pane's pages or a file's lines, in one history; showing another document or adding a place after going back drops the entries ahead.
  A view adds a place with `recordPlace`, and one equal to the entry the person is on is ignored, so a view may add each place it shows; reaching a place shows the view, its instance's tab or the view in its dock, and then tells the view's `onPlaceShown` listeners which place to show, while the active document stays as it was.
  A document adds a place only for a jump, such as a link followed or a search result opened, and never for scrolling; before the jump, before Back or Forward and when another tab comes in front, the window asks the document where the person is, so that Back returns there and not only to the tab.
  It doesn't ask while the listener that brought the person there still works, and may ask again once the person jumped or went elsewhere or the place was taken out.
  Places that the document calls near each other count as one, and a document with no place to tell, such as one that still loads, is reached as its tab.
  Reaching a document's place shows its tab first, opened again when it was closed, and then tells its `onPlaceShown` listener, which waits for its own content to load and shows only the last place asked for.
  A listener that says the place is gone makes Back and Forward go on the same way; an answer that comes after the person went elsewhere only takes the place out and moves nothing, and one overtaken by a newer request for the place or a new jump to it, or whose place was forgotten or dropped meanwhile, does nothing.
  A place of a document neither open nor in the history is ignored, so when an open may wait, as while window parts activate or the document's tab moves between windows, its place is recorded once the document shows.
  A pane that [moves through its own history](WEB-VIEWS.md#back-and-forward-in-a-pane), such as a browser's, takes the mouse's back and forward buttons over it and the keys of Back and Forward while it has the focus; the buttons do nothing anywhere else.
  Back and Forward skip a place whose view has no listener, whose instance's tab is closed or that its part forgot with `forgetPlace`, drop its views' places and keep only the tabs of its documents' places when a module's part deactivates, and step from a place back to the document shown under it, though that document is the active one.
  Each window has its own history, so Back in one moves nothing in another that shows the same document.
  A document closed since, by the person, by its part or by the next preview, stays a place: going to it opens it again, as a preview when Preview tabs is on, with the title and breadcrumb it last had.
  They skip a document its part forgot, one whose module no longer offers it, and a closed one whose module is off.
  Their keys are Alt+Left and Alt+Right on Windows and Linux, and Cmd+[ and Cmd+] on macOS, where Option+Left moves by a word in text.
- A menu row shows its command's title and icon, unless it gives its own: a declared item may give a label, and a row a window part supplies to a dynamic group, a `MenuRowContribution`, a label and a Material Symbols icon, which it shows in a menu, a submenu, a tab row's buttons, a toolbar and search.
  A choice shows its place's checked row's title and icon, or its place's title and icon when no row is checked, and its place's icon when the checked row has none.
- A row in a menu or a submenu may show a count after its title, at the row's end in the muted text, such as "26 machines" on an SSH submenu: a `MenuRowContribution` gives its own row's `count`, and a window part fills the count of the row that opens one of its places as a submenu or a choice with `provideMenuCount(place, provider)`, which gets the same context object as the place's rows and is asked again whenever the menu is built, so a provider that reads signals keeps it current.
  A null or blank count shows none, and a row without one keeps its layout; the menu bar's native menus and a tab row's buttons show no count.
- A window part's dynamic group may hold notes, each a `MenuNoteContribution`, among its rows or alone: a short text that is no row, such as "No commands yet", drawn with the kit's `nol-menu-note` on the edge of the rows' labels.
  A group with only a note shows, and the menu, submenu or choice that holds it opens; the arrow keys pass over a note, a screen reader reads it with its menu, and nothing runs it.
  While a menu is open, a focused command keeps the focus as notes and other rows come and go; when that command itself goes, the first row takes the focus, or the menu when only a note remains.
  In macOS's own menu bar, which the system draws, a note is a greyed row of its own on one line, in its place among the rows, since the system has no part for a text that is no row; it can't be chosen.
  A toolbar, its overflow menu, a tab row's buttons and search show no notes, so a toolbar's group with only a note shows nothing there.
- The layout menu, the place `desktop.layoutMenu`, shows or hides each dock and each view the window lists, except views with instances, a view opening in its dock, and resets the layout.
- A window part opens its own palette just under the window row, centred across the window, with its context's `openBelowWindowRowAsync`.
  The window shows one palette at a time: the call answers null without a window row, while a palette is open, or when the part is withdrawn while the component loads, which is then never created; the search's keys close a module's palette and open the search.
  The call rejects with what the loading rejects with, or with what the component throws as it is created, and leaves no palette open.
  A palette closes on a pointer outside it, on Escape that it doesn't handle itself, when the window row moves away or is hidden, when its part is withdrawn, or when asked; its `closed` resolves once, and focus goes back where it was when that is still there.
- A window part's command opens a small dialog of its own, for a question with choices that `confirmAsync` can't ask, with its context's `openDialogAsync`: the part's component, whose template is the kit's `nol-dialog`, with the focus on the element a selector names, or on the close button.
  The call answers null when the part is withdrawn while the component loads, which is then never created, and rejects with what the loading or the component throws.
  The component closes it, as on its close button or Escape, and withdrawing the part does too; its `closed` resolves once, and focus goes back where it was when that is still there.
- A window part asks the person to confirm something with its context's `confirmAsync`, which opens a dialog with the module's title, its text, a button that says what it does, and Cancel, which has the focus.
  Desktop's own questions mark their buttons for the kit's dialog, which puts Cancel or Close first in the row, the main button last and any other choice between them.
  A screen reader reads the text with the title, and a confirmation that destroys something says so with `isDestructive`, which gives its button the danger look.
  It answers true only once the person presses that button: Cancel, Escape, closing the dialog and withdrawing the part all answer false.
  The window asks one such question at a time, and answers false to another one meanwhile.
- An app that names no permissions module offers neither Stop agents nor Resume agents, in no menu, search or list of shortcuts, and their key is free for a module's command or the person's own binding.
  Everything below about the stop key is for an app that names one.
- While any agent session is open, the main process of an app whose tray menu has the `agents` item, as the menu without a list does, asks the system for the stop key system-wide: the person's binding of `desktop.stopAgentControl`, `Ctrl+Shift+Period` by default.
  A change of the binding takes effect at once, and with the binding removed no key is taken.
  Without that item the key works only inside the app, as [Tray](#tray) says, and the system is never asked for it.
- A press of the stop key while none of the app's windows is in front shows a notification that agents are stopped, and so does each later press while they are; a click on it brings the app forward, where the bar with Resume is.
- When the system refuses the stop key, because another program holds it, a notification says so once per key while the app runs, the tray's Stop agents says the key works only in the app, and the key still works inside the app.
  On Linux under Wayland the main process asks the desktop's GlobalShortcuts portal for the key, and the portal never tells the app the answer.
  When we tried it, GNOME asked the person once and KDE Plasma took the key without asking.
  When the key isn't granted, it works only inside the app and no notice says so; Stop agents in the tray menu, where there is a tray icon and the menu has that item, needs no key.
- A web page's menu opens on a right click in a [web view](WEB-VIEWS.md#a-views-context-menu), and with the menu key or Shift+F10 there; it is the `desktop.page` menu place, and Noldova Desktop draws it, so every module's pages have one.
  It offers what can be done at that point, and a row that can't do anything there is left out, not shown gray:
  - On a link, Copy link address.
  - On a picture, Save picture…, Copy picture and Copy picture address; on a video or a sound, its playing, sound and controls, and its address.
    Save picture… always asks for the name and the folder, also in a view that saves its files without asking, and the picture is then one of the view's [downloads](WEB-VIEWS.md#downloads).
    It shows only where the picture can be saved: in a view that takes downloads, and never on a drawing, which has no address.
    On a picture opened as the page itself, Copy picture stands for the engine's own Copy, which would do the same.
  - On selected text, Copy.
  - In a text field, up to five suggestions for a misspelled word and Add to dictionary, then Cut, Copy, Paste, Paste as plain text and Select all.
    Paste is the one exception to the rule above: it shows in every field, since Noldova Desktop doesn't look at what the person copied to decide.
  - Away from all of these, Copy page address.
    On macOS a right click on plain text selects the word there, and one on a link its text, as the engine does there, so the menu then offers Copy, and Copy page address only away from text.
  Where several of them meet, such as a picture that is a link, the menu has the rows of each, the link's first.
  A line stands only between two different things, such as the link and its picture, or a word's suggestions and the field, and never between Noldova Desktop's rows and the module's for the same one.
  An address is offered only when `LinkPolicy` allows it, in its normalized form, and what is copied changes only with the person's press.
  Only the module that holds the view adds rows to the place, also in its submenus; another module's groups there are never asked and never shown.
  A row gets the `view`, whether the point `isEditable`, and, when there is one, the `page`, `link` and `mediaAddress`, each an address `LinkPolicy` allows, the kind of `media` and the `selection`.
- Spell checking runs only from the dictionaries the app ships, and never downloads one; on macOS the system chooses the languages.
  Chromium looks for one file name per language, such as `en-US-10-2.bdic`, and a new Electron can ask for a newer one, so an app that moves to it ships the dictionary with that name; with another name nothing is checked on Linux.

### Menu groups

- An app hides any of Noldova Desktop's own menu groups with `desktop.product.hiddenMenuGroups` in the root `package.json`, as [BUILD.md](BUILD.md) says, and a module places its own groups next to those in the places it may add to with `after` and `before`, as [MODULES.md](MODULES.md#menus-and-toolbars) says.
  These names are public; they are, place by place:
  - `desktop.file`: `desktop.new` and `desktop.close`, and on Windows and Linux `desktop.quit`.
  - `desktop.edit`, on Windows and Linux, since macOS gives its own Edit menu: `desktop.editing`.
  - `desktop.view`: `desktop.search`, `desktop.modules`, `desktop.notifications`, `desktop.docks` with the docks' switches, `desktop.maximizeDock`, `desktop.viewPanels` with the panels, `desktop.bottomDock`, `desktop.groups`, `desktop.viewToolbars` and `desktop.layout`.
  - `desktop.help`: `desktop.support`, and on Windows and Linux `desktop.updates` and `desktop.about`.
  - The macOS application menu, `desktop.app`: `desktop.updates`, `desktop.settings` and `desktop.commandLine`.
  - `desktop.tab`: `desktop.tabArrange`, `desktop.autoHideDock`, `desktop.tabToolbars` and `desktop.tabClose`; its submenus `desktop.tabMoveTo`, `desktop.tabSplit`, `desktop.tabDock` and `desktop.tabWindows`: `desktop.tabDestinations`, `desktop.tabSplitEdges`, `desktop.tabDockSides` and `desktop.tabWindowList`.
  - `desktop.tabSetChoices`, the tab menu's Add to group: `desktop.tabSetList`.
  - `desktop.tabSet`, the card of a group of tabs: only the groups modules add, with the group's last tab as their context.
  - `desktop.field`: `desktop.fieldSpelling` and `desktop.fieldEditing`.
  - `desktop.link`: `desktop.linkOpen`.
  - `desktop.selection`: `desktop.selectionCopy`.
  - `desktop.page`: `desktop.pageLink`, `desktop.pagePicture`, `desktop.pageMedia`, `desktop.pageMediaAddress`, `desktop.pageSpelling`, `desktop.pageEditing`, `desktop.pageAddress` and `desktop.pageInspect`.
  - `desktop.layoutMenu`: `desktop.layoutDocks`, `desktop.layoutViews` and `desktop.layoutReset`; the window row shows no layout button when the menu has no rows, and none on macOS when the app sets `hideMacLayoutButton`, as [BUILD.md](BUILD.md#an-apps-inputs) says.
  - `desktop.panels`, the View menu's Panels: `desktop.panelList`.
  - `desktop.toolbars`: `desktop.toolbarList`; `desktop.toolbar`: `desktop.toolbarMove`, `desktop.toolbarHide` and `desktop.toolbarsSubmenu`.
- A command that only hidden groups run also loses its default keys, which go to the next command that asks for them, and its row in the command list; it stays registered, so a key the person gives it, a button or a module that may run it still does.
  A command that a shown group also runs keeps both: the docks' switches stand in `desktop.docks` and in `desktop.layoutDocks`, so an app that wants them gone hides both.

## Search

- The window row shows one search field in its middle, centred across the window and 27.5rem wide, or as much narrower as leaves 6rem beside it to drag the window by: a magnifier, the placeholder "Search" followed by the sources' names in order, such as "Search chats, messages, commands and settings", and the key of `desktop.search`, Ctrl+K, or Cmd+K on macOS.
  Too narrow for them it leaves out the key and then the placeholder, down to its magnifier alone, and only then is a window's Administrator mark cut with an ellipsis; in a row with document tabs the field keeps at least 12rem.
  It is as tall as the row's buttons and level with them, drawn as an input edged in the menu border color, or with forced colours in the button text colour, its text and key cap too, and gives way to the window row's drag region on both sides; when the buttons before it are wider than those after it, it moves off the window's centre only as far as the row's middle needs.
- Clicking the field or pressing its key opens the search palette in the field's place, 40rem wide, its top at the field's top, with its field focused; the key of `desktop.showCommands`, Ctrl+Shift+P by default, opens it with `>` typed.
  The field keeps its place, hidden, while the palette covers it.
  `desktop.search` with `{ "source": name }`, the name of a source, opens the palette under that source's filter; it is one of the Noldova Desktop commands a window part may run, which [MODULES.md](MODULES.md#commands-and-keys) lists; the View menu runs `desktop.search` and `desktop.showCommands` as Search and Show all commands.
- The search palette accepts up to 256 characters, counting Unicode code points including spaces and the commands prefix.
  A longer query stays editable and shows “Search takes up to 256 characters.” The palette cancels the previous search and sends no query to sources until the text fits again.
- Escape, a pointer outside the palette and opening a result close it, and focus goes back where it was when that is still there.
- Under the field, a filter for All and one for each source, each source's with its match count while there is a query, with a `+` right after a count the source capped; Tab moves to the next filter, Shift+Tab to the one before, and a filter shows only its source.
- Before the person types, the palette shows each source's recent items in a group of its own under the source's recent heading, such as Recent chats and Recent commands, with the first row selected.
- While the person types, a Best match row comes first, then one group for each source with its matches under the source's heading, as many as 2 under All.
  Under a source's own filter, or when only the commands are searched, the group lists every match the source gives and no Best match comes first.
  Each row shows the source's icon, its title with the matched range in the accent colour at the emphasis weight, a muted detail and, for a command, its key.
- A query that starts with `>` searches the commands alone, for the text after it; `>` alone lists the recent commands, then every other command by title.
- Up and Down move the selection and Enter opens the selected row; the footer says so, with "Type > for commands only" at its end.
- Noldova Desktop's own sources come last, Commands and then Settings.
  Settings lists what Settings offers at that moment, so a setting it leaves out isn't found, and an open search follows each change of it.
  Commands lists every enabled command and the main menu's rows; its recent items are the commands last run from the search, as many as the shared setting `desktop.recentCommandCount` asks, 5 by default.
  Settings lists every setting the Settings page shows, has no recent items, and opening one opens Settings at that setting.
  A result whose setting is gone by then opens its page alone, and the one for the key bindings puts the focus on the first command's key.

### Search sources

- A window part adds a source with its context's `registerSearchSource`, a `SearchSourceContribution` that stays while the part is active and goes when it is withdrawn.
- A source gives:
  - `name`, a contribution name unique within its module;
  - `label`, its filter's label, such as "Messages";
  - `placeholderName`, its name in the field's placeholder, such as "messages";
  - `heading`, its group's heading while the person types, such as "In messages";
  - `recentHeading`, its group's heading before the person types, such as "Recent chats", or null when it has no recent items;
  - `icon`, the Material Symbols glyph its rows show;
  - `recentAsync(signal)`, which resolves to its recent items, the most recent first;
  - `searchAsync(query, signal)`, which resolves to a `SearchAnswer`: its matches, the best first, `total`, how many it found, which may be more than it lists, and `isCapped`, whether it stopped counting at that total, false unless it says so.
- A `SearchResult` has an `id` unique within its source, a `title`, a `titleMatch`, the matched range of the title as a `TextRange` of `start` and `length` or null, a `detail` and its `detailMatch`, a `keyLabel` or null, and `openAsync()`, which the palette calls after it closes and the focus is back where it was, also in a web view's page, as [WEB-VIEWS.md](WEB-VIEWS.md#a-views-context-menu) says.
- Start a query with a space to send modules the text exactly as typed, including any trailing spaces.
  Otherwise the window trims the query.
  A blank query shows recent items.
  A leading `>` after trimming searches only Commands, which gets an empty query for `>` alone.
  Commands, Settings and the Best match ranking always use the trimmed text.
- Sources come in the order of their modules in the module list, a module's own in the order it registered them, then Noldova Desktop's.
- The Best match is the result whose title the window's matcher ranks best in the first answer that has one: the query at the title's start first, then at the start of a word, then anywhere, a tie going to the earlier result; a result whose title doesn't hold the query is never the Best match.
  It stays until the query changes, so the row Enter opens never changes under the person: a later answer's better result shows in its own source's group.
- The palette asks every source at once and shows each one's group as its answer comes, keeping the selected row while it is listed.
  It aborts a source's `signal` when the query changes or the palette closes, and drops an answer that comes after that.
  A source whose call rejects shows no group and no count, and its failure goes to the window's log; the other sources never wait for a late or failed one.
  The palette tells its quick input, as `itemsQuery`, the text as typed that its rows answer: that text once the list holds the first answer with a match for its query, or once every source has answered or failed with none, so Enter pressed while a new query loads waits only until then and opens the row then selected, such as the Best match, even while a late source is still answering.
  When Noldova Desktop's commands change while the palette is open, such as when the window's start ends, the palette asks Commands again for the open query and its recent items, and shows the newest answer, dropping an older one that comes later; a module's source is asked once per query.
  Under a source's filter only that source counts for this, so Enter waits for it even when another source already has a match.
  Choosing another filter, or the source going away, also when another of its name takes its place, drops an Enter that still waits.
  A source that comes while the palette is open, such as when its module loads late, is asked at once for the open query and its recent items.

## Settings and modules

- Settings is a document of Noldova Desktop's own, `desktop.settings`: its pages are General, Appearance, Notifications and Keyboard shortcuts first, then the modules' pages in the order they first appear, and About last; it opens on General, which shows only while it has rows.
  A setting the app hides, since it isn't what the setting's `shownWith` asks for, as [MODULES.md](MODULES.md#settings-and-their-scopes) says, is on no page and in no search, and a page left without settings doesn't show.
  The same holds for one whose `shownWhile` names an option that isn't chosen, or a switch that isn't as it asks, until it is.
  The search field and every page's content take the full width beside the page list, inside Settings' own margins, at any window width.
  Settings' margin, `--nol-settings-margin`, is the same on both sides: before the page list and the search field, and after the search field and a page's rows, where the content's scrollbar gutter, kept whether the page scrolls or not, lies inside it.
  Where the page list gives way to a select, a page's rows start at the margin too.
  Every page's content starts at the edge of General's groups: Settings sets that edge around a module's page, so the page's first element starts there, and Keyboard shortcuts' heading, explanation and table start there too.
  The edge is the CSS variable `--nol-settings-edge`, which Settings sets to the theme's `--nol-settings-item-padding-inline`, the rows' own inline padding, so a page's edge and its rows' text stay together in any theme.
- A module's own page, which its `settings.json` declares, takes its place after the pages its module's settings name, else after the other modules' pages, and shows its title as the page's heading, then the component its window part registers, with its part's context, in the content column; the component is destroyed when the person leaves the page.
  Until the part registers it, the page shows the kit's spinner, and a page the active part never registered doesn't show; while the module is failed or blocked, or when its component fails to load, which the window reports, the page shows the module's failure card, and while the module is off or unavailable the page doesn't show.
  The settings of the modules that depend on its module and name the page's title as their `page` show after the component, in their groups, as on any page.
  Searching matches the page's title and those settings, and its result opens the page and shows the settings that match; `desktop.openSettings` with `{ "page": <name or title> }` opens Settings on a page.
  With `"setting": <name>` beside `page`, it opens the page at that setting, brings it into view, marks it as a found one and puts the focus on its control, never on its Reset, or on the page list when the control can't take it; without `page`, `setting` does nothing.
  A page also gives Settings search the rows it draws itself, so a search finds them as it finds settings.
  The part gives them with its context's `setSettingsRows(page, rows)`, where `page` is a page its module declares and `rows` replaces the page's whole list, an empty list clearing it.
  Each row is a `SettingsRow(id, title, description?)`: `id` is unique on the page, written like a setting's name with the module's prefix, such as `notes.sync.runNow`, and `title` and the optional `description` are the text the row shows.
  The part can call it at any time, its page's component too through the same context, so the rows change with what the page shows; the rows go when the part deactivates.
  The call throws, as `registerSettingsPage` does, for another module's page or row or a page its module doesn't declare, and `SettingsRow` refuses an id that isn't `<module id>.<name>` or a blank title; two rows with one id are refused too.
  The page's component marks each row's element with `data-setting="<id>"`.
  Searching matches a row's title and description, and lists the matching rows under the page's result, at Settings' edge, with the words that match highlighted.
  Opening a row opens the page, scrolls that row into view once the component draws it, and gives it the selected background until the person searches again or picks a page.
  Each built-in setting and each command in Keyboard shortcuts keeps room for its modified dot and Reset even at the default, so showing or hiding them leaves the title and controls in place.
  The modified dot sits in a setting's start padding beside the title's first line.
  In Keyboard shortcuts it follows the command title, so the title and command name start at the same edge as the column heading.
  The window also lists every page's rows for its own search, Keyboard shortcuts' among them: a row for each command the page lists, with its title, its name as the id and its key as the description; Settings opened at a row by its id marks it the same way, a command's row in the table too.
  Inside the page, the component draws its sections with Settings' own classes: a `nol-settings-group` holds an h3 `nol-settings-group-title` and `nol-settings-rows`, whose `nol-setting-row` holds a `nol-setting-row-heading` with its `nol-setting-row-title` and an optional `nol-setting-row-end` at the heading's end, then a `nol-setting-row-description` and a `nol-setting-row-control`.
  A row reaches out past the page's edge by `--nol-settings-edge`, so its title lines up with the page's other content and its hover background spans the content's width; a module page's own element that spans the content's width, such as a section's background, reaches out by the same variable, never by a length of its own.
  A row shows the hover background only while it holds something to click or change, such as a link, a button, a field, a details summary, audio or video with controls, or an element in the tab order; a row that only says something, such as an answer at its end, shows none.
- While the runtime isn't connected, General starts with the Runtime group, outside a search: Not connected, with the startup card's title and reason.
  A connected runtime shows no such group.
- General's Date and time group holds the Clock row and the Time and Date and time formats, `desktop.timeFormat` and `desktop.dateTimeFormat`, as patterns such as `h:mm a` and `MMM d, yyyy, h:mm a`, the defaults.
  The Clock lists 12-hour, then 24-hour, and defaults to 12-hour.
  It isn't stored: it reads 12-hour while the time format has an `h`, `hh` or `a`, choosing a clock sets both formats to its usual shape, and its Reset resets both.
  A format the person stored keeps its shape, but a choice equal to the old 24-hour default isn't kept: a write equal to a default resets rather than stores, so a Clock set to 24-hour while that was the default, or the old patterns typed exactly, now reads 12-hour.
  Clock changes and resets wait behind earlier changes to each format, and the selected clock follows the latest time format.
  Beside each format's field, a note shows the time Settings opened at using the text in the field.
  A blank format goes back to its default.
  Settings keeps a typed number or text with its error across page changes and searches until that edit is saved or the person takes it back.
  Enter and leaving the field check an edit even when the person typed the same value again.
  Enter retries a failed save.
  Pressing Enter again or leaving the field while the save is pending keeps the draft without sending it twice.
  When the last save finishes, a draft that matches its value clears on success and keeps its own spelling with an error on failure.
  This includes a pending Reset and each format saved by the Clock choice.
  Different spellings of the same number, such as 014 and 14, count as equal once the person commits the edit.
  While typing, a save leaves a partial number such as 1.0 or -0 as written.
  With no save pending, returning to the stored value drops the draft so later changes from another window appear.
  An earlier save cannot replace a later edit.
  Escape in a number or text setting's field puts the stored value back and drops the entry's error, and a format's note goes back to the stored format; with nothing to put back, Escape passes on.
  A setting's note stands on a line of its own under its control, the kit's `--nol-settings-item-control-gap` below it, or `--nol-space-1` below a checkbox's text.
  A text setting's note stands the kit's `--nol-space-2` gap from its field, on the field text's baseline, and a long one wraps under itself.
  On a row too narrow for 10rem of note beside the field, the whole note goes under it.
- A number setting whose type has `"display": "slider"` is the kit's slider, named by the setting's title, over its range: the arrow keys move it by the type's step, Page Up and Page Down by ten steps, and Home and End to its ends, and Settings saves each new value.
  It starts at the description's start and is the kit's `--nol-select-width` wide, or the row's width where that is narrower; any other number setting is a typed field.
- A number setting whose type has `"unlimited": true` has an Unlimited checkbox the kit's `--nol-space-3` gap after its field or slider, centred on it and named "Unlimited" and the setting's title, such as "Unlimited Teammate hand-offs".
  In a row too narrow for both, the checkbox goes under its field or slider, at the row's start, the kit's `--nol-space-2` gap below it.
  Checking it saves `null`; the field, or the slider, is then disabled, and the field shows no number, so a stored `null` reads as Unlimited.
  Unchecking it saves the last number the row showed, whether the checkbox, a reset or a new value turned Unlimited on, or, when it showed none, the default, or the minimum when the default is `null` too.
- For muted modules and spelling languages, the window sends the original and changed selections together.
  The runtime applies only the differences to the latest selection, so two windows can change different checkboxes without losing either edit.
- A list setting's row lists its items in order, each with Edit and Remove named by the item, then Add item.
  Each edit sends the list it started from with the changed list.
  The runtime appends new items to the latest list and follows an edited or removed item by its text at the nearest position.
  If that item is gone, the edit fails.
  Add item and Edit open a field in the item's place, with OK and Cancel at its end, and put the focus in it; Enter or OK saves the trimmed item, and Escape, Cancel or a blank item closes the field without a change, Escape not passing on.
  Closing the field takes the focus back to the item's Edit, or to Add item; Remove takes it to the next item's Remove, or to Add item after the last.
  When the item with the focus goes for another reason, the focus goes to Add item, so the next key never changes another item.
  An open field keeps its text when the items change under it, such as when an earlier change fails and is taken back: a new item's field stays, and an item's field stays while the list still has an item with the text it was opened for, at the nearest one.
  Saving, and Remove, change only an item that still has that text in the newest list; when none has it, saving changes nothing and moves the typed text into the field for a new item.
  An item the module's check refuses keeps the field open with the typed text and the message under the field; a stored item it refuses shows the message under that item, which describes the item's Edit.
- About shows the app's logo left of its name and version, the icon drawn dark in light mode and the one drawn light in dark mode, then the one-line description the app gives, the platform and processor, the links to the app's website, named by its host, and to its Releases, the update's state, with Check for updates beside Restart to update while an update is ready both in the same place whatever the line below them says about the last check, a newer version or a failure, and Check for updates disabled during the check or download of a newer one, and under Licenses the text the app gives and **Show license files**; it shows only what the app gives in `desktop.product.about`, as [BUILD.md](BUILD.md#an-apps-inputs) says, and its links open in the system's browser through the window's one path for links.
  **Show license files** asks the main process to open the `licenses` folder an installed app ships in its resources, its own license, those of Electron and Chromium, and the third-party notices; a development build has none, and About then says the files didn't open.
  `desktop.openAbout`, About with the app's name, opens Settings on it, enabled while Settings is registered.
  On Windows and Linux it's Help's last row; on macOS it's the first row of the app's menu, which brings the window used last to the front, also one that's minimized or hidden, and opens a window when none is open.
  On Windows and Linux, `desktop.quit` is File's last row, Exit on Windows and Quit on Linux, where its key is Ctrl+Q; it quits the app as macOS's own Quit does, asking first about work that still runs and unsaved text, and isn't offered on macOS.
- Keyboard shortcuts lists every command with its owner and key, also one that doesn't apply right now; each edit sends the original and edited shortcuts in one request.
  The runtime applies only the changed commands to the latest `desktop.keyBindings`, keeping other windows' changes and unreadable entries for other commands.
  A command can take one press or two.
  The first of two needs Ctrl, Cmd or Alt.
  A plain letter can follow it.
  Both presses must be free of reserved keys.
  A module writes `Mod+E D` for the shortcut the window shows as Ctrl+E, D on Windows and Linux and ⌘E, D on macOS.
  The system menu on macOS shows no accelerator for a pair.
  Desktop shows both presses in its own menus and tooltips.
  While recording, the first press shows as “Ctrl+E, …”.
  The window saves the choice once when listening ends, including when Settings or the window closes.
  Enter, Tab, Escape or leaving the field keeps that single key.
  Escape before a first press cancels recording.
  Stop agent control always takes one press.
  A taken first press stays with its command unless the person chooses to move it.
  Different pairs may start alike.
  A single key and the first press of a pair conflict in either order in the same scope.
  Personal choices come before defaults.
  The first assignment keeps the key, and the other row says who has it.
  When a single key conflicts with the start of a pair, both rows name the other command.
  The window waits without a time limit for the second press.
  Escape, a mouse press or loss of focus cancels the wait.
  The window consumes the second press even when no command matches, and announces the wait and how it ended.
  A dead key or a key used for text composition ends the wait without running the command on its physical key.
  A part asks `findWindowCommand` for a command a key runs now and `findWindowCommands` for the enabled commands a key could begin.
  A prefix alone runs no command.
  The agent’s shortcut list gives the prefix alone with no command name.
  The runtime presents one `desktop.keyBindings` map.
  A single save writes its single keys and its pairs in separate rows together.
  An older version sees only the single keys.
  A pair takes precedence in the new version even if the older version edited the same command.
  Reset in an older version clears only single keys.
  A pair alone still marks the command as modified.
  Assigning one key, removing the key or resetting the command in the new version clears its pair too.
  A command that changes its name keeps the binding under its new name if one exists, whether it is a single key or a pair.
  Otherwise it takes the binding from its former name.
  The pair row is private to storage.
  An unreadable pair is logged and skipped, so the command falls back to its single key.
  A valid pair entered by hand in the single-key row works in this version and moves to the pair row on the next edit.
  A command that says it runs only with arguments, with `needsArguments` on its `CommandContribution`, has no row, neither there nor in the window's search, since a key can't give it any.
  Of Noldova Desktop's own commands, these are the ones that act on what a menu or a control names, such as Hide the toolbar or Move the tab to another group.
  While the person has a key on such a command, it keeps its row, so the key can be removed.
  Reading `desktop.keyBindings` keeps every valid entry and skips the rest: a value that isn't an object reads as no bindings, and an entry whose command isn't a qualified name or whose key isn't a key chord it can bind or `null` is left out, so one bad entry the person wrote never loses the others.
  Each skipped value or entry goes to the window's error log with its command and the reason, each time the setting is read.
  `desktop.showShortcuts`, Show keyboard shortcuts, `Mod+Slash`, opens Settings on it, enabled while Settings is registered; a focused web view's page keeps its key, as [WEB-VIEWS.md](WEB-VIEWS.md#keys-from-a-view) says.
  While a module has a web view open in the window, a command's row whose key the module declares for its pane says under the key that the module takes it in its pages, such as "Browser takes Ctrl+L in its pages", since the pane gets the key ahead of the command while one of its views has the focus; outside its views the command keeps the key.
  A pane that [moves through its own history](WEB-VIEWS.md#back-and-forward-in-a-pane) says so on the rows of Back and Forward, whose keys it takes in its toolbar too.
- The window applies the appearance settings as soon as they load and on every change; the main process keeps the device's last appearance and gives it to the window before its first frame, so a restart paints in the chosen theme without a flash.
- The Modules document shows every module the runtime reports, with what it declares and its state.
  A setting the app hides is left out of its module's list and count there, and a module's switch keeps its checkbox and label even where the app hides its setting.
  A module's row in its list gives its description on one line, whole in a tooltip while cut; its details give each running program one line, its name, then how long it has run at the row's end before Copy path, with its path, process and start in the row's tooltip and in Copy path's after its action, Copy path or Copied, and each kind of contribution closed with its count until opened, its twistie on the section's left edge and its open list indented to its title by the theme's icon size.
  While a module is failed or blocked, a status bar item opens it; a failed module's views keep their places and say why it didn't start, and nothing retries.
  A view or document whose component fails to load shows its module's failure card in its place, saying its page could not be loaded, and the window reports the failure once; a shell page that fails to load stays empty, and the window reports it once.
  An off module, as [MODULES.md](MODULES.md#lifecycle) says, shows as off, its views and documents keep their places, their tabs marked off rather than failed, and say it is off, with its setting's checkbox to turn it on where a failed view gives its cause, and no status bar item calls for it.
  A module that depends on it, directly or through other blocked modules, is blocked by it and says so, but its tabs, its documents' included, are marked off too, and no status bar item calls for it, since the person turned it off.
  The window writes one change to a switch at a time, in the order they were made, so a change still saving its modules before it turns them off never writes over a later one.
  The Modules document gives every module that has a switch setting its checkbox, on or off, under Switch.
  A module unavailable on the platform, as [MODULES.md](MODULES.md#lifecycle) says, shows as unavailable with its cause, its icon muted as an off module's, with no Switch, no Copy details and no Open log folder; it and the modules it blocks are marked off rather than failed, and no status bar item calls for them, since nothing can make it run there.
  Its views and documents keep their places, their tabs and cards marked with a muted block glyph, and say it didn't start with its cause.
- A module that can't start because its database is damaged, and that has a checked backup and can handle a restore, has a button with the backup's date and time on its card and its Modules page; the `desktop.databaseDamaged` notice has one too.
  Open backups folder beside it opens the `backups` folder of the data folder, as the command `desktop.openBackupsFolder` does; when that fails, the shell posts a `desktop.support` warning like the log folder's.
  It asks first, naming the module and the backup's time, with the focus on Cancel; when something is running, it lists that and asks once more before it stops it.
  The runtime then starts again and restores before the module starts, as [RUNTIME.md](RUNTIME.md) says.
- Help has Open log folder and Copy details, as a failed module's card has.
  Copy details copies the product's version and build, the data folder, the platform and processor, and each module's id, version, state and cause; the card's copy names only its module.
  When either fails from Help, the shell posts a `desktop.support` warning that stays until dismissed, offering to try again, the log folder's also Copy details and the details' also Open log folder, since details too long to copy fail again; runs of one command go one at a time, a run asked for while another waits joins it, and a later success takes the warning back, and copied details show a passing "Details copied".
  The window sends the platform and module lines; the main process takes them only from the window's own page, puts the build and the data folder before them and, in all but the build's line, redacts them as the logs are redacted: the home folder becomes `~`, and the user name, email addresses, accounts in addresses and tokens become `[redacted]`.

### The settings an app shows

- Every app offers these settings of Noldova Desktop's own, the base: Mode, Theme, Interface font, Code font, Interface text size, Keyboard shortcuts, Check for updates, the time format, the date and time format, and Do not disturb.
  Window opacity and Blur join them in an app whose `product.windowOpacity` is `true`, as [BUILD.md](BUILD.md#an-apps-inputs) says.
- A setting an app offers still shows only under its usual conditions: Check for updates while the app can update itself, Window opacity where the window can be translucent, and Blur there too, on macOS and Windows, while Window opacity is below its maximum.
- An app chooses the others by name in its root `package.json`'s `desktop.shownSettings`:

  | Name | Setting |
  |---|---|
  | `desktop.messageSize` | Message text size |
  | `desktop.codeSize` | Code text size |
  | `desktop.tabsSide` | Tabs, only in an app whose title bar holds its document tabs in the browser style |
  | `desktop.leftDockStyle` | Left dock |
  | `desktop.rightDockStyle` | Right dock |
  | `desktop.menuBar` | Menus, on Windows and Linux only, since it does nothing on macOS |
  | `desktop.viewPanels` | Panels in the View menu |
  | `desktop.previewTabs` | Preview tabs |
  | `desktop.recentCommandCount` | Recent commands |
  | `desktop.spellCheck` | Check spelling |
  | `desktop.spellCheckLanguages` | Spelling languages |
  | `desktop.mutedModules` | Notifications from modules |
  | `desktop.trayIcon` | The tray icon |
  | `desktop.hideDockWithoutWindows` | Hide from the Dock while no window is open, on macOS only and while the tray icon is on |
  | `desktop.keepTerminalsOnQuit` | Keep terminals on quit |

- An app that leaves the list out offers them all, so an app that takes a new version loses none.
  An empty list, `[]`, names none, so only the base is left.
- A setting the app doesn't name is left out of Settings, its search and the window's search, and what it controls follows its default, the app's in `desktop.settingDefaults` where it gives one, also when the person once chose another value.
  That choice stays stored, and holds again once the app names the setting.
  A window follows the default from its first paint, before the runtime answers.
- Spelling languages shows only while Check spelling is on; an app that names it without Check spelling, which is then always on, always shows it.
- A new setting of Noldova Desktop joins this table, so it shows only in an app that names it or has no list; one that every app needs joins the base.

## When the runtime starts again

- When the folder with the runtime's key can't be made private, nothing starts, and the startup card says so with the folder's full path, what the person can do, and one button, Show folder, that shows it in the system's file manager.
  It names the data directory, or, when the data directory or its `discovery` folder belongs to another account, that folder, with a text of its own; an owner that can't be read isn't taken for another account, and on a disk under Linux whose owner is set when it's mounted, such as a FAT, exFAT or FUSE one, the card asks for another place instead.
- While the runtime copies data, checks the copy or applies a migration, the startup card names the operation, shows its elapsed time and says it can take several minutes.
  If the app sets `desktop.product.updateExplanation`, the card reserves space for it as soon as a migration starts and shows it in place of “This can take several minutes.” after three seconds of updating.
  Other operations and apps without that text keep the standard message.
  The time measures the wait, without estimating how much of the check is complete.
  A screen reader announces the operation without repeating it each time the elapsed time changes.
  After the person chooses Wait, the first operation replaces the list of work that was keeping the older runtime busy.

- Once the runtime has been ready, the window keeps its workspace while the runtime starts again: the workspace stays, inert under the startup card, only the Edit commands run, and view dialogs close.
  A dialog a window part opened itself stays open, inert under the startup card, which then sits above it over the workspace, so its actions, such as Try again, stay reachable; Escape and a backdrop click don't close it while it is covered, a plain CDK dialog too, whose `disableClose` comes back once the runtime is ready.
  Once the runtime is ready, the dialog is usable again with what was typed and where its focus was.
  When focus wasn't in a dialog, as for one that opened while the runtime started, it then moves into the topmost dialog, to its first field or, when it has none, to the dialog itself.
  When a dialog opens or closes while the runtime starts again and the startup card moves above it or back, focus on one of the card's buttons, such as Try again, moves with the card, even when the browser has already taken focus off the button, which the opening dialog made inert.
- When the runtime is ready again, the window asks each window part it keeps, in module order, whether it continues, with `reconnectAsync`.
  A part that continues keeps its views and their unsaved input, and first reads again everything it took from the runtime, since the events sent meanwhile are lost.
  While it decides, `listOpenDocumentsAsync` answers it at once, so it can tell the runtime which of its documents are open; only a part that activates waits for the saved layout.
  When the runtime went away before the window had read the saved layout, that answer is `null`, never a list without the saved documents; what the part asked while it activated is still answered once the layout is in place.
  A part that answers false, or fails, is built again with every part that depends on it, and only their tabs load again.
  The window tells each part that continued that a module it optionally depends on turned off right after that module's part deactivates, or, for a module without a window part, once the parts that stop have deactivated, and, once every part is active, which turned on, through `onDependencyChanged`, as [MODULES.md](MODULES.md#optional-dependencies) says; so a part never reads a withdrawn dependency as active while later parts activate.
- A request that fails with `Disconnected` while the runtime is away changes nothing and reports nothing; the window reads again once the runtime is ready.
- While the runtime is away, the window holds its layout changes and writes the newest once the runtime is ready.

## When a module turns off or on

- The window follows `desktop.modulesChanged`, in turn with the runtime's starts, so a switch never runs during one.
  It deactivates, dependents first, the window parts of the modules that are no longer active, and activates, in module order, those of the modules that became active; every other part stays as it is, without `reconnectAsync`, and a part that failed for its own reasons is not tried again.
  It also reads the runtime's commands again, and tells each part it kept, through `onDependencyChanged`, that an optional dependency turned off right after that dependency's part deactivates, or, for one without a window part, once the parts that stop have deactivated, and which turned on once every part is active.
- Before it deactivates a part, the window runs the part's save steps, as on closing; a failed save is reported, and the part deactivates all the same, since the runtime has already turned its module off.
- When the person turns a module off in the window, from its checkbox, Settings or a reset, every open window first runs the save steps of the module and of every module that depends on it, as on closing, without asking.
  A command of one of them that is still running there ends first, since it can still put a text back; one that doesn't end in time counts as a module that is still saving.
  A module that still has unsaved text registered once its save steps are done counts as one that couldn't save.
  While this saves and asks, no window takes any input, from before the first save step to the answer or the write, so nothing newer than the save can be typed: no click, key or menu command works in any part of a window, also in one that opens meanwhile, which starts no part before it knows this.
  The main process holds this one state for every window, beside the one that holds them while the app quits; a cancelled quit ends only its own.
  Switches to off and on, from any window, take turns in the main process: each gets its number there, and the next one starts only once the one before has ended.
  Quitting doesn't wait for its turn: it takes an open question back once the window's saves end, with the module left on.
  Only quitting, closing a window from the system and stopping agent control still work, and the question itself; a click in a window that takes no input, such as on its own close button, brings the window with the question to the front.
  The modules' own code still runs meanwhile, such as their save steps, and the commands that code runs; a command of a module that turns off doesn't start for the code of a module that stays on.
  When one fails or doesn't finish within 4 seconds, or a window doesn't answer within 5, the module stays on while the window asks: it names each module that couldn't save its text, with the reason the module gave, or that it is still saving, or the window that doesn't answer, and offers Cancel, first and focused, and Turn off anyway.
  Turn off anyway turns the module off; for a window that doesn't answer, it covers whatever text that window holds.
  A command that ends only after its module was named starts no save step any more.
  When one of these modules registers text after its save in any window, such as from a timer, and the main process knows of it at the last check before the switch is sent, the module stays on, whatever the person answered: a notification says that it is still saving, and the person can turn it off again.
  With more than one window open it also names the first window where that module couldn't save, without the app's name, and how many more there are.
  Cancel, or closing or reloading the window where the module was turned off before it sends the switch, writes nothing: the module stays on, and every window takes input again.
  A switch that can't be saved changes nothing: the runtime doesn't touch the module before the setting is saved, and every window takes input again at once.
  Once a switch to off or on is saved, or its window is gone after it was sent, every open window applies it, and the switch ends when each has answered with its number, or 5 seconds later.
  A window answers once the runtime says, with `desktop.switchesHandled`, that it has handled every switch so far, and the window has then finished all it was told of them: the last saves, every part that deactivates and every part that starts, dependents included.
  A window that opens meanwhile counts as one that hasn't answered, and one that closes or reloads isn't waited for.
  After a switch to off, all windows take input again together when it ends.
  A switch from the command line doesn't take a turn, and saves nothing first.
  While an update saves, a switch whose modules still save waits on, and an open question is taken back once its saves end, with the module left on.
  While another question is open in the window, it doesn't ask: the module stays on, and the failure is reported as `desktop.saveFailed`.
  The window's checkbox shows the person's choice while the change runs, then the setting.

## Several windows

- Each app chooses, in its product's `manyWindows`, as [BUILD.md](BUILD.md#an-apps-inputs) says, whether it opens more than one window.
  An app that says nothing keeps one window, as before: it offers no New Window and leaves `Mod+Shift+N` to its modules, keeps no `window-list.json`, and launching it again brings its window forward.
  The rest of this section is about an app that sets `manyWindows` to `true`.
- An app runs one process with any number of windows, each with its own tabs, docks and groups.
  File → New window and `desktop.newWindow`, `Mod+Shift+N` by default as the command's own default key, which a module's default key or a web view's declared key may meet as any command's does, open another window with an empty workspace, at the size of the window they run in, 32 pixels down and right of it.
  A side that would pass the edge of that window's display work area starts at the work area's edge instead, so the new window stays on that display; the window is never larger than that work area.
- Each window has a key that stays across restarts: the first window's is `main`, so the bounds and layout kept before there were several windows stay with it, and each new window gets `window-` and a random UUID.
  The main process keeps each window's bounds and layout under its key, in the runtime and, for its bounds, on the device, in `window-state.json` for `main` and `window-state-<key>.json` for the others.
- The device's `window-list.json` lists the keys of the open windows, in the order they were last focused.
  Quitting keeps the list, and the next start opens every window in it, each with its own bounds and layout; a damaged list is logged and one window opens.
  A list that can't be read now opens one window too, but the app never writes over it: it reads it again before the next write, keeps its windows in it except those closed meanwhile, and until then doesn't report the open windows to the runtime, so nothing of the others is removed.
  Since the app restores its own windows, it turns macOS's window restoration off for every app, the development binary and packaged apps alike: before macOS finishes launching it, the main process registers the default `ApplePersistenceIgnoreState` on, which a person's own settings don't set, so a start after a crash or a force quit never stops on macOS's alert asking to reopen the windows, which would hold the app before it is ready.
  A window closed while others stay open leaves the list, and the main process forgets its bounds and layout, after any layout write it sent, so the next start doesn't bring it back.
  The last window closed while the app keeps running, on macOS or while the tray icon shows, stays in the list, so opening the app again brings it back as it was.
  When the person opens a new window instead, one that closed without a document, as its layout was last read or written, leaves the list and is forgotten, so the next start doesn't open it beside the new one; one that closed with documents stays, and so does one whose layout the main process hasn't seen.
- A module sees which window a request comes from and keeps each window's state under the window's key, as [MODULES.md](MODULES.md#several-windows) says.
- Whatever acts on one window, such as the tray's Open and the question asked before quitting, uses the window focused last; a notification the person clicks uses the window that posted it, as [Notifications on screen](#notifications-on-screen) says.
- Launching the app again on Windows or Linux opens a new window, 32 pixels down and right of the window focused last, or at the default place while none is open.
  On macOS, launching it again, or clicking its Dock icon, brings the window focused last forward, or opens the listed windows while none is open, as before.
- The app's launcher entries offer New window too: on Windows, the taskbar's jump list has a New window task, which runs the app's program, with the switches it started with, and `--new-window`; on macOS, the Dock icon's menu has New Window; on Linux, the `.desktop` file has a New Window action, which runs the program with `--new-window`, from its install folder in the Debian package and through `AppRun` in the AppImage.
  On macOS, the Dock icon's menu also lists the entries the app's modules offer, below New Window, while the app runs, as [Tray](#tray) says of its own menu, without their images.
  On Windows, the jump list has them below New window, also while the app doesn't run, each with its icon file or the app's icon.
  Each such task runs the app's program with `--launcher-entry=` and the entry's name, never a command: the app looks the name up in the list it keeps in the device folder, `launcher-entries.json`, and runs that entry's command in the window focused last, which at a start is the one it restores last; a name it doesn't know opens the app as any launch does.
  The kept list shows at a start until every module has activated, and then the entries they have set by then.
  A launch with `--new-window` opens a new window as any later launch does, and the first start opens its listed windows; an app that keeps one window gets no New window entry.
- A path given at launch opens in a window: on Windows and Linux, the first positional argument on the command line, resolved against the folder the launch ran in, with the app's folder skipped in development; on macOS, a path macOS asks the app to open, such as a file dropped on its Dock icon, since its command line carries the system's own switches.
  A later launch's path, and a path macOS gives once the app has started, go to the new window it opens; the first start's path, and those macOS gives before the windows open, go to the window it restores last, and any further ones each to a new window.
  The window gives the path to the part that registered for it with the context's `registerPathOpener`, once its parts have activated and its layout has loaded, as [MODULES.md](MODULES.md#launch-paths) says; when none has, the window opens without the path and the main process logs it.
  The main process gives each path once, so a window whose page loads again doesn't open it a second time.
  An app that keeps one window takes no path, and macOS's paths go unheard.
- The person moves tabs between windows by dragging them, when their module [lets them go](MODULES.md#moving-a-document-to-another-window): a tab, or a whole group by its name, dropped on another window's tabs or pages lands there as a tab dragged inside that window does, and one dropped where no window of the app is opens a new window there, as large as the one it left.
  The window under the pointer shows the drop guides while the pointer is over it, and comes to the front once it took the tabs.
  Dragging out every tab the person sees of a window moves the window itself, and dropping them on another window closes the one they left.
  The tab of a module that is off stays where it is, in its group too, and keeps its window open.
  Under Wayland an app doesn't know where its windows are, so a drop outside the window always opens a new one.
- The tab menu's Move to window, `desktop.tabWindows`, has New window, off for a window's only tab, and the app's other windows by their titles; it runs `desktop.moveTabToWindow`, which has no default key.
- Before tabs move, the window asks one question that names everything each of them would lose: text typed in a page that no session keeps, a page that doesn't answer, a file on its way to a site, a device or a changed PDF in use there, or a download that ends with the window.
  One such tab is named in a sentence; several stand in a list, each with its name and its losses on a row, the names in one column, cut at two fifths of the row, and the losses whole in another.
  Cancel leaves every tab where it was.
- The main process decides once which window has the tabs, and until then they stay as they are where they were, with their pages, split, order and group.
  The other window first says whether it can take them all, and doesn't when it shows one with the same instance already.
  It then asks the main process, which copies the tabs' web view sessions and answers yes only when it is asked within 5 seconds, so a window that hung and asks later opens nothing.
  The other window works out its layout with the tabs at the place they were dropped, their group and selection included, and answers with it, and has 5 seconds for that too; it shows nothing of them yet.
  Then one write decides: the main process saves both windows' layouts together, the other one's with the tabs and the first one's without them, which the first window sends along with the move, through the runtime's `writeWindowLayouts`, in one transaction that is answered only once it is on the disk.
  Only after that write does the other window open the tabs, each once and beside what the person changed there meanwhile, so a refusal has nothing to undo: its tabs, groups, active split and maximized dock stay as they are.
  They come to the front, unless the person brought another tab, split or dock to the front meanwhile, which then stays there.
  One of them that something else opens in the other window waits for the decision, from the moment that window says it can take them, so no view there reads a copy of a session that may go again.
  When its module closes or forgets it meanwhile, it isn't opened after a refused move.
  Before that write the tabs are the first window's, and after it they are the other window's, so at every moment the saved layouts hold each tab in exactly one window, whenever the app ends.
  The first window lets go of its tabs, their pages and their sessions only after that write, and only once the copies of the sessions, each flushed to the disk where the system protects secrets, and the other window's place in `window-list.json` were saved before it.
  What each step waits for, and what happens when it fails or the app ends right after it:

  | Step | Waits for | When it fails | When the app ends right after it |
  |---|---|---|---|
  | The tabs' sessions are saved and copied to the other window | the pages' answers, every earlier session write, and the newest session of each tab on the disk, a sleeping one too | the tabs stay, and the copies are removed | the tabs open in the first window; the copies go when the other window next says which panes it has, or with its place in the list |
  | A new window opens, and `window-list.json` holds the window that takes the tabs, one opened earlier too | the list's own write, tried once more when its last one failed | the tabs stay, and the new window closes | the tabs open in the first window, and a new window opens empty |
  | Both layouts are saved together | every earlier layout write of both windows, and then one more look that the pages and web views are still the same | the tabs stay, and a new window closes | the tabs open in the other window, with their sessions; where the system protects no secrets, they open at their addresses, as every tab does there |
  | The first window's sessions of the tabs are removed | the answer that both layouts are saved | the files stay until the first window next says which panes it has | the tabs open in the other window |

  When the runtime doesn't answer whether it saved the two layouts, since it ended or is late, the main process asks for the same write again until it answers, and both windows wait meanwhile; when the answer is a refusal after such a silence, it reads both windows' layouts to learn whether the first try was saved, and only both together say yes, since one of them can be the same as before.
  Only the moving tabs take no input during that wait: both windows stay usable, and either one, and the app, closes as ever, without waiting for the decision, since the page that leaves says its layout for both ends; the next start then shows the tabs in the window whose saved layout holds them.
  A session that only the main process's memory holds, since its last save failed, is saved again before it is copied, and when that fails too, nothing moves: an older file never goes along in its place.
  Only where the system itself says that it protects no secrets, and none of the tabs has an older file, do the sessions go along in memory: no tab's session is ever saved there, so they end with the app, as they would have without the move.
  A system that is late to answer, fails to, or can't say whether a file is there or which files a folder has keeps the tabs where they are.
  Removing kept history waits too, so it never misses a copy.
  Every ordinary layout write that a window sent before the move is saved before that write, never after it: the main process writes each window's layouts one after the other, the runtime answers them in that order, and the thread that saves them keeps it.
  When the runtime isn't there before the write, or refuses it, or the time is over, the first window keeps the tabs, and the other one never opens them, also when it hung and goes on later.
  Once the write is sent, the tabs go with it whatever either window does: one that loads again or crashes finds its layout as the write left it, and one the person closes takes its own tabs along, as any window does.
  A move holds the page and the web views it started with, and the look right before the write compares them.
  When the page of either window loaded again or crashed, a web view of the tabs closed, came or changed, its page's own changes of its address and history included, or kept history was removed, nothing moves and the tabs stay where they were.
  Only when the first window closed after the copy does the move go on, since the tabs would be gone with it.
  Neither window saves its layout while its move is decided; one whose page leaves meanwhile sends its layout for both ends with the move it belongs to, and the main process keeps the one that came true for that move, whatever other tabs the window refused meanwhile, so what the person opened or closed beside the tabs stays.
  It writes that one behind the write that decides, never before it, and keeps a window's decision only until the window decides its next move.
  A window decides one move at a time: tabs that arrive meanwhile wait, and it takes none while its own leave.
  Until the main process has decided, the tabs take no input in the first window, a preview among them stays open when another one opens, and a close of one waits.
  When the tabs stay in the first window, that window then closes the ones it was asked to close; when they move, they open in the other one all the same.
  Only after that decision do they close in the first one, which closes too when no tab is left in it at that moment.
- The tabs keep their titles, pictures and group in the other window.

## Run as administrator

- On Windows, the main process reads whether its process runs elevated, from its token's `TokenElevationType` through the runtime's Windows addon, before it takes its single-instance lock; on macOS and Linux it never asks.
  Only the full token of a pair that User Account Control split counts: with User Account Control off, or as the built-in Administrator, every process gets the same token, there is no limited instance to run beside, and the app runs as the person's own instance, as on a hosted CI runner.
  A token it can't read is logged, and the process starts as the person's own instance.
- An elevated instance, one started with "Run as administrator", runs beside the person's own instance rather than handing its launch over to it.
  It keeps its own data directory, the person's with `-elevated` added, its Electron profile in that directory, or the given `--user-data-dir` with `-elevated` added, and so its own single-instance lock, since Electron keys the lock by the profile.
  Two Chromium processes can't share one profile, and files an elevated process wrote in the person's directory would belong to Administrators.
  A later elevated launch goes to the elevated instance, as a later launch goes to the person's.
- Its runtime starts with `--settings-from` and the person's data directory, so a new elevated data directory starts with the person's settings, as [RUNTIME.md](RUNTIME.md#ownership) says, and nothing else of theirs.
- In the device folder it keeps its own window list, window states, device state and kept texts, named `elevated-window-list.json`, `elevated-window-state*.json`, `elevated-device-state.json` and `elevated-kept-texts.json`, so it never rewrites the person's, such as their tray icon or update check choices; it shares the device's appearance with the person's instance, so its first paint looks like theirs.
  It leaves the taskbar's jump list to the person's instance, since Windows keeps one list for both, and neither reads nor writes its `launcher-entries.json`; the tray menu still shows its own modules' entries.
- Its windows end the window row with "Administrator", in the title bar's text at the small size and the emphasis weight, past the actions and before the system's controls, and their title starts with `Administrator: `, as Windows' own consoles do.
  A window part reads the same as its context's `isElevated`, as [MODULES.md](MODULES.md#several-windows) says.
- The elevated instance never checks for updates; it logs that updates are off, and the person's instance checks for them.
  It still shows its own tray icon.

## A start that gets no lock

- Electron refuses its single-instance lock when another instance holds the profile, and also when the lock itself can't be written, such as on a full disk; its answer is the same.
  So the main process asks whether another instance answers: on macOS and Linux it connects to the socket the profile's `SingletonSocket` links to, and on Windows it opens the profile's `lockfile`, which Chromium holds open for itself alone.
  When one does, this process quits without a word, as any second start does; that instance has the launch already, unless it runs in another Windows session of the same account, which the launch doesn't reach.
- When none answers, or it can't be told, the process shows a system message box, "<App> could not start", and quits with exit code 1 once the person closes it.
  The box says what the profile's folder refuses, found by writing 1 MiB there and removing it: a full disk with the room it needs and has, a used-up quota, a read-only drive, a missing permission, or the system's own reason, each with the folder.
  When the folder takes the write, the process tries the same in the temporary folder on macOS and Linux, where Chromium makes the lock's socket, and names that folder and its reason.
  When both take it, the box says that the system didn't let the app lock the profile, or, when the lock can't be read, that it couldn't be told whether the app is already open.
- A process without the lock never opens a window and never uses the profile: it moves to an empty profile of its own in the temporary folder before Electron is ready, and removes it at its end.
  After a box, Electron, as it exits, may still write a few small files there.
  One start moves only once Electron is ready: a packaged app started from a Windows terminal whose own new start failed, and which opens no window or session either.
  The start doesn't wait for the box, since an app that Electron starts by its path, as in development, is ready only once the main process's entry has loaded.
  Two Chromium processes on one profile can damage it, so the box takes the place of the start screen here.

## The main process

- The main process opens the windows; the runtime never does.
- The main process checks its installation's launch barrier as soon as it starts, and once the barrier passes it starts the runtime at once, without waiting for Electron to be ready, the window or its saved state.
  A dialog the barrier needs waits for Electron to be ready, and a start the barrier refuses exits without starting the runtime.
  On Windows the runtime starts through an Electron utility process, which Electron creates only once it is ready, so there the start's own work runs at once and the runtime process waits for Electron to be ready.
  Until the window is open, the main process holds the start's state and the runtime's events; the window then reads the current state as it loads, as any window does, and gets the held events in order, so it works the same whether the runtime is ready before it or after, and its saved bounds are restored once.
- A new window is 1280 by 800 pixels, at most nine tenths of the primary display's work area on each side, and centred; saved bounds keep their size where they fit, and the window is never smaller than 640 by 480 pixels.
  A window manager that sizes it smaller anyway, such as a tiling one, gets it saved at that minimum.
  Saved bounds whose top row has less than 160 pixels on any display's work area, such as above the top of the only display or all but a sliver past its side, move by the least into the work area of the display that shows most of them, so the window row stays in reach.
  Under Wayland the compositor places each window it shows, so the window opens at its saved size wherever the compositor puts it.
  There its saves keep the saved position, with the window's size and maximized state, since the window's position is the compositor's: a later X11 session still opens it where the person left it.
  So a move the person makes under Wayland isn't kept, and until the saved bounds have been read nothing is saved, so a failed read never erases the saved position.
- The window has no system title bar, and the window row stands in its place.
  On macOS the system draws its traffic lights over the row's start; on Windows it draws Minimize, Maximize and Close over the row's end, in the row's colors and height.
  The engine turns the Restore button off while it takes the computer for a tablet, which some laptops with touch look like to it, so Noldova Desktop starts it on Windows with `--top-chrome-touch-ui=disabled`, for every app and unless the person's own command line has that switch.
  In Electron 45 only this overlay reads it on Windows, so scrolling, long presses, menus and the pages stay as they are.
  A test keeps the switch on and expects the button off, so it fails when an engine update no longer reads the switch.
  While a modal dialog is open, Windows draws them in the row's colors as they show under the dialog's backdrop, so they dim with the rest of the window, and in the row's own colors again once it closes.
  Below 100 their ground is clear, so the row and the backdrop over it show through, and only their signs take a color of their own.
  They change when the overlay shows or hides the backdrop, and again when a fade of its opacity ends.
  Each color is read as the page composites it, alpha included, whatever form the theme writes it in.
  On Linux the row draws those three buttons itself, because the system's overlay loads the desktop theme's images in the main process, and a loader that runs there can crash it.
  They are as Windows draws them: the row's full height, 2.8125rem wide and 0.0625rem apart, flush with the window's edge, with 0.625rem glyphs; Maximize turns into Restore while the window is maximized, and either one asks the main process to toggle, which it decides from the window's own state, so a click is right even when the label is behind.
  They take the toolbar hover, Close the error color under the danger text, are reached with Tab and pressed with Enter or Space, show their names as tooltips, and hide in full screen.
- The window's page sends two requests with its appearance: whether the window is to be translucent, because the opacity is below 100 or a part asks for it, and whether what shows through is to be blurred, which is so unless the opacity is below 100 and Blur is off.
  For a translucent window the main process clears the window's background; for a blurred one it puts the system's material under it: acrylic on Windows 11 from build 22621, and the `hud` material on macOS.
  What the system draws can differ from the request to blur: Linux has no material, so a translucent window, which the main process opens only in a Wayland session, whose compositor always composes windows, always shows clear.
  On macOS the main process creates each window with that material and takes it away at once, but only in an app that offers Window opacity: Electron decides at creation whether a window's surface can be drawn through, and a window created without it keeps its last solid picture under the translucent one until it's resized.
  Such a window shows clear once the material is away and its background is clear, and no macOS window is created transparent, since that costs graphics work at any opacity.
  An app without that setting gets ordinary windows and passes over an opacity and a Blur the device still keeps for it, so a part that asks for a translucent window there sees that picture until the window is resized.
  On macOS a window keeps that material's active look while another window is in front, since macOS otherwise draws it as one flat color; its blur lets large shapes behind the window show, but no text, and `under-window` lets far less of them through.
  On an earlier Windows and under X11 the window keeps its opaque background whatever is asked; the page reads from the preload whether the system can draw it translucent, so `isWindowTranslucent` stays false there.
  It also stays opaque while the opacity is 100 and no part asks.
- On Windows and Linux the window's icon follows the system's theme, and changes with it: the light icon on a dark taskbar and the dark one on a light taskbar, read on Windows from the taskbar's own setting.
  An app whose icons folder has no light icon keeps the dark one; the program file's icon, which a pinned taskbar entry shows, and the macOS Dock's icon don't change.
  On Linux the engine no longer tells the desktop's look while the app shows Light or Dark of its own, so the main process then asks the desktop itself, with `gdbus` and the settings portal, and follows its changes: the window's icon and the tray's stay on the desktop's look.
  A desktop without that portal, or a device without `gdbus`, keeps the look the engine told last, until the app follows the system again or restarts.
  Under Wayland the compositor decides the window's icon: one that doesn't let an app set it, such as GNOME's, shows the icon of the app's desktop entry whatever the theme, while the tray's icon still follows it.
  On an installed Windows build the taskbar button keeps the icon of the app's Start menu shortcut, since Windows takes a button's icon from the shortcut registered for the app's ID rather than from the window.
- The window shows once its appearance is painted and its saved bounds are applied, or at once with its startup state when the runtime refuses or takes more than two seconds.
  The bounds are kept on the device too, and the ones the runtime gives are copied there when read, so after an update, or on a device whose copy is lost, only the first start waits for the runtime and may show at the default bounds before it moves; a copy that can't be written is logged and the window still takes the runtime's bounds.
  A read the runtime refuses is logged and leaves the saved bounds as they are: nothing is saved until the next time the runtime is ready reads them, unless the person moved or resized the window meanwhile, which that time saves instead: on Windows a move or resize it reports as the person's, and elsewhere bounds other than those the window showed at, so the system's placement before the window shows, or a maximize, doesn't count, and a read that ends after the window closed does nothing.
- When the window's page is first idle after it starts, it loads every font face the page declares that hasn't loaded yet, read from `document.fonts`, so the first document that uses one, such as a code block's mono face, doesn't lay its text out again when the face arrives.
  Once those loads have settled, at the page's next idle, it lays out one hidden line of emoji, Japanese, Greek and Arabic text off screen and removes it, so the system loads its fallback fonts then rather than in the first layout of a document that holds such text.
  On Windows those fonts took 28 to 47 ms of the first layout of a long document full of such text, and both steps together took that document's layouts as it opened from 82 to 113 ms down to 32 to 45 ms (#702).
  A face that fails to load is skipped; closing the window cancels whichever idle wait is pending, and a key press, pointer press or wheel turn before the line's idle wait cancels the line, since that layout would then stall the person's work.
- A style sheet, font or title-bar icon of the window's own page that wasn't served is asked for once more, in place, so the page isn't loaded again and nothing the person typed is lost, and the log says which one it was, a font by its family.
  The style sheets are checked before the app starts, a font whenever it fails, and the icon when it fails.
- A window whose page hasn't reported its first paint 10 seconds after it opened shows anyway, and the log says whether the page still loads, crashed or loaded without painting.
  When it has loaded, or once a load still going then ends, but its app never started, so its `nol-window` element is still empty, as when one of its files wasn't served, the window loads the page again, once, and the log says so; a page whose app started is left as it is, however slowly it paints.
- When the page stops unexpectedly, the main process shows the window and asks whether to reload or quit, offering the log folder instead when it stops again within ten seconds of a reload.
  When the page stops responding, it shows the window and asks whether to wait, the default, or to reload.
  While the window has unsaved text without a copy on the device, this question also says that a reload loses it.
- When the main process meets an error it doesn't catch, it logs it and asks once, with the operating system's message box, whether to restart or quit.
- A packaged app started from a terminal starts itself again apart from that terminal, so closing the terminal leaves the app running.
  On Windows the app asks for a visible window on this new start, while the runtime still starts hidden.
  The app passes the requested web page files to the new process in its arguments and leaves web links in the profile queue so each opens once.
- Each window loads its page from the main process's own scheme, `desktop-window`, at `desktop-window://app/index.html`, never from `file://`, so the page has a real, secure origin, `desktop-window://app`, that no other page shares.
  The main process registers the scheme as standard and secure, with the Fetch API and the code cache, and never as CORS-enabled or past the content security policy, and serves it only on the session the window gets; a web view's partition never has it.
  It serves only a `GET` of a path on the `app` host, with no query, whose real path is a file inside the folder that holds the window app's `index.html`: a path with an encoded separator or NUL, an empty, `.` or `..` segment, a link out of the folder or a missing file or folder gets a plain 404 and a log line that says which check failed.
  The line names a file or a folder only when it is one inside that folder, by its path there; of any other address it says only that it names none of the app's files.
  What a window logs before the log's file starts goes into it once it does.
  Each file is served with its media type by its extension, `application/octet-stream` for any other, `X-Content-Type-Options: nosniff` and `Cache-Control: no-cache`; the page's content security policy stays in its HTML.
  Electron gives the handler no `Origin`, referrer or initiator, so it can't tell which page asks, and any page in the window's session, a `data:` page or a sandboxed frame included, loads the window app's files as images, styles, scripts, fonts or frames.
  None of them can read a file with `fetch`, since the scheme isn't CORS-enabled and so refuses every cross-origin read, and those files are the app's own published bundle, which holds nothing of the person's.
- Before the preload first touches the page's `localStorage`, it names its page to the main process and waits for the answer.
  Chromium connects a page to its stored `localStorage` only once the main process has taken the page's commit, and drops an earlier request without an error: the page then reads its own writes, but nothing it stores for the rest of that run reaches the disk or another window, and a reload doesn't help.
  The answer comes only after the commit, so the storage request can't overtake it.
  The main process answers every page, also one it doesn't know or whose start fails, so the preload never waits on a refusal: the page starts, and the main process refuses what it asks for as before.
- Before 0.0.28 the page loaded from `file://`, and `localStorage` is kept per origin, so the keys the page kept there stay under `file://` in the window's session.
  Before any of the page's scripts runs, the preload asks the main process for them once, unless the page's own `localStorage` already holds `desktop.fileOriginStorageMoved`.
  The main process reads them once for the windows that ask together, from a hidden, sandboxed page in the window's session that loads its own `file-origin-storage.js` from `file://` and shows it as text, with no script of its own, then closes it; it answers only a trusted window's page.
  The preload copies each key the page's origin lacks and keeps each key it already has, then sets `desktop.fileOriginStorageMoved`, so a later start asks nothing.
  Once its page holds the marker, the preload says so, and the main process records it in the profile's folder, in `window-storage.json`.
  When a page of that profile later asks for the keys again, the main process logs, once in a run, that the page's `localStorage` didn't keep what it had stored, or couldn't be read.
  When the keys can't be read, the main process logs why; when one can't be written, the preload sends the window error; either way the marker isn't set, so the next start tries again.
- The main process serves the files runtime parts share on its own scheme, `desktop-file`, which it registers as standard and secure, with the Fetch API and CORS, which the window page's `fetch` of another origin's address needs, and never past the content security policy.
  Electron applies no CORS check to the scheme and sends the handler no `Origin`, so the main process screens each request before it is sent, in the session's `webRequest`: it cancels one that no frame of the window's page, `desktop-window://app`, sent, before the runtime is asked, and one sent by a window other than the one the share was granted to.
  This guard owns the windows' session's `webRequest.onBeforeRequest`: Electron keeps one listener for each event, whatever its filter, so a later listener there, the main process's or an app's, would silently replace it, and nothing else may attach one.
  Every answer still allows the window page's origin, and no other, in case Electron starts to check.
  What else keeps other pages from a share is the windows' session, the window page's content security policy and the main process loading no other page in that session, as [PERMISSIONS.md](PERMISSIONS.md#file-grants) says.
  It serves the scheme only on the session the window gets; a web view's partition never has it.
  For each request it asks the runtime for the share with `desktop.resolveFileShare`, checks that the share's page is still the one its window shows, opens the file without waiting and, off Windows, without following a link, compares the open file's identity with the share's, and streams the file from disk.
  It serves a PNG, JPEG, GIF or WebP image with its media type and any other file as `application/octet-stream`, never as HTML or SVG, and every answer carries `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` and a content security policy that sandboxes it.
  Anything else, a request from another origin, one that is not a `GET` of a share's exact address, a grant the runtime refuses, a page that ended, or a file it can't open or that changed, gets a plain 404 and a log line with the reason, never the path or the grant.
- The main process encrypts and decrypts the runtime's secrets with Electron's `safeStorage`, which uses the system's keyring: the Keychain on macOS, DPAPI on Windows, and the Secret Service or KWallet on Linux.
  It refuses while encryption isn't available and, on Linux, while `safeStorage` would use its own fixed key, and it answers a decrypted value only to the runtime, as [RUNTIME.md](RUNTIME.md#secrets) says.
  A window saves, removes and checks a module's secrets through the runtime, which the main process forwards, and never reads one.
- The window sends each error it doesn't handle to the main process once, which redacts it and writes at most ten a minute from each window to its log.

## The app's own microphone

An app that names a module for it takes the microphone for its own window ([MODULES.md](MODULES.md#the-apps-own-microphone)); in every other app none of this is there.

- The window's page never gets the microphone: its session refuses it, and a hidden page of the main process's own, in a session of its own, opens it.
- The microphone starts only once the person said yes, which the main process keeps in `microphone.json` in the device folder, for that module, that account and that folder alone, where Windows' security identifier tells the account, so another account of the same name doesn't count; without that file, with a copy from elsewhere, or with one it can't read, it stays off.
- It starts at a press of the left mouse button and its release, both inside the button's place, which the page told before.
  The place counts when it is at most 64 pixels wide and high, lies wholly in the window, and neither it nor the window moved, zoomed or changed its size for a second.
  A button that is hidden, mostly transparent, covered at its middle or under the pointer, or cut off by a pixel or more has no place, and once it is back it waits a whole second again.
  The page notices this from changes to the button, to what is around it and to the page's styles, from running animations, and from the engine's own report of what is in sight, which comes at most ten times a second.
  So it can miss a button that is out of sight for less than about a tenth of a second when nothing it follows changes.
  A press counts only when the microphone could start as it began, and every start and every end drops the presses under way.
  A press is dropped when the pointer leaves the place, another key or button comes between, the window leaves the front, or the page goes; a touch and what the system makes of it count for nothing.
- One window at a time has the microphone in the whole app, and the runtime part must take the start before the microphone opens.
- It ends when a window asks, when its window is hidden, minimized, closed or no longer in front, when its page reloads or crashes, when the screen locks or the computer sleeps, when the runtime part stops receiving or falls behind, when the runtime's connection ends, when it fails, and after five minutes.
  Nothing starts it again but another press.
- It is there on macOS and Windows, not on Linux, where Electron doesn't report a locked screen.

## Menus above a native view

A native view that stands over a part of the window, such as docked developer tools, lies above everything the page draws.
While one does, menus, lists, dialogs, popovers and tooltips show in a layer of their own above it, with the same look and at the same place.
A web view needs no layer: it is a part of the page.

- The main process tells the page which parts of the window such views cover, and the page opens the layer the first time one does.
  A window nothing covers has no layer.
- While any part is covered, every menu and list opens in the layer, also where nothing covers it.
  So an open menu never moves there because its submenu opens above the view, which would make it flicker.
- The layer is a transparent view with an empty page, `about:blank`, that the window's own page fills.
  The main process lets the page open only this layer, and only once; it gets no preload and no Node.js, never navigates and opens nothing.
- The page copies its style sheets, attributes and loaded fonts there, and keeps them the same as they change.
  Until the layer has them, and when it can't be opened, which is logged, a menu opens in the page as anywhere else.
- Notifications on screen move into the layer too while any part is covered, and back into the page after it.
  So do the guides and the label of a dragged tab, until it's dropped.
- Links, the app's shortcuts and the menu for selected text work in the layer as in the page.
- While something that takes the keyboard is open in it, such as a menu, the layer is as large as the window, so a menu stays still wherever its submenu opens.
  A press beside the menu only closes it, and doesn't reach what lies below.
- While only lists under a field are open, the layer is as large as they are, with room for the shadow, so the rest of the window stays usable.
  It is hidden while nothing is open.
- A press in the layer that meets nothing there, such as one on a tooltip or in a list's shadow, goes on once to what lies under it, at the same point, with the same button and held keys: the page, a web page in it or the native view.
  One for a web page reaches the window's page at the `<webview>` element, which sends it on into the web page.
  The whole press goes on, the button's going down, its moves and its coming up, so a drag and a double click that start there work too.
  The layer stays above, empty, until the button is up, even when the press closed what it showed: macOS tells a hidden view nothing of a button it still holds.
  There it also stays for the system's double-click time after the press, or until the pointer leaves it, since macOS tells the second press of a double click only to the view that got the first.
  Only a press the main process heard in the layer goes on, so nothing a page or a module makes there counts.
  For each one, the main process asks the layer's document itself, in a world of its own that no page or module reaches, whether the press met nothing and which keys were held; a press that something in the layer kept to itself counts as one that met it.
  The main process then takes what changes in the keys later from the key events it hears.
  It looks up what lies under the press as the button goes down and again as it sends the press on, and gives it the keyboard as a press there does; when another view stands there by then, when a menu took the keyboard, or when no answer came within 5 seconds, the press ends in the layer.
  So does one it can't tell from another at the same point, with the same button and click count, that has no answer yet.
  A press while a menu or a dialog has the keyboard is never sent on.
- A menu or a select's list takes the keyboard, and the page gets it back after the last one closes.
  In a window behind another, either waits until the window is used again, so a menu never brings the window forward.
  A web page's menu closes when the person leaves the window, but not when the page only loses the keyboard to the layer.
  While a list under a field is open, the person goes on typing in the page, and a press in the list gives the keyboard back as the button is let go.
  A window that isn't in front gets it back when the person returns to it, and is never brought to the front for it.
- The layer closes when the page reloads, crashes or goes, and the page opens a new one when it needs it.

## Notifications on screen

- While the window is focused and Do not disturb, the device setting `desktop.doNotDisturb`, is off, the window shows toasts for notifications from modules that the shared setting `desktop.mutedModules` doesn't list, at most one of a kind every 5 seconds.
  At most three stand at once; one that waits is left out when it was read or silenced before there is room.
  Information and success close after 8 seconds, counted again when a new notification with the same key takes the place, and not while the pointer or the keyboard is on them.
- A notification a window part shows only for the moment stands among the toasts of its own window, whether the window is focused or not, and is announced like them.
  It closes after 8 seconds whatever its severity, not while the pointer or the keyboard is on it, and one of the same kind and key takes its place and starts the time again.
  The 5 seconds between two of a kind don't hold it back, and it never waits for room: with three toasts standing it takes the place of the oldest that has neither the pointer nor the keyboard on it.
  While Do not disturb is on or its module is muted, it is dropped.
- While no window is focused, the main process asks the operating system to show each new notification instead, where the system supports it.
  It asks for none on a quiet device, of a muted module, for an update or for work in progress.
  Clicking it, or its row in the tray, brings the window that posted it forward, also from minimized, and runs the notification's command there; when that window is closed, or the runtime posted it, the window focused last does so, or a new window once its modules are ready when none is open.
  A notification names its window by its key, which a restart keeps; one posted again under the same key names the window of the later post, or none.
  Clicks here and in the tray run one at a time, as [Tray](#tray) says.
- While no window is open, the main process reads the notifications once the runtime connects, again each second while that read fails, and shows those posted after it; those it already holds only stand in the list.
  When the last window closes before it read them, those posted since the last read on that connection show; an answer that still comes for the closed window changes nothing.
- Every notification but one shown only for the moment stays in the list, which marks them read when the person opens it.
- The app never asks for permission to notify up front; a refusal leaves the notification in the list.
- While macOS blocks the app's notifications, Settings says so under Do not disturb, with a button that opens the app's page in System Settings; the main process looks when a window opens and each time one gets the focus, so the line goes once the person comes back from allowing them.
  A new app says nothing until it was allowed once or an earlier start sent a notification, as [ARCHITECTURE.md](ARCHITECTURE.md#code) says why.
  On Windows the app doesn't look yet, and Linux has no common way to find out, so Settings says nothing there.

## Tray

- The main process shows the app's icon in the Windows notification area, the macOS menu bar or the Linux tray while the device setting `desktop.trayIcon` is on: on by default on Windows and Linux, off on macOS.
  An app may give its own default for every system in its `desktop.settingDefaults`, as [BUILD.md](BUILD.md) says, such as an app that ends with its last window; a choice the person made wins over it, unless the app leaves the setting out of its `desktop.shownSettings`, as [The settings an app shows](#the-settings-an-app-shows) says.
  The device state keeps only that choice, for the next start until the runtime answers, and a reset clears it, so the start then follows the app's default, also after an update changed it.
  A value an earlier version kept doesn't say whether it was a choice, so it counts as one until the runtime answers for the first time.
  On Linux the icon shows only while a tray host is registered on the session bus.
- On Windows and Linux the icon follows the system's theme as the window's icon does, and a state without a light icon keeps its dark one.
- The icon shows whether work is running and whether notifications are unread, and its menu lists what waits for the person, how much work is running, the newest unread notifications, Stop agents, opening the app, Turn on or Turn off Do not disturb for this device, and quitting.
  An app that names no permissions module, as [PERMISSIONS.md](PERMISSIONS.md#answering) says, answers no permission request, so its menu leaves Stop agents out; an app whose modules open agent sessions names one.
  Stop agents runs `desktop.stopAgentControl`, and is disabled while the runtime is away; while agent control is stopped, Resume agents takes its place and runs `desktop.resumeAgentControl`.
  What waits for the person comes first, above every other item, the oldest first: five rows at most, then one that says how many more wait and opens the app.
  A module reports each with a title and a command through its runtime context's `reportWaiting`, and a click runs that command in the window focused last, or in a new window once its modules are ready when none is open; several clicks run one at a time, in their order, also those that come before that.
  The next click runs once the command before it ends, or once the window opens a dialog while that command runs, its own or the system's for a file or folder, since the command may then wait for the person.
  The row goes as soon as the module takes it back; a click that comes later than that runs the command all the same, so the command only shows something and answers nothing, and one that no module offers any more does nothing.
  The running work is one disabled row that counts it by kind, such as "35 commands and 2 replies running", and while none is counted the menu has no such row.
  A module names the kind when it begins the work; work without one counts as a task, and work begun with `null` isn't counted in the row, the icon or the tooltip, while the question asked before quitting still lists it.
  A module offers entries of its own, such as a new terminal with one of the shells the computer has, through its runtime context's `setLauncherEntries`, each with a title, a command and, if it has one, an image; [RUNTIME.md](RUNTIME.md#work-and-quitting) says what a list may hold.
  They stand below the notifications, and a click runs the entry's command the way a click on what waits does.
  A click on an unread notification opens it the same way, in a new window when none is open.
  The window comes to the front with the keyboard focus, whether it was behind another app's, hidden or minimized.
  A Wayland desktop lets an app bring its own window forward only with an activation token, which the tray's click doesn't carry, so there the main process hides the window and shows it again unless it's focused: it keeps its size, or stays maximized or in full screen.
  Wayland lets no app choose its place or workspace, so the compositor places the window as it does a new one: on GNOME in the middle of the screen, on the workspace the person is on, even when it was on another.
  The question asked before quitting and another start of the app bring the window forward the same way, while a click on a system notification carries the token, so there the window isn't shown again.
  The menu has no check or radio items, so Windows leaves no empty column for a check mark.
- An app lists the menu's items in its build's `desktop.product.tray`, as [BUILD.md](BUILD.md) says, and without a list its menu is the one above.
  A built-in item keeps its behaviour, and its `text` replaces the label of Open, New window and Quit, and the work item's `text` is the row shown while none is counted, which the menu otherwise leaves out.
  `newWindow`, New window, opens another window, as [Several windows](#several-windows) says, and only an app whose `manyWindows` is `true` may list it.
  `entries`, the modules' own entries, shows a row for each, and a list without it shows none of them.
  `agents`, Stop agents, is an item only of an app that names a permissions module.
  Stop agents and Do not disturb take `text` for the label of their usual state, Stop agents and Turn on Do not disturb, and `toggledText` for the label once switched, Resume agents and Turn off Do not disturb; each replaces only its own label, and a refused stop key's hint still follows the label.
  The notifications' and the entries' rows keep their own titles.
  A command item runs its module's command through the runtime, as the command palette does, and a list item the window doesn't know, such as a command that isn't a module's qualified name, is left out.
  An item's `icon` shows beside its label, and on Windows and Linux its `iconDark` while the app's theme is dark; on macOS a template image follows the menu's colours.
  An entry with an image of its own shows that instead of the item's `icon`.
  A separator at either end of the menu or next to another one is left out, so an item that shows no row, such as the notifications while none is unread, leaves no doubled line.
  The main process takes the stop key system-wide only when the list holds `agents`; the key works inside the app either way.
- While a downloaded update is ready, the menu starts with Restart to update, naming the version, which restarts through the same path and checks as the status bar's `desktop.restartToUpdate`, and the tooltip says that an update is ready; the item goes when no update is ready.
  The icon shows one state, in this order: running work, then a ready update, then unread notifications, then idle; so a ready update takes the icon over unread notifications, which the tooltip and the menu still list.
  The tray says so only through its icon and menu, never a system notification.
- While the icon shows on Windows or Linux, closing the last window leaves the app running behind it, and the first time on a device a notification says so.
- On macOS, the device setting `desktop.hideDockWithoutWindows`, Hide from the Dock while no window is open, is off by default, and Settings offers it only while `desktop.trayIcon` is on.
  While both are on, closing the last window takes the app out of the Dock and the app switcher, and opening a window, from the menu bar icon, Finder or a notification, brings it back.
  When the menu bar icon or the setting turns off while the app is out of the Dock, the Dock icon returns, and with the menu bar icon gone the main process opens a window too.
- When the app quits, it takes back that notification and the refused stop key's, so neither stays on screen or in the system's notification list once the app is gone, including one the system already moved from the screen into the list.
  Windows shutdown, restart and sign-out end the app without a quit event, and Electron tells only an open window of them, so these notifications can stay in the notification list then.
  When the icon goes away while no window is open, the main process opens one, so the app never runs without a way back to it.

## Closing and quitting

- Closing the last window quits the app, except on macOS and while the tray icon shows, where the window closes once it has saved.
- Closing a window, and quitting, first ask each open document whose window part registered a close check, as [MODULES.md](MODULES.md#closing-a-document) says, one at a time in tab order: the first that answers `false`, or throws, keeps the window open, or the app running, and nothing saves.
  Quitting asks the windows one at a time and stops at the first that keeps a document open, before any window saves; it asks each document once per quit, even when it saves again after the question about work in progress.
  A quit a document keeps from happening answers the command line `Cancelled`, saying a document was kept open, not that a save failed.
  A document already asking for a tab close isn't asked again: the window close waits for that answer, and two close requests at once share one round of questions.
  While a document is asking, the window tells the main process so, and the main process waits for its answer however long the person takes, until the page answers, goes away or reloads.
  A check that hasn't answered after 10 seconds, counted only while no dialog of the window is open, so never over the question the check itself shows, brings a notice naming the document: Keep open, the default, and Escape count as `false`, and Close anyway as `true`.
- Closing a window, and quitting, then wait for each window to save: the window runs the save steps its parts register with its own layout save.
  A part whose save fails keeps the window open, or the app running, until the person decides: a dialog names the module and the reason, with "Quit now", or "Close now" for a window, to go on without what couldn't be saved.
  Cancel is its default, unless everything unsaved is kept on the device.
  It isn't posted as a notification, since the runtime that would show it may be what failed.
  A part whose save hasn't settled after 4 seconds doesn't block closing and is reported as `desktop.saveUnfinished`.
  Changes of one setting made in quick succession go to the runtime in turn, each after the one before is saved.
  Each setting shows the latest change while earlier saves finish, so the next change builds on it.
  If the last save fails and the field has no draft, the setting shows the value the runtime has again.
  Unless a part's save failed, the window sends each setting's last change at once and answers that it may close without waiting for the saves.
  When the last change edits a list or checkbox selection, it sends the preceding changes in order too, since each edit starts from the previous value.
  The main process waits at most 5 seconds for each window's answer, unless a document is asking.
  It asks nothing of a window that hasn't been shown yet and whose page has neither painted nor reported unsaved text: the person has had nothing to change there, so a quit right after the start doesn't wait for a page that is still loading.
  A window part calls `registerUnsavedText()` for each draft and calls the returned function when it saves or discards that draft.
  Calling it again does nothing, and deactivating a part releases its remaining registrations.
  While nothing waits, only the presence of unsaved text goes to the main process.
  If the page misses the deadline with any registration outstanding whose text isn't kept, a native dialog warns that closing now may lose unsaved text.
  Keep open is the default, and Escape or a failed dialog keeps the window open too.
  Only Close anyway permits closing on that timeout.
  Overlapping requests and the save phases of one quit share the choice until the page registers another draft, clears its report or goes away; a draft registered after Close anyway is asked about again.
  A page that recovers and clears its last registration while the question is open takes the question away, and the close or quit goes on.
  After Keep open, a page that still doesn't respond brings the Wait and Reload question back.
  Keep open during a quit answers the command line `Cancelled`, saying a window that hadn't finished saving was kept open.
  A close of another window made while the quit was asking goes on once the quit has stopped; only a window whose own answer stopped the quit stays open.
  With no registration, a timeout still permits closing.
- A window part can keep the text of a draft on the device for the time its module can't save it, by passing `registerUnsavedText()` a function that reads the draft as a `KeptText`: a key of the module's own, the name the person knows it by, the text, and whether it has files, which aren't kept.
  The window first reads it when the window closes, the app quits or an update saves before it restarts: once a second while the save runs, and once more when the save ends with the text still unsaved.
  From then on it goes on once a second for as long as a text is left, also after the person cancelled and for a text begun later.
  Once nothing else is left before the app ends, also by "Quit now", every window is asked one last question: its page takes no more keys or pointer, writes every unsaved text again and answers whether none would be lost.
  Only that answer counts, so the order of what the page reported or kept before doesn't matter; a text that couldn't be written or was edited after its copy, or no answer within 5 seconds, or 3 after "Quit now", from a page that reported unsaved text and didn't take it back, means that the text would be lost.
  A page that reported none and doesn't answer doesn't hold the quit; keys pressed into a page that was already blocked can't be known.
  A page that reports something after its answer is asked again, and while text would be lost, a dialog asks whether to quit the app without it and names the window when several are open, with Cancel as the default and "Quit anyway".
  Cancel gives each window its input and its focus back and ends the attempt: no window is asked again for it, a late answer is dropped, and a later close or quit starts from nothing.
  The text goes to a plain file, so a part never passes the function for a field that takes a token, key or password.
  The main process writes the texts to `kept-texts.json` in the device folder, which only the person's account can read, and has them on the disk before it says that they are kept.
  A read of a file in the device folder that fails is tried again twice, 50 ms apart; only a missing file counts as empty, and kept texts that still can't be read are never written over.
  It keeps at most 100 texts of up to a million characters each; one more, one that can't be read or written any more, or a second one under the same key in one window, isn't kept and counts as lost.
  It keeps the texts of two windows under the same key apart: a window reads its own and those of windows that aren't open any more, and forgets another window's text only once that window is closed and it has read the text itself.
  A part reads its module's kept texts with `readKeptTextsAsync()`, for example when it activates, and calls `forgetKeptTextAsync()` with the key once its module saved the text; a registration released as saved forgets its text by itself.
  A registration released while its part is deactivated, also by a view that is destroyed, leaves the text on the device; a part that saves in its `deactivateAsync()` forgets it by key.
  A module reads and forgets only its own texts, through its own context.
- A failed save of the layout is logged and closing goes on.
- Once the documents allowed it, a quit or a close that isn't done after 2 seconds tells the person why, in a dialog of the window: the app is very busy and hasn't saved everything, and they can wait, end it now or cancel.
  The dialog goes away by itself when the quit or the close goes on, which it does only while nothing would be lost.
  While it says that unsaved text is lost, the quit or the close waits for the person's answer, also once the runtime answers or is gone, and goes on by itself once the page reports its text saved or cleared; the words and the default button change with that report.
  Each question holds exactly the texts that would be lost, each by its registration and the number of its edits; a text registered without a function that reads it has no edits that the window can see.
  A change of these, also in another window of the quit, makes a new question with a number of its own, in a new dialog with the focus on Cancel, so a press or a key that began on the old one can't answer it; an older "Quit now" is refused while something would be lost.
  "Quit now" agrees to these texts only: when the last question's answers, or for "Close now" the window's last copy, leave any other text lost, the person is asked again.
  Text that the person already agreed to lose with "Close anyway" brings no warning again while the app still waits; the busy notice then speaks only of the wait.
  "Quit now" waits for nothing except the windows' last texts and then the end of the runtime and of the processes it started, 3 seconds at most, and then exits; "Close now" closes the window without what isn't saved.
  Cancel, Escape and closing the window that shows it end the quit and leave everything running; for a window's close they keep the window open.
  When that window is the last one, and the app doesn't stay without windows, its close only cancels the quit, and the window stays open.
  The request to stop stays on its way while the dialog is open, so a runtime that answers late still lets the quit go on by itself.
  Cancel takes that request back, and the runtime doesn't act on a request taken back before it stops.
  The quit also takes it back once the dialog says that unsaved text is lost, and asks again once nothing would be lost any more.
  When the runtime had already begun to stop, Cancel lets it end and starts it again, and the window says that it connects again.
  "Quit now" is the default, unless the page reported unsaved text that isn't kept on the device, which the dialog then says is lost: Cancel is the default there.
  A text that is kept is named instead, as "Your unsent message in “Release notes” is kept for next time.", with a word on its files when it has some; after five it counts the others.
  A second quit while it is open joins the first and shows nothing more.
  A window whose own close comes to its save during a quit leaves its save to the quit, and stays open when the quit ends there.
  When macOS shuts down, restarts or logs out, the dialog chooses "Quit now" by itself after 5 seconds, unless something would be lost by then, so the app doesn't hold the system up; when it says that something is lost, it waits for the person, and macOS stops the shutdown at its own limit.
  Windows ends the app without a quit event, and Linux ends its processes, so neither waits for the dialog.
  When the window's page hasn't shown it within another second, or no window can, the main process shows the same in the operating system's message box.
  It keeps quiet while a document or the question about unsaved text or about work in progress asks the person, and the question about unsaved text stays away while it is open.
- Quitting asks the runtime to stop as [RUNTIME.md](RUNTIME.md#work-and-quitting) says, and asks the person first when work is in progress; closing the window that asks answers Cancel, so the app stays open.
  When the window hasn't shown that question within 5 seconds, such as when its document never leaves a page's full screen, the main process asks it in the operating system's message box, with the same choices.
  The box goes away without an answer once the window shows the question or no work is left.
  When the window's page stops or loads again while it shows the question, the new page doesn't have it, so the box asks it 5 seconds later.
  The question asked before an update stops the work does the same.
- On Linux and macOS the main process quits this way on SIGTERM and SIGHUP.
- On Linux a logout, a shutdown or a signal to the app's process group ends all of its processes at once, so its pages can't save or ask any more and Chromium can't start its GPU process again, for which it would crash the app after a few tries.
  When that process fails to start three times within a second, the main process logs it, asks an idle runtime to stop, waits up to 1 second for its answer and exits with 0; a runtime with work in progress goes on.
  It lifts Chromium's limit on GPU crashes, `disable-gpu-process-crash-limit`, from the first of those failures, and puts it back after a second when the process starts again.
  The GPU process stays a process of its own, in its sandbox.
- An update never outweighs an unsaved change: a save that fails or doesn't settle stops the update, as [BUILD.md](BUILD.md#stopping-for-an-update) says.
  The same holds for each window's layout: once the windows have saved, the main process writes the newest layout of each once more, through `writeWindowLayouts`, which answers only once it is on the disk, and tries a second time when that fails; a layout that comes meanwhile, of any window, is confirmed the same way before the update goes on.
  A window whose tabs are moving to another one answers once the move is decided.
  A window that wrote no layout since the last one known to be on the disk, or whose device has no identity and so never keeps one, has nothing to save.
  A plain quit asks for none of this: it closes also when the layout couldn't be saved, and logs why.
