# Web views

**Scope:** The embedded web view: how a module shows web content in a pane, the window bridge its window part places and drives the view with, the controls and the relay its runtime part uses on its own views, their limits, and what fails closed.
The window's own boundary is in [WINDOW.md](WINDOW.md#the-boundary); a module's declaration is in [MODULES.md](MODULES.md#declaration).

## Roles

- A **web view** shows web content inside one of a module's views or documents, its **pane**, in a page of its own, apart from the window's page.
- The main process creates, holds and ends every web view; a module never holds one, and its content never reaches the preload bridge, the runtime or another view.
- The module's window part opens a view for a pane and mounts it in its own element; its runtime part navigates it, reads its events and sends it the debugging calls the module declares.
- A **profile** holds a view's cookies, storage and cache, and outlives the view and the runtime; the module names it by an opaque key, and the host keeps each module's profiles apart from every other module's and from the window's.

## The window bridge

The window part reaches its views through `context.webViews`.

| Call | Does |
|---|---|
| `openAsync(pane, profileKey, { name, downloads, downloadsWait, downloadsNeedPermit, sessionKey, startsFresh, keepsFormText, historyOf, keepsClosedHistory, startAddress, startsMuted, developerTools })` | Opens a view for the pane on the module's profile with that key, and returns its handle; a pane holds up to 32 views, such as a browser's tabs. `name`, optional, is what the view's [refused pages](#a-frames-refused-navigation) call it, and `downloads`, optional, what the host does with the files its page [downloads](#downloads), with `downloadsWait` and `downloadsNeedPermit` for [who else decides](#who-decides-on-a-download). `sessionKey`, optional too, keeps the view's [session](#a-kept-session) for the next start, and `startsFresh`, `false` when left out, drops the one kept before. `historyOf`, optional, opens the view with [a copy of another view's history](#a-copy-of-another-views-history), and `keepsFormText`, optional, lets such a copy of this view have its form text. `keepsClosedHistory`, `false` when left out, keeps the view's [history once it closed](#a-closed-views-history), for a later view. `startAddress`, optional, is the address the module loads in the view first, which decides whether its site may [start its sound by itself](#sound-that-starts-by-itself); it loads nothing. `startsMuted`, `false` when left out, opens the view [muted](#the-persons-mute). `developerTools`, `false` when left out, lets the person open [developer tools](#developer-tools) on the view's page. |
| `onDownload(listener)` | Reports each change of a [download](#downloads) the module's views in this window started, also once its view closed, and returns a release. |
| `downloadsAsync()` | Lists those downloads, the ended ones too, in the order they started. |
| `allowDownloadAsync(id)`, `pauseDownloadAsync(id)`, `resumeDownloadAsync(id)`, `cancelDownloadAsync(id)`, `openDownloadAsync(id)`, `showDownloadAsync(id)`, `removeDownloadAsync(id)` | Let one that waits start, pause, resume, cancel, open or show one in its folder, or take an ended one out of the list; return whether the host did it. |
| `handle.mount(host)` | Puts the view in the part's element, which it fills, so that element is positioned, such as with `position: relative`; views mounted in one element lie over each other, and mounting a view in another element moves it there. |
| `handle.show()`, `handle.hide()` | Shows or hides the view, at once; showing it hides the pane's other views, and the host also hides it while its pane is hidden, with its tab, in the frame that draws the tab chosen next ([WINDOW.md](WINDOW.md#workspace)). |
| `handle.anchorName` | The CSS anchor name of the view's own box, for `position-anchor`: it places the part's own element, such as a popover, at the page's edge, below a line Desktop shows above the page. |
| `handle.openLayerAsync(load)` | Shows the part's component over the live view, in the view's [layer](#layers-over-a-view); returns `{ componentRef, closed, close() }`. |
| `handle.navigateAsync(url, { isOpening, countsAsPress, keepsAsking, opensLocal, pageOrigin, form, isTyped, linkPress })` | Loads an address, after the origin check; returns `Started` or `Refused` with the origin and, by the rule under [A refused page navigation](#a-refused-page-navigation), `isUnreachable`, `isOnNetwork`, `isProxied` and `isAppPort`. An address overtaken by a later one that has loaded loads nothing and returns `Started`. `isOpening`, optional, marks the navigation that fills a view the module just opened, which restores its [kept session](#a-kept-session) instead. `countsAsPress`, optional too, says that the person asked for the address, for a [file](#who-decides-on-a-download) it leads to and for [what the person allowed](#asking-the-person-for-a-page). `keepsAsking`, optional as well, says that what the person allowed [doesn't count yet](#asking-the-person-for-a-page). `opensLocal`, also optional, says that the person or another program opened this very address, which lets a [file handed to the browser](#saved-web-pages) open. `pageOrigin` and `form`, optional too, say that [a page chose it](#a-local-address-a-page-leads-to). A `Started` answer names [the load it started](#which-load-a-page-belongs-to). |
| `handle.goBackAsync()`, `handle.goForwardAsync()`, `handle.reloadAsync()`, `handle.stopAsync()` | Move through the view's history, reload or stop it; returns `Started`, `Refused` with the origin, or `NoHistory`. Once the view's page is bound, a stop also ends an address, a move and a reload whose name is still looked up or that wait for a page that takes the view over, but not the [kept session](#a-kept-session) a view gets back; a newer address that loads, or a link the person pressed, ends a move and a reload too. Each of them then loads nothing, reports no refusal and returns `Started`. A reload of [a page that came from a form](#reloading-the-page-of-a-sent-form) asks the person first. A `Started` answer names [the load it started](#which-load-a-page-belongs-to). |
| `handle.isFullScreen`, `handle.leaveFullScreenAsync()` | Tells whether the view's page is in [full screen](#full-screen), and ends it; does nothing when it isn't. |
| `handle.setDownloadsAsync(choice)` | Changes what the host does with the files the view's page [downloads](#downloads). |
| `handle.getZoomAsync()`, `handle.setZoomAsync(factor)` | Read or set the view's zoom as a factor, 1 for 100%, held between 0.25 and 5; returns the zoom the view took. Setting it to 1 or the usual zoom also ends [magnifying](#two-fingers-that-magnify-the-page). |
| `handle.setZoomsAsync(zooms)` | Gives the view the zoom its pages open at and that of each host that has its own, a [`WebViewZooms`](#zoom-and-find); the page it shows keeps its zoom. |
| `handle.zoomInAsync()`, `handle.zoomOutAsync()` | Step the zoom to the next or previous of 25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400 and 500%; returns the zoom. |
| `handle.findAsync(text, { matchCase })` | Searches the page for the text, ending any running search, and marks the first match; returns `{ matches, active, isTimedOut, isEnded }`, `active` 1-based and 0 when nothing matches. |
| `handle.findNextAsync()`, `handle.findPreviousAsync()` | Move the running search to its next or previous match, wrapping at the ends; without one they return `{ matches: 0, active: 0, isTimedOut: false, isEnded: false }`. |
| `handle.endFind()` | Ends the running search and clears its highlights. |
| `handle.openDeveloperToolsAsync(dock)`, `handle.closeDeveloperToolsAsync()`, `handle.hasDeveloperTools`, `handle.developerToolsDock` | Open and close the view's [developer tools](#developer-tools), and tell whether they are open and where; `dock` moves them to `Bottom`, `Left`, `Right` or `Window`, and without it they open where the person had them last; opening returns whether they show. |
| `handle.subscribe(listener)` | Reports the view's events, below, and returns a release. |
| `handle.watchDismissal(listener)` | Waits for the person's next [click or Escape in the page](#closing-something-open-over-a-page), once, and returns a release. |
| `handle.watchLink(listener)` | Tells [the link the person points at](#the-link-the-person-points-at), and `null` once there is none, and returns a release. |
| `handle.sleepAsync()` | Ends the page of a view that isn't in use and [keeps its session](#a-sleeping-view), or tells why the view stays awake. |
| `handle.findAwakeReasonAsync()` | Tells what speaks against [sleep](#a-sleeping-view), or `null`, and changes nothing. |
| `handle.close()` | Ends the view and its pending calls. |

- Closing the pane, or deactivating the window part, closes its views.
- A pane is `{ name, instance }`: the name of one of the module's own views or documents, `<id>.<name>`, and the document's instance when it has one, as the window part's context names them; the host refuses a pane the module doesn't own or that isn't open.
- The window draws each view in a `<webview>` element of its own page, in the view's profile, which the window part mounts in its pane's element; the element fills that element and follows its size, as the page lays it out.
  The page loads once the element is first mounted: the window then asks the main process to bind the element's page to the view, and the main process loads the address the module last asked for.
  Until then, `navigateAsync` waits for the page, a zoom is kept and applied to it, and `actAsync` and finding do nothing; a view never mounted stays open until it is closed.
  A view whose new page loses its renderer or fails its first load before it binds, while its element stays in the window, is closed, so a waiting `navigateAsync` ends as the view closes, and the main process's log names the view and its module.
  A page that ends because its element left the window, in a move or as the window closes, isn't counted as lost: a moved view binds its next page, and a closing window ends its views as before, with no such line.
  A `<webview>` whose page never starts gives no event, so the window asks the main process about it, a second after its last answer: a view whose element has been in the window for 15 such answers in a row, and still has no page, is closed the same way, and the main process's log names the view and its module.
  Time in which the main process or the window stands still, the computer sleeps or the element is out of the window doesn't count.
  A page that is ready at two of these checks in a row, while the window still hasn't asked to bind it, is bound by the main process itself, whose log names the view and its module, so the address that waits loads.
  The answer to a check names the page the main process has bound, and the window asks no more about that `<webview>` once it is the page it holds; a view mounted anew is asked about anew.
  A page that has started but isn't ready yet is never closed for the time it takes: only its own failure, as above, ends it.
  The runtime's `sendAsync` also waits, for the page to bind and its debugger to attach, as when a page is destroyed and the view waits for the next one: within the call's own timeout, after which it fails as `TimedOut`, or as `ViewClosed`, `Crashed` or `ProfileCleared` when the view closes, its page crashes or its profile is cleared first.
  Calls that waited go out in the order they came, once the attach has finished, and a call that comes while any still wait goes out after them.
  A navigation that reaches the page while it binds, counted from the moment it starts checking its address, which for a host name includes the name's lookup, is the one the page loads: the main process then goes to neither an address that waited from before nor the one it last loaded, so an earlier address never loads over a newer one, and a page never loads twice.
  A back, forward or reload whose page changes while it checks its address, which for a host name includes the name's lookup, acts on the new page instead, with that page's history, and does nothing, as without a page, when the view has none or has closed.
  A switch to another tab of the view's group leaves the element in the page, so its page stays; a move to another group or a dock moves the element in place, so the page goes on running there too, with its script, its sound and what was typed, and the site gets no request.
  Electron's `<webview>` ends its page whenever its element leaves the document, which is how it takes a move too, unless its class has a `connectedMoveCallback`; Electron gives it none, so the window's preload script adds one that does nothing as Electron defines the element.
  Only `moveBefore()` calls it, and only between two places in the document, so while the window draws its groups anew, the tab's content waits in a place of its own, as large as its slot.
  Where the engine has no `moveBefore()`, or the element didn't get the callback, the tab moves as it does into a dialog.
  A move into a dialog or out of it, or a dock that collapses, mounts the element again, and when it gets a new page, that page is bound to the same view.
  Before a tab moves into a dialog or out of it, or its page can't move in place, the window asks the main process, in one call, to keep its views' history, and just before the tab's content enters its new place, to expect those views; each `<webview>` names its view in its `webpreferences` attribute, which Electron leaves as it is while its `src` follows the page, and the `<webview>` that names an expected view in that window and profile is that view's new page, which restores the history instead of loading its address: the page loads again at the same entry, with its back and forward entries, the values of its form fields and its scroll position.
  The keep answers for every view it names: a view whose history the main process cannot read is answered as not kept, its failure goes to the log, and it is not expected, so its new page loads its address.
  A `<webview>` of another view of the same profile is never taken for an expected view, so a view that opens while an expectation is still there, such as one the window set and never entered, gets its own page; a view's expectation ends once it attaches a page the usual way, so none is left over.
  The old page's end can reach the main process after the new `<webview>` asks to attach, since Electron ends it as the element leaves the page and apart from that request, so an expected view takes its new page even while the main process still holds the old one, and lets the old one go.
  Chromium may lay the restored page out before the `<webview>` has passed it its size, and then puts it back at the top, and a page that set `history.scrollRestoration` to `"manual"` always comes back there; so the main process also reads the page's scroll through its debugger when it keeps the history, and once the restored page has loaded, if it shows the top, scrolls it back there once, by a script in a world of its own.
  The keep's read waits at most 500 ms, since the window waits for that call, while the restored page's read waits as long as the page takes to answer; a keep whose read gives no position writes a line to the main process log naming the view, and so does a scroll-back that gives up, with why: its page was replaced or closed, the restored page gave no position or already showed another, a navigation or an input came, it went to another address, or the script failed, with its error; a restored page that already shows the kept position is left as it is, with no line; so a scroll that wasn't kept or put back says which.
A restored page is scrolled back even when the engine reports its restore as failed, as long as the page shows the kept address, since a stop or a navigation event during the restore can end the engine's wait while the page still loads, and that writes a line too; such a page is scrolled back once it stops loading, so the scroll lands on the whole page.
A restored page can also finish loading before its `<webview>` has a size, while it has no height to scroll in, so the scroll-back first waits in the page for the event that gives it one, however long that takes, and then reads the page's scroll again.
  That wait also ends, with a line, when the page is replaced, closed or crashes, or when it goes to another document, a reload included.
A keep that comes while a restored page still waits for its scroll-back keeps the position it was to be scrolled back to, not the top it shows, with a line, unless the person used the page, the module navigated it or the page left the kept address since the restore, when the keep reads where the page is.
  It doesn't when the person's input other than a pointer move, or the module's navigation or history action, came since the restore began, or when the page then shows another address than the one it kept, as after a redirect or the page's own navigation.
  Both calls wait for the main process's answer: taking the content out of the window ends the `<webview>`'s page at once, so its history and scroll are read before, the scrolls of all the moving views together for at most half a second from a page that doesn't answer, and the new `<webview>` asks to attach as soon as the content enters, so the expectation has to be there first.
  It loses everything else, such as its script's state, its selection and focus, and what the page changed without a form field; and the history holds what the page last committed, which a page sends about a second after a change, five while hidden, so text typed just before a move may be lost.
  The debugger domains the module turned on come back: the host sends each new page, before any call that waited, every `<Domain>.enable` the module sent with its parameters and didn't follow with `<Domain>.disable` or see fail, in the order last sent, and a page that refuses one closes the view, as a page whose debugger can't attach does.
  The engine also detaches the debugger from a page it is destroying, before it tells the host that the page ends, and a call on that page can crash the app.
  So the host goes on after a command that fails this way, and answers a view's detach it didn't ask for, one turn of the event loop later, when it knows whether the page is gone.
  A call that comes in that turn waits for the next attach, as above.
  A dock that collapses keeps nothing, and the view loads the address it last showed; so does a view whose page navigated after the history was kept, whose page showed another address than it committed, or whose kept address it may no longer show, and a view whose restore fails before its page committed anything; a view the module navigated, or moved in its history, after it was claimed keeps that navigation, and neither restores nor loads its address.
  The main process refuses any `<webview>` whose profile isn't one of the views it opened for that window, and starts every other one at `about:blank`, or with no page when it restores a kept view, whatever address the element carries, such as its page's own once it moves; it removes any preload and the element's own Blink and experimental feature settings, so a view keeps the window's, turns Node off, sandboxes the page, keeps the same-origin policy on and blocks insecure content on a secure page, and a page can't open a `<webview>` of its own.
  The element allows its page's new windows, so each request reaches the host, which [judges it](#new-windows) and opens none itself.
- Since the view is an element of the window's page, the module's own menus, and Noldova Desktop's own menus, dialogs, cards and notifications, lie over it like over any other element, and the page under them stays live.
- A view behind another tab of its group keeps its place, its page and its size, takes no clicks or focus, and still takes `navigateAsync`, `actAsync` and finding; it is hidden by `visibility` and `opacity`, never removed, so a tab switch shows the next view with no blank frame, and its page keeps running.
  The window takes its focus off a view's element before the view hides, and before another view's element takes the focus, so the next view's page gets the keys at once; while nothing else takes the focus, the window itself has it.
  A document opened behind another has no view before its tab shows, unless the part asks for its page with `prepareDocument`; its view is then such a view from the start and loads its page there.
  A view is opaque, so a page that sets no background stands on the engine's white, and one that asks for a dark color scheme, with `color-scheme`, on the engine's dark color, as in a web browser; the module's own color never shows through a page.
  The element stays unseen, by `opacity`, until its first page commits, and again after a move in the window until its page is back, so the module's own color shows meanwhile and the empty start never flashes white.
  A stated limit: a page that paints no content, such as an empty body, takes no click for up to half a second after its new document starts, as in a web browser on the same engine, since the engine holds a new page's input until its first contentful paint, or for 500 ms when none comes.
  The hold counts from the start of the page's new document, not from its tab showing, so a view whose page loaded behind another tab takes the first click once that time has passed, and a page that paints content takes clicks once it paints.
- While the person drags a tab or a toolbar item, the views take no pointer, so the drag passes over them.
  So it is from the press on an edge that resizes a part of the window, such as a dock's, until that drag ends.
- A press the moment a view shows can come before the engine routes the pointer to the view's page, and the window then gets it on the view's element; the window sends that press on, its button going down and its button coming up, each once, at the same point of the page, straight to that view's page, or to the frame at that point, also one of another site, so the press isn't lost.
  A button coming up is sent on only when the window sent that button's going down to the same view and the button comes up over the view's element, so a press that starts on the window or ends outside the view never gives a page a lone release, which a browser never sends.
  A press that came through the window's [layer](WINDOW.md#menus-above-a-native-view) sends its moves too, and its button coming up wherever that is, since the engine gives the page none of it.
  The main process sends each of those moves on only once, and only when it sent the window that very move of a press this view got.
  A module's window code is trusted with the web pages of its own window; web pages and agents are not.
  Only the person's own press, which the engine marks as trusted, on the view's element itself is sent on, never a synthetic event or a press on what the element holds, and the main process takes it only from the window that holds the view, for that view's page alone, with a known button, a point not left of or above the page, held keys it knows and a press count of at least 1.
  The page takes it as the person's press, so it counts once for `fromPress`, `fromLink` and `hadRecentInput`, like any press of theirs; a press the engine gives the page itself never reaches the window, so no press is sent twice.
  The engine can give the window only the button's going down, right after the view moved, and the page itself what follows, which would then reach the page before the press the window still has to send on, and a page makes no click, no double click and no selection of that.
  So the main process keeps the order: it hears each button going down or coming up on the window before the window does, asks the window once whether it has handled that, and until the answer or the press the window sends on, it holds back what the person's button does on the window's views, its going down, coming up and moving while down.
  Then the page gets it in the order it was made, at the same point of the page, also in a frame of another site, and with the keys that were down as the person made it.
  What the window heard may have been for the window itself, or the window may be busy, hidden or gone, so held input goes on alone with the window's answer, which says where each view is.
  After 5 seconds without an answer nothing says at which point of the page held input belongs, unless the window had sent the press before it on, so it's dropped rather than sent to a wrong point; a closed view's is dropped too.
  Held input reaches the page exactly as the person made it or not at all: as it comes to the page, the main process compares its point with the one the person's button had there, and drops it when the view moved in between, and so it does once the page or one of its frames shows another document or the page scrolls.
  What the person's button does on a view next waits until what was sent there has gone in, for 5 seconds at most, so a click never overtakes the one before it, but not until the page has answered it, so the rest of a drag goes straight to the page that got its press, while the window's other views take the person's input at once.
  [How the main process tells mouse events apart](#mouse-events-told-apart) says which event it takes for which.
  A press and its release share one fate: a press the window sends on is dropped too once its release was, also after those 5 seconds, or when its release shows that the view moved in between, and the page always gets the release of a press it already has.
  An agent's mouse input waits its turn in the same way, behind what waits for that view, and a press is refused as `Unavailable` when the view's page or one of its frames shows another document or the page scrolls meanwhile, so its sender learns that it didn't go in.
  An agent's keys and text don't wait behind its own mouse input, so a module that sends both waits for the answer of the first before it sends the second.
  An agent's other input isn't held, nor is a button other than the left, middle and right one, which couldn't be sent on, nor the pointer moving without a button, unless input before it is held; the wheel is never held, since the window sends none on.
  The engine can leave the keyboard's focus on the window's own page after such a press, and now and then after a press it routed to the page itself, most often on macOS, though the view's element and the page's field have focus, so the person's keys would reach neither; focusing the view's contents from the main process, before the press or after its release, doesn't move it.
  So once the view's renderer has taken the person's release of a press, whether forwarded or routed, but not the release of an agent's click, the main process reads the window's focused frame, and only while it is still the window's own page does it ask the window to take the focus off the view's element and give it back, while the element still has the window's focus, which moves the keyboard's focus into the view's page.
  That is the one case where the person's own press gives the page a `blur` and a `focus`, on its window and its focused field, right after the click; wherever the engine moved the keyboard's focus itself, as for nearly every press on Linux and Windows, the page gets no `blur`.

### Mouse events told apart

The engine reports every mouse event that comes to a view's page, also the ones the main process sent itself, and doesn't say who sent it.
`WebViewMouseReports` alone decides which is which, for a button going down, a button coming up and the pointer moving, and asks in this order:

| Event | How it is told | What happens |
| --- | --- | --- |
| Input of the person that was held, or a press the window sent on | The same type and button, at the same place on the screen as the person made it, or else at the point of the page or frame it was made at or sent to, within a pixel | It reaches the page, or is dropped when the view moved, scrolled or shows another document since |
| An agent's | The same type and button as an agent's command that hasn't ended | It reaches the page |
| The person's own | Neither of these | It reaches the page at once, or is held while something before it waits for that view |

- The place on the screen is what a held event keeps when its view moves, so it tells the event though its point in the page has changed.
  The engine works that place out itself for what the main process sends, from where it thinks the page or frame starts, so it can be another one in a scaled frame of another site or right after the view moved; then the point tells the event.
- What waits for a view goes there one by one, each once the engine has reported the one before it or has ended it, so a report has no two events sent at once to choose from.
  Once nothing sent there is left without a report, the person's input reaches the page at once again.
- When neither fits, the report counts as the person's next event and is held, as everything is while something sent is on its way there.
  Once what was sent has ended without a report, the first such event of its type and button was its report, so it's taken away, and what was sent goes in once more, told by its type and button alone, or is dropped when the point shows that the view moved.
  So nothing the main process sent is ever taken for the person's and sent on again.
  An event of the person at the same place, of the same type and with the same button is the same event to the page, so either may be taken for the other.
- A report also ends the wait for whatever was sent before it, since the engine then won't report that any more, except for an agent's command and for what has the same type and button.
- An agent's command names a point in the page, and the engine reports a point in the frame that takes it, so its place can't tell it from the person's.
  So the main process sends an agent's mouse command only while nothing waits for that view, and takes every event of its type and button for the agent's until the command ends.
  One of the person's that comes in that time reaches the page at once, at its own point, though not behind a press that the window got only after the command was sent.
- During another `Input` call that can press, such as `Input.synthesizeTapGesture`, nothing is held, since such a call names no event to expect.

### A controlled view keeps painting

The web engine paints no hidden page, and a document a hidden page loads, by a navigation or a form's post, starts hidden and never reaches its first paint, so the engine drops every click and key but a mouse move.
An agent drives views the person doesn't look at, so while a view is marked controlled, the host keeps it painted when it is hidden:
- It stays visible, at full opacity, in its place and at its size, behind the shown content, and takes no pointer.
  A view behind another tab of its group keeps its tab's content painted too, since a child can't undo its parent's `opacity`; the tab's content lies under the shown tab, which then paints its card's own background, so nothing of the hidden page shows through.
  A view behind another view of its pane lies under that view.
  A controlled view its pane doesn't show never gets the keyboard when the tab comes back, also when the person was in it last.
- The runtime part marks the whole span with `setControlledAsync`, from the agent's first call or its opening the view until it closes the view, the person takes over or stops it, or the session ends.
  The main process keeps the mark for the view, through a move of its tab and a restart of the runtime, and tells only the window, by a `Controlled` event; closing the view ends it.
  A reload of the window closes its views, and the mark with them.
  When the span ends, a hidden view hides again as it did before.
- Only the views an agent controls pay for painting; a hidden view nobody controls stays hidden.
- A page an agent has loads from the site, and so do its frames and its own workers, never from a service worker.
  The module's calls can't change that, and a view whose engine refuses it isn't given to the agent.

### A kept session

A view opened with a `sessionKey` comes back after a restart as a browser's tab does: with its Back and Forward entries, its scroll position, at [the same text](#the-same-text-at-the-top), and, where the page allows it, the text of its form fields.

- The key is 1 to 64 letters, digits, hyphens and underscores, and names one view among its pane's open ones, such as a browser tab's id; a second view under a key that is open in the pane doesn't open.
- When a session is kept under the key, the opening navigation, `handle.navigateAsync(url, { isOpening: true })`, restores it and answers `Started`; the URL it names doesn't load.
  So the window part calls it once for each view it opens, with the address it wants when there is nothing to restore, such as a browser tab's saved one.
  A call of the relay's `sendAsync` before that also restores it.
- A view opened with `startsFresh` too drops what is kept under the key, also where the secret storage doesn't answer: its opening navigation loads its URL, the old session never comes back, and what the view shows from then on is kept, except in a [temporary session](#sign-ins-the-system-protects), which drops the old one too and keeps nothing new.
  That is for a tab that must come back with its address alone; without the key instead, the old session would stay and come back at a later start, when the tab has long moved on.
- An opening navigation never takes the place of another: once the view restored its session or started any navigation, it changes nothing and answers `Started`, however late it comes.
  Every other `navigateAsync`, from either part, loads its address unless one asked for after it has loaded first, as when the later one's host name is looked up faster; the earlier one then loads nothing and answers `Started`, so the view ends on the address asked for last.
  The engine can drop that newest load, without a word, when it shows an older page just then, most often in a view's first load; the view then stops the older page's load, loads the address once more, once only, and writes a line to the main process's log.
  It doesn't when the load was answered, failed or was stopped, or when a newer choice came after it: another address, Stop, back, forward or reload, a load to another document that starts in the older page after a click or key there, such as from a link, a form or a script, or a change that no longer allows the address.
  A click or key in the older page alone, the person's or the relay's, is no such choice, nor is a move within that page, such as to one of its fragments or by `history.pushState`, nor a load the page starts by itself, as a page that forwards does: the address asked for last still opens.
  When a page is already on show as the host loads the address, the engine lets a load that page starts by itself in the next seconds take the address's place, since Electron's `loadURL` counts as a click in the page on show; that goes for the older page and the second load too.
  When the app's own `IWebViewSession` tells no `isBlocked`, the third value of `onRequestEnded`'s listener after the view's id, the view learns of the drop only once the older page has stopped loading.
  An address a person types or an agent asks for after the restore loads on top of the restored entries.
  One that comes before it loads on top of the kept entries too when it [counts as a press](#who-decides-on-a-download) and the window part has made the opening navigation; Back then leads to the kept page, judged as any other navigation, and the entries after that page go, as with any new address.
  Any other address that comes before it loads instead of the session, which then isn't restored.
  An address the origin check refuses is answered `Refused` by itself: it takes the place of neither the session nor a waiting opening navigation.
- A page that stopped responding, such as one in a script that never ends, doesn't hold back what the person asks for: an address that [counts as a press](#who-decides-on-a-download), and a reload, back or forward from the window part.
  While such a load is under way, the host asks the page every half second whether it still answers.
  When the page hasn't answered for 2 seconds and has held the load for another half second, the host ends the page's process and starts the load again, once, with the view's history kept and no `Crashed` event.
  A load that sends a form isn't started again, since the form would be sent twice; the view raises `Crashed` instead.
  A page that answers is never touched, and neither is one whose next page's server hasn't answered yet, or whose load turns into a download.
  A page also stays when the load doesn't replace it, as for a move within the page or a page that refuses to be left; when such a page has stopped responding, a move within it waits, while a reload still helps.
  A page that shares its process with another page of the app, such as its pop-up or a frame of its site in another view, keeps its process, so nothing typed there is lost.
  The host then asks it before the load, for up to 2 seconds, and only ends the script that runs in that process, which can also be the other page's; when a script of that page never ends again right after, the page stays as it is.
  It also stays as it is when the other page came to share its process only while the load was under way.
  A load the runtime part asks for, or the page itself, never ends anything, and without a load nothing is asked or ended.
  A newer load, a stop, closing the view and the runtime part [taking control](#a-controlled-view-keeps-painting) of it end the asking too.
- The origin check judges the kept page first, so the runtime part sets the view's allowed origins before either call.
  When the page may not open any more, the asked URL loads instead, and the session is used up; when the opening navigation counts as a press, the URL loads on top of the kept entries, as above.
  When the asked URL may not open either, the call is answered `Refused`, nothing loads and the session stays with the view: the next opening navigation, or a call of the relay's `sendAsync`, is judged anew, so a module that asks the person first gets the page back with its Back and Forward entries once it has allowed it.
  An address asked for meanwhile that may open loads as one that comes before the restore, as above.
  When the engine can't restore the entries, the kept page's address loads without them.
  The main log says which.
  Back and Forward to a restored entry are judged as any other navigation.
- The main process saves the session two seconds after the page commits a navigation or a person's input, and when the window closes or the app quits.
  When more comes before that save, it saves once more two seconds later, since the engine gives what a person typed up to a second after the last key.
  It keeps the 50 entries around the current one; a session over 1 MiB keeps only its current page's address, title and scroll position.
  The session of a view whose tab is open stays, however many tabs there are and however long ago it was saved; of those that belong to no open tab, a module keeps the last 200.
  A pane counts as one tab here: while it is open, it keeps every session saved under its keys, also one whose view was never opened again, since the host can't tell whether the module still needs it.
- **Passwords and cards are never written.**
  The text of a page's form fields is kept only while Noldova Desktop knows that no document of that page, its frames included, held a secret; otherwise the entry keeps its address, title and scroll position alone.
  - A secret is a field with text in it that is or was a password field, says in its `autocomplete` that it takes a password, a one-time code or a card's details, says in its name, id, label or placeholder that it takes a card number or a security code, masks its text, or holds 13 to 19 digits that pass a card number's check, also over several fields in a row; boxes for one character each count as a code.
    The words for a card number and a security code are known in eleven languages.
  - A script in a world of its own watches each frame from its start, looks into open shadow roots, and tells the main process only "secret" or "clean", never a text.
    Before each save the main process asks every frame, so text that a page's script filled in counts too.
  - A page or frame that a form's POST loaded counts as a secret, since its state holds what was sent.
    A page that a server sends the form on to with status 303 is loaded by a GET, so it doesn't count.
  - Where it can't tell, no new text is kept: a frame that doesn't answer within a second, a page that was there before the script, a request it didn't see, such as one a service worker answered, a custom form element whose shadow root is closed, shows no field or button, or holds an editable area, a frame whose window a script used before the frame had loaded, or a frame of the page's own markup that was removed before it answered.
    Frames that a page's script adds and removes change nothing.
  - An entry gets its state only from a save made while it was the one on show; once the page is left, only what was judged then is written again.
    So the last seconds of typing before a page is left, a window closes or the app quits can be missing after a restart.
  - A page that held a secret once loses the text of all its entries, and what was typed there stays unkept for the view's life.
    What was kept of it before goes with the next save, which Noldova Desktop makes within seconds of the secret.
  - A file carries the version of this rule, and the states in a file of an older version are dropped when it is read.
  - What this can't see: text in any other field can be kept, also when it's a password, or a card number the check doesn't show.
    A one-time code in one plain field that doesn't say so isn't recognized, nor is a secret that a page's script fills in and takes out again between two saves.
    What a page itself puts into its address or its `history.state` is kept, as in any browser.
- A session lives in its profile's folder, encrypted with the system's secret storage, since a page's state can hold what a person typed.
  Where the system protects no secrets, as on a Linux desktop without a keyring, nothing is kept, and the main log says so once; what an earlier start kept stays for a start whose keyring answers.
  A keyring that hasn't answered within 5 seconds counts as none until it answers, so no view and no quit waits longer for it.
  A view that opened without its kept session for that reason, or since the system couldn't open the file, saves nothing over it, so the next start still finds it.
  On macOS, the app's process still ends only once the person has answered the Keychain's question, since Electron waits for that answer.
  No window, module or page can read one.
- A module can also [take single pages out](#taking-pages-out-of-kept-sessions) of the sessions.
- The session is dropped when the module closes the view with `close()`, when its pane closes, when its window closes while others stay open, and when the module clears the profile; after a clear, the entries from before it are never saved again, whatever page the view showed then, and the state of a later page that names one of them isn't either.
  A page from before the clear that the view navigates to again is saved from then on, with its address and title and without its page state, which can't be told from the old one.
  When the sessions can't be removed, the clear fails as `Unavailable`, and the main log says why.
  It stays when the window reloads, when the app quits and when the module's window part ends.
  On start, the window names its open panes once its layout is read, and the sessions of any other pane are dropped.
  A window that found no layout it can read names them once it has saved one of its own.

### A sleeping view

`handle.sleepAsync()` ends the page of a view that nobody uses, to give back its memory, and keeps its session.
Which views sleep, and when, is the module's decision; the main process decides whether the page may end.

- The answer `Asleep` means the page is gone and the view is closed: the module gets its `Closed` event first.
  To wake it, the module opens a view with the same `sessionKey` and calls the opening navigation, as after a restart; the page loads again, with its Back and Forward entries and its scroll position.
  What only the page's scripts held is lost, and so is the text of a page that held [a password or a card](#a-kept-session).
- Any other answer says why the view stays awake, the first reason found:

| Answer | The view stays awake because |
|---|---|
| `Shown` | It shows in a window. |
| `NoSession` | It was opened without a `sessionKey`, or its profile or window can't keep a session. |
| `NoPage` | It has no page yet, or the page or a frame of it still loads; [a PDF that waits to be shown](#pdf-files) doesn't count. |
| `Sound` | The page plays sound. |
| `PictureInPicture` | A video of the page or of one of its frames is in the [small window](#picture-in-picture), also a silent or a paused one. |
| `DevicesInUse` | The page was allowed to use the camera or the microphone. |
| `Sending` | A request that sends something, such as an upload, has no answer yet. |
| `PopUp` | A pop-up of the page is open. |
| `Question` | A box, a permission question, or a download's question where to save it waits for the person. |
| `DeveloperTools` | The page's developer tools are open. |
| `UnsavedPdf` | The person changed a PDF and hasn't saved it, or the PDF didn't answer within 2 seconds. |
| `TypedText` | A field or an editable area holds typed text, or a file field a chosen file. |
| `RefusesToClose` | The person has used the page, and it asks before it closes, with `beforeunload`. The person sees no question. The engine hears no refusal from a page whose `sandbox` rule allows no dialogs, so such a page falls asleep. |
| `Unclear` | A frame didn't answer within a second, or the page was used or changed while it was checked. |

- `handle.findAwakeReasonAsync()` finds the same reasons without ending anything, such as to show a menu row as unavailable.
  It can't ask the page with `beforeunload`, which the page would notice, so `sleepAsync()` may still answer `RefusesToClose`.
- The page is asked with `beforeunload` last, once nothing else speaks against it, so a page that refuses has run that handler and is otherwise untouched.
- Whether the view shows, and whether a download asks where to save it, is looked at again right before the page is asked.
- When the page starts to load another address before it has left, the view stays awake, with the answer `RefusesToClose`.
- Typed text counts until its field is empty, has its first value again or is out of the page, since the host can't tell whether a page's script has sent it.
  Text typed in a closed shadow root can't be read, so any input there counts for as long as the element that holds the root is in the page.
  The page's own script world tells the main process only whether there is such text, never the text.
  What a page draws itself without a field or an editable area, such as on a canvas, isn't seen.
  For a PDF, only a change to the document counts, not what is typed in the viewer's own fields, such as the page number.
- The session of a sleeping view is a kept one: taking pages out, clearing the profile, and closing the pane or its window reach it as any other.
- Where the system protects no secrets, or a file can't be written, the session stays in memory instead, for one opening, and ends with the app.
  Nothing is then written, and taking pages out reaches the memory even when the call fails for the files.

### Moving a view to another window

- A view whose tab moves to another window, as [WINDOW.md](WINDOW.md#several-windows) says, opens there with a copy of its session, which its opening navigation restores, and closes in the first window only once the other one has the tab.
  The page loads again, so what only its scripts held is gone, as after a restart.
- Before it copies, the main process reads each page's history, text and scroll once more, so what the person typed since the last save comes along; from the question until then, the views of the tabs take no input.
  The engine notes what a person types up to a second later, or five in a hidden page, and so it does with text it restores as a page loads.
  So the main process first waits until that time has passed since the page loaded and since the last change to a field; after that, it waits for nothing.
  When it can't read a page's history in 3 tries, or the move would now lose something the person wasn't asked about, no tab moves and the main process logs it.
- Once the sessions are copied, the main process reads each copy that has to hold its page's text, and when one doesn't, since a later save or a removal took it out, no tab moves.
- No tab moves either when `clearProfileAsync` or `removeKeptEntriesAsync` ran at any time between the start of the move and its decision, for whatever profile, since it may have taken out of the copies what a page's check still counted on.
  One that comes while the main process writes the other window's layout waits for that write; after it, it reaches the moved tabs' sessions as any others.
- The copy never replaces a session the other window has, and it stays while the other window hasn't told that it shows the pane, whatever other panes it tells.
  When the tabs don't move, the main process removes the copies the other window hasn't told of, so a session that window made itself for the same pane meanwhile stays, and the first window's sessions were never touched.
  A session of either window that a move could not remove isn't read again while the app runs: the main process tries once more when a view asks for it or the tabs move again, and spares what a view saved in its place.
  Once the other window has the tabs, the main process drops the first window's sessions of them, and the web views the move started with save none again, so the tabs can come back.
  A web view that opened for the same pane since then isn't one of them, and keeps saving.
- Where the system protects no secrets, the copy stays in memory, so it is there for this move and not after a restart.
- `findMoveLossesAsync` of the host answers everything the move would lose, with the reasons of [a sleeping view](#a-sleeping-view): `DevicesInUse`, `Sending`, `UnsavedPdf`, and `TypedText` or `Unclear`, and with `SavedPage`, which only a move has.
  The host waits and reads the page for that answer as it does before it copies, so it judges the session the move would take along.
  Text that session holds isn't lost, so it gives no reason; a password, a field the page forbids to keep and text in an editor of the page's own do.
  A page whose form state the session doesn't hold, such as one with a password in another frame, one whose history was removed while it was open, or one too large to keep, and a view without a session lose any typed text, and a page with a frame that doesn't answer is unclear.
  A view that shows a file of the computer gives `SavedPage`: the right to open the file stays with the first window, so the person chooses it again in the other one.

### The same text at the top

A page that is kept for a move, put to sleep, copied or saved for the next start comes back with the text at the top that stood there, also when it adds something above that text while it loads.

- The scroll alone is a number, which then stands for another text.
  After a reload the engine finds the text again, but it notes what it needs for that only as a page unloads, and these pages are read while they are open.
- So the main process keeps with the scroll which element with text stood first in the view: its tag, a check number of the first 500 characters of its text, and its distance from the top.
  It never keeps the text.
- Only a text that is the page's only one of its kind can be that element, so a "Reply" that stands in each row isn't.
  Digits don't count in the comparison, since "4 hours ago" can read "5 hours ago" at the next load, or stand in another row then.
- Passed over are editable areas, what stays in place while the page scrolls, and what lies in a box with a scroll of its own, which starts at its top again.
- Once the restored page has loaded, that element goes back to its distance from the top, whatever scroll the page shows, unless an input or a navigation came meanwhile, and the engine then holds it there when something is added above it later.
- The number alone counts, as before, when the view had no such element, when the page doesn't have it any more, has it twice or doesn't draw it, when the page still loaded as it was read, or when it set `history.scrollRestoration` to `"manual"` and stands elsewhere than at the top.

### A copy of another view's history

A view can open with the history of another open view, as a browser duplicates a tab: with its Back and Forward entries, its place among them, its scroll position and the text of its form fields.

- The window part names the other view with `historyOf`, the `id` of its handle.
  It has to be a view of the same module, profile and window; any other name copies nothing.
- The opening navigation, `handle.navigateAsync(url, { isOpening: true })`, then loads the copied page and answers `Started`, as it restores [a kept session](#a-kept-session).
  The new view loads the page itself, and the other view stays as it is: its page isn't loaded again, and what plays there goes on.
  The URL loads instead when there is nothing to copy, such as before the other view's first page, or when the copied page may not open.
- When an agent has controlled the other view, the opening navigation says `keepsAsking` too, since the copy doesn't know it; [Asking the person for a page](#asking-the-person-for-a-page) says what that does.
- Form text is copied only from a view that opened with `keepsFormText` or a `sessionKey`, and only as far as a kept session would keep it, so a password, a one-time code or a card's details never are.
  A page that a form's POST loaded is copied with its address alone, so its form isn't sent again.
- The engine notes what a person types about a second later, so text typed right before the copy can be missing in it.
- The copy holds what a kept session holds: the 50 entries around the current one, and only the current one's address, title and scroll position when they are over 1 MiB.
  An entry from before the profile was cleared isn't copied, nor is one taken out of the kept sessions, or the state of another entry that names it.
- The copy goes from view to view in the main process's memory.
  Nothing of it is written, and no window, module or page can read it.

### A closed view's history

A view opened with `keepsClosedHistory` leaves its history behind when it closes, so a later view can bring its page back, as a browser opens a closed tab again.

- The later view names the closed one with `historyOf`, the `id` its handle had, as for [a copy](#a-copy-of-another-views-history), and gets the same: the Back and Forward entries, the place among them, the scroll position and, where the closed view kept it, the form text.
  It has to be a view of the same module and profile, and can stand in another pane or window.
- The history is given once.
  A second view that names the same `id` gets nothing and loads its URL.
- It is kept when the module closes the view with `close()` and when its pane closes, also when the page is gone by then; the last one read counts then.
  A view that falls asleep, closes with its window or ends with the module's window part leaves none.
  The scroll position and the form text are as the main process read them last, within the last 2 seconds or so before the close, so a change right before it may be missing.
- The main process holds it in memory and never writes it, so it works where the system protects no secrets, and nothing is left after a restart.
  No window, module or page can read it.
- It holds each module's last 25 closed views and at most 8 MiB of them; the oldest go first.
- [Taking pages out](#taking-pages-out-of-kept-sessions) and [clearing the profile's site data](#clearing-a-profile) reach it as they reach a kept session, and all of it goes when the runtime stops.

### Layers over a view

A **layer** draws the part's component over the live page: an element of the window's page laid over the page.

- The component is the part's own window markup: it is created with the part's `WindowPartTokens`, in the window's own JavaScript, so it takes the window's style sheets, theme, mode and forced colours.
  Nothing goes into the page, and the page can't read, style or reach the layer, which is outside it.
- The layer takes no pointer, so the page under it keeps every click, key and scroll; the component's own elements may take it back.
- The component's host lies exactly over the page, below a line Desktop shows above it, and its coordinates are CSS pixels from the page's top-left corner; a box read from the page through the relay is multiplied by the view's zoom.
  The layer clips at the page's edges, and shows and hides with the view.
- A view has one layer at a time: opening another closes the first.
  The layer closes with `close()`, the view, its pane, the part's deactivation and a reload of the window, and `closed` resolves then.
- `openLayerAsync` rejects with what `load` rejects with, with what the component throws as it is created, or with the closed error when the view closes while the component loads, and leaves no layer open.

### Full screen

A page that asks for full screen, such as from a video's button, fills the display, as in a browser.

- The host checks for the person's own press in the view before it lets the page in, by the one activation [New windows](#new-windows) describes: a press within the last 5 seconds that no new window or navigation used first.
  A page that asks without one, from a script or on a press the runtime part relayed, such as an agent's click, is refused, as [What the person is told](#what-the-person-is-told-of-a-refusal) says: the host ends its full screen as it starts, without the page's help.
  It does so once the page has entered, or after one second when the page doesn't answer, as a page that hangs: the engine tells a page nothing of a full screen that ended before the page entered, and the page would wait for it without end and never enter full screen again.
  A frame that asks, also one of another site in a process of its own, counts as the page here: the host waits for that frame alone, by the address the engine names in the request.
  The host waits the whole second when it can't tell which frame asked, as when two frames have that address or two ask at once.
  One limit remains: a page or frame whose own script runs for longer than that second right after it asks can still be left waiting.
  The window also keeps a page in full screen unseen, with the view's own place empty, until the host says it let the page in, so a refused page never covers the window, not even for a frame.
  When the host ends its grant, the window immediately hides a page that is still in full screen, even if the document reports no change between two entries.
  The view shows again when the document leaves full screen or the host grants a new entry.
  The page then sees itself enter and leave, and can ask again on the person's next press.
- The page covers the whole window, the top row, the tabs, the docks and any open dialog or layer included, and the window fills its display.
  On macOS too this is the system's own full screen, in a space of its own on the window's display, so every other display keeps its menu bar and its Dock.
  The system shows the change by fading a picture of the window before it into one after it, so a plain dark cover lies over the whole window before the change starts, entering and leaving, until the window and the page have painted at their new size: nobody sees the page at its old size, or what is behind a window that isn't solid.
  Whether a change is covered is settled once, before the system hears of it: a cover that isn't loaded yet, fails, or hasn't painted within half a second stays away for that whole change, also when the page turns it round, so none ever shows halfway.
  Such a change looks as the system alone makes it; it is rare, since the window loads its cover when its first web view comes.
  As the page leaves, the page itself is dark for its first 300 milliseconds out of full screen, since it takes its old size a moment before the cover can be over it; the dark part takes no presses.
  A page that leaves again before macOS was told of its change moves no window.
  The cover goes after 2 seconds at the latest, as when the page hangs, and at once when the system refuses the change; when the person leaves with the system's own button, the system has started before Desktop hears of it, and nothing covers that.
  A window already in full screen stays as it is.
- When another view's page is let in meanwhile, it takes the window over from the first view's, whose place in the window is empty until the full screen ends; once either page leaves, the engine ends the other's too, and both views are back in their places.
- As the page enters, Desktop shows a notice over it with the site's name, such as "example.com", and "Press Esc to exit full screen"; a page without an origin is called "This page".
  It goes after 5 seconds and shows again when the pointer reaches the top 4 pixels of the window, which the host sees even while the page hangs, so a page that draws itself as the desktop still can't hide whose it is.
- The view raises a `FullScreen` event with `isFullScreen` and the page's `origin` as the page enters and leaves, to the window part and the runtime part, so a module can hide and show its own controls.
- The page leaves on Escape, in the page, where the engine takes it before the page or a declared key, or in Desktop's own content, when it navigates, when its view hides, closes, crashes or moves, when a part calls `leaveFullScreenAsync`, when the window leaves full screen or is asked to close, when the app asks before it quits, and on a press of one of the app's shortcuts, so that what the command opens isn't behind the page.
  If the window is visible and its document is still in full screen, the window asks the document to leave.
  It runs the shortcut, handles the close request, or shows the quit question or a failed update once the document reports that it has left, and each in the order it came.
  Until then the engine ignores a request to focus a control outside the page, so a command that ran earlier could lose the focus it moves.
  No clock decides it, and a page that hangs doesn't hold it up, since the window's document leaves without the page's answer.
  A page that has gone meanwhile counts as left, and so does a window that is hidden, whose document reports no change until it shows again.
  In a hidden window the shortcut runs at once, and the document stays in full screen.
  A quit that has already begun and only saves the window isn't held.
- Leaving never waits for the page: the host puts the window back at once, also when the page hangs.
  Only the page's own end waits as for a refused page, when the host ends a full screen the page hasn't entered yet.
  On macOS the window goes in and back with the system's animation, about half a second each way.
  What a page asks for meanwhile follows once that has ended, in the order it came, so the window ends as the last page left it; a close or a quit waits for the animation too.
  Another view's page that asks meanwhile isn't let in: the engine shows its document full screen inside its own view, and takes it out again once the window is still.
  The window's document can take that page as its full-screen element meanwhile, so the window lays the first page over everything; the engine then keeps the mouse from the first page until the full screen ends.
- While macOS moves a window into or out of full screen of its own, the engine goes on telling the pages that they are in full screen, so a page that leaves then would stay over the window; once the move ends, in either direction, the host has the engine send the state again, with a change of the window's zoom that it undoes at once.
- The window then goes back as it was, with its size, its place and whether it was maximized; a window that was in full screen before stays there.
  Meanwhile the app saves the window's earlier size and place, so an app that ends during it opens as it was.
  On macOS the system puts the window back itself, on the same display and in the same space, and the app does so until the system reports that it has.
  The system can leave it where it was created, or push one that hangs over the display's edge wholly onto it; the app then moves it to its earlier size and place, unless no display shows that place any more; a place whose window row is out of reach, as after a display was disconnected, moves into the display that shows most of it.
  If macOS refuses the full screen, it reports nothing, so the app takes an entry for refused that has no answer after 3 seconds while the window isn't full screen, and saves the window's own size and place again then, or sooner once the person resizes, moves or maximizes it; the system raises the same event for a resize itself as it leaves full screen, which it does only after it has reported the entry, so that one doesn't count.

### Zoom and find

- Each view keeps its own zoom: it holds across the view's navigations, to another site or after a crash too, since the view puts it back whenever a new page comes without it; two views of the same site keep theirs apart, every view starts at 1, and nothing of it is kept once the view closes.
- A module that remembers the zoom of each site gives the view a `WebViewZooms` with `setZoomsAsync`: `usual`, the zoom of a page whose host has none of its own, and `hosts`, the zoom of each host that has one, by its exact name.
  When a page of another host than the last one's comes, the host gives the view that page's zoom as the page starts, before its first frame; a page of the same host keeps the view's zoom.
  Without `hosts`, the view keeps one zoom across its navigations, as above.
  New zooms change no page that is already shown, so a module that wants one to follow calls `setZoomAsync` for it.
- The person zooms a focused view as in a browser: Ctrl, or Cmd on macOS, with `=`, `+` or the numpad's plus steps in, with `-` or the numpad's minus steps out, and with `0` or the numpad's 0 resets, to the `usual` zoom of the view's `WebViewZooms` or else to 100%.
  These keys are judged after the keys the module declares and the app's shortcuts, below, so a person's binding or a module's own key wins, and a held key keeps zooming.
- The person also zooms the page under the mouse with the wheel: on Windows and Linux with Ctrl, as the engine reports it, and on macOS with Cmd, by the same steps and within the same limits as the keys.
  The engine reports only the person's wheel this way: an agent's reaches the page with its Ctrl and zooms nothing.
  Up steps in and down steps out.
- On macOS, Cmd works with a mouse wheel and with two fingers on a trackpad:
  - The page, or the frame under the mouse, doesn't scroll meanwhile.
    A scroll that began with Cmd leaves the page where it is until it ends, even if Cmd goes up before.
  - Each notch of a mouse wheel steps once, at once.
    A wheel that turns smoothly tells no notches, only a distance in many small turns: a turn after more than 55 ms of quiet is a new notch, and so is a clear rise after the turns had grown smaller, however short its way.
    Turns that come while the page is busy, or draws slowly, wait and are heard joined.
    A turn that waited follows no quiet, and rises only when it went faster than the turn before, not merely further, so a heavy page zooms no further than a light one.
    Notches that follow each other so fast that the page hears two of them in one turn, such as eight a second on a page that draws 14 times a second, can step fewer times there.
    Past a notch's step, each further 100 pixels step once more, so a hard turn, a wheel that spins freely and two fingers on a trackpad go on zooming by their distance.
    The other way steps at once too; only a turn of less than 3 pixels waits for the next one, since a wheel can move back a little just before a push.
  - One turn that the page hears steps once at most, however far it goes, as with Ctrl on Windows and Linux.
    A page that is busy after a step gets the turns that came meanwhile as one, so several notches can then step once.
  - The engine doesn't tell when the fingers lift, so a scroll that goes on by itself for a while zooms on too, up to the limit after a fast flick.
  - A scroll that began without Cmd: with a mouse, pressing Cmd starts a new scroll, which zooms from there, also while the wheel spins on by itself.
    With a trackpad it stays a scroll until it ends, so pressing Cmd while the page still scrolls zooms nothing.
  - Cmd counts once it is pressed with the app in front; with Cmd held down since another app was in front, the page scrolls.
    A page that is busy as Cmd goes down can scroll too, since it learns of Cmd only afterwards.
  - A page that handles the wheel itself, as a map does, comes first: with `preventDefault` in its `wheel` event it keeps the turn, and the view doesn't zoom.
  - Without Cmd, a scroll waits for nothing: the host listens to the wheel in the page only while Cmd is down.
  - An agent's input never zooms this way, and for two seconds after an agent's input to the view the wheel doesn't zoom it.
- Every change of zoom, by a call, a key or the wheel, raises a `Zoom` event with the `factor`, and with `bySite` when the zoom came with a page of another host, and every finished search a `Found` event with `matches` and `active`; both reach the window part alone, through `handle.subscribe`.
  One more step by the person's key or wheel at 25% or 500% raises `Zoom` again with the same `factor`, so a module that shows the zoom can show that the end is reached; a call that changes nothing raises none, nor does an agent's input.
- `findAsync("")` ends the running search and returns `{ matches: 0, active: 0, isTimedOut: false, isEnded: false }`, since the engine searches no empty text; a navigation of the page, a crash or a newer search ends the search too, and a search ended before the engine finished it returns `{ matches: 0, active: 0, isTimedOut: false, isEnded: true }` and raises no `Found` event, so the module tells the person the search stopped rather than that nothing matched.
  A search the engine hasn't finished within 10 seconds returns `{ matches: 0, active: 0, isTimedOut: true, isEnded: false }` and raises no `Found` event, so the module tells the person the search timed out rather than that nothing matched.
- A crashed view keeps its zoom and doesn't change it, and its searches, `findAsync("")` too, return `{ matches: 0, active: 0, isTimedOut: false, isEnded: true }`, since its page can't be searched, until it is navigated again.
- The calls fail as `navigateAsync` does: they reject with the closed error once the view is closed, and a search still pending when it closes rejects so; a crashed view and a cleared profile don't fail them, as they fail neither `navigateAsync` nor the handle's other calls.
  The handle keeps the view through both, and a navigation brings a crashed page back, so the window part learns of them from the `Crashed` and `ProfileCleared` events rather than from a rejected call; only the runtime's `sendAsync`, which talks to the page itself, fails on them.

### Two fingers that magnify the page

On macOS, two fingers that move apart on the trackpad magnify the page in a view, as in a browser, and two that move together bring it back.
Where the fingers are, the page stays in its place.

- It magnifies up to 4 times and never goes below the page's normal size.
  The page keeps its layout: it isn't told a new size, and its own scripts see it only in `visualViewport`.
- It has nothing to do with the view's zoom: it raises no `Zoom` event, no module is told of it, and it isn't kept for the site.
  Both work at once, and the key that resets the zoom, Cmd with 0, also takes the page back to its normal size.
  So does a module that sets the zoom to 1, or to the `usual` zoom it gave the view, with `setZoomAsync`: a module that takes Cmd with 0 as a key of its own, or has a menu row for it, calls that also when the zoom is already there.
  A new page starts at its normal size.
  A page that is loaded again keeps the size it had, and going back or forward within a site brings back the size the page had, as the engine does it.
- The size is always the page's own: the engine changes it by itself too, such as for a page's full screen, so the page's top frame tells the host each time, and the fingers and Cmd with 0 go on from there.
- Two fingers that scroll move around in the magnified page, and then the page itself.
  A swipe [back or forward](#back-and-forward-in-a-pane) counts only once the magnified page is at its edge as the swipe begins; one that brings it there ends there.
- A page that handles the gesture itself, as a map does, comes first: it hears the fingers as `wheel` events with `ctrlKey`, and with `preventDefault` it keeps them.
  Over a frame, of the same site or another, the engine tells the frame alone, so the frame comes first there; the whole page is magnified, and the place under the fingers is found through the frames around it.
  A frame turned or skewed by CSS magnifies around a place near the fingers.
- An agent's input never magnifies, and for two seconds after an agent's input to the view the fingers don't either.
  While the page is magnified, an agent's picture shows what the view shows.
  `DOM.getContentQuads` gives places that `Input.dispatchMouseEvent` hits; an element's `getBoundingClientRect` doesn't, since it leaves out how far the magnified page was moved, which `visualViewport` tells as `offsetLeft` and `offsetTop`.
- A module that doesn't want it says `"magnify": false` in its [webViews.json](#webviewsjson).
- Windows and Linux have no such gesture here: there the engine tells two fingers on a touchpad and the wheel with Ctrl to the page in the same way, so the host can't tell them apart, and Ctrl with the wheel zooms.
- The host magnifies with the debugger's `Emulation.setPageScaleFactor`, since the engine hands the gesture in a view to the window around it, and then puts the place back under the fingers from the world of its own that also hears the swipe back or forward.
  That world changes nothing the page can see: it holds the place with an animation that ends in the same step.
  A page whose root element sets its `scroll-margin` with `!important` magnifies from its corner instead.

### Back and forward in a pane

A module whose `webViews.json` has `"history": true` moves through its views' own history, as a browser does.
Its window part gets a `History` event, with the `action` `Back` or `Forward`, for each press of the person's that asks for one, and moves the view itself, with `goBackAsync` or `goForwardAsync`.
A view with nothing to go back or forward to stays where it is.

- These presses ask for it, each once, however it is sent:
  - The mouse's back and forward buttons, let go over the page, a frame in it or the pane around it.
  - `Alt+ArrowLeft` and `Alt+ArrowRight` on Windows and Linux, `Mod+BracketLeft` and `Mod+BracketRight` on macOS, while the page or its pane has the focus; a key held down counts once.
  - Windows' own back and forward commands, which some keyboards and mouse programs send, and macOS's swipe between pages.
  - On macOS, a swipe sideways with two fingers over the page, as below.
- The pane under the mouse moves, and for a key the pane with the focus.
  With the mouse over no pane that has `history`, a button, a command or a swipe does nothing.
  A pane that shows several views gets the event for the one it shows.
- Such a key never goes on to Noldova Desktop's own Back and Forward from there, also when the view has nothing to go back to.
  Everywhere else in the window, and in a pane without `history`, the keys stay Noldova Desktop's.
- A page keeps a press it handles: when it calls `preventDefault` for the key's `keydown` or the button's `mouseup`, the pane gets no event.
  A script in a world of its own in each page and frame, frames from other sites included, tells the host about each press, and the page can neither see nor call it.
  A page that doesn't answer within a second, such as one whose script never ends, doesn't hold the press back.
  For two seconds after an agent's press of the same key or button, and when one comes before the page answered, it isn't clear whose press the page answers, so the view stays where it is.
  When the person presses twice before the page answered and it handles the first, the view stays where it is for both.
  A press whose page is left before it answered does nothing, and neither does a button let go on another page than the one it was pressed on.
- A swipe with two fingers goes one page back or forward once it is 200 pixels long and the fingers lift, and a round arrow at the page's side shows before that that it will.
  A flick that is shorter when the fingers lift goes as soon as the scroll that follows it by itself reaches that length.
  Fingers that pull back under that length take the arrow away, and the view stays where it is.
  When they lift on their way back but still above it, the scroll that follows decides: the view moves only if that ends above the length too.
  A page that is busy from before the pull back until after the lift tells of it too late, and the view moves.
  The scroll that follows a swipe never moves the view a second time.
  The [fingers on the trackpad](ARCHITECTURE.md#code) are heard from macOS; an app that can't hear them waits until the scroll has ended by itself, about a second after a quick swipe.
  It counts only when it is mostly sideways, and when nothing under the pointer can scroll further that way as it begins; over a frame, the pages around it count too.
  A page that reaches its edge during the swipe keeps it; only the next one moves the view.
  A page keeps it by calling `preventDefault` for its `wheel` events, or with an `overscroll-behavior-x` other than `auto`.
  With no page to go to there is no arrow and nothing happens, and neither does it when macOS's own setting for swiping between pages is off.
  Two quick swipes one after the other go two pages; the engine holds input back from a new page until it has painted, so the second can take about half a second longer.
  For two seconds after an agent's input to the view, no swipe counts.
  The script only listens and never holds a scroll back.
- In a text field of the pane, such as a browser's address field, the keys on Windows and Linux do nothing to the view, and on macOS, where they mean nothing for text, they move it.
- A press that the runtime part sends through the [relay](#the-relay) is never the person's, so it sends no event.

### Keys from a view

While a view has focus, the person's presses go to its page, except the keys the module declares for its pane, such as a browser's reload and new tab, and the app's shortcuts.
The mouse's side buttons and the system's keys for back and forward are the pane's when the module says so, as [Back and forward in a pane](#back-and-forward-in-a-pane) says.

- After the window accepts the first press of a two-press shortcut, the next press goes to the window before the pane, its watched keys or the page.
  The host holds the next press while the window answers, even for a dead key or an input method.
  The page gets neither the second press nor its repeats or release.
  A relay never supplies that second press.
  A mouse press, loss of focus, a new document or the end of the view cancels the wait.
- Outside that wait the host sees each press in a view before the page, and judges it in this order:
  1. One of the keys the module declares in [`keys`](#webviewsjson), or in `loadingKeys` while the view's page loads: the page doesn't get it, and the window part gets a `Key` event of that view with the key's name, even when one of the app's shortcuts is on the same key.
  2. One of the app's shortcuts, as the window holds them at that moment, the person's bindings included, but a default key a focused page keeps, `Mod+Slash`: the page doesn't get it, and the window runs its command as if the press were in the window.
     When the window doesn't run the command, because it is disabled at that moment, a dialog holds it or the runtime is starting again, or the window's handling of the press throws, the window says so and the host gives the press back to the page: the page gets a replayed, trusted copy a few milliseconds late, with the person's key, modifiers and repeat state.
     The copy's `code` is the one the engine derives from the key for a US layout, so on another layout a letter's `code` may differ from the person's, such as `KeyA` for an AZERTY `a`.
     The window answers every press it gets, run or not; until it answers, the host holds the view's later key presses and releases, the person's and the relay's, and gives them to the page after the copy, in the order pressed; a key the relay sent passes as the relay's, neither judged again nor counted as the person's input.
     The keys after a copy wait until the engine tells the host of that copy, since the engine can otherwise give the page a later key first; when it doesn't tell within a second, they go out all the same, in the order pressed.
     A repeat or a new press of the held shortcut waits with them, and the window is asked about a new press once its turn comes.
     When the view binds a new page, that page gets the person's waiting keys, never the relay's, whose calls fail with the page before; a navigation in the same page changes nothing about them.
     The host marks each copy with two or three mouse buttons among its modifiers, which the engine tells the host and never the page, so it never takes a press of the person's for a copy, whenever the shortcut was released and also when the engine never tells of the copy.
     Copies the engine hasn't told of yet have different marks; once three are missing in one page, each further copy shares a mark, so the keys after it wait the whole second until the engine tells of a missing one or the view binds a new page.
     A stated limit: where the system names held mouse buttons with a key, a shortcut pressed while two or more of them are held passes as a copy.
     A dead key, the key after it and a key an input method composes with don't wait, since a copy would lose the accent or the composition: the waiting keys go out first, unless the window hasn't answered the shortcut yet.
     The exceptions are one of the window's shortcuts and a key the module declares, which wait like any other also while an input method composes.
     A stated limit: such a key pressed before that answer reaches the page ahead of the shortcut's copy and of the keys that wait.
     A stated limit: such a key that comes right behind the keys that went out for it can still reach the page before the last of them, since the engine can swap the two.
     Only a press the host itself sent to the window can come back: the window answers with the number the host gave the press, never with a key.
  3. Any other key reaches the page.
     On Windows and Linux, Alt with a letter or digit that the page's own handlers leave unhandled, without `preventDefault`, then goes to the window as Alt with a menu's access letter, which opens that menu as [WINDOW.md](WINDOW.md#keys-and-menus) says.
     The host listens for it from a script in a world of its own in each page and frame of the view's process, which the page can neither see nor call; a frame from another site, which the engine runs in another process, keeps its keys, and its Alt with a letter opens no menu.
- A key the module watches in [`watchedKeys`](#webviewsjson) is not judged apart: the host never keeps it from the page, and tells the window part of it before judging it as above.
  The window part gets a `WatchedKey` event of that view with the key's `name` and `isDown`: one with `isDown` true when the key goes down in any frame of the view, none for its repeats, and one with `isDown` false when it comes up, with or without modifiers held by then.
  A press made while the view's focused frame has a text field in focus sends nothing, neither down nor up, so a watched `Space` never tells when the person types a space: a text field is an editable element, a text area, a select, or an input other than a button, check box, radio button, range, color, file or hidden one, a password field included.
  The host asks the focused frame through the engine, which runs the check in that frame's page, and sends nothing when the check fails; a frame can only make its own answer wrong.
  So that no key stays down, the host sends the release itself when the view loses focus, its page crashes or starts a new document, or the page is detached or replaced.
  Only the window part hears a watched key, never a page: a page that wants a key in its own frame has the key itself.
- A declared key wins only in the module's own views: in the pane's toolbar the window part handles its keys itself, and anywhere else in the window the app's command keeps the key; Keyboard shortcuts says so on the command's row, as [WINDOW.md](WINDOW.md#settings-and-modules) says.
- A loading key, such as `Escape` for a browser's Stop, reaches the pane only while the view's page loads, from the engine's start of a load to its end, and reaches the page the rest of the time, so a page's own use of the key, such as closing its dialog, keeps working once it has loaded.
  Keyboard shortcuts notes only the keys in `keys`: a loading key gets no note on a command's row, since the pane takes it only for the moments a page loads.
- F6 and Shift+F6 move the focus through the window's regions, the view and the rest of its pane, such as its toolbar, as two stops, as [WINDOW.md](WINDOW.md#workspace) says; pressed in a view, they run those commands at step 2, unless the module declares one of them, which then takes it from the region cycle inside its views.
- A held key that repeats stays from the page, and only its first press runs the command or sends the event; when the window gave the first press back, its repeats reach the page until a key comes up.
- The `Key` event reaches the window part alone, through `handle.subscribe`, since a press belongs to the pane on screen; the runtime's `onViewEvent` never reports one.
- A stated limit: after a navigation, the engine holds the new page from the screen until its first contentful paint, or for 500 ms when the page paints nothing, such as an empty body, the same hold that keeps a click from a view behind another tab, and a key pressed in that time passes the host's judging but never reaches the page, as in a web browser on the same engine.
  The host leaves the engine's hold on, since turning it off would show a blank view during each navigation; a test that sends keys to a page gives it visible content, or waits for its `first-contentful-paint` entry.
- Only the person's presses are judged: a key the runtime part sends through the relay never counts as theirs, however its `key` and `code` are written.
  It goes on to the view's page as sent, even when the module declares or watches it, and never raises `Key` or `WatchedKey`, or is refused when it is one of the app's shortcuts, as [the relay](#the-relay) says.
### Closing something open over a page

A menu, a submenu, a popover and a list of the UI components close at the person's press in a page, as at one anywhere else outside them, and the page gets the press too: `OpenPanesService` tells each open one, also one a module's window part opens, so a module does nothing for it.
A press the runtime part sends to the page closes none of them, and neither does a touch in a frame of another site.

For anything else of its own, such as a list it draws below its toolbar itself, the window part doesn't notice a click or Escape in a page, since the clicks and keys of a page that has the focus go to the page alone.
`handle.watchDismissal(listener)` waits for the first of them and calls the listener once, with a `WebViewDismissal`:

| Reason | When |
|---|---|
| `Click` | The person pressed a mouse button in any of the page's frames, or touched the page outside its frames of other sites; the page gets the press too. |
| `Escape` | The person pressed Escape without a modifier in the page, which gets neither that press nor its repeats and release. |
| `Navigation` | The view shows another document; a move within the document, such as to a fragment, and a load that became a download or changed nothing don't count. |

- The host ends the wait itself with the first of them, so the next Escape is the page's again without waiting for the window.
  It also ends, without a call, once the view closes, which it does when its pane closes or its module goes.
  The part calls the release when it closes its list another way.
- A touch in a frame of another site, such as an embedded video, doesn't end the wait, a stated limit: Electron offers the host no event for it.
- While the wait lasts, Escape goes to it before a [loading key](#keys-from-a-view) on Escape, such as a browser's Stop.
- Escape first leaves a page's [full screen](#full-screen), and that press doesn't count.
  A page can't hold the person's pointer: the host refuses pointer lock as it refuses every permission but full screen, [copying](#copying-from-a-page) and what the module [asks the person](#asking-the-person-for-a-page).
- A click or key the runtime part sends to the page counts for neither, nor does a script's.
  While a tap gesture the runtime part sent is still on its way, the host can't tell the person's press apart and counts none.
- The part learns that the person clicked or pressed Escape, not where, and nothing of any other key.

### The link the person points at

`handle.watchLink(listener)` tells the window part the address of the link under the person's mouse, or of the one they reached with the keyboard, such as with Tab, in the page or any of its frames, so the part can show where the link goes.
The link is an `address` and a `pointer`, the last place of the person's mouse in the view, `x` and `y` in CSS pixels from its top-left corner, or `null` when that isn't known.
It tells the link again as the mouse moves over it, so what shows the address can keep out of the mouse's way.
It tells `null` once there is none: the mouse or the focus left the link, or the page went away or crashed.

- The host listens to the page's links only while a part does, sends the newest link at most once every 16 ms, and tells only the view's own window; the link is never logged, saved or sent to the runtime part.
- An agent's mouse and focus don't count: once the runtime part sends an `Input` call, `DOM.focus`, `Runtime.evaluate` or `Runtime.callFunctionOn`, a new address counts only after the person moves the mouse, turns the wheel or presses something in the page.
  The engine names a focused link again each time the mouse leaves another one, so after such a call, until the person presses something in the page or the page is another, the host asks the page's frames whether the mouse is over the link before it tells it.
- The address is the page's own text, as the engine gives it, such as `https://example.com/a`, `mailto:` or `javascript:`; the part shows it as text and never loads it.
  One longer than 4,096 characters has its middle replaced by `…`.
- The engine doesn't say which frame a link is in, so when a frame shows another document, the host asks the frames whether the link is still under the mouse or has the focus, and drops it if not.
- The engine can miss that the mouse left a link when that happens within moments.
  So when the engine names a link within a second of another change, or before the page had answered since that change, the host asks the page's frames about it and drops it if the mouse isn't on it.
  It asks again after the mouse's moves on that link, one question at a time and at most one every 100 ms, until the engine names another change; a move over any other link, or over none, asks nothing.
  In the same way the engine can miss that the mouse came back to a link; that link is told again only once the mouse was elsewhere in the page.
- The link under the mouse is gone once the mouse leaves the view for another part of the window, another view or another window, and is told again when the mouse is back over it.
  A mouse a test moves through the DevTools protocol never leaves a view, so such a test moves it off the link first.
- The frames answer at their next drawn frame, or after 100 ms, with the links under the mouse or with the focus, also those in open and closed shadow roots, and never hear the address; over an `<embed>` or `<object>`, such as a PDF, whose own links they can't see, the engine's word holds; no answer within a second counts as none.
  An answer from before the person or an agent did something, a frame showed another document or another page took the view's place counts for nothing, and the host asks again.
- A stated limit: the engine doesn't report that the mouse left a link in a PDF, so that link is told until the mouse is on another link or leaves the view, or the page is another.
- A stated limit: the engine reports a link the page's own script focuses like one the person reached with the keyboard, so that one counts too.

## The runtime's controls

The runtime part reaches the module's views through `context.webViews`, by the view's id, and never another module's.

| Call | Does |
|---|---|
| `list()` | Lists the module's open views, each with its id, pane and profile key. |
| `navigateAsync(id, url)`, `actAsync(id, action)` | Load an address, or go back, go forward, reload or stop, with the same answers as the bridge. While an agent controls the view, a reload of [a page that came from a form](#reloading-the-page-of-a-sent-form) does nothing and returns `NoHistory`. |
| `setAllowedOriginsAsync(id, origins, allowPublicNavigation?, networkSites?)` | Sets the origins the view may load; the module sets them from the person's answers and the app's settings, never from a tool's arguments alone. |
| `setControlledAsync(id, isControlled)` | Marks whether an agent controls the view, so the window [keeps it painted](#a-controlled-view-keeps-painting) while hidden and no page of it [opens the print dialog](#printing), moves a video into [the small window](#picture-in-picture) or asks for [a security key or a passkey](#security-keys-and-passkeys); it ends once the engine has the print rule in the open page and its frames, and closing the view ends the mark. When the engine refuses the rule or takes longer than 2 seconds, the view stays the person's and the call fails as `Unavailable`; a page that waits for its next page's answer [needs no such confirmation](#printing). |
| `setDownloadsAsync(id, permit)` | Says whether the view may [download](#who-decides-on-a-download), beside the window part's choice. |
| `leaveFullScreenAsync(id)` | Ends the [full screen](#full-screen) of the view's page; does nothing when it isn't in it. |
| `filter(filter)` | Registers the module's [filter](#the-filter) for its views' pages, in place of any it had, and returns a release. |
| `setFilteredAsync(id, isFiltered)` | Turns the filter on or off for one view, such as for a site the person trusts; it is on when a view opens. |
| `setPrivacyAsync(profileKey, privacy)` | Sets the profile's [privacy settings](#privacy), in place of any it had. |
| `clearSiteDataAsync(profileKey, origin)` | Clears what one site stored in the profile, as [Privacy](#privacy) says. |
| `findStoredSitesAsync(profileKey, origins)` | Answers which of 1 to 100 sites still store something in the profile, as [Sites the person uses](#sites-the-person-uses) says. |
| `clearProfileAsync(profileKey, kinds?)` | Clears the [kinds](#clearing-a-profile) of the profile's data the module names, or all of them. |
| `removeKeptEntriesAsync(profileKey, entries?)` | Takes the pages of the hosts and at the addresses it names, or all pages, out of the profile's [kept sessions](#taking-pages-out-of-kept-sessions). |
| `onViewEvent(listener)` | Reports every event of the module's views but the relay's, with the view's id, and returns a release. |

- The list follows the main process's `Opened` and `Closed` events, and the runtime asks the main process for it again whenever one connects, so a runtime that restarts finds the views the window kept.
  The main process answers that request only once it has accepted the connection, so a request the runtime sends while the main process still attaches is answered on the new connection.
  A request with no answer after 30 seconds fails as `TimedOut`, the runtime's log names the module, and it isn't asked again until another main process connects.
- While no main process is connected, every call fails as `Unavailable`; when its connection ends, the calls in flight fail so, and each listed view closes with a `Closed` event.

### Taking pages out of kept sessions

`removeKeptEntriesAsync(profileKey, entries?)` takes pages out of the [kept sessions](#a-kept-session) of a profile, such as those a person removed from a browser's history.
`entries` names `hosts`, each as `URL.host` gives it, and `addresses`, 1 to 100 of them together; without it, every kept session of the profile goes.

- A host stands for that site alone, not for its subdomains.
  An address stands for one page, whatever comes after its `#`.
- It covers every session of the profile: of open views, also in other windows, of a view that is just opening, and of tabs whose view hasn't opened since the start.
  It covers the [histories of closed views](#a-closed-views-history) too.
- Each entry of such a page goes with its form text, also one that stands only in Back or Forward.
  The other entries stay.
- A page's state can also name other pages, such as the one the person came from or one in a frame.
  So each other entry whose state holds a name that was taken out keeps only its address and title, without its form text.
  A state is searched for the name's text, in capitals or not, so one that only holds a longer name loses its text too.
- When the page the view would come back to is taken out, the whole session goes.
  The same holds for a file that can't be read although the system's secret storage answers.
- While the secret storage doesn't answer, or the system has none, no kept session can be looked into: they all stay as they are and the call fails as `Unavailable`.
  Without `entries` it takes them all out even then.
- The open view itself changes nothing: it shows its page, and Back and Forward still go to the pages.
  It writes none of them back, until it loads such a page once more; that page is then kept with its address and title.
  A move within the page that was open, such as by `history.pushState`, is no such load, so an address of a removed site it goes to isn't kept either.
- The call answers once the files hold nothing of the pages.
  When one of them can be neither changed nor removed, the others are done all the same, the call fails as `Unavailable` and the main log says why.
- Desktop doesn't remember what a call names.
  A normal quit waits until the files are done; a crash or a power cut can end a call before that.
  So a module that must be sure notes what it takes out before it calls, removes the note once every call for it has answered, and keeps it when one fails as `Unavailable`.
  At its next start it repeats the call for each note, and waits for the answers before it opens a view with a `sessionKey`: a view could otherwise come back to a page that was taken out.
  A view that can't wait that long opens with `startsFresh`.
- The profile's other data stays, no pending call ends and no view raises `ProfileCleared`.

### Clearing a profile

`clearProfileAsync(profileKey, kinds?)` clears what the module names of these kinds, and all of them when it names none, also a kind a later version adds:

| `WebViewDataKind` | What goes |
|---|---|
| `SiteData` | What the sites saved: the cookies, the storage, the cache, the names and passwords [the person entered](#a-site-that-asks-for-a-name-and-password) and the [kept sessions](#a-kept-session). It ends the pending calls of the profile's views, and each view raises `ProfileCleared`. |
| `Permissions` | What the person chose for the sites, as [Asking the person for a page](#asking-the-person-for-a-page) says: the kept choices, an `AllowOnce` that still counts, and the questions that are open, which end without an answer. The choices to open a site whose [certificate isn't trusted](#a-certificate-that-isnt-trusted) go too. |
| `SavedFiles` | The pictures, scripts and other files in the profile's [HTTP cache](#the-http-cache) and the engine's compiled copies of the scripts, which go with `SiteData` too. |

- With `SiteData` alone, a permission question that is open can still be answered, and an `AllowOnce` counts for as long as it would have without the clearing.
- With `Permissions` alone, the sites keep what they saved, no call ends and no view raises `ProfileCleared`.
- With `SavedFiles` alone, the sites keep everything else they saved and the person's answers, no call ends and no view raises `ProfileCleared`.
  An open page stays as it is, and the files it needs next come from the site again.
- A call that can't clear all it was asked for fails as `Unavailable`, and has cleared what it could.

### Events

| Event | Holds |
|---|---|
| `Opened`, `Closed` | The view, with its pane and profile key. |
| `Key` | The name of a key the module declares, which the person pressed in the view; only the window part gets it. |
| `History` | The `action`, `Back` or `Forward`, that the person asked for in a pane that [moves through its own history](#back-and-forward-in-a-pane); only the window part gets it. |
| `WatchedKey` | A [watched key](#keys-from-a-view)'s `name` and whether it went down or up, `isDown`, for a press outside a text field; only the window part gets it. |
| `Zoom` | The view's new zoom `factor`, and `bySite`, true when it is the zoom of the host whose page came, not the person's or a call's; the `factor` is the one the view had when the person steps on at the smallest or greatest zoom; only the window part gets it. |
| `Found` | A finished search's `matches` and its 1-based `active` match, 0 when none; only the window part gets it. |
| `Favicon` | The page's icon as an `image`, a `data:image/png` URL of at most 64 by 64 pixels and 16 KB, or null when the page has none or none of its first four icons can be read; only the window part gets it. Each committed document reports its first result even when the icon is unchanged or absent. Later reports for that document are sent only when the icon changes. The host fetches an HTTP or HTTPS icon without credentials, cookies or redirects. A separate origin must resolve only to public addresses, except in [an app without agents](#an-app-without-agents), and have a direct route. The host connects to the first checked address with the original host name and TLS checks, without a second lookup. A proxy, an unknown route or a session without `readPinnedIconAsync` skips that candidate. An explicitly allowed local page can use an icon on its own origin. Fetching an icon never permits navigation to its site. The host reads at most 1 MB per candidate within 10 seconds including address and proxy lookup and stops when the page navigates, names another icon or closes. If loading stops after a document commits without an icon report, the host reads that document’s icon links once in an isolated world. The link lookup and image decoding each have a two-second limit. If the page has no icon link and Chromium previously named that origin’s default `/favicon.ico`, the host fetches it again under the same checks. A committed main-frame error page cancels the previous read. The window receives the failed address and `LoadFailed` before the null icon. An error page or a blank page leaves the last default icon address available for a later load of that origin in the same view. A new document, a newer icon report or a closed view invalidates the read. The isolated world decodes raster and SVG icons as images, keeping their aspect ratio. The host checks the resulting PNG's size and dimensions. |
| `Controlled` | `isControlled`, when the runtime part [marks](#a-controlled-view-keeps-painting) whether an agent controls the view and the mark changes; only the window part gets it. |
| `DeveloperTools` | `isOpen`, as the view's [developer tools](#developer-tools) open and close, with `dock` while they are open, one of `Bottom`, `Left`, `Right` and `Window`, and with `share`, the part of the view they take, while they are docked; it comes again when they move, and only the window part gets it. |
| `PictureInPicture` | `isOpen`, as a video of the page moves into the [small window](#picture-in-picture) or leaves it, and `isAskedBack`, true when the person asked for the page back. |
| `SecurityKeyRequested` | A page waits for the person's [security key](#security-keys-and-passkeys): the request's `id`, the page's `origin`, `frameOrigin`, the site that asks when it is another one, or null, and `accounts`, each with its `id` and `name`, empty until the key holds several for the site; only the window part gets it. |
| `SecurityKeySettled` | The request with this `id` is over, so its notice goes; only the window part gets it. |
| `State` | The address, the title, whether it is loading, and `canGoBack` and `canGoForward`, `isPdfHidden`, true, while the page is a [PDF](#pdf-files) kept empty for an agent, `load`, [the load the page belongs to](#which-load-a-page-belongs-to), and `isUntrusted`, true, for a page of a site [the person opened though its certificate isn't trusted](#a-certificate-that-isnt-trusted); sent when the view binds a page already at an address and whenever any of them changes. The empty page a view starts at isn't part of its history, so `canGoBack` is false on the first page it shows. |
| `FullScreen` | `isFullScreen` and the page's `origin`, null for a page without one, as the view's page enters or leaves [full screen](#full-screen). |
| `LoadFailed` | The address, the engine's code and its description, and `certificate`, `isStrict` and `id` when [its site's certificate isn't trusted](#a-certificate-that-isnt-trusted) in an app without agents. |
| `LinkPressed` | The clicked `address` of a permitted same-tab link, as [A link the person pressed](#a-link-the-person-pressed) describes. |
| `PageUsed` | The page's `origin`, and `isPopUp` for a page in the view's [pop-up](#pop-ups), at the person's first click, tap or key press in it, as [Sites the person uses](#sites-the-person-uses) describes; only the runtime part of a module that declares it gets it. |
| `NavigationRefused` | The address, its origin, whether a redirect led there, `fromPress` and, only when they apply, `isUnreachable`, `isOnNetwork`, `isProxied` and `isAppPort`, as [A refused page navigation](#a-refused-page-navigation) says; the main frame's only, and the page stays where it was. |
| `FrameNavigationRefused` | The same for one of the page's frames, with its `frameId`, as [A frame's refused navigation](#a-frames-refused-navigation) says. |
| `PopUpRefused` | The `origin` of the page a [pop-up](#pop-ups) was refused as it moved on to a site the view doesn't allow, which closed the pop-up; only the window part gets it. |
| `Download` | A [download](#downloads) the view's page started, as it starts, moves on, pauses, resumes and ends; only the window part gets it. |
| `DownloadsRunning` | How many of the view's [downloads](#downloads) run or are paused, as `running`, each time it changes, once more for each view that has some when the runtime comes back, and 0 when the main process goes; only the runtime part gets it. |
| `ContextMenu` | The [menu](#a-views-context-menu) the person asked for in the view and what can be done there; only the window part gets it. |
| `Crashed` | That the view's page stopped; the view stays closed until it is navigated again, and sends no `State` until then, even when a load the crash cut short ends after it. |
| `ProfileCleared` | The profile key. |
| `Dropped` | How many of the view's events the host dropped while the runtime was away. |
| `RequestRefused` | What the host refused without asking, `download` unless the view [takes downloads](#downloads), `newWindow`, `permission` when [the person's press caused it](#what-the-person-is-told-of-a-refusal), `systemPermission`, `fileChooser`, `droppedFolder`, `folderWithoutSite`, `authentication`, `certificate`, `nestedView`, `appMissing` for a [link that no app opens](#links-that-open-an-app), [`print`](#printing) or [`box`](#boxes-a-page-opens), and the origin that asked; for the same request and origin, the first after the person's press in the view, or after a load the host starts, comes at once, and the others at most [once a second](#limits), however many the page makes. |
| `PermissionRequested` | A page wants something the person decides on, as [Asking the person for a page](#asking-the-person-for-a-page) says: the question's `id`, the page's `origin`, the `permissions` it asks for, `fromPress`, whether the person had just pressed in the page, and `canRemember`, whether an `Allow` is remembered; only the window part gets it. |
| `PermissionSettled` | The `id` of a question that ended without the person's answer; only the window part gets it. |
| `SignInRequested` | A site or a proxy asks for a name and password, as [A site that asks for a name and password](#a-site-that-asks-for-a-name-and-password) says: the question's `id`, the `host` that asks, `isProxy`, `isSecure` and `isRetry`; only the window part gets it. |
| `SignInSettled` | The `id` of a `SignInRequested` question that ended without the person's answer; only the window part gets it. |
| `AppLinkRequested` | A link the person pressed would open another app, as [Links that open an app](#links-that-open-an-app) says: the question's `id`, the page's `origin`, the link's `scheme` and the `app`'s name; only the window part gets it. |
| `AppLinkSettled` | The `id` of such a question that ended without the person's answer; only the window part gets it. |
| `SoundChanged` | The page started or stopped playing sound, or the module [muted](#the-persons-mute) the view: `isPlaying` and `isMuted`; only the window part gets it. |
| `PermissionUsed` | A page got what the person allowed earlier, without a question: the page's `origin` and the `permissions` it got; only the window part gets it. |
| `DevicesEnded` | The camera or the microphone of the view's page ended, since the person [took one of them back](#taking-a-camera-or-a-microphone-back): the page's `origin` and the `permissions` it had; only the window part gets it. |
| `FilesGiven` | A page got the files or the folder the person chose or dropped on it: only the page's `origin`, never which files or how many; only the window part gets it. |
| `NewWindowRequested` | A new-window request the module takes, as [New windows](#new-windows) says: the address, `hadRecentInput`, `origin`, `disposition`, `fromPress`, `fromLink`, `form` and the optional `linkPress`. |

### Which load a page belongs to

A module that has to know whether the person or a page chose the address a view shows compares two numbers, never addresses or times.

- `load` of a `Started` answer is the number of the load that call started, from 1 and growing within the view; numbers can be skipped.
  Both parts' calls share the numbers, so one that a part never got belongs to the other part's call.
- `load` of a `State` event names the load the shown page came from: the call's number, redirects included, or `null` when anything else started it: the page, with a link, a script, a form or its own `history.back()`, or an engine command the module sends, such as `Page.navigate`.
  While a load is under way, `State` keeps the address and the load of the page that still shows, and both change together.
- An older page that shows after a newer call started has the older number, and a page that leads on or back by itself is followed by one with `null`.
- A load that shows no page, such as a stopped or replaced one, a download or an answer without content, never appears in `State`; the module learns of its end from a newer number or from `isLoading`.
- An address that can't be opened shows an error page, which has the number of its load.
- A move within one page, such as `history.pushState`, a fragment or Back between them, keeps the page's `load`, whoever made it.
- `load` of an answer is `null` when the call started none: a stop, an address overtaken by a later one, a move within the page or of one of its frames, or an opening navigation of a view that already started.
  That `null` says nothing about the page that shows, unlike the `null` of a `State` event, so a module compares the two only when the answer has a number.
  A reload of [a page that came from a form](#reloading-the-page-of-a-sent-form) answers with the number its page gets once the person agreed; without their yes, no page has it.
- A page the view shows again by itself, as when it moves to another window, keeps the load it had, also when that was `null`.
- `State` has no `load` while the host doesn't know it: for a page it never heard the engine start, such as the empty one a view starts at, and for a short time for a brand-new view's first page when it shows before the host hears the engine's events; the host then asks for its load and tells it in a second `State`.
  A missing `load` means unknown, `null` that no call started the page; a module that finds it missing has to do without it.

### A link the person pressed

A permitted same-tab link in the main frame can raise `LinkPressed` when it starts a document navigation, in public mode and in a view that keeps to its allowed origins.
Its only detail is the clicked `address`, even if the link forwards elsewhere.
Links that stay in the current document, including fragment jumps and links the page handles with the Navigation API’s `intercept()`, raise no event.
An in-page navigation clears the pending match only when the main frame reaches the pressed address.
A page can save its scroll position with `history.replaceState` at its own address during `beforeunload` or `pagehide` without losing a press on a link to another address.
The isolated world checks the same trusted link record as `NavigationRefused.fromPress` when the person’s link starts a navigation.
It reports the address only for a user-initiated navigation from that link, before a redirect can replace the document.
The host matches the address against the next main-frame navigation and checks that the main frame initiated it.
Navigation proceeds without waiting for this event.
Starting or ending public mode discards a pending match.
A load by itself, a script, a redirect, a link in a child frame and input sent by the runtime part never supply this signal.
A link to an address the view refuses before it looks up the name raises only `NavigationRefused`, whose `fromPress` tells the press.
A press this event reports can still be refused later, by the addresses its name leads to or by a redirect; `NavigationRefused` then follows with `fromPress` false.

The module decides what the press grants.
It must never read the event as proof that the site was visited.
The load can still fail, and the event gives no permission to any destination along the way.

### A refused page navigation

`NavigationRefused` holds `fromPress`, so a module can let through a page navigation that the person's own click on a link started, as it lets the person's link open a new window.

- `fromPress` follows the rule of a new window's `fromLink`, from the same record in the page's isolated world: it is `true` only for the refused navigation that is a link's own activation by the person's press, a click of theirs on an `a[href]` or `area[href]` in the main frame, whose default the page didn't prevent, to that link's own address, within 5 seconds of the person's own press and with no `Input` call the runtime part relayed since; a click the runtime part relayed is never taken for the person's, even after a later press of theirs, since the page forgets it once each relayed input is sent and on each press of the person's own mouse button, touch or key, a repeated one too, other than Escape or a modifier alone; since a key the runtime part relays reaches the page without waiting for it, the page is told of each one as it is sent, also when the key waits behind the person's shortcut, and counts no link click that a key in the main frame brings when the key was made at most 5 seconds after the page was last told, the person's own key too, so nothing waits on a key that goes to a frame or a dialog instead; a click of the mouse or a touch counts as before; and a link the page gives after the runtime part relayed any input never counts.
  A script's navigation gets `false`, even within a second of the person's click on something else, such as plain text or a scrollbar, and so do a form, a timer, a second navigation for the same click, and a redirect.
  A refused navigation that waits for that read reaches the module once it answers, in the order of the view's other `NavigationRefused` and `NewWindowRequested` events, and one whose page has gone by then is dropped.
- Each main-frame navigation the page starts, allowed or refused, uses up the view's one activation, so a new window the page asks for after it gets `fromPress: false`, as [New windows](#new-windows) says; a frame's navigation doesn't.
- Input the runtime part relays never gives one, and Escape or a modifier key alone gives none, as for new windows.
- The protocol accepts an event without it until 0.1.0, read as `false`; the host always sends it.

`NavigationRefused` also holds `isAppPort`, always `true`, when [an app without agents](#an-app-without-agents) refused the address since the app itself uses its port, so a module can say that instead of an address the view may not open.

In an app with agents it also holds `isUnreachable`, always `true`, when the view may open the address's site, but its name wasn't found or leads to this computer or its network, so a module can say why the site didn't open.
`isProxied`, always `true`, comes with it when this very request was refused since its name goes through a proxy, and stays away when the host can't tell the way, so a module can ask for the device's exact address instead.
`isOnNetwork` comes with `isUnreachable` when a [site on the person's network](#a-site-on-the-persons-network) needs approval for its exact origin.
The `Refused` answer to a load, a move through the history or a reload carries each of them by the same rule.
A refusal without any had another reason, such as an address outside the view's allowed origins, also when they changed before the event went out, or a name of the local network, which the host doesn't look up unless they hold its origin.

### A frame's refused navigation

The origin check refuses a frame's navigation, or a frame's load or redirect, as it does the main frame's; the engine then shows nothing in the frame, so the host shows its own refused page there.

- The view raises `FrameNavigationRefused` with the address, its origin, `isRedirect` and `frameId`, the frame's id, which stays the same while the frame exists; the page itself stays where it is, and `NavigationRefused` stays the main frame's alone.
  A module built before this event ignores it, as it ignores any event kind it doesn't know.
- The host sends the frame to a `data:` page it builds for that one refusal, which says "`<name>` doesn't open `<origin>`", with the name the module gave `openAsync`, or "This view doesn't open `<origin>`" without one; the name and the origin are text in the page, never markup, and it takes the window's colours.
  The frame's own document runs the page's address, and so can read it, so the page names the origin only when that frame itself started the navigation; for a redirect, a navigation its parent or no frame started, or a load the check refused, it says "this address" instead, and only the module's event holds the address.
- The page runs no script and loads nothing: its policy is `default-src 'none'`, and it replaces the frame's document, so the frame's own scripts stop.
- The origin check lets that page through once, its navigation and then its one load, only for the frame it was built for, only when the frame itself navigates there, and only by its exact address; the frame's next navigation, or a new main-frame document, drops it, and a frame that has gone can't use it, since its id is never used again.
  Every other `data:` address, the page's own included, stays refused, as does the same address a second time or in another frame.
- A frame that is already gone when the check refuses it raises no event and gets no page; one that goes, or changes process, after the refusal keeps no page, and the module still gets the event.

### New windows

A link with `target="_blank"`, a form or a script's `window.open` in a view asks for a new window; the host never opens one.

- A module whose `webViews.json` says `"newWindows": true` gets each request as a `NewWindowRequested` event of that view, through the window bridge's `subscribe` and the runtime's `onViewEvent`; any other module's requests stay refused, each with a `RequestRefused` event of `newWindow`.
- The event holds the `address` the page asked for, resolved against the page; `hadRecentInput`; `origin`, the origin of the referrer the engine would send, or `null` when it sends none, such as for `noreferrer`, never a guess; `disposition`, how the engine would open it; `fromPress`; `fromLink`; `form`; and the optional `linkPress`.
- `disposition` is the engine's own: `background-tab` for the person's middle click or Ctrl or Cmd click on a link, `foreground-tab` for a link's `target="_blank"` or a script's plain `window.open`, `new-window` for a `window.open` that asks for a popup or a Shift click on a link, and `default` or `other` otherwise.
  The engine takes it from the event the page is handling when it asks, so a page's own `auxclick` or `click` handler that runs during the person's middle click or Ctrl or Cmd click, on a link or any other element, gets `background-tab` for each `window.open` it makes, and one such click can bring several requests; a page's `window.open` at any other time, such as from a timer, gets `foreground-tab` or `new-window`.
  The host always sends it; the protocol accepts an event without it until 0.1.0, so a module's tests that build one without it keep passing within 0.0.x.
- `fromPress` follows a browser's popup rule: a view holds one activation, which each press of the person's own mouse button, key or touch in it renews for the next 5 seconds, as long as a browser's user activation lasts, and the first request after it uses up, unless a page navigation used it first, as [A refused page navigation](#a-refused-page-navigation) says; that request gets `true`, and every other request gets `false`, the second one from the same press included, and so does one from a timer or a script that runs with no press.
  Presses don't add up: twenty keys typed, or a key held down, before the page asks still give one window, as a browser's do.
  As in Chromium, Escape and a modifier key alone, such as Shift, Control, Alt, Meta or Caps Lock, give no activation, though they count as the person's input for `hadRecentInput`.
  A module can so open one tab for the person's one click however many requests the page's handler makes, and refuse or ask about the rest, as a browser blocks a popup.
  Input the runtime part relays never gives a window, as with `hadRecentInput`.
  The protocol accepts an event without it until 0.1.0, as it does one without `disposition`.
- A stated limit of `fromPress`: the press counts for the whole view, not for the frame the person pressed in, so an embedded frame of another site, such as an ad, can use the page's press, once, and the page then gets `false`.
  A browser ties user activation to the pressed frame and its ancestors, but Electron doesn't pass the engine's gesture bit on with a new-window request, so the host can't tell which frame asked.
- `fromLink` says the person chose the address: it is `true` only for the request that is a link's own activation by the person's press, a click, a Ctrl or Cmd click or a middle click of theirs on an `a[href]` or `area[href]` in the main frame, whose default the page didn't prevent, to that link's own address, within 5 seconds of the person's own press and with no `Input` call the runtime part relayed since; a click the runtime part relayed is never taken for the person's, even after a later press of theirs, since the page forgets it once each relayed input is sent and on each press of the person's own mouse button, touch or key, a repeated one too, other than Escape or a modifier alone; since a key the runtime part relays reaches the page without waiting for it, the page is told of each one as it is sent, also when the key waits behind the person's shortcut, and counts no link click that a key in the main frame brings when the key was made at most 5 seconds after the page was last told, the person's own key too, so nothing waits on a key that goes to a frame or a dialog instead; a click of the mouse or a touch counts as before; and a link the page gives after the runtime part relayed any input never counts.
  A page's `window.open` gets `false`, in any handler of that press too, even to the link's own address once the page prevented the link's default, and so do a link in a frame, a form's `target="_blank"`, and a second request for the same click.
  It doesn't depend on `fromPress`: when a handler's `window.open` takes the press's activation first, the link's own request still gets `fromLink`, so a module can open the person's link and refuse the handler's window.
  The host keeps the record in an isolated world of the page's main frame, which the page's scripts can't reach and the host reaches through the protocol, so it is there, and answers, while the page still loads: a listener there notes the last trusted click or middle click and the link it hit, and the host reads it, and uses it up, when a request comes after the person's press; such a request reaches the module once that read answers, in the order the requests came, and a request whose page has gone by then is dropped.
  The host puts the record in each page when it commits and again when it stops loading, so a click before that, or one the page stops before the record's listener sees it, gives `false`, the safe side.
  The protocol accepts an event without it until 0.1.0, read as `false`.
- `form` names what the page sends with the request: the user name and password in its address, in an app without agents, and its form, only for one to an address on this computer or its network, and without files and of at most 1 MB.
  The module hands it back with [`pageOrigin`](#a-local-address-a-page-leads-to) when it opens the address in another view of the same module and profile, and that view sends them; it counts once, for exactly that address, within a minute and while the view that asked is open.
  Every other form that goes to a new window opens its address without what was filled in.
- `hadRecentInput` is the host's own judgement, not the engine's user activation: it is true when the person's own key, mouse button or touch reached that view in the last 5 seconds, and input the runtime part relayed to the view never counts.
  A mouse button or a key counts wherever it lands in the page, a frame of another site included, since the host hears them through Electron's `before-mouse-event` and `before-input-event`, which the engine raises for each of the page's frames; a key the host keeps from the page, such as a shortcut it runs, doesn't count.
  The host hears a touch only through `input-event`, which the engine raises only for the page's own frame, and Electron offers no event for a touch in another frame, so a touch in a frame of another site doesn't count, a stated limit.
  While an `Input.*` call the runtime part relayed is unanswered, the person's input to that view doesn't count either, so a call the engine never answers, even once the relay has timed it out, keeps `hadRecentInput` false for that view.
- The module answers by opening the address in a view of its own, such as a new view in the same pane, with `openAsync` and `navigateAsync`, where the origin check runs as on every navigation.
- The new page never gets the opener's `window.opener` or any reference back to it, since the host opens no window for it; only a [pop-up](#pop-ups) keeps one.
- Each view takes up to 5 requests a second; the host refuses the rest with `RequestRefused`, and so it does an address longer than [the limit](#limits).

### Pop-ups

A module whose `webViews.json` says `"popUps": true` lets a page open a pop-up, such as a provider's sign-in page that answers its opener with `postMessage`.

- The host opens one only for a `window.open` whose features ask for a popup, `disposition` `new-window`, without `noopener` or `noreferrer`, to an address within [the limit](#limits) that the view may load itself, on the person's own press in the last 5 seconds with no input the runtime part relayed since.
  The pop-up uses up that press, and a view has at most one pop-up at a time.
- Every other request, one for a site the view doesn't allow included, takes the path [New windows](#new-windows) describes, so the module can tell the person, and the module gets no `NewWindowRequested` for a request the host opened as a pop-up.
  A module that lists `Page.windowOpen` gets only the origin of the address the page asked for, for every window a page asks for in a view that may open pop-ups.
- Nothing of the pop-up comes through its view: the view's events, state, title, pictures and debugger commands stay about the view's own page.
  While a view has a pop-up, and until it shows another page without one, an event of any domain that names an address of the pop-up's pages or frames in any field isn't sent, and every other address in an event loses its query and fragment, except the view's own page's.
  Only the navigations of the view's own frames, `Page.frameStartedNavigating`, `Page.frameNavigated` and `Page.navigatedWithinDocument`, and `Page.frameRequestedNavigation` for the view's main frame, keep the address they are about, which is the view's own.
  `Page.frameRequestedNavigation` for any other frame isn't sent in that time, since the page can send its pop-up on.
  Neither is any other event with more than 65,536 characters of text.
  Once a view's pop-ups have had more than 1,000 addresses, or addresses of more than 262,144 characters together, no other event that names an address with a path, except the view's own page's, is sent until then.
  A stated limit: what the opener's own script learns from its pop-up and then shows or writes itself, such as a code it got by `postMessage`, is the opener's own content, and the view's events and pictures carry it like any other.
  A pop-up of the opener's own site can also write into the opener's page and console itself, as any page can with a window of its own site; what it writes there, its own text included, is the opener's content too, and reaches a tool like the page's own.
  Only the module's filter hears the pop-up's addresses, and [`PageUsed`](#sites-the-person-uses) its page's origin, both marked `isPopUp`; its window part also gets the origin of a page the pop-up was refused, as `PopUpRefused`.
  A module that gives an agent tools must keep them, and everything else about the pop-up, out of what a tool answers.
- The pop-up is a small window of its own over the app's window, in its view's profile, and its page keeps `window.opener`, so it can answer the page that opened it.
  Of what the page asks for, only its width and height count, within limits; the page decides nothing about its frame, its buttons, whether it stays on top or whether the person can use the window behind it.
- It closes with its view, when its view takes another page's contents, and when its page's process ends; the person can close it at any time, and its page can't refuse that with `beforeunload`.
- It loads only what its view's allowed sites allow, as they are at each request.
  When its page moves on to a site they don't allow, by a link, a script or a redirect, that page is refused, the pop-up closes, and the window part of the view's module gets `PopUpRefused` with the refused page's `origin`, never its address, so it can tell the person why; the person's next press can open another.
  The host never sends that event to the runtime part; the module must keep the site out of what a tool answers, so its window part mustn't pass it on.
  A stated limit: when a page is refused for another reason, such as a name that leads to an address on the person's network in a view opened to public pages, or, in an app with agents, a user name in its address, the pop-up stays open, empty or on the page before, with no word to the person or the module.
- It gets its view's profile [privacy](#privacy) and the host's print rule before its first page, which waits until they are in place, as a view's does.
  The main process sends every call that sets the pop-up up at once, as the pop-up opens: once its first page is on its way, the engine holds back everything sent to it until that page's answer, so a later call would wait for the page that waits for it (#1670).
  A pop-up opens with an empty document of its opener's origin, and its first page keeps that document's `window` when it is of the same origin; so the privacy script for that origin and the filter's script of its view's page run there once, before anything of the pop-up loads.
  A stated limit: such a first page has the filter's script of its view's page, not one of its own, and none when a frame of another site than that page's opened it; the filter's requests and styles, and the privacy script, work there all the same.
- Its title shows its page's origin, never the page's own title.
  While waiting for the second press of a shortcut, it adds the first press after the origin, as in “https://example.com — Ctrl+E, …”.
  A move within the same page keeps the hint.
  When the wait ends the title shows only the origin again.
- Its page runs sandboxed and with context isolation, with no Node.js, no preload, no developer tools, no spell checker and no `<webview>`, so nothing of the app reaches it.
- A view and its pop-ups get the same rules from one place: WebRTC goes only through the proxy, where there is one, and a nested view, a certificate error, a client certificate, a sign-in prompt, a file chooser and a dropped file are refused; one exception is a page [the person opened though its certificate isn't trusted](#a-certificate-that-isnt-trusted), which a pop-up never gets.
- It refuses a window of its own, a nested view, a certificate error, a client certificate, a sign-in prompt, every permission, full screen included, a download, a file chooser and a dropped file.
- The app's shortcuts pressed in it run as in the app's window, but the key that closes a tab, `Mod+W` or the person's own, which closes the pop-up and leaves its view.
  On macOS the menu bar holds the menus of the pop-up's window while the person types in the pop-up, and its row for that command does the same.
- When a shortcut closes the pop-up, its renderer exits or its debugger detaches, the app ends the pop-up's access at once and destroys the window only if it still exists after the event handler returns.
  Destroying it while Electron is giving it focus can crash the app.
- The module's [filter](#the-filter) works in it as in its view, and is off for it while it is off for the view: the module is asked under the view's id, with `isPopUp`, about the pop-up's own requests and pages.
- The main process logs that a view opened a pop-up, and never its address.

## Downloads

A view is opened with one of three choices for the files its page downloads, a `WebViewDownloads`:

| Choice | Does |
|---|---|
| `Refuse` | Refuses each download with `RequestRefused`; the default. |
| `Ask` | Asks the person where to save each file, in the system's save dialog, which starts in their downloads folder with the file's name. |
| `ToDownloads` | Saves each file in the person's downloads folder without asking, under a free name, such as `report (1).pdf`, so it never replaces a file. When the system names no downloads folder, or the folder can't take a file, the download is refused. |

- `handle.setDownloadsAsync(choice)` changes the choice while the view is open, from its next download on.
- The engine writes a download's first bytes before the host decides on it, so it does that in a folder of the app's own, `downloads` in its profile, which only the person can read.
  A refused download so never touches the person's downloads folder.
  On Windows and macOS, where a new folder takes over its parent's access rights, the host first leaves that folder to the person alone, and reads its access back before the engine gets it.
  It does so once per run, when the first web view opens, and again when the folder was made anew meanwhile, so that view waits for it and the app's start doesn't.
  On Windows, a finished download has the rights of the folder it's saved in.
  The engine removes the file of a refused download itself; the host removes what is still there 5 seconds later, and what a crash left as the app starts, and only files with the engine's own names.
  While a save dialog is open it removes none, and tries again when that download ends or another one is refused.
  An allowed one goes to its place at once, also on another drive.
  With `Ask`, the engine goes on writing there while the person chooses; when the downloads folder is on another drive, it stops after 64 MiB until they have, so little is left to copy.
  A server may drop the connection meanwhile; the download then goes on after the choice, or starts again when the server can't continue it.
  `DiskFull` is also said when the drive of the app's own folder is the full one.
  When the app can't use its own folder, or can't leave it to the person alone, the engine keeps using the downloads folder, and the app's log says so.
- With `ToDownloads`, the engine writes into a folder of the download's own inside the downloads folder, whose name starts with `.download-`.
  The host puts the finished file under its final name only when that name is free at that moment, and tries the next number otherwise.
  It does so with a hard link, which never replaces a file, even one another program creates meanwhile; a folder that takes none, such as on an exFAT drive, gets the file moved instead, never copied, so a file under its final name is always whole.
  Before that move the host writes the file through to the disk, then takes the free name with an empty file of its own and moves the download over it at once, since a move would replace a file already there.
  While another program holds either file, the host tries again for about 2 seconds, and takes the next number when what is at the name is no longer its empty file.
  A file another program writes over the empty one just before the move can still be lost, and so can one it writes just before the host removes the empty one.
  A crash or a power cut before the move can leave that empty file behind; the whole one is then still in the download's own folder.
  Once its window closes or the app quits, the host puts no further file in place.
  A file the system was already putting in place at that moment stays, since another program may already be using it.
  When the file can't be put in place, the download is `Failed`, and the app's log says why.
  The downloaded file then stays in the download's own folder, and both the download's `reason` and the log say where it is.
  Otherwise the folder goes once the download ends, and at the latest when the app quits; only a crash, a file the system won't let go, or a quit in a download's first moments, before the engine put its file there, leaves one behind, the last one empty.
  The host removes only the download's own file by its name, then the folder only when it's empty, so whatever else is in it stays.
  It remembers the folder it made by its device, file number and creation time, and touches nothing once another folder, or a link to one, is in its place; the download then is `Failed`.
- A page starts up to 5 downloads a second, and up to 3 in all without a press of the person's in its view, a key, mouse button or touch.
  Each press lets it start up to 3 more within 5 seconds of it, and what it leaves unused then expires; a held key counts once, when it goes down, and input sent through the relay doesn't count.
  A view has one save dialog open at a time, for a download with `Ask` and for a [picture the person saves](#a-picture-the-person-saves) alike, and a page's download refused for that counts toward both limits.
  The host refuses the rest with `RequestRefused`.
- A file's name takes at most 255 bytes: a longer one is cut before its extension, and before the ` (1)` of a free name.
- A saved file is marked as coming from the web, so the system checks a program the first time it is opened.
  On macOS the host writes the `com.apple.quarantine` mark with `xattr` before the file gets its final name, or, with `Ask`, once it is saved, since Electron has no call for it.
  Until then the download stays `Progressing` in events and in the list, and `Open` and `ShowInFolder` answer false; when the mark can't be written, the download still completes and the app's log says why.
  On Windows the engine writes the `Zone.Identifier` mark itself.
  Linux has no such mark.
- A `Download` event holds the `download`: its `id`, the `view`, the `address`, the file's `name`, its `path` once it has one, which for a file the host places in the downloads folder itself is when it is `Completed`, its `type`, the bytes `received` and in `total`, 0 when the total isn't known, `canResume`, its `state`, for a failed one the `reason` and the `failure`, and for a `Paused` one that nobody paused the `failure` alone.
  The `state` is `Waiting`, `Progressing`, `Paused`, `Completed`, `Cancelled` or `Failed`; each change of it or of the `failure` raises an event, and progress alone raises at most one every 250 ms, and the last progress before a stall still raises one.
- A `failure` is one of four, a `WebViewDownloadFailure`, so a module can write its own text.
  `DiskFull` is said only when the disk's free space at the failure shows it, or the system says so as the file is put in place; `Kept` when the whole file stays in the download's own folder, which is then its `path`; `NotSaved` when the file couldn't be put in place and none is left; and `Stopped` for everything else, such as a lost connection, since the engine doesn't say which it was.
  A download that breaks off but can go on is `Paused` with a `failure`, `Stopped` or `DiskFull`, and `Resume` tries again; if that breaks off too, it is `Paused` with a `failure` again.
  One the module paused has none, so a module can tell the two apart.
- The host takes `Allow`, `Pause`, `Resume`, `Cancel`, `Open`, `ShowInFolder` and `Remove` for a download only from the window and the module whose view started it, and answers whether it did it.
  `Open` and `ShowInFolder` work only on a completed download, `ShowInFolder` also on a `Kept` one, through the same checks as the window's other files, so a program is shown in its folder but never opened.
  `Remove` takes an ended download out of the window's list and leaves its file.
- A cancelled download, or one unfinished when its window closes or the app quits, leaves no file, unless the system was already putting it in place: then it ends as `Completed`.
  Cancelling one that is paused or waits says `Cancelled` at once, but while another download of any window runs, or is paused itself, the engine ends it, and its folder goes, only after that one, since it could end the other one instead.
- The page never learns where a file was saved, and the runtime part gets no `Download` event.
  It gets `DownloadsRunning` with the count of a view's downloads that run or are paused, each time it changes, so it can report them as [work](RUNTIME.md#work-and-quitting) before the app quits; one that waits isn't counted.
- A download goes on after its view closes; closing its window, or quitting the app, cancels the window's unfinished downloads.
  The host keeps a window's list of downloads until that window closes, and nothing of it after.

### A picture the person saves

- With the menu's [`SaveImage`](#a-views-context-menu) the host asks for the image's address again, as a download in the view's own profile, and the request passes the same checks as the page's.
  The site can answer with another picture than the page shows, and that one is then saved.
- The request sends the cookies the engine sends with a download, and names as its source only the origin the page's own request for that image named.
  It names none when the page's request named none, when the host saw no such request, when several named different ones, or for a picture beyond the first 1,000 addresses the page asked for.
- The host always asks the person where to save it, also with `ToDownloads` and with `downloadsWait`, and it counts toward none of a page's limits.
  If a picture would open a second save dialog in the same view, the host refuses it with `RequestRefused` and leaves it out of the list.
  A runtime part's permit of `Wait` doesn't hold it either, since the person answers the dialog; it does hold the page's own downloads.
  With `Refuse`, or while the runtime part refuses downloads, the action isn't offered, and one chosen just before saves nothing, also when downloads are allowed again before its answer comes.
- From then on it is a download like any other, with its `Download` events, its place in the list and its failures.
  Its `path` is known as soon as the person chose it, while the file is still being written, so only the state `Completed` says that the file is whole.
- A save whose answer comes only after the view shows another document, after its page crashed or after two minutes is refused with `RequestRefused`.
- A download the page starts for the same address meanwhile stays the page's own, under the page's rules.
- Its name comes from the server or the address, and its ending fits the type the server names, so `photo.php` that is a PNG image is offered as `photo.png`.
  An answer without a type is taken only when its name ends as a picture's does.
  Any other answer, such as a sign-in page, or a `blob:` address the page has given up, is saved nowhere: the list shows a `Failed` download with its `reason`, and `RequestRefused` comes too.
  The host goes by the type the server names and doesn't look into the file.

### Who decides on a download

Without the options below, the window part's choice and the limits above decide alone.

- With `downloadsWait`, a download that has no press behind it, or comes after the third for one press, waits for the person instead: its state is `Waiting`, and only `Allow` starts it.
  One waits per view, and the host refuses further ones with `RequestRefused` until it's answered.
  The view's next page, its close, a crash, and `Refuse` from either part cancel it.
- While a download waits, its file is named `waiting`, in the download's own folder, and gets its name only once it's allowed and whole.
  The host pauses it, but the engine still writes what already arrived, which can be the whole file; one that's whole meanwhile stays `Waiting` until it's answered, and one that was interrupted for good becomes `Failed` at once.
  How long it can wait depends on the server: when one gives up, a download that can go on from where it stopped waits on, and any other is `Failed`.
- With `Ask`, the system's save dialog comes after `Allow`, and the host then puts the file where the person chose, replacing a file there once the dialog asked about it.
  A place on another drive gets a copy in a folder of its own beside it first, so a file under the chosen name is always whole; it's marked as from the web too, and the copy and its folder go when the app quits meanwhile.
- `handle.navigateAsync(url, { countsAsPress: true })` says that the person asked for that address.
  A file that load leads to, through its redirects too, then counts as pressed for: one file, until the view goes elsewhere.
  Reload, Back, a restored session and a navigation from the runtime part never count.
- With `downloadsNeedPermit`, the view's runtime part decides too, with `setDownloadsAsync`, and the stricter of the two holds.
  Until its first call, and again once the runtime is gone, the view downloads nothing.

| Permit | Does |
|---|---|
| `Refuse` | Refuses each download and cancels one that waits; those that run go on. |
| `Wait` | Makes each download of the page wait, also one with a press, until the view's next document, from which on it is `Allow`. An agent's module uses it when the agent leaves a page, so a late answer to the agent's click can't pass as the person's. |
| `Allow` | Leaves it to the window part's choice. |

## A view's context menu

When the person right-clicks in a view, or presses the context menu key or Shift+F10 there, Noldova Desktop opens a menu at that point, the `desktop.page` menu place, as [WINDOW.md](WINDOW.md#the-boundary) says.
The host also sends the window part a `ContextMenu` event with the `menu`, a `WebViewContextMenu`:

| Field | Holds |
|---|---|
| `number` | The menu's number in its view, from 1; an action names the menu it was chosen in. |
| `x`, `y` | The point in the window's page, not in the view, in device-independent pixels, whatever the window's or the page's zoom. |
| `isKeyboard` | Whether the keyboard asked for it. |
| `page`, `frame` | The page's address, and the frame's when the menu opened in one. |
| `link`, `linkText` | The link under the menu. |
| `media`, `mediaAddress` | What kind of media is under the menu, `Image`, `Video`, `Audio`, `Canvas`, `File` or `Plugin`, and its address. |
| `selection` | The selected text; empty for a password, so not even its length is told. |
| `isEditable` | Whether the menu opened on a field the person can type in. |
| `word`, `suggestions` | The misspelled word and the spell checker's suggestions for it; left out in a field that is or was a password, even while the page shows its text. |
| `actions` | What the host offers to do in the page for this menu, a list of `WebViewMenuAction`. |

- The host sends none when the page shows a menu of its own, or when an agent has sent input to the view since the person last asked for a menu, or was sending some as they asked.
  The person asks with the right button, Ctrl with the left button on macOS, a touch, the context menu key or Shift+F10.
- Once the menu closes, the view's page gets the focus back, and only then does the chosen row's command run.
  A page takes the focus a moment after the window gives it, through the main process, so the window waits for the main process's answer first; a command that focuses something of its own, such as a find field, then keeps the focus.
  Anything else in the window that takes the focus in that moment keeps it too: the window gives it back when the page takes it late, unless the person pressed in the page or the window gave the page the focus again.
  A page that hangs doesn't hold the command back, since the main process answers, not the page.
  The window's search does the same with a chosen result, when a page had the focus before the search opened.
- A page can't add, hide or name a row of the menu; only its owner, the module that holds the view, adds rows to it.
- The actions are:
  - Undo, redo, cut, copy, paste, paste as plain text, delete and select all, each when the engine says it applies.
    Paste and paste as plain text are offered in every field, so the menu says nothing about what the person copied.
  - `ReplaceMisspelling`, with one of the menu's suggestions, and `AddToDictionary`, which adds the word to the view's profile.
  - `SaveImage` for an image that loaded from a web, `data:` or `blob:` address, also one in another site's frame, in a view that [takes downloads](#a-picture-the-person-saves).
  - `CopyImage` for an image or a canvas.
  - Play, pause, mute, unmute, loop, stop looping, and show or hide the controls, of a video or sound, by a fixed script in a world of its own; only in a menu the mouse asked for, since the script finds the video or sound at the press.
  - `OpenPictureInPicture`, which moves a video into the [small window](#picture-in-picture), offered the same way, but not for a video that is there already or whose site forbids it.
  - `Inspect`, which opens the [developer tools](#developer-tools) on the element under the menu, only in a view opened to allow them; none is by default.
- The host runs an action only when it names the view's last menu by its number and that menu offers it, at that menu's point, for the window and module that hold the view.
  One menu runs one action; a second one, or one for an earlier menu, answers false.
  The number protects against a late or repeated action, not against other code in the same window.
  The menu's actions end when the page or the menu's frame, or a frame around it, navigates, within itself too, or goes away, and when the page crashes or is replaced.
  They end too when an agent takes the view, and when the person takes it back.
  Noldova Desktop then closes the menu if it is still open.
  The host checks those frames again right before it runs any action; a navigation in another frame, such as an ad's, ends nothing.
- The engine sends an edit, from undo to select all and `ReplaceMisspelling`, to whichever frame in the window has the keyboard's focus.
  So the host runs one only while the menu's own frame has the focus, and answers false otherwise: with the focus in the window, in another view, or in another frame of the page.
  It also refuses an edit once an agent has sent input to the view since the person asked for the menu.
  It reads the focus and sends the edit in one step, so no focus change fits between them.
  - A menu the window shows takes the focus out of the view.
    Once the person chooses, the window first focuses the view's element, then asks for the action, in the same task: the engine takes the two in that order.
  - That puts the focus on the view's page itself, with the page's focused field as it was.
    When the menu opened in a frame, the engine also takes the focus off that frame's field.
    So when a menu opens on a field in a frame, the host has the frame remember that field, and before the edit it focuses that one again, with its selection as it was.
    For a menu on no field, it focuses only the frame.
    It then checks the menu's frames and the focus again, and only then runs the edit.
  - When a menu on such a field closes, with Escape or a row, and the view gets the focus back, the host gives that field its focus again, by the menu's number, so typing goes on there.
    It leaves the focus alone when the person pressed in the page to close the menu, once an agent has sent input to the view since the person asked for it, and once the menu's actions have ended.
  - Whatever is uncertain answers false and edits nothing: a field that is gone, has become read-only, disabled or another type since, such as a password field, or whose selection changed as it got the focus, one inside a shadow root in a frame, and a frame whose whole document is editable through `designMode` or its `<html>` element.
    The same goes for a field the frame was too busy to remember within 1 second, never replaced by an earlier menu's field, and for a frame whose page doesn't answer within 1 second; it then leaves the focus alone, however late it gets to it.
  - A stated limit: the edit goes to the process that shows the menu's frame, so it never reaches another process's page, but a page can still move the focus to another field, or to another frame of the same process, before its process takes the edit.
- `CopyImage`, `OpenPictureInPicture` and the media actions reach the page and its frames of the same origin, so a menu in a frame of another origin doesn't offer them.
- A link or media address longer than [an address may be](#limits) is left out, and a text is cut at 16,384 characters.
- A view checks spelling as the window does, with the person's settings and the dictionaries the app ships.

## Developer tools

A view opened with `developerTools: true` lets the person open Chromium's developer tools on its page, beside the page or in a window of their own.

- `Inspect` in the page's menu opens them and selects the element under the menu, in a zoomed page and in a frame of the page's origin too.
  In a frame of another site it selects the frame, and the tools' own element picker selects inside it.
  A module that wants a key for them declares it in its [webViews.json](#webviewsjson), such as `{ "name": "tools", "keys": ["F12"] }`, and calls `openDeveloperToolsAsync` or `closeDeveloperToolsAsync` when it gets that key.
  F12, Ctrl+Shift+I or Ctrl+Alt+I, on macOS F12, Command+Shift+I or Command+Option+I, pressed in the tools closes them.
- They stand at the bottom, the left or the right of the page, which keeps the rest of the view's room, or in a window of their own.
  The person chooses that in the tools' own menu, and a module can offer the same with `openDeveloperToolsAsync(dock)`.
  They open at the bottom the first time.
- The edge between the page and the tools can be dragged, or moved with the arrow keys, and either keeps at least a tenth of the view.
- The app remembers the place and the size, for all its views and after a restart, and an own window's place and size too.
  When they can't be kept, which is logged, the app's next start opens the tools where they were before.
- A view has its tools once; opening them again gives them the focus and brings their window to the front.
  The window's title names the page, and the tools stay as the page reloads and navigates.
  They close with the view, with the app's window, when the page crashes, and when the view takes another page's contents, such as when its tab moves into a dialog.
  Docked tools hide with their page, such as behind another tab, and an own window stays while the app's window is hidden in the tray.
- Docked tools are a native view above what the window's page draws, so the window makes room for what must show over them.
  Menus, lists, dialogs, tooltips, notifications and a dragged tab with its guides show [in a layer above them](WINDOW.md#menus-above-a-native-view).
  A dialog that shows a module's view stays in the page, since the engine would load a web page in it again if it moved: the window then puts a still picture of the tools in their place and moves the tools away until the dialog closes, and they take no keyboard.
  The picture is taken again when the place changes its size, and tried again twice a second while none can be taken, such as while the tools still load.
  The engine gives a view that is wholly outside the window no new size, so for that picture the tools stand with one point in the window's top-left corner, from which the window doesn't grow.
  The same holds for anything else the page itself draws over them, such as while the layer can't be opened.
  A dock that [Auto-hide](WINDOW.md#workspace) opened over them stays in the page too, but takes only its own part: the tools keep their size and stay live beside it, and only what the dock covers is cut off.
  While neither a picture nor that live part can be shown, the window tries both again twice a second.
  A press in the docked tools closes what a press in the page closes, such as an open pop-up of the module.
- The tools take the app's colors and fonts, in Light and Dark, and follow a change at once.
  The host sets only the variables the tools have for them, so their layout and everything else stay the engine's; a variable a later engine no longer has leaves the engine's own color there.
  What the tools draw over their own content, such as the fill of a button under the pointer, gets a light tint of the app's text color, so the icon and text under it stay visible.
- The tools load nothing but themselves: their session refuses every address outside them and every permission.
  Each page's tools have a session of their own in memory, so what the person typed in the console is offered again only in the same page's tools, until the app ends.
  The engine keeps the tools' settings and the snippets the person saves in the profile of the inspected view, on the disk if that profile is.
  The files the tools would fetch with the page's cookies, past the host's checks, are refused too: a source map in a file of its own isn't read, and one written into the script or style itself is.
  A link the person opens from the tools becomes a [new-window request](#new-windows) of the view, with `hadRecentInput`, `fromPress` and `fromLink`; the host refuses one that is neither `http` nor `https`, and every one of a module that doesn't declare `newWindows`.
- No agent can open, move or read them: the runtime part has no call for it, `Inspect` is only in a menu the person asked for, a key an agent sends is never a declared key, and the calls are refused for a view of another module and one opened without `developerTools`.
  What an agent does in the page while they are open works as before, and leaves the focus in the tools.
- While the person has paused the page in them, at a breakpoint or a `debugger` statement of the page or of a frame of another site, the page gets no input from an agent.
  Every call of the `Input` domain fails at once as `PagePaused`, and the ones still running when the page stops end the same way.
  The message tells the two apart: one refused before it was sent says that nothing was sent, and one already sent says that it may have reached the page, so the agent reads the page again before it repeats anything.
  A picture and a script work on.
- The host listens for a pause only while the tools are open and an agent's input runs, so otherwise the tools have the page for themselves: a step passes over what they ignore or skip, and nothing stops while they block all pauses.
  It asks the page and its frames of other sites a harmless question before each input and again before it answers, since a pause is always reported before that answer; input waits while one of them is busy.
  A frame that doesn't answer within 2 seconds, such as one that crashed, is left out until it answers.
  Once a pause is reported, the host stops listening at once, and the next input is told of a pause that still lasts.
- A stated limit: text whose sending meets a pause that begins just after that question goes into the field, and the page hears nothing of it.
- A stated limit: when the page pauses in its own handler of an agent's input, such as at a breakpoint in a click handler, it already has that input and finishes it once the person lets it go on.
- What the person does in them isn't held to the module's `methods` in `webViews.json`: they see and change everything in the page, as in any browser.
  A stated limit: an agent that controls the whole computer, outside the app, can press the same keys and buttons as the person.

## The filter

A module whose `webViews.json` says `"filter": { "requests": true, "inject": true, "pages": true }`, any of the three, registers one filter for all its views with `context.webViews.filter`, such as a browser's ad blocker.
The filter runs in the module's runtime part, so it works on while the window part is gone, and the main process never runs a module's code.

### Requests

- For each request a view's page makes, the main process asks the filter's `judge`, which answers `Allow`, `Block` or [a cut address](#a-cut-address), at once or as a promise; the request waits for the answer.
- Requests that arrive in the same turn of the main process's event loop go to the runtime in one message, so a page with hundreds of them costs few.
  The first of a turn goes at once, and the rest at the turn's end; nothing waits on a timer to fill a message.
  A message holds at most 64 requests and 256 KB of addresses: the request that would pass either sends what was gathered at once and starts the next message, and a longer address goes in a message of its own.
  Each request keeps its own answer, time limit and let-through: an unreadable one is allowed alone, and one whose filter answers with a promise that is still open gets its answer later, while the others go on.
- The host asks only after its own origin and address checks let the request through, so a filter blocks or cuts more and never allows more.
- The question holds the view's id, the address, the kind of resource, the origin of the view's page and the origin of the document that asks, the page's or a frame's; a frame's own document is asked about with the origin of the document that holds the frame.
  It holds no headers, cookies, body or network address, and goes only to the module that owns the view.
- For a view's [pop-up](#pop-ups), the question and the one for [its injection](#injection) hold the view's id and `isPopUp`, and the page is the pop-up's own, so a module that keeps what a view shows keeps the two apart.
- A new page's first requests can reach the main process before the engine reports the page, so from the page's answer until then they wait, however long the engine takes, and the filter is told their own page's origin.
  A load that shows no page, such as a link to a file that downloads or an answer with no content, ends the wait too, and so does the engine's report that the load failed or that the view stopped loading: the page on screen stays, and the filter is told its origin.
  So does the end of the view, of its page's process or of its module.
  A download ends the wait of the one load with its address; when a page and a frame, or two frames, load that address at once, the host can't tell whose it is, so each waits on.
- Only a request of the type `Xhr` waits a second at most, since a page's script can make it block the page until it is answered.
  When the page on screen sends such a request just before a new page of its site shows, both wait for each other: the new page can't show until that script goes on.
  At the limit the filter is told no page for that one request, `"null"` as the page's origin and `null` as the document's, and never the last page's.
- The engine reports nothing when it refuses a download of a sandboxed page or frame that is still loading.
  It can also give up the rest of an answer whose page it shows all the same, as it does for a link to a video, so a request that was given up doesn't say which page is on screen.
  So once a page's answer has arrived in full or was given up, and the engine reports nothing for 10 seconds, the filter is told no page in the same way, until the engine shows a page, reports that the load failed or stops loading.
  When the app's own `IWebViewSession` has no `onRequestEnded`, the 10 seconds count from the start of the page's answer.
- A frame that moves to another document is treated the same: its requests wait for the engine's report that the frame moved, with the same limits, and at a limit only the document's origin is `null`, while the page's is told as always.
- A view's own page is asked about only for [a cut address](#a-cut-address), since the person or the module opened it, and never is a [refused page](#a-frames-refused-navigation) or a page's icon, which the host loads itself.
- A redirect is asked about again, with its new address.
- A blocked request fails in the page as the engine's `ERR_BLOCKED_BY_CLIENT`, and raises no event.

### A cut address

A filter can answer a request with a `WebViewCutAddress`, the request's own address without some of its query parameters, such as a click ID that follows a person from site to site.

- The request then goes to that address, as if the server had redirected it there, and the host makes its own checks and asks the filter again.
- The host takes the answer only when parameters are all that is missing.
  The scheme, the host, the port, the path and the part after `#` stay as they were, and so do the other parameters, their order and the way each is written, so an address written again with `URLSearchParams` can differ.
  Any other answer is a failed one: the request goes on unchanged, and the runtime's log says why.
- With `"pages": true` in `webViews.json`, the filter is also asked about the address of each page a view loads and of each of its redirects, with `Page` as the kind of resource, that address's own origin as the page's, and no document.
  It can cut a page's address and not block the page: `Block` lets the page load.
  A module that doesn't declare it is never asked about them.
- The page's address is the cut one everywhere: in the view's events, in its history, which gets no entry for the uncut one, and when the person goes back or forward or reloads.
- Only a `GET` request is cut, so a form's `POST` goes on with its address, method and body as they are, and a WebSocket's address stays too.
- One load cuts an address of the same site and path once.
  A site that needs a parameter redirects the cut address back to one with the parameter, whatever its value and the other parameters, and then gets that one whole instead of an endless round of redirects.
- An address changed by the page's own script, without a load, isn't asked about.

### Injection

- For each page a view loads, the main process asks the filter's `injectAsync`, which answers the page's extra `styles`, its `script`, both or `null`; it asks while the page's request is on its way, and again for each redirect.
  It asks before it knows whether the load shows a page, so also for one that ends without a new page, such as a link to a file that downloads, an answer with no content or a load the person stops; the page on screen then stays, and being asked is no sign that the view moved to that address.
- The styles are the person's own to the engine, not the page's, so an `!important` rule among them wins over every rule of the page, which can't remove them.
- The script runs in the page's own world, before any script of the page and whatever the page's content security policy says, inside a function of its own.
  It runs in the page and in its frames of the same origin, and in no other frame; the styles reach the page alone, not its frames.

### The switch and failures

- `setFilteredAsync(id, false)` turns all of it off for one view until it is turned on again or the view closes; what the page already loaded stays as it is, so the module reloads the view.
- A filter that fails never holds a page: a request goes on when `judge` throws, answers anything else or takes over 250 ms, and a page loads without its injection when `injectAsync` throws, answers anything else or takes over a second.
  The runtime's log names the module once for each of the two, and again only after it has answered in between.
- A request goes on, too, while no runtime is connected, before the module registers its filter, and when the runtime doesn't answer within 500 ms, or 1.5 seconds for an injection, which the main process logs the same way.

## The browser a site sees

A web view's pages send the engine's own user agent, which names the app, its version and Electron, such as `… (KHTML, like Gecko) SampleApp/1.2.3 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36`.
A module whose `webViews.json` has `"browser": { "name": "SampleBrowser", "version": "1.2.3" }` presents that browser instead, in the form other Chromium browsers use:

`Mozilla/5.0 (<system>) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/<major>.0.0.0 Safari/537.36 SampleBrowser/1.2.3`

| Part | What it is |
|---|---|
| `<system>` | What Chrome sends on that system, whatever its version or processor: `Windows NT 10.0; Win64; x64`, `Macintosh; Intel Mac OS X 10_15_7` or `X11; Linux x86_64`. |
| `<major>` | The first number of the engine's own version, such as `156`. Nothing else of the engine, of Electron or of the app is in it. |
| `name` | Letters and digits only. |
| `version` | Numbers with dots between them only. |

- Any other name or version stops the build with a sentence that names the field.
- The request header, `navigator.userAgent` and `navigator.appVersion` say the same in pages, frames, workers and [pop-ups](#pop-ups), and so do the requests for WebSockets and for the files a page downloads.
- No page and no call of the module's runtime part changes it, and [webViews.json](#webviewsjson) refuses the methods that would.
  A script the module itself runs in a page can still hide `navigator.userAgent` there, as the page's own can, which changes nothing that is sent.
- The app's own windows and requests, such as update checks, keep theirs, and so do the views of a module that names no browser.
- The engine keeps the user agent of pop-ups once for the whole app.
  So in an app where several modules open web views and one of them names a browser, the pop-ups of all of them present the browser named by the module that last opened a view; everything else keeps to its own module's.

`navigator.languages` holds the app's language and then the system's preferred ones, in pages, frames and workers alike.
On Linux, where the system names no language, as with the locale `C.UTF-8`, `C` or `POSIX`, a page gets `en-US` and `en`, as in other Chromium browsers.
The engine would list such a locale as a language, such as `c`, so the main process sets `LANGUAGE` to `en_US` for itself then, once its launch settings hold the environment for the runtime.
It keeps the earlier value in `NOLDOVA_DESKTOP_EARLIER_LANGUAGE`, and an app started from it, such as after an update, puts that value back before its own launch settings, so the runtime and the terminals never get the change.
A stated limit: a locale with a modifier, such as `sr_RS@latin`, `de_DE@euro` or `ca_ES@valencia`, still adds a name that is no language tag, such as `sr-RS@latin`, beside `sr-RS` and `sr` (#1341).

The client hints, `Sec-CH-UA` and the headers beside it and `navigator.userAgentData`, come from the engine and are the same with and without a named browser, as measured on Linux, macOS and Windows with Chromium 156:

| Hint | What it says |
|---|---|
| `Sec-CH-UA`, `userAgentData.brands` | `"Not:A-Brand";v="8", "Chromium";v="156"`: the engine's brand and first number, which is the one after `Chrome/` in the user agent. The first entry is the made-up brand that Chromium adds and changes with its versions. |
| `Sec-CH-UA-Mobile`, `Sec-CH-UA-Platform` | `?0`, and `"Windows"`, `"macOS"` or `"Linux"`. |
| `getHighEntropyValues` | The engine's full version as `Chromium`, the processor and the system's version, which the user agent leaves out. |

They name neither the app, Electron nor the module's browser, so they never contradict the user agent.
The engine sends the headers only to a secure origin, `https:` or this computer's own.

## Privacy

A module whose `webViews.json` says `"privacy": { "settings": true }` sets how its profiles treat the sites that follow a person around, one `WebViewPrivacy` per profile.
The main process applies them to every page of the profile's views; no setting changes anything until the module sets it.

| Setting | What it does |
|---|---|
| `thirdPartyCookies` | `Block` keeps the cookies of another site than the page's out of requests, frames, sockets and scripts; a site the person opens itself keeps its own. `Allow` is the default. |
| `referrer` | `OriginAcrossOrigins` cuts the `Referer` header of a request to another origin to the sender's origin, whatever the page's policy says, and drops it from `https:` to `http:`. `Default` leaves it to the engine and the page. |
| `hyperlinkAuditing` | `false` stops the pings a link's `ping` attribute sends; `navigator.sendBeacon` goes on. `true` is the default. |
| `globalPrivacyControl` | `true` sends `Sec-GPC: 1` with every request and sets `navigator.globalPrivacyControl` in every page and frame. `false` is the default. |
| `exemptSites` | Up to 1,000 lower-case host names, such as `example.com`; a page on one of them, or on a host under it, loads without these settings, with everything in it. |
| `script` | A script that runs before a page's own in every frame, as [A script in every frame](#a-script-in-every-frame) says. `null`, none, is the default. |

- The runtime keeps the settings while the module is active and gives them to each main process that connects, so a module sets them once, as it activates, and again when the person changes one; they are never stored.
- A page that is already open takes the cookie setting and `navigator.globalPrivacyControl` at its next load, so the module reloads the view.
  An exempt page sees no `navigator.globalPrivacyControl`, also when another site redirects to it.
- When the host attaches to a view's page again, such as after something else detached it, it applies the settings to that page again at once, without waiting for its next load.
- `clearSiteDataAsync(profileKey, origin)` clears the cookies of the origin's whole site and the origin's own storage, cache and service workers, such as for bounce-tracking protection.
  The origin is `http:` or `https:` written as a URL's `origin` gives it, such as `https://example.com` or `http://sub.example.com:8080`, lower-case and without a default port; the call refuses any other text, such as a malformed IPv6 address or another spelling of a host, as `https://127.1` is of `https://127.0.0.1`.
  What the site stored inside other sites' pages, which the engine keeps apart for each of them, stays until the profile is cleared.
  The [kept sessions](#a-kept-session) of views that showed the site stay too, with the text of their form fields, until they are dropped as that section says, such as when the profile is cleared or the view closes.
- `"partitionConnections": true` beside `settings` keeps the connections that pages of one site use apart from those of another, so a third party can't recognise the person by a connection.
  The engine takes it only as the app starts and for the whole app, so it is a declaration and no setting, and one module that declares it is enough.
- [The HTTP cache](#the-http-cache) is each profile's own, and [the host's WebRTC policy](#the-hosts-defaults) already sends nothing around a proxy, so neither has a setting.

The limits:

- For a WebSocket's cookies the main process takes a host's site from the public suffix list that `tldts` brings, private suffixes such as `github.io` included, so `one.co.uk` and `two.co.uk` are two sites; a socket to another host whose site it can't tell, an IP address or a name without a known suffix, such as `intranet` or `a.localhost`, goes without them.
- A page's script reads `document.referrer` as the page before it allowed, uncut.
- Before a page loads, the host waits up to 2 seconds for the engine to take the page's own cookie setting.
  When the engine refuses it or doesn't answer in time, the page loads anyway, and the main process logs it.
  Such a page can have some of the settings and not the others, and the host can't tell which the engine took, so the view's next page sends the engine each setting again, turning off what that page goes without, such as on an exempt site.
  When one navigation follows another before the engine answered, the view takes the settings of the newer one, and each page waits for them within its own 2 seconds.
  The wait doesn't cover the settings of frames of another process: the host attaches to each as it starts, sends them before the frame runs, and logs a refusal.
  The engine holds a page's workers at their start together with such frames, so the host attaches to each worker too, also without a script or a setting, and lets it run at once.
- The host sends the engine the script behind `navigator.globalPrivacyControl` before the page loads too, but doesn't wait for the answer, since the engine gives it only once the page loads.
  When the engine refuses to add or remove that script, the page loads as it is, the main process logs it, and the view's next page asks for it again.
- The settings change as another page's request starts, and when that load shows no page, such as a download, a `204` answer or one the person stops, the page that stays has its own back once the load has ended.
  Until then it has the cookie setting and the signal of the page that loads, and its new frames of the same site can go without its script, but never run another page's.
- The engine holds each new frame until the host has sent its settings, except a sandboxed `srcdoc` frame without `allow-same-origin`, which starts at once and takes them a moment later, so its first scripts can run without them.
- Names a module looks up itself aren't part of this, such as for a check of its own.

### The HTTP cache

A profile's sites open faster the second time, since the engine keeps their pictures, scripts and other files, as each site allows, and answers the next request with them.

- Each profile has a cache of its own, in its own folder; a profile that is kept only in memory has its cache there too.
- Only an answer that came straight from a public address is stored, so the answers of local addresses, and those that came through a proxy, aren't, also in [an app without agents](#an-app-without-agents), which opens them.
- Each site has its own part, so a page can't tell from a file's speed which other sites the person opened.
- The app names its size with [`webCacheSize`](BUILD.md), one value for each of its profiles.
- On Windows the engine starts to keep that size about five and a half minutes after the cache opens.
  Until then the cache can grow past it, and one that is more than 80 MB over its size is emptied at the next start.
- Clearing a profile clears its cache too, as does a change, while the app runs, of the privacy settings that apply to requests, and `clearSiteDataAsync` clears what the site stored there.
- The engine keeps compiled copies of the scripts beside the cache, so a page's scripts start faster; clearing the profile, its saved files or one site removes those of every site.
- The cache starts empty when the app's last run didn't end with a quit, such as after a crash.
- The files on the disk aren't encrypted.
- An app whose own switches turn off the feature that keeps the sites apart has no cache.
- A page that comes back from the view's history, such as a [kept page](#a-kept-session), can be a stored answer of any age, as in any browser.
  An address that loads on top of kept pages isn't one of these: until it has loaded, its page and the page's files are asked of the site anew, and the new answers replace the stored ones.

### Sites the person uses

A module whose `webViews.json` says `"privacy": { "siteUse": true }` can tell a site the person used from one a link only passed through, such as for bounce-tracking protection.
Without it the module is told nothing and the question is refused.

- `PageUsed` tells the module's runtime part that the person clicked, tapped or pressed a key in a page.
  It comes at most once for each document the view loads, and it holds only the page's `origin`: no key, no position and no full address.
  A page in the view's [pop-up](#pop-ups) counts in the same way on its own, and its event adds `isPopUp`; so a sign-in page the person types into there counts as a site they used.
  A click in a frame counts for the page the frame is in, whatever the frame's site.
- Only the person's own input counts.
  Input the runtime part sends, events a page's script makes, a key the module or the app takes, a key held down, Escape and a modifier key alone don't, nor does moving the pointer or scrolling.
  A touch counts once the finger lifts as a tap: one that scrolls, zooms or is cancelled doesn't, nor one that started before the page loaded.
  While input the runtime part sent is still on its way, the host can't tell the person's apart and counts neither, so a later press tells it.
- A page without an `http:` or `https:` origin, an error page and a stopped page tell nothing.
  An origin whose host ends in a dot, such as `https://example.com.`, is its own site, and `findStoredSitesAsync` takes it as it comes.
- The host remembers the hosts of these sites only while the view is open, for [its sound](#the-hosts-defaults), and writes them nowhere, but for the sites it [learns](#sound-that-starts-by-itself) in a module with `Autoplay`; what the module keeps of them is its own choice.
- `findStoredSitesAsync(profileKey, origins)` answers which of the sites it names still store something in the profile, in the order given, and no cookie's name or value.
  The origins are written as `clearSiteDataAsync` takes them, 1 to 100 a call.
  An app that gives its views its own engine answers it as `Unavailable` while its session has no `openStorageReader`.
- A site stores something when the profile holds a cookie of the origin's whole site, or local storage, a database, a cache, a file or a service worker of the origin itself.
  A cookie counts also when the site set it inside another site's page, partitioned cookies included, and `clearSiteDataAsync` clears those too.
  Session storage and a local storage whose items were all removed don't count, nor does the other storage the site has inside other sites' pages, which the engine keeps apart for each of them.
- The host asks the engine on a page that no window shows, which takes the site's address without asking the network for anything and runs no script; the host refuses it any other document.
  When the engine doesn't list the profile's cookies, or doesn't answer for a site, within 5 seconds, the whole call fails as `Unavailable` rather than leaving the site out, and the host asks nothing more on that page.

### A script in every frame

A [filter's script](#the-filter) runs in a page and its frames of the same origin only.
A module that has to change what any script of a page reads, such as the readings that tell one browser from another, declares `"script": true` beside `settings` and gives its `WebViewPrivacy` a `script`, at most 1,048,576 characters.

- It runs before the page's own scripts in the page, in its frames of any site, and in the workers these start, so it can't count on `window` or `document`.
  In a worker it must not read `self.location`: the worker has no address yet, and the engine ends the page's whole process.
  `self.origin` and `self.navigator` work there.
- It runs as the body of a function with one parameter, `pageOrigin`, the origin of the view's page, such as `https://example.com`; the frame's own is `self.origin`.
  A page sees none of its names, only what it changes or sets on an object the page can reach.
  The text of a function it puts in the page's reach is readable there, with `toString`, so it holds no secret and no way to call the module.
- It runs on no page of an exempt site, nor in anything inside that page, but for the exception below.
- It runs only in the page it was made for and what that page shows, and never on the pages of another site, even if the engine removes it late or refuses to.
  An origin takes its settings at its first request in a load and keeps them for that load, also when a redirect leads to another origin and back.
  An origin that the load reaches for the first time after a change of the settings gets the new ones, so one load can use both.
  For an origin the load already reached, the change takes effect with the next load, also of the same address.
  When the engine hasn't named the old script of the same origin by then, the load waits for that, at most half a second.
  Should the name still be missing, or the engine have refused earlier to remove the script, the host starts the view's debugger session again, which drops it for certain.
  Calls the module has running in the view then end as `Unavailable`, the host's log says so, and that one page can load without the new script.
  One exception stays: the host learns that the engine refused a removal only once the page has started, so if the engine still has the old script, it runs in the first page of that origin after the change, also when the site is exempt by then.
  The only refusal seen so far says that the engine no longer has the script, and then nothing runs.
- The host logs when the engine refuses it or it fails in a worker, and the page, frame or worker loads without it.

What it doesn't reach, or can't change, since the engine works that way:

- A service worker never starts from a page of a web view: the host refuses its code.
  One that a profile still holds gets the script before its own code each time it starts.
- The sandboxed `srcdoc` frame that [the limits](#privacy) name can run its first scripts before this one.
- The engine itself stays the same: the order and values of its request headers, how it opens a TLS connection, how long drawing and computing take, and layout, such as a text's width, which shows which fonts are installed.
- A page can look for what the script replaced, and an unusual replacement can itself tell a browser apart.

## The relay

The runtime part sends its views calls of the window's web engine's debugging protocol, such as taking a screenshot, through `context.webViews.relay`.

| Call | Does |
|---|---|
| `sendAsync(id, method, params, timeout)` | Sends one call the module declares to one of its views, and resolves with the reply. |
| `onProtocolEvent(id, listener)` | Reports the declared events of that view, each with its method, its parameters and `isCut`, and returns a release. |

- A module declares its methods and events in `webViews.json`, with bounds on any parameter a method needs held, such as an image's size; the build checks the file, and the host enforces it without running module code, as [webViews.json](#webviewsjson) says.
- The host refuses a call that names a child target's session, and a key input whose keys are one of the app's shortcuts.
- Input an agent sends never pastes, copies or cuts what the person copied or selected: the host refuses such input from every module as `ClipboardRefused`, and the page gets nothing.
  The person's own keys, presses and menus do as before, also while an agent has the page.
  A stated limit: a page's own copy button that uses the older `document.execCommand("copy")` still replaces what the person copied when an agent presses it.
- A key or text the relay sends, `Input.dispatchKeyEvent` or `Input.insertText`, goes straight to that view's page, whichever page has the person's focus, and the focus stays where it is: the page's focused field takes it and keeps its focus, so it gets no `blur`, and the person's own keys still go where the person's focus is; nothing switches the page's focus state on or off, and a key event that names no key or a type a page doesn't take, or text that is no string, fails as `Protocol`.
  While the host keeps the page's focus state for the module, as it does from the module's first other call to the page until the module releases it or the page changes, a key up, and a key down with text, is answered only once the page has handled it, so what the module reads next is the page after that key; the page hears nothing of that wait.
  The answer doesn't wait once the page has asked for its next document, and a page that never handles the key ends the call at its own limit, as with a click.
  Without that focus state, and after a key down without text, the answer comes as soon as the key was sent, and so does that of a key the host holds back while the window decides on the person's key before it.
  When a frame of another site holds the page's focus, the host finds that frame and sends the key or text to it through the frame's own debugging session, so the frame's focused field takes it.
  Such a key takes its number from `windowsVirtualKeyCode`, so without it a key such as Enter or Backspace reaches the frame but edits nothing, and the call's `commands`, such as pasting, are left out.
  Its number must be a whole one from 0 to 255; with another the call fails as `Protocol`.
  A key up goes where its key went down, and once the page has asked for its next document, keys go to the page's own frame without a search, so the key up of an Enter that loads a page doesn't wait for that page.
  In a page with such a frame, keys and texts go one after another, each once the one before it was answered or its call ended.
  A call that ended while it waited, or whose page changed first, is never sent: a text sent while the page loads its next one fails as `Protocol` when that comes, with "The page changed before it took the input."
  One that was already sent fails with "The page changed before it answered; the input may have been taken."
  The host also refuses as `ClipboardRefused` a key whose `windowsVirtualKeyCode` pastes, copies or cuts, whatever its `key` says.
- Any other call the relay sends reaches the page as sent, and the person's focus stays theirs.
  Before each such call, the host turns on `Emulation.setFocusEmulationEnabled` for the page, once until it is released or the page changes, so the page keeps its focus state: it sees no `blur` when the focus leaves it, or between an agent's click and the typing after it, and its field keeps its focus.
  The page reads `document.hasFocus()` as true while the emulation is on.
  The call waits for the emulation's answer, except once the main frame requested a navigation to another document, whose renderer answers it only once the next document comes: the call is then sent at once, while the emulation waits.
  The emulation is off while a page loads, since the engine's page process can crash when an earlier page is shown after a newer load began with the emulation on:
  - Before the host opens an address, goes back or forward, or reloads, it turns the emulation off and waits for the page's answer, for at most 250 ms, so a page that doesn't answer never keeps the load waiting longer.
  - When the page starts a load to another document itself, such as from a link or a script, the host turns the emulation off as soon as it sees the load.
    The main frame's request waits for the release alongside its other checks, so the old page receives the blur.
    If the release has already taken 250 ms, the request goes ahead and the next page can still receive the blur.
    A stated limit: such a load has already begun by then, so when another one follows within milliseconds, the page can still crash.
  - A call sent while a page loads goes to the page without the emulation, and the host turns it on once the page of the newest load is shown, or once loading stops; a load the host starts after the call forgets it.
  - With no such call, the emulation stays off until the next call that needs it, so the page left sees a `blur` when the person's focus isn't in it, and in the new page `document.hasFocus()` can read false until then.
  - A link that only starts a download counts as a load too, so the page, which stays, sees that `blur` as well; while that page still loads something of its own, such as an image that never comes, the emulation stays off until its loading stops or another page is shown.
  - A link whose address isn't allowed gives the page that `blur` too, but its load is over once the host refuses it, unless another load was under way: the next call then has the emulation again, also while the page still loads.
  - The same goes for a load the host refuses only at its request, since a redirect or the address its name leads to isn't allowed, whether the page or the host started it.
  The host tells the window when the call starts; once the engine answers, the host makes a round trip to the page's renderer, running a script with no effect in the main frame's own world, and only then tells the window the call has ended.
  The round trip doesn't wait for the page to finish loading, so a page whose load never ends, such as one that keeps loading an image or holds a long poll, still answers every call.
  The module gets the call's answer once the engine answered and the round trip ended, or earlier, once the engine answered and the main frame requested a navigation to another document, since its renderer then answers the round trip only once the next document comes.
  A module can rely on this order: when a call starts the main frame's navigation to another document, its `Page.frameRequestedNavigation` or `Page.frameStartedNavigating` reaches the module before the call's answer, with two exceptions: while an earlier requested navigation is pending, the call is answered as soon as the engine answers it, and an event the module's declaration doesn't name never reaches it.
  While such a navigation is pending, from its request until the main frame commits a document, stops loading or fails to load, each call is answered when the engine answers it.
  The host knows the main frame from `Page.frameNavigated` and from the module's `Page.getFrameTree`; until it knows it, every call waits for the round trip.
  A call that times out is answered as `TimedOut` at its deadline, but the window hears that it ended only once the call and the round trip settle, so a focus change that lands late still finds the call open.
- A mouse press, `DOM.focus` or a script can focus one of the page's elements, which makes the view the window's focused element.
  The window gives the focus back to the element that held the focus when the call started, or takes it out of the view when nothing held it.
  For `DOM.focus` or a script, it does so at once, in the view's own `focusin`, while the call is open.
  A press moves the window's focus to the view with no `focusin`, so the window tells one itself, on the view, once it loses its own focus to the page, unless it is about to give the focus back; the engine finishes moving the keyboard's focus after the window's `blur`, so for a press the window gives the focus back when the call ends.
  When the person's focus was in the view when the call started, or the person presses in the page while it runs, the window leaves the focus there and releases the emulation once the call ends.
  The window's own code and a module's window part move the person's focus into the page with `focus()` on the view's element, such as after an address the person entered, an allowed question, a closed dialog or F6; a page or an agent never goes through that call, so the window leaves that focus there too, and a module calls it only for something the person did.
  A focus the window moves on its own for a module, into the view a module shows with `showView` or into the tab that shows once a module closed another, isn't the person's: while a call is open the window gives it back as it does the page's own.
  Once the person goes on elsewhere in the window while a call is still open, the window gives the focus back to the element they went to last.
  A focus given back at once is never told around the view, so neither the workspace nor the view's tab takes the page for the person's last place.
  The host tells the person's press from the relay's own by counting the presses the relay sends, one for a mouse `mousePressed` and one for each point of a touch `touchStart` that the previous touch event didn't list by its `id`, since the engine raises an event only for a new point, so a press that lands while the relay sends input still counts as the person's for this notice, though not for `hadRecentInput`; during another `Input` call that can press, such as `Input.synthesizeTapGesture`, a press counts as the relay's.
  The window also releases the emulation when the person's own focus enters the view with no call open; the page then really has the focus, so it sees no `blur` then either.
  A new page starts with no emulation, and when a view binds a new page, such as a moved tab's view, the host detaches from the old page, which ends its emulation.
- A stated limit: the window can't tell the person's Tab into the page from the page's own focus, so while a call is open it gives that focus back too, also when the person had just left the page with Tab.
- A stated limit: a key the person presses can reach the page between the view taking the focus and the window giving it back: one task of the window's renderer for `DOM.focus` or a script, and for a press, one round trip to the page's renderer and one message to the window.
  The host doesn't hold back keys to replay them afterwards: a replayed key loses an input method's composition and a dead key's accent.
- A stated limit: the window counts a call as open from its start notice to its end notice, which the host sends after the round trip to the page's renderer; a `focusin` that reached the window after the call's end notice would count as the person's, and the focus would stay in the view.
- The host owns focus emulation, so it refuses a module's own `Emulation.setFocusEmulationEnabled`, declared or not, as `NotAllowed` with a message naming that rule, and sends nothing, so a module can't end the host's hold.
  The runtime's `FakeWebViewRelay` refuses it the same way, whatever answer a test gives it.
- The engine drops key input, the person's and the relay's alike, that a newly loaded page gets before it has drawn its first content, so a module that sends keys right after a navigation first waits for the page to show something, such as its first contentful paint.
- A relay failure has one kind: `NotOwned`, `NotAllowed`, `ShortcutRefused`, `ClipboardRefused`, `TimedOut`, `TooLarge`, `ViewClosed`, `Crashed`, `ProfileCleared`, `Unavailable`, `DevicesInUse`, `UnsavedPdf`, `PagePaused`, or `Protocol` with the engine's code and message; a refusal may carry the host's message naming its rule, never a code; the module maps it onto the shared failures in [TOOLS.md](TOOLS.md#failures).
- The runtime's calls reach the main process over its authenticated connection; while that connection is down, they fail as `Unavailable`.
- A command the main process fails to carry out is answered as `Unavailable`, and the main process log names the module, the action and the error.

### webViews.json

The file is an object with eighteen optional fields: `methods`, each `{ "name": "<Domain>.<method>", "parameters": { ... } }`; `events`, each `"<Domain>.<event>"`, every name once; `keys`, each `{ "name": "<name>", "keys": [...], "macKeys": [...] }`, the keys the pane takes from its views; `loadingKeys`, in the same form, the keys the pane takes from its views only while their page loads; `watchedKeys`, each `{ "name": "<name>", "keys": [...] }`, the keys the pane [watches](#keys-from-a-view) in its views without taking them; `filter`, what the module's [filter](#the-filter) does, `{ "requests": true }`, `{ "inject": true }`, `{ "pages": true }` or more than one of them; `privacy`, whether the module sets its profiles' [privacy](#privacy), `{ "settings": true }`, also gives them [a script](#a-script-in-every-frame), `"script": true` beside `settings`, has the app partition its connections, `{ "partitionConnections": true }`, follows [which sites the person uses](#sites-the-person-uses), `{ "siteUse": true }`, or any of these together; `newWindows`, `true` when the module takes its views' [new-window requests](#new-windows), `false` by default; `popUps`, `true` when its views' pages may open [pop-ups](#pop-ups), `false` by default; `browser`, `{ "name": "<name>", "version": "<version>" }`, the [browser its views present](#the-browser-a-site-sees); `permissions`, the names of what the person may [allow its views' pages](#asking-the-person-for-a-page), `Camera`, `Microphone` and `ClipboardRead`, each once, and `Autoplay` for [sound that starts by itself](#sound-that-starts-by-itself), none by default; `fileUploads`, `true` when the person may give its views' pages [files](#files-for-a-page), `false` by default; `history`, `true` when the pane [moves through its views' own history](#back-and-forward-in-a-pane), `false` by default; `videoButton`, `true` when a playing video of its views' pages gets the [button for the small window](#the-button-on-a-video), `false` by default; `savedPageProfile`, the profile for [saved web pages](#saved-web-pages), disabled by default; `securityKeys`, `true` when the module shows the person a page's wait for a [security key](#security-keys-and-passkeys), `false` by default; `appLinks`, `true` when a link the person presses in its views may [open another app](#links-that-open-an-app), `false` by default; and `magnify`, `false` when two fingers don't [magnify its views' pages](#two-fingers-that-magnify-the-page), `true` by default.

```json
{
  "keys": [
    { "name": "reload", "keys": ["Mod+R", "F5"], "macKeys": ["Mod+R"] },
    { "name": "newTab", "keys": ["Mod+T"] }
  ],
  "loadingKeys": [
    { "name": "stop", "keys": ["Escape"] }
  ],
  "watchedKeys": [
    { "name": "pan", "keys": ["Space"] }
  ],
  "methods": [
    { "name": "Page.enable" },
    { "name": "Page.captureScreenshot", "parameters": {
      "format": { "values": ["png", "jpeg"] },
      "quality": { "minimum": 0, "maximum": 100 },
      "clip": { "fields": { "x": {}, "y": {}, "width": { "required": true, "maximum": 4096 }, "height": { "required": true, "maximum": 4096 }, "scale": { "maximum": 1 } } }
    } },
    { "name": "Emulation.setTouchEmulationEnabled", "parameters": { "enabled": { "required": true, "values": [false] } } }
  ],
  "events": ["Page.loadEventFired"],
  "filter": { "requests": true, "inject": true, "pages": true },
  "privacy": { "settings": true, "partitionConnections": true, "script": true, "siteUse": true },
  "browser": { "name": "SampleBrowser", "version": "1.2.3" }
}
```

- A call gives only the parameters its method names, and every one marked `"required": true`; a method without `parameters` takes none.
- A parameter's rule holds at most one of: `values`, the texts, numbers or booleans it may be; `minimum` and `maximum`, either or both, for a number; `maxLength`, for a text, in UTF-16 code units; or `fields`, for an object, whose fields follow the same rules.
  A rule with none of them, `{}`, takes any value.
- The build refuses an unknown field, and these methods and domains, which the host keeps from every module:

| Refused | Why |
|---|---|
| `Page.navigate`, `Page.navigateToHistoryEntry`, `Page.reload`, `Page.setDocumentContent`, `Page.resetNavigationHistory` | They load, replace or rewrite a document; navigation goes through the bridge and the controls, where the origin check runs. |
| `Page.setInterceptFileChooserDialog`, `Page.disable` | The host refuses file choosers through the page domain, which stays on. |
| `Page.handleJavaScriptDialog` | Only the person answers a [box a page opens](#boxes-a-page-opens). |
| `Page.setDownloadBehavior` | The host decides on [downloads](#downloads). |
| `Page.close`, `Page.crash` | The host owns the view's lifetime. |
| `Network.setRequestInterception`, `Network.continueInterceptedRequest` | They rewrite requests past the origin check. |
| `DOM.setFileInputFiles`, `Input.dispatchDragEvent` | They hand the page files from the person's disk, which only the person chooses. |
| `Input.setInterceptDrags` | It hands the module's runtime part the person's drags, with the paths of files dragged from their disk, and keeps the drop from the page. |
| `DOM.getFileInfo` | It reads the path on the person's disk of a file the page holds. |
| `Input.setIgnoreInputEvents` | It makes the page ignore the person's mouse, keyboard and touch input, so the module's runtime part can lock them out of the page. |
| `Network.setUserAgentOverride`, `Emulation.setUserAgentOverride`, `Emulation.setNavigatorOverrides`, `Network.setExtraHTTPHeaders` | They change the [browser a site sees](#the-browser-a-site-sees), or add headers to every request, that one's among them. |
| `Target`, `Browser`, `Fetch`, `Security` and `Debugger` | Target reaches other pages and sessions; Browser controls the whole engine, its downloads and its permissions; Fetch rewrites and answers requests past the origin check; Security accepts certificate errors; Debugger stops the page, which only the person does, in its [developer tools](#developer-tools). |

- A declared key's `name` is a lowercase letter followed by letters and digits, once in the file; it is what the `Key` event holds.
- `keys` lists its keys on Windows and Linux, and `macKeys` on macOS where they differ, such as `Mod+BracketLeft` for a key that is `Alt+ArrowLeft` elsewhere; without `macKeys`, `keys` hold on macOS too.
  Each is in Noldova Desktop's key format, as [MODULES.md](MODULES.md#commands-and-keys) writes it, and appears once among a platform's keys.
- A declared key follows a default key's rule, so typing and editing never leave the page: it needs `Mod`, `Ctrl` or `Alt`, or is a function key, and it is never a key that editing or the operating system owns.
  A loading key follows the same rules, but may also be `Escape`, with or without `Shift`, since a page takes it back once it has loaded.
- A name and a platform's key appear once across `keys` and `loadingKeys` together, with at most 32 names in all, and the `Key` event names a loading key the same way.
- A watched key's keys are one to four of `Space` and the function keys, with no modifier, the same on every platform, and never a key that the operating system or Noldova Desktop holds; letters, digits, punctuation and editing keys can't be watched, so no module can follow what the person types.
  There are at most four watched keys, each named once across the file, and none of their keys is also in `keys` or `loadingKeys` on either platform.
- A declared key goes ahead of the app's shortcuts in its views, so the build refuses one that is one of Noldova Desktop's default keys on that platform, but F6, Shift+F6 and `Mod+Slash` below, and the stop key's default, `Ctrl+Shift+Period`, which is never declarable:

| Platform | Refused as Noldova Desktop's keys |
|---|---|
| Every platform | `Mod+Shift+P`, `Mod+Comma`, `Mod+W`, `Ctrl+Tab`, `Ctrl+Shift+Tab`, `Mod+B`, `Mod+J`, `Mod+Alt+B`, `Mod+Shift+Quote`, `Mod+F6`, `Mod+Shift+F6`, `Ctrl+Shift+Period` |
| Windows and Linux | `Alt+ArrowLeft`, `Alt+ArrowRight`, `Ctrl+PageDown`, `Ctrl+PageUp`, and `Mod+Q`, a default key on Linux only |
| macOS | `Mod+BracketLeft`, `Mod+BracketRight`, `Mod+Alt+ArrowRight`, `Mod+Alt+ArrowLeft` |

- `Mod+Slash`, Show keyboard shortcuts, is a default key a focused page keeps: a pane may declare it, a page gets it while it has the focus, and the shell takes it everywhere else, unless the person binds it to a command.
- F6 and Shift+F6, which move the focus through the window's regions, are default keys a pane may declare: a pane that declares one takes it from the region cycle inside its own views, and the window keeps it everywhere else.
  `Mod+F6` and `Mod+Shift+F6` move the focus through the regions too, from every view, and are refused.
- So a pane declares keys of its own, such as reload and new tab, and never Back, Forward or the tab keys, which stay Noldova Desktop's.
  A pane that has [`history`](#back-and-forward-in-a-pane) takes the keys for Back and Forward without declaring them.
  Another pane's pages reach Back and Forward as places the view adds to them with `recordPlace`, showing the page `onPlaceShown` names, and the tab keys move between the tabs in Noldova Desktop's own tab row, where a browser's pages are tabs.
  Pages keep `Escape`, a typing key.
- A declared key the person later binds to a command, or a module's default key, is that command's while it holds the key: the app's shortcuts go first in the view too.
- The build refuses `webViews.json` in a module without a window part, which opens its views; the hosts read the file again from the declarations and refuse the same methods and keys.

## Saved web pages

From this computer, a saved web page can load only the file itself and pictures and styles from its own sibling `<name>_files` folder.
It can load pictures and styles from the web as other pages do.
Scripts and fonts stay blocked.
Reloading or restoring a saved page can show new content at the same location after an editor replaces it.
This relies on blocking scripts, including inline scripts, and limiting local resources to that page’s pictures and styles.

The main process reads `savedPageProfile` from the installed module's `webViews.json`.
Only the designated browser module can open, restore or choose files in that profile.
Leaving out the field disables saved pages and keeps web links working.
The build rejects a malformed profile key.
If the installed declaration contains one, the host logs it once and disables saved pages.
Profiles are created on demand.
A valid key that differs from the view's profile is reported once when the first file opening is refused.
An app without a designated browser ignores the field.

For a file opened from the system, the main process supplies the browser module with a display address containing just the file name and a new document instance as the third argument of `openBrowserLink`.
The view and its history use the file name as the title while the page loads, if it has no title or if the file cannot open.
Use that instance for one tab in the receiving window.
An unused file offer expires after 30 seconds.
When the system delivers several files together, each tab that takes its file restarts the timer for the remaining files in that delivery.
Other deliveries keep their own timers.
The id alone gives no access.
The main process keeps the path and checks the tab, saved session and profile.
A module that ignores the instance cannot open the file.
HTTP and HTTPS links still use the first two arguments.

The same tab can reopen a saved page after a restart when its session has protected storage.
The host checks the file again when the tab opens, wakes, reloads or returns to the entry in its history.
When a site has answered and its document is about to replace the previous one, Back and Forward wait up to one second for that change, to a saved page and to any other.
After the wait the host checks the destination the history then has, and moves there if it is still allowed.
A second press in the same direction during the wait and that check makes no move of its own, and its call returns the answer of the first.
On Windows, restoring a file outside the person's home folder after a restart requires the same file number and creation time as when the tab last loaded it.
If an editor replaced it since then, the person must choose it again.
Links to sections keep the section in the displayed address and in the tab's history.
A missing or unreadable file leaves the tab open with a notice.
Copies, recently closed tabs and tabs moved to another window keep the display name and their web history but require a new choice for each saved page.

Call `chooseBrowserFileAsync()` from the notice in the focused window to let the person choose a saved page in the system dialog.
The caller supplies no path or starting folder.
The answer belongs to this request and gives the display address and a fresh instance, or `null` if the person cancels or the host refuses.
Open that instance in a new tab in the same window.

## Files for a page

A module whose `webViews.json` says `"fileUploads": true` lets a person give its views' pages files.
Without it, the host refuses every file chooser and every dropped file, as [its defaults](#the-hosts-defaults) say.

- A page gets a file only through the person's own choice, drop or paste, never through anything an agent sends.
  A file chooser opens only on the person's own new press in the view within the last 5 seconds: not on a script's call, a key held down, or input a tool sends.
  One press opens one chooser, and a pop-up's page gets none.
  Another press on a field whose chooser is open, such as a double click, does nothing and isn't told as refused.
- The system's window for choosing files opens over the app's window, one at a time for a window, and offers what the page asks for: one file or several, or a folder, and the kinds of files its `accept` names, with "All files" beside them.
  When the page names a kind the host doesn't know, the window offers every file.
- The page gets the files' names and content, never where they are on the disk; a folder's files also have their places inside it.
- Before a page gets a folder, the host asks the person, names the folder and the site, and says how many files it holds; "Cancel" is the default.
  The site is the one of the frame that asks, and a frame without an address of its own has the site of the page that made it.
  A frame that has no site at all, such as a sandboxed or a `data:` one, gets no folder: the view raises `RequestRefused` with `folderWithoutSite`, and the module tells the person why.
  A folder that holds no files, more than 10,000 files and folders, or a link to a place outside it isn't given, and the person learns why.
- After the choice the host checks again: the page gets nothing when the view closed, an agent took control, the page moved on, or its field asks for something else by then.
  The system's window stays open when its view closes, since the engine can't close it; its choice then reaches no page, and the app's other file windows wait until the person closes it.
- When the person cancels, the field keeps what it had, and the page gets the `cancel` event.
- Once a page has what the person chose or dropped, the view raises `FilesGiven`, once for each choice or drop, so the module can take away a line that says the page got nothing.
  A cancel, a refused chooser and a refused drop raise none.
- A dropped file reaches the page, in all of its frames, unless an agent controls the view.
  A dropped folder never does: the view raises `RequestRefused` with `droppedFolder`, and the module tells the person to use the page's own button for folders.
- While an agent controls the view, a file chooser and a dropped file are refused as in a view that takes none, with `RequestRefused` and `fileChooser`.

## Copying from a page

A page's own copy button works without a question and without a declaration.

- With `navigator.clipboard`, a page's script may put text, HTML the engine cleaned and pictures on the clipboard within 5 seconds of the person's own new press in the view.
  The press must be in the frame that copies: a press in the page gives a frame in it nothing, and a press in a frame gives the page around it nothing.
- No agent may control the view, or have sent it input in the last 5 seconds.
- Raw formats and reading the clipboard stay refused unless the person [allows the page to read the clipboard](#asking-the-person-for-a-page), and every such copy in a pop-up stays refused.
- A copy that is refused raises no event: the console of the view's page says so, and a copy refused in a pop-up says nothing.
- A page that asks `navigator.permissions` about `clipboard-write` reads `granted`, so it tries; each copy is still judged by these rules.
- The older `document.execCommand("copy")` asks the host for nothing, so these rules don't reach it, a stated limit.
- Two frames with the same address, such as two `about:srcdoc` frames, count as one: a press in one also counts for the other, a stated limit.
- A touch in a frame of another site never counts, since the host gets no event for it, so a copy button there works with a mouse or a key only, a stated limit.

## Sound that starts by itself

A module whose `webViews.json` names `Autoplay` among its `permissions` lets a page start its sound without a press, on the sites where the person wants that.
Without it, [the host's default](#the-hosts-defaults) holds for every site.

- The person's choice for a site is kept with its other permissions, and `setPermissionAsync` sets it; no page can ask for it and no question is shown.

  | Setting | What it does |
  |---|---|
  | `Ask` | The sound starts by itself on a site the host has learned; this is the setting of a site without one. |
  | `Allow` | The sound starts by itself. |
  | `Block` | The sound waits for the person's press, also on a learned site. |

  While the kept permissions can't be read, every site waits for the press, except one the person chooses a setting for meanwhile.

- The host learns a site, its subdomains with it, once a page of it was audible for 7 seconds after the person's press in that page, while the site's setting is `Ask`.
  Pauses, and sound the host silences, don't count and don't start the time again.
  The time starts again when the site's setting changes or its data is cleared, and ends with another page, the view's close and input from an agent, until the person presses in a new page.
- The host keeps the learned sites in the profile's folder, at most 1,000, the last used ones.
  It sends them nowhere and has no call that reads them, so neither a page, the module nor an agent can ask for them.
  `SiteData` clears them with the profile, and `clearSiteDataAsync` clears the one it names.
- The setting goes by the page the view shows: a player inside it, whatever its site, starts as the page does.
- The engine fixes at a view's start whether its pages may start their sound, so the host decides it by `startAddress`, or for a view that comes back by the page it showed.
  An empty view, which was asked for no address yet and has no kept session, gets a new engine page for its first address when it shows and that site's sound may start by itself; the address is asked of the site once, from the new page, and the keyboard stays where it is.
  A module that hides its empty view, such as under a page of its own, gets the same in the selected tab for an address the person typed, which it says with `isTyped` and `countsAsPress`.
  While the view stays hidden, the host checks the address that is about to load: its sound may start by itself only if that address was typed too, its site still allows it, the tab is the selected one, and no agent took or asked for the view since it was typed.
  Otherwise the view starts once more without its sound, before the site is asked.
  A hidden view gives this to no link, no address a page chose, none with `keepsAsking` and no tab behind; one that shows follows the rule above.
  A view that started at a site whose sound may start by itself keeps that, and the host silences it everywhere else:
  - Once it starts to load a site whose sound waits, it is silent, also for a redirect to one, and the page it still shows with it.
    Nothing gives the sound back while a load waits, neither a press in the old page, a changed setting nor another load that takes its place; the page that shows then decides, or the old one once the load ended without a page.
  - On such a site a video with sound plays, but silently, until the person's press, and the page may believe it is heard.
- These start with the press, a stated limit, although the site's sound may start by itself elsewhere:
  - a page in a view that was asked for another address first, such as a video site reached from a search page, or that opened with a kept session of another site;
  - a page of a tab that opened behind another one;
  - a pop-up.

### The person's mute

A module lets the person mute a view, such as with a speaker on its tab, and shows which view plays.

- The window part gets a `SoundChanged` event when the page starts or stops playing sound.
  `isPlaying` stays true through a pause shorter than two seconds, and is false for sound that the host silences by its own rules, since nobody hears it.
- `handle.setMutedAsync(isMuted)` mutes the view or lets it be heard again.
  When the mute changes, the window part gets a `SoundChanged` event with `isMuted`; a call that changes nothing sends none.
  While the view is muted, `isPlaying` still tells whether its page plays.
- The mute belongs to the view, not to its page: it holds through a reload, another site and a new engine page, and neither a press in the page nor the host's own rules take it back.
  Letting the view be heard again brings back only what those rules let play.
- It silences the view's pop-ups too, those opened later as well, and ends for all of them together.
- Sound in a muted view teaches the host no site.
- The host forgets the mute with the view.
  For a tab that sleeps, wakes or moves to another window, the module opens the next view with `startsMuted`.

## Asking the person for a page

A module whose `webViews.json` names `permissions`, such as `["Camera", "Microphone", "ClipboardRead"]`, can ask the person whether a page may use them.
Without them, the host refuses each such request.
Location stays refused, without a question.

- The window part gets a `PermissionRequested` event, shows the question itself, and answers it with the handle's `answerPermissionAsync`:

  | Answer | What it does |
  |---|---|
  | `AllowOnce` | Allows it until the page goes to another site or the view closes. |
  | `Allow` | Allows it and remembers that for the site. |
  | `Block` | Refuses it and remembers that for the site. |
  | `Dismiss` | Refuses it this time; the same page is asked about again only after the person's next press in it. |

- Only the view's page itself can ask, never a frame in it, a worker, a pop-up, or a page without a site of its own, such as a sandboxed one.
- A second request for the same thing waits for the question that is open, and the question names only what the person hasn't decided on yet.
- A question ends without an answer when the page goes, the view closes, an agent takes control, or the person sets what the page asks for to `Ask` or `Block`, or forgets it, in the site's settings, also a part it was allowed before; a `PermissionSettled` event then tells the window part to take it away.
  A question stays open when the person sets it to `Allow` there, and the page waits for its answer.
- A page reads the clipboard only after the person's own new press in it, and never while an agent controls the view or right after an agent sent it input.
  Once the person answered, the host checks again that it's the same page and that no agent took part, and gives the page the focus back, which the engine needs before it reads.
- While an agent controls the view, every such request is refused, also for what the person allowed, and only the page's console says so.
  An earlier answer doesn't count in a page an agent has controlled: until the view shows a page the person asked for, which the window part says with `countsAsPress`, the person is asked each time, and a yes holds for that one request and isn't remembered.
  The same goes for a page the view goes back to from there.
  A new view starts without this, so the module passes it on: `navigateAsync` with `keepsAsking` makes a view count as one an agent has controlled, for a tab that is restored or opened from such a view, and for a link pressed in one.
  `keepsAsking` wins over `countsAsPress`, which then counts for a file only.
- A page the person let use the camera or the microphone keeps the view from every agent until the view loads another page: `setControlledAsync` fails as `DevicesInUse` with a message for the agent.
  The host loads such a page again by itself only when the person [takes the device back](#taking-a-camera-or-a-microphone-back), since that ends their call, and the engine doesn't tell it when a page stops using them.
- When a page gets what the person allowed earlier, the view raises `PermissionUsed`, so the module can show it, also for a page behind another tab.
- The engine takes one answer for a request of the camera and the microphone together, so the host refuses it without a question when the person blocked either.
- `permissionsAsync`, `setPermissionAsync` and `clearPermissionsAsync` read, set and forget what the person chose for the sites of a profile, so the module can show it and the person can change it.
  A change to `Ask` or `Block`, or forgetting the choice, also ends an earlier `AllowOnce` and [takes back](#taking-a-camera-or-a-microphone-back) a camera or a microphone a page already has.
  The choices belong to the profile, hold after a restart, and go with `clearProfileAsync`, unless the [kinds](#clearing-a-profile) it names leave out `Permissions`.
  A file that makes no sense counts as empty, and one the host can't read at that moment is never written over; both leave a line in the log.
- On macOS, the system asks the person once itself whether the app may use the camera or the microphone, after the person allowed the page; Windows has a switch for it in its settings.
  When the system says no, the page is refused, and the view raises `RequestRefused` with `systemPermission`, so the module can say where to change it.

A page that looks first whether it may use something reads yes only where the person allowed it, and no in every other case, since the engine can't tell a page that the person will be asked.
One that gives up at the no never asks, so a module should let the person allow a permission for a site themselves; the page reads yes once it's loaded again.
In a view an agent has controlled, loading it again isn't enough: the page reads yes only once the person loads an address themselves, with `countsAsPress`.

### Taking a camera or a microphone back

When the person sets the camera or the microphone of a site to `Ask` or `Block`, or forgets the choice, the host loads every page of the site in that profile again that it let use the device, since the engine has no other way to end it for one site.

- `setPermissionAsync` and `clearPermissionsAsync` answer once the devices have ended in every such view, however long that takes, or once the view has closed, and each such view raises `DevicesEnded`, so the module can say so.
- Only a page the host let use the device since it was loaded is loaded again, whether it still uses it or not, which the engine doesn't tell.
  Other sites, other profiles and the site's other tabs stay as they are, and so does a page that only read the clipboard.
- The page leaves at once, without being asked whether it may: an empty page with its title takes its place first, so the device ends even while the site doesn't answer, and the site's page then loads as with a reload.
  The address, the history and the page's own `history.state` stay; what the person typed in the page is lost, and it can start at its top.
- The page of a sent form asks the person before it [sends the form again](#reloading-the-page-of-a-sent-form), as with any reload.
- When another load is already under way, or the person starts one at that moment or while the host waits, that load goes on instead, with the same second to take the page's place.
- A page that hasn't left after a second has stopped responding.
  The host then ends its process and loads the page again, and with it every other tab whose page ran in that process.
  A tab that was on its way to another address the host loads for it goes there instead.
  A page of a sent form, and a tab whose load under way sends one, raise `Crashed` instead, so no form is sent again, whichever tab it is in.
- To keep that from a tab in which the person was typing, the host first asks a page that shares its process whether it answers, and ends the script that runs in it when it hasn't after a second.

### What the person is told of a refusal

- `RequestRefused` with `permission` comes only for a request the person caused: within 5 seconds of their own press in the frame that asks, with no agent controlling the view or having sent it input in the last 5 seconds.
- Any other refused request, such as one a page makes while it loads or on an agent's click, raises no event.
  The page gets its refusal as always, and its console says what was refused, for the same request and site at most [once a second](#limits) until the person's next press.
- A request for lasting storage, `navigator.storage.persist()`, never raises the event, since the person can do nothing about it and the page goes on without it.
- `systemPermission` always comes, since the person can change it in the system's settings.

## Links that open an app

A link such as `mailto:`, `tel:` or one of a meeting app's own isn't a page, so the host refuses it as [any other address](#a-refused-page-navigation).
A module whose `webViews.json` says `"appLinks": true` lets the person's own press on such a link open the system's app for it.

- `mailto:` and `tel:` open their app at once when the person pressed that very link in the page that is open, since the app only starts a message or a call that the person still sends or places.
  After a press anywhere else in the page or in a frame, by a redirect, or where the host can't tell, they ask like any other link.
- Any other scheme asks each time: the window part gets an `AppLinkRequested` event with the page's site and the app's name, shows the question itself, and answers it with the handle's `answerAppLinkAsync`, `true` to open the app and `false` not to.
  No answer is kept, so the next link asks again.
- The host looks again when the person answers: when another app would open the link by then, it opens nothing and asks for that app instead.
- One link is followed in a view at a time; a newer one takes its place.
  A link ends when its page goes, another load starts, the person stops the load, the view closes, or an agent takes control or sends input, and a link that ended opens and asks nothing; when its question was open, an `AppLinkSettled` event tells the window part to take it away.
  The host checks this right before it opens the app.
- When the system knows no app for the link, or doesn't open it, the view raises `RequestRefused` with `appMissing`, so the module can say so.
- Nothing but the person's press on the module's own button opens another app, mail and phone links as above aside.
  The module sees to it that this press belongs to one question from its start to its release: it draws a new button for each question's `id`, takes it away with `AppLinkSettled`, and doesn't count the repeats of a held key, so a press begun before the question, or on the one before it, opens nothing.
- Only the person's own press in the page's document that is open then asks, within 5 seconds, and each press once, so after `false` the page asks again only once the person presses in it anew.
  The host forgets the press at each new document, at an agent's input, and as an agent's control starts and ends.
  A press in a frame can make the page around it ask, but never open an app by itself.
  A link in a frame, a script without a press, a page without a site of its own and a pop-up open and ask nothing.
  An agent's press never does either, nor does any press while an agent controls the view or within 5 seconds of its input.
  Each refused navigation raises `NavigationRefused`, as without `appLinks`, and a refused redirect raises nothing.
- A redirect of a navigation the page started counts as the page's own link, as long as that navigation loads and its press counts.
- A new window counts only when the person pressed that very link in the page, since the engine doesn't say which frame asked for one.
  A script's `window.open` for such an address opens nothing, a stated limit: within 5 seconds of the person's press the view raises `RequestRefused` with `newWindow`, and otherwise the request goes the way of every [new window](#new-windows), as `NewWindowRequested` or `RequestRefused`.
- The log names a link's scheme when the system doesn't open it, never its address, which can hold a name or a secret.

These schemes never open an app and never ask:

| Scheme | Why |
|---|---|
| `http`, `https`, `ws`, `wss`, `ftp`, `about`, `blob`, `data`, `filesystem`, `javascript`, `view-source`, `devtools`, and every one that starts with `chrome` | They belong to the browser; the checks for pages judge them. |
| The app's own, and any the system opens with this app | The link would come back to the app past the checks for pages. |
| `file`, `afp`, `cifs`, `nfs`, `smb`, `disk`, `disks`, a single letter such as `C`, `shell`, `search`, `search-ms`, `res`, `mk`, `its`, `ms-its`, `jar`, `vnd.ms.radio`, `nntp`, and every one that starts with `local+` | They reach files, folders and drives, or programs that open them. |
| `applescript`, `vbscript`, `x-man-page`, `help`, `hcp`, `ms-help`, `ms-msdt`, `ms-officecmd`, `ms-appinstaller`, `ie.http` | They run scripts, commands or an installer, or open a system tool that does. |
| Every one that starts with `ms-settings`, `ms-cxh` or `x-apple.systempreferences` | They open the system's settings. |

## The host's defaults

- Every view is sandboxed and context-isolated, without a preload, Node.js or the window's protocols, credentials or messages.
- The app starts with the engine's feature `NetworkErrorLogging` off, on every system, so the engine sends no server a report about a failed request.
- It starts with `WebRtcHideLocalIpsWithMdns` off too, so a page that uses WebRTC doesn't make the engine look for devices on the local network, and macOS doesn't ask the person to allow that.
  It also looks up no name that another person's browser made up for a call, a random id that ends in `.local`.
  Every other name goes on as before, except one that looks like such an id: five parts joined by dashes, of at most 8, 4, 4, 4 and 12 characters, the third starting with a 4.
  The connection candidates a page gets still hold no local address: every web view, and the window itself, sets the engine's WebRTC policy for that.
- Web views have no shared workers: `SharedWorker` isn't defined, so a site uses its other way.
  The app turns them off at its start, for its own window's pages too.
- Web views have no FedCM, so a site uses its usual sign-in.
- Web views have no `showSaveFilePicker`, `showOpenFilePicker` and `showDirectoryPicker`, so a site uses a usual file field and a usual download, which follow the rules for [files](#files-for-a-page) and [downloads](#downloads).
  The app turns them off at its start, for its own window's pages too.
- Web views have no service workers: `navigator.serviceWorker` isn't defined, so a site uses its other way instead of waiting for one.
  They may come back with full support.
- Web views have no `WebTransport`: a page and its workers find it undefined, so a site uses its other way.
- Web views have no `navigator.setAppBadge` and `navigator.clearAppBadge`, so a site can't change the number on the app's icon.
- For these three, the sandboxed `srcdoc` frame that [the limits](#privacy) name can run its first scripts before this is so.
- A page's own workers run, also in a frame of another site, and so do a worker that another worker starts and a worker from a `data:` address.
- Only a module that declares `webViews.json` beside `module.json`, even with no methods, opens web views.
- A profile is persistent, its cookies encrypted, and never the default session or another module's.
- The host refuses, without asking: device and media access unless the module [asks the person](#asking-the-person-for-a-page), notifications, downloads unless the view [takes them](#downloads), new windows unless the module [takes their requests](#new-windows), file choosers and dropped files unless the module [takes files](#files-for-a-page), authentication prompts unless the module [asks the person](#a-site-that-asks-for-a-name-and-password) in an app without agents, client certificates and nested web views; and it keeps real-time media to proxied routes.
  So a page in a view can't download a file unless the view takes downloads, upload one unless the module takes files, use the camera or microphone unless the person allowed it, use the location or notifications, or sign in through a browser prompt unless the module asks the person: such a request raises `RequestRefused`, one for a permission only [when the person's press caused it](#what-the-person-is-told-of-a-refusal), and the module tells the person and offers to open the page in their own browser.
  A connection whose certificate isn't trusted is refused too, for a page, a frame, a request, a socket and a pop-up alike, and reported as `RequestRefused` with `certificate`; only in an app without agents can the person [open such a page anyway](#a-certificate-that-isnt-trusted).
- A view of a module that doesn't [take files](#files-for-a-page) refuses every file chooser and every dropped file in all of its frames, also those of other sites, and so do its pop-ups; the view raises `RequestRefused` with `fileChooser` for its own, once for each drag over a frame.
  While the person drags a file over the page, the pointer shows that it can't be dropped, and the page isn't told of it.
  A drag that starts in the same frame of the page is the page's own and goes through, also when it carries a picture as a file, and so does a picture the person pastes.
  The host refuses every drop it can, but an app shouldn't count on this refusal as a protection.
- A page is told the look the app shows, light or dark, as `prefers-color-scheme`: the one the person chose in Settings, or the computer's while the app follows it.
  A change reaches the open pages at once, without a reload, and an app that starts tells its first page the look it last showed.
  The engine has one such look for the whole app, so its own menus, and on macOS the system's dialogs and the window's frame, take it too.
- A page plays no sound before the person has pressed or typed something on its site in the view, as in an ordinary browser, unless the site may [start its sound by itself](#sound-that-starts-by-itself); a video without sound still starts by itself.
  The engine refuses such a sound, as `NotAllowedError`, until the page has had a press or a key.
  An agent's click counts as one for the engine, so the host also keeps the page silent until the person's own: then a page may believe it plays, but nothing is heard.
  Which input is the person's own is judged as [Sites the person uses](#sites-the-person-uses) says, whether or not the module asks to be told.
  A page whose connection broke off after it showed counts too.
  The site's other pages in the same view aren't silenced again, but the engine may still want a press on each.
  A page's pop-up goes by the same list of sites as its view, so one of the site the person pressed on is heard at once, and one of another site isn't.
- The origin check runs on every navigation, whoever starts it, history and redirects included, and on every request of the profile, of every kind.
  By default a page or frame may navigate only to one of the view's allowed origins.
  Passing `true` as the third argument to `setAllowedOriginsAsync` also permits public HTTP and HTTPS pages in that view alone, the frames in its pages and their `wss:` WebSockets to public sites included, since a page such as a shop's takes its payment or sign-in frame from another site.
  In an app with agents a `ws:` WebSocket still needs its site on the list, because nothing but a certificate shows that the server a socket reaches is the site's own.
  Except for [a site on the person's network](#a-site-on-the-persons-network), an unlisted destination must also resolve to public addresses.
  The list and mode change together.
  Changing the mode adds no origin to the list and leaves other views alone unless the call also removes a network site.
  A sign-in pop-up follows its view's list and mode, as each stands when the pop-up asks.
  Permissions and downloads keep their own checks.
  A frame or a WebSocket still waiting for its lookup or its filter when the view returns to the list is refused unless the list allows it.
  Unless the call also removes a network site, a request already sent goes on, as does the page that holds it, until its next navigation.
  A restricted navigation keeps its restrictions through pending lookups, deferred steps and redirects when the view switches to public navigation.
  Omitting the argument or passing `false` returns to the list, revokes pending public navigation and stops a public load.
  For every module, including one that never allows public navigation, a malformed origin list clears the view's previous list and turns off public navigation.
  The call rejects with a `WebViewFailureException` of kind `NotAllowed` so the module knows to send a valid list and wait for success before navigating again.
  Keeping the old list could leave a site accessible after the person revoked it.
  If the main process cannot be reached, the module cannot assume the list was cleared.
  If the runtime disconnects, each view returns to its explicit list until the runtime grants public navigation again.
  The module must wait for the restricted call to succeed before an agent acts.
  If the call fails, block the action.
  Outside the [named network site rule](#a-site-on-the-persons-network), an address on the machine itself or its local network passes only when the allowed origins name it exactly, and the module takes such origins only from the app's settings.
  This rule and the two below that judge a request and a response by their addresses hold in an app with agents; [an app without agents](#an-app-without-agents) opens every address.
- The engine names no page for the code of a worker that another worker starts and for a `data:` worker's code, only the origin that asked.
  Such a request goes out only when a page or pop-up of the profile shows that origin, in itself or in a frame, and every one that does would allow it: its allowed sites, the local network rule and its filter each count, so in a view an agent controls it never gets more than that view's page.
  The same pages judge its redirects and its response, and it's refused once none of them shows the origin any more.
  A page or frame that crashed shows no origin.
  A `data:` worker's code is part of the page, so it needs only such a page, whatever its length, and no filter is asked about it.
  When one of these pages blocks [third-party cookies](#privacy) for the request's site, the request goes without cookies, and its response sets none.
- Every request of the profile, of every kind, a page's own navigation, a frame, a fetch and a WebSocket's handshake included, is also judged by the addresses its host resolves to through the view's profile, before it is sent.
  A [name of the local network](#a-name-of-the-local-network), such as one that ends in `.local`, is refused without a lookup, unless the allowed origins hold its origin.
  Outside the network rule below, when one of them is loopback, private, link-local or unspecified, the request passes only when its host is that address or a loopback name, or its origin is one of the app's local entries, and the allowed origins name it exactly; so an allowed public name that the profile resolves to such an address when the request starts is refused, and its server sees no WebSocket upgrade.
- Every response of the profile, including redirects and same-origin icons, is judged again by the same rule once its headers arrive, by the address the engine connected to, and is refused before the page reads any of it; a refused page or frame shows the not-allowed page, as at the start.
  A known limit: the engine looks a name up again when it connects, and nothing judges that address before the request is sent.
  So a name whose answer changes to a local address after the first judgement gets that one request through to it: its server sees the request, a POST's body included, and only the answer is refused, so the page never reads it.
  The engine's own local network access check would stop such a request before it is sent, but Electron turns that check off for every app and gives no way to turn it back on ([electron/electron#48655](https://github.com/electron/electron/issues/48655)).
  [#95](https://github.com/noldova-com/desktop/issues/95) tracks judging each connection's address before anything is sent.
  For ordinary page requests through a proxy, the host checks only the name because the engine reports the proxy's address.
  For an icon from another origin the host uses the profile to resolve the name and route, then makes a separate request pinned to the address it checked.
  A WebSocket's handshake carries no address, so a WebSocket is judged only by its name, before it is sent: a name whose answer changes to a local address after that connects to it.
  Over `ws:` that is a live socket, so only a site on the list can open one, also in a view open to public pages.
  Over `wss:` the server there must show a valid certificate for the site's name, which a service on the machine or the local network doesn't have, so the connection ends before the handshake is sent.
  A WebSocket's origin, for this and for the allowed origins, is the `http:` or `https:` origin of its host and port.
- A loopback address never passes on a port of the app's own endpoints, the runtime's TCP endpoint and every module's tool endpoint, even when the allowed origins name it.
  The runtime sends those ports to the main process on each change, and gives a tool endpoint's address to anyone only after the main process has acknowledged its port; it takes a port off the list only after its endpoint has closed.
  A runtime endpoint on a Unix socket has no port, and a view can't reach a socket, so it isn't listed.
- The app's shortcuts reach the window when the person presses them in a view, and the keys the module declares reach its window part, as [Keys from a view](#keys-from-a-view) says.

### A site on the person's network

In an app with agents, the browser module can open an ordinary name such as `office.example.com` when the person types it, chooses a bookmark or presses its link.
The name must lead directly to private addresses only.
If the name resolves to private addresses and the route uses a proxy or is unknown, Desktop refuses the opening.
The app's own ports stay closed.
The rules for numbers, loopback and [local names](#a-name-of-the-local-network) stay the same.

- The module marks the person's own choice with `opensLocal`, also when restoring that exact choice.
  The host checks the address again for a reload, a move through history or a restart.
  A redirect from HTTP to HTTPS on the same host and corresponding port keeps the address check.
  A redirect to another network origin needs approval for that exact origin.
  A sign-in can start by redirect, script or form and continue through several public HTTPS pages.
  It can return once to the original origin in the same tab within ten minutes of leaving.
  A form can post back to the original HTTPS site only from the first public HTTPS sign-in origin the site chose.
  Desktop does not forward the form body on a redirect.
- For a link the person pressed, the host checks the press and its destination.
  For a new tab, pass the optional `linkPress` from `NewWindowRequested` once, on the first navigation, with `countsAsPress` and `pageOrigin`, even when the latter is `null`.
  It expires one minute after the press, including time in the queue.
  Never save it or pass it on a retry, a copy, a form or a restored tab.
- The verified page can load its own frames and resources.
  For a resource on the page's own HTTPS origin, a fresh direct lookup can give different private addresses.
  The connection must reach one of those addresses and both connections need valid certificates without exceptions.
  Over HTTP or with a certificate exception, a change from the addresses verified at opening can interrupt the page.
  A pop-up that the page opens to its own network site stays empty.
  Service workers and shared workers are refused.
  Another private site needs the person's approval for its exact scheme, host and port.
  An open tab alone gives no approval.
  The page itself can open a `wss:` socket to its own HTTPS origin after a fresh private lookup and the usual certificate check.
  A plain `ws:` socket to the name stays refused.
  The [lookup limit](https://github.com/noldova-com/desktop/issues/95) above applies here too.
  A certificate confirms the name, not the address the engine finally connects to.
- The fourth argument to `setAllowedOriginsAsync` replaces the view's list of approved network sites together with its ordinary origins.
  An omitted list is empty.
  The person's answer covers agents and requests from other eligible private pages of the profile until revoked.
  An earlier answer for agents alone gives no such approval.
  Unlike an ordinary change of origins, withdrawal ends dependent loads and connections across the profile.
  Desktop closes connections across the profile, which can interrupt requests in unrelated tabs too.
  Wait for the call to succeed before reporting the change.
- An agent needs the exact approval on every hop, including redirects and new tabs.
  On a refusal with `isOnNetwork`, the module can ask the person about the returned origin, set the lists and make a fresh attempt after a yes.
  A failed lookup or an unknown route alone gives no reason to ask.
- An agent cannot take over the person's open network page, even with approval.
  `setControlledAsync` fails with `NetworkReopenRequired`, without an address.
  Leave the person's tab alone.
  The agent can open an address independently in its own workspace page, without the person's profile, sign-in, opener, form or saved session.
  Once control ends, even a network page the agent opened counts as the person's.
  For a new independent navigation from such a workspace page, first navigate it to `about:blank`.
  Wait for the blank document to commit and its load to finish (`State` with the matching load number and `isLoading` false).
  Ask for control only while that document is still current.
  Taking control then clears both backward and forward history.
  A blank page leaves the workspace's own site data in place.

### An app without agents

An app that names no `permissionsModule` ([BUILD.md](BUILD.md)) has no agents, and its views open every address by the engine's own rules, whatever the name leads to: this computer, a router, or a company's site inside a VPN.
It counts for every such app that shows web pages, also one that names no `browserModule`.

- It holds however the view gets there: an address the person typed, a link, a bookmark, the history, a redirect, a new tab, a pop-up, a restored tab or a link from another app.
- A page's own requests aren't judged by where they lead either: its frames, pictures, scripts, fetches and WebSockets.
  The engine's permissions `local-network`, `loopback-network` and `local-network-access` are given without a question.
- A view that isn't open to public pages still opens the sites on its list alone, and only those get its WebSockets.
- No lookup decides whether an address may open, so a name that isn't found, or any address while offline, shows the engine's own error, with a `LoadFailed`.
  The host still looks a name up for two things of its own: to keep an answer out of the [cache](#the-http-cache) unless the name leads straight to a public address, and to fetch a page's icon.
  An answer whose name isn't found then, or that says no address and isn't a stored one, isn't kept either.
- A page's icon opens wherever its name leads too; one from another origin still needs a direct route.
- One limit stays: the ports of the app's own endpoints, [the runtime's TCP endpoint and every module's tool endpoint](#the-hosts-defaults), are closed to every page.
  On exactly those ports the host refuses `localhost`, every loopback address, `0.0.0.0` and `[::]`, and every name, also one of a public site, since a name can lead to this computer at any moment.
  An IP address that isn't this computer's opens on them as on any other port.
  It goes by the address alone, before anything is sent, so no proxy, stored answer or later change of a name gets past it.
- While the main process doesn't know those ports yet, or again after the runtime has gone, it can't tell them from others.
  A request to a name or an address of this computer then waits until it does, and one to another IP address goes on; when the ports can't be read, the ones that waited are refused.
- The host asks about the ports once more as the last step before a request is sent and before its answer reaches the page, also for a worker's request and an icon, so a port that joins the list meanwhile is closed to them too.
  A page refused then raises `NavigationRefused` with `isAppPort` as well.
- What this leaves open: a site can ask a device on the person's network, or a program on this computer, for something, and no question comes first.
  Other browsers may ask the person before a public site reaches a device on their network; here only macOS itself may ask, once for the whole app.
  A site whose own name leads to the device may read the answer too, any other site only where the device allows it.
- One port of the app isn't on the list: on macOS, handing over an update opens one for a moment, which answers `404` to everything that doesn't bring its secret.
- An address with a user name or a password in it, such as `http://name:password@router/`, opens and signs in as the engine does it, however the view gets there; an app with agents refuses it.
  Only a page of its own opens so: the engine itself loads no picture or frame with a name and password in its address into a page.
  The engine's own warnings, which it writes to standard error, leave the name and password out too.
  The host takes both out of everything it passes on: a module, its events and answers, a view's history and the one kept for the next start get the address without them, and so do the runtime and the log.
  One gate, `WebViewEngineGate`, stands between the engine and the rest of the host: every method's answer, every event, every error and every object the engine gives pass through it, and every address in every text loses them there, so a method or an event added later needs nothing of its own.
  That holds for the [engine's protocol](#the-relay) too, in each declared method's answer and each declared event, where the `Authorization` header of a sign-in is left out as well: `Basic`, `Digest`, `NTLM` and `Negotiate`, not a token that a page sends.
  One function cleans every text, whether it is a value, a field's name, an entry of a list of names and values, or the raw text of headers, and a field whose cleaned name another one already has is left out.
  `Resources.wholeEngineMembers` lists what the gate passes on whole: a request before it is sent and a new window, which the host cleans in the same class and signs in with, the app's own saved pages, and what the host's own scripts answer.
  A request's and an answer's headers stay whole too, since the engine gets them back, and no module gets them.
  The window's `<webview>` element and the events the engine raises on it hold the address without them too; the element's own methods are the engine's, answer with the whole address, and are no module's to call.
  In a page's title, a link's text, the text the person selects and the text of a box a page shows, each address loses its name and password; the page itself keeps them.
  Each load has its own: two views that open one address with two accounts sign in with their own ones, and the next load of that address has none.
  For a [new window](#new-windows) that a page asks for, `form` names them, and the module hands it back; without it the address opens without them.
  A module gets no such name for a link or a picture of the [context menu](#a-views-context-menu), so an address it opens from there opens without them, a stated limit.
  An entry of the kept history whose state still held them comes back without its scroll position and form texts, and asks for the sign-in again after a restart.
  A page's icon is asked for without them, also where the page's own icon address holds them, and the icon's site gets no `Authorization` header.
  A link from another app goes to the running app through the hand-over of its start, never through a file, and the module gets it whole, once, to open it: keep it nowhere.

In an app with agents the allowed origins and the [network rule](#a-site-on-the-persons-network) apply instead.

### A certificate that isn't trusted

A router's or a printer's own `https:` page often has a certificate that nobody this computer trusts has signed.
In [an app without agents](#an-app-without-agents) the person can open such a page anyway; an app with agents refuses it, for the person and for an agent.

- The page isn't loaded, and `LoadFailed` says why: `certificate` is `Untrusted`, `Expired`, `WrongName` or `Other`.
  When the person may go on, it has an `id` as well.
- The module shows the person what is wrong and names the site, with the way back first.
  It says that the connection isn't private, so that others may read and change what the person sends and sees, and why, from `certificate`; the site's name has its port when that isn't the default one.
  Once they press its button to open the page anyway, the window part calls `view.openUntrustedAsync(id)`, and the page loads again.
  Only the window part has this method, and it answers `false` once the view shows something else.
- The choice holds for that site, its port and that certificate, in every view of the module's profile, until the app ends.
  It is in memory only.
  Another certificate of the same site fails with a new `LoadFailed`, and another profile has its own choices.
- [Clearing the `Permissions`](#clearing-a-profile) forgets the choices, and so does `clearPermissionsAsync`, for one site or for all of them.
  When the person opened such a site there, it closes the profile's connections too and answers once that is done, so a load or a download that is under way in the profile ends.
- `isStrict` says that the site told browsers never to open it with such a certificate (HSTS); it has no `id`, so there is no way on.
  The host asks the engine for that before each such page, without sending anything, and counts a site it can't tell this of as strict.
  A certificate that was withdrawn, or one with an error the host doesn't know, has no `id` either.
- `State` has `isUntrusted`, true, for every page of that site from then on until the app ends, also after a reload, Back or a clearing: show it as not secure the whole time.
- Only a page of its own can bring the choice up.
  A page's frames, pictures, scripts and requests to another such site fail, also when the person opened that site in a tab; those to the page's own site, port and certificate go through.
- What stays refused, as stated limits: the page's own `wss:` sockets, since the engine can't take one with such a certificate; its icon; its service workers; and a [pop-up](#pop-ups) of the site.

### A site that asks for a name and password

A router's page, a printer's or a company's own site can ask for a name and password through the browser itself, with the status 401 (HTTP authentication), and so can the network's proxy, with 407.
In [an app without agents](#an-app-without-agents) a module whose `webViews.json` says `"signIns": true` asks the person for them; an app with agents refuses every such request, for the person and for an agent, as does a module that doesn't declare it.

- The window part gets a `SignInRequested` event and shows the question; it answers with the handle's `answerSignInAsync(id, name, password)`, or with `null` for both when the person cancels.
  Only the window part has the event and the method, and the method answers `false` once the question is gone.
- The question names who asks: `host` is the site's own, or the proxy's when `isProxy` is true.
  `isSecure` is true only when the site that asks has an `https:` address and the person didn't [open it despite its certificate](#a-certificate-that-isnt-trusted); after a redirect that is the site it led to.
  For a proxy it is always false, which means that the host can't tell how the way to the proxy is protected, so a module says "proxy" with the `host` and makes no claim about the connection.
  `isRetry` says that the site didn't take the name and password before.
  The text a site sends with its request is never told, since the site can write anything there, such as another site's name.
- The person is asked for the page itself, for a request or a frame of the page's own site, and for the proxy.
  A frame of another site and any other request to one, such as a picture or a script, are refused without a question, as it could pass for the page's own; the person can open that site as a page.
  A request counts as the page itself only when it is the load the view is on, redirects included.
- A view has one question at a time.
  The requests of a page that need the same name and password wait for the same answer, a request for another is refused meanwhile, and the page's own question takes the place of a part's.
- In a view that isn't shown, the page's parts are refused without a question, and the page's own question waits.
  The module shows it in that view's tab only, never brings the tab to the front for it, and empties its fields when the person leaves the tab.
- After the person cancels, the request goes on without a sign-in, so the page usually shows what the site or proxy sends then, and that can be an error.
  Neither that load nor anything in the page asks for the same site or proxy again, whatever text it sends, until another page shows; a new load, such as a reload, may ask for its page again.
- A question ends with a `SignInSettled` event when another load starts, the page's own question takes its place, the person stops the page, an agent takes control, the profile's [`SiteData`](#clearing-a-profile) is cleared or the view closes.
  An answer that comes later is dropped.
- The host writes the name and password nowhere: not to the disk, a log, an event or the runtime part.
  The engine decides how long it uses an accepted one again in that profile, and clearing the profile's `SiteData` also clears the engine's store of them (`clearAuthCache`).
  A private or other profile has a store of its own.
- What stays refused, as stated limits: a sign-in in a [pop-up](#pop-ups), and one of a socket.

### A local address a page leads to

A page can lead its own tab, a pop-up or a new tab to this computer or its network, which many sign-ins need: a tool waits at an address such as `http://127.0.0.1:1455`, and the sign-in's site leads back to it.

- A new tab a page asks for is the module's to open, with `handle.navigateAsync(url, { pageOrigin, form })`: `pageOrigin` is the `origin` of the [new-window request](#new-windows) and `form` its `form`.
  A server at an IP address, at `localhost` or at a [name of the local network](#a-name-of-the-local-network) then gets the request as other browsers send one of another site's page: with `Sec-Fetch-Site: cross-site` and without the cookies it marked `SameSite=Strict`, and for a sent form also without those that aren't marked `SameSite=None`.
  That holds after a redirect and for a reload too; a page of the same origin counts as `same-origin`.
  Another port of the same host counts as `cross-site`, though other browsers call it `same-site` and send its Strict cookies.
  A sent form names the page's origin in `Origin`, and `null` once a redirect left an origin or when `pageOrigin` is `null`.
  Hand over `pageOrigin` for every address a page chose, also a public one, since it may lead on to this computer.
- A redirect from an address on the internet to such an address always counts as another site's request, whoever opened the first address: the person, a page, a restored tab or a module that left `pageOrigin` out.
  So such a redirect leaves out the Strict cookies too where other browsers send them: from an address the person typed, and from the sign-in site a local tool's own page opened when that site leads straight back.
- An address that a site led the view to counts as that site's request again whenever the view returns to it, by Back, Forward, Reload or another page's own way back, and in a restored or copied tab.
  A page of that address's own origin that links or goes back to it counts as that origin's, since it can ask for the address itself anyway.
- The host can't tell that another name leads to this computer or its network, so a request to one is sent as the engine sends any site's.
- In a tab, a load of a port of the app's own endpoints is stopped and the page stays, so a page can tell such a port from one where nothing listens.
  A pop-up led there shows the engine's error page, as at a port where nothing listens.
- This rests on the engine, so a move to a new Electron also runs `web-view-local.spec.ts` and `web-view-network.spec.ts` on macOS and Windows, which a pull request's checks don't.

### A name of the local network

A device at home often has a name, such as `nas` or `printer.local`.
These are the names that nobody owns on the internet: a name without a dot, and one that ends in `.local`, `.home.arpa`, `.internal`, `.lan`, `.home` or `.localdomain`.

- In an app without agents such a name opens like any other address.
- In an app with agents the host refuses it before any lookup, unless the allowed origins hold its origin, as for a local entry of the app.
- On macOS, the first lookup of a name that ends in `.local` makes the system ask the person whether the app may find devices on local networks.
  In an app without agents a page can bring that question up too.
- A known limit: two networks can each have a device with the same name, and to the engine both are one site, with the same cookies and storage.

## Sign-ins the system protects

The engine encrypts what sites save, such as sign-ins, with a key the system keeps: in the Keychain on macOS, in the desktop's keyring on Linux.
A start can fail to get that key, as when the keyring stays locked, the person refuses it, or no keyring runs.
Noldova Desktop then sees to two things, for every app with web views; no module has a part in it, and an agent can't choose.

**A start never costs a person their saved sign-ins.**

- Where a profile holds sign-ins that a protected key encrypted, the main process waits for that key before the profile's first session opens, however long the person takes.
  Where this start can't open them, the profile's sites open in a temporary session, which is only in memory.
  A profile without such sign-ins waits for nothing and opens as always.
- The choice is made once for each profile and start, and it holds for all its views, pop-ups and restored views.
  A key that comes later counts from the next start.
- In a temporary session, sites know nothing of the person and keep nothing after the start.
  Their other saved data, such as local storage, is away for that start too, and comes back with the next start that gets the key.
  The permissions the person gave sites hold and are saved as always, and the kept sessions of views stay as they are, except one whose view opens with `startsFresh`, which is dropped, and what the module has taken out of them.
- `clearSiteDataAsync` and `findStoredSitesAsync` fail with `Unavailable` there, since they'd have to open the kept session.
  Clearing the whole profile empties both sessions, and the next start is a usual one again, also without a key.
- On Windows the engine makes a new key where the old one is lost, so there is no temporary session.
  A keyring or Keychain that was reset has a new key too, and what the old one protected is lost.

**A line above the page says what the person has to know.**

- **Saved sign-ins can't be used:** the line shows at every start with a temporary session, with the first site it opens.
- **New sign-ins aren't protected,** only on Linux, where the engine uses a fixed key without the keyring's: the line shows with the first site that a view opens in a start, once the keyring has answered.
  It tells two cases apart: a keyring runs but gave no key, or none runs.
  The main process goes by whether the keyring's name has an owner on the session bus, asked with `gdbus`; where it can't ask, a desktop that comes with a keyring counts as one that is locked, and another as one without a keyring.
  Each case shows once, not at every start: the device state keeps the case last seen, and the line shows again only after the case has changed.
- The line takes its height from the page and gives it back when the person closes it, and it doesn't show over a page in full screen.
- A person who starts the app with `--password-store=basic` chose to use no keyring, so nothing is said of new sign-ins.
  Sign-ins that a keyring protected before can't be used in such a start, and the line says so; they open again in a start without the switch.
  An app's real-app tests on Linux start with it, so that the line doesn't change what they measure.

On Linux the app starts with the engine's feature `DbusSecretPortal` off: the engine would ask the desktop's portal for a second key it doesn't encrypt with, and a person who cancelled the keyring's dialog would get a second one.
The feature stays off at an engine upgrade too: once an engine encrypts with the portal's key, turning it off loses what that key protects.

## Sites while the sandbox is off

An app opens sites only while the engine's sandbox is on, or when the person started it with the switch that allows them without.

- The main process reads once, before it asks Electron for the sandbox, which takes the switch off the command line without turning the sandbox on, whether the app runs with `--no-sandbox`, as an AppImage's launcher starts it where the system refuses the sandbox ([ARCHITECTURE.md](ARCHITECTURE.md#code)).
- While the sandbox is off, no web view loads an HTTP or HTTPS address, whoever asks: an opening navigation, a kept session, an address the person typed or a link from another program.
  The navigation loads nothing, and Desktop shows a notice over the view that says why, above the module's own [layer](#layers-over-a-view).
  The navigation answers once the view goes to `about:blank`, which takes the notice away, or closes.
  A kept session stays as it was, so a later start with the sandbox brings it back.
  The notice shows even while the module hides the view, as it may until a page loads, unless the module shows another view of the same pane.
  Where the system has `dpkg`, the notice offers the app's releases page for the Debian package, which keeps the sandbox on; elsewhere it names the system setting.
- **The switch:** started with `--open-sites-without-sandbox`, the app opens sites though the sandbox is off.
  A harmful page that breaks out of the engine then has all the rights of the person's account, so the switch is for tests and for systems that can't offer a sandbox at all, and the notice doesn't name it.
  It has a name of its own because the AppImage's launcher adds `--no-sandbox` itself, without asking the person.
  The main process reads it once, at the start it was typed for: an update's restart passes on only the app's folders, and a second start with it changes nothing in the app that runs.
  The app's own **Restart** after its main process failed repeats that start, with its switches.
  Nothing in the window, no module and no tool can set it.
  A program that may run commands as the person, such as an agent with a shell, can quit the app and start it again with the switch, as it can already do whatever the person's account may, so the switch adds no right to it but isn't a barrier against it either.
- An app whose tests run it on Linux with `--no-sandbox`, as Playwright starts an Electron app by default, and open sites, starts it with this switch too.
- A runtime part's `navigateAsync`, `actAsync` and `sendAsync` fail as `NotAllowed`, with a message that gives the reason and says that only the person can change that, and show no notice.
- The [origin check](#the-hosts-defaults) refuses every site's request as well, so an address that reached the engine another way loads nothing.
- The rest of the app works as always, and so does a view's `about:blank`.

## PDF files

A PDF shows in the engine's own viewer, as the page itself, in a frame or in an embed, and in a page's pop-up.
The person scrolls, zooms, searches, selects and copies in it.

- The viewer is an extension inside the engine, and the origin check refuses every extension address, so the host lets this one in by a rule of its own.
  Its one page loads once for each PDF the engine got, as `application/pdf`, only in a frame right below that PDF's, and never by a redirect.
  A navigation that a page starts to that address is refused before it, from inside a PDF's frame too, and so is a request for it.
  The viewer's own files, and the engine's `chrome://resources/` files it uses, load only for the viewer's frame.
- A module and its agent read nothing of a PDF from the viewer: neither the page's text nor its accessibility tree holds any of it.
  `document.contentType` of the page is `application/pdf`, so a module can say what the page is.
- A view an agent controls gets no viewer, and its PDF stays empty until the page is loaded again after the agent let go.
  A PDF that the person had open before goes as the agent takes the view.
  With changes the person hasn't saved it stays, and so does the view: `setControlledAsync` fails as `UnsavedPdf` with a message for the agent, until the person saves the PDF or leaves it.
  A PDF shown without the viewer's toolbar, as with `#toolbar=0` in its address, has no save button, so the person can only leave it or load it again.
  The host knows a saved PDF by its content, so changes after a save count again, and a save counts once its download was asked for, also when the person then cancels it or the view's rule refuses it.
  A PDF counts as changed while the cursor is in one of its fields, and while its viewer fails or doesn't answer the host within 2 seconds, so nothing typed is lost; the message then says that the PDF didn't answer.
  A stated limit: a PDF that is encrypted with AES, for a password or for limited permissions, comes out different at each save, so once changed it counts as changed after a save too, until the page is loaded again; the message tells the agent so.
  While such a PDF is the page itself, the view's `State` holds `isPdfHidden`, so the module can say why nothing shows and load the page again afterwards.
  A PDF can open the print dialog by itself or by a button of its own, which the host can't hold back inside the viewer, and [no page of such a view may](#printing).
- A PDF in a view the person controls gets its viewer only once the view is shown.
  In a tab behind another it waits, as the page itself, in a frame or in an embed, and opens once the person goes to the tab, so a PDF there that prints itself opens its dialog in front of the person and not over another page.
  The page around it loads as any other, and `State` says that it has loaded while only PDFs wait: another frame that loads still counts, also for [sleep](#a-sleeping-view).
  The title of a PDF that is the page itself is its address until its viewer opens and names it.
  The wait ends without a viewer once an agent has the view, the page leaves, another page takes the view, or the view closes.
  A view an agent asked for and didn't get keeps its PDF waiting, or opens it when the view shows.
  Once the view is shown, `State` says that the page loads until the viewer has.
  A PDF that opened while its view was shown stays open when the person goes to another tab.
- The viewer's download button follows the view's [download](#downloads) rules, also for a form the person filled in, which is saved with what they typed, and for a file attached to the PDF.
  The engine would save those two with a dialog of its own and then refuse to write, which leaves the chosen file empty, so the host turns them into a download.
- A link in a PDF follows the rules of a link on a page: a plain click loads its address in the view, or is refused with `NavigationRefused`, and one for a new tab comes as `NewWindowRequested`.
  A plain click comes with no `LinkPressed`.
- The viewer's print button opens the system's print dialog.
- Known limits: a PDF that a server sends without `application/pdf` as its type stays empty when the engine finds out by itself what it is.
  A PDF that prints itself opens the dialog in a person's view without a press, also in a frame of another site.
  One whose viewer opened while its tab was shown can open the dialog once it has loaded, also when the person is at another tab by then.
  The host goes by the tab and not by the window, so a PDF in the front tab of a minimized window doesn't wait.
  The host's scripts are asked for before the viewer's frame starts, and when the engine takes longer than 2 seconds, they reach the open viewer later.
  A filled-in form saved before that is saved with the engine's own dialog, which leaves the chosen file empty.
  A very low view shows the PDF without the viewer's toolbar.

## Boxes a page opens

A page that calls `alert()`, `confirm()` or `prompt()` waits for the answer, so the host shows the box itself, for every module.
It covers only that view's page, below the address and beside everything else in the window, so the person can go on working elsewhere.

- The box names the site as "example.com says" for `alert()`, and as "example.com asks" for `confirm()` and `prompt()`; a page without a site is "This page".
  The page's own words stand below it, as plain text.
- OK and Cancel take no press in the first half second, neither a click nor a key, so a click the person meant for the page answers nothing.
  Enter in the field of a `prompt()` is OK, and Escape is Cancel.
- From the second box of a page on, it offers "Don't show more boxes from this page".
  The choice is for the whole view and all three kinds, until the person loads a page themselves, with Reload, Back, Forward, a link they press or an address.
  An address counts only when the module says the person asked for it, with `countsAsPress`.
- A page in full screen leaves it before its box shows, and doesn't go back by itself.
  Its box holds the page while the window goes back, and on Linux the engine can then go on sending every press in the window to the page behind the box; so once the document has left, the window makes the view one pixel shorter for two frames, which ends that and which the held page never sees.
- A box closes its page's open menu and takes the focus from the menu or the page, so its keys work at once.
- A view keeps one box at a time.
  Closing the view, Reload, Back and another address always work while a box is open: the page gets "no" for it first, and shows no other box until the next page is there.

The host answers at once, `false` for `confirm()` and `null` for `prompt()`, without showing a box, in these cases:

| What asks | Why |
|---|---|
| A page of a view an agent controls | Only a person answers a box; when an agent takes the view, its open box ends the same way. |
| A page the person doesn't see, such as one in another tab | A box shows only over a page in view; hiding the view ends its open box. |
| A frame of another site, or one without an origin | The box would name the wrong site. |
| A page the person told to show no more boxes | It was their choice. |

- The host reports each as `RequestRefused` with `box` and the origin of the frame that asked, and the page's console says so.
  From the tenth in a row on, a refused box is answered after a tenth of a second.
- What the page writes in a box, the text it puts in the field and the person's answer stay out of the log, the events and the kept session.
- A text is cut at 10,240 characters, the field's too.
- A [pop-up](#pop-ups) shows the system's message box over its own window, with the site's name in it, its text cut to 15 lines and 1,000 characters.
  It has no field, and `prompt()` in a pop-up fails with an error, as in Electron.
- The box is Noldova Desktop's own, so a module declares nothing for it, and no method of the relay answers it.

### Reloading the page of a sent form

A page that came from a form with `method="post"` loads again only by sending the form's data again, which can repeat an order.
The engine starts nothing for such a reload, so the host asks the person in the same box: "Send the form to example.com again?", with **Send again** and **Cancel**, and Cancel has the focus.

- The data goes to the site only after **Send again**, and once.
  After Cancel, and when the page, its address or its rule has changed or the page has gone out of sight while the box was open, nothing is sent and the page stays as it is.
- The person's own Reload always asks, and so does one from the runtime part, as after the person takes a view over from an agent; both return `Started` while the box is open.
  It asks also while the engine's page for a load that just failed still comes in.
  When another page's load is still under way, such as a slow link's, Reload stops that load and then asks.
- A runtime part's Reload while an agent controls the view asks nobody, sends nothing and lets another page's load go on; it returns `NoHistory`.
- The box doesn't count as one of the page's, so the person sees it also after they told the page to show no more boxes.
- A question that can't show, since the view is hidden, such as behind the app's own page for a load that failed, counts as a no.
  The host reports it as `RequestRefused` with `box`, as for the page's own boxes, so the app can show the view and call Reload again.
- When the page has stopped responding, the host ends its running script after the person's yes, so the form can be sent.
  A page that never ends a script again right after stays as it is.
  When the person presses Stop or goes elsewhere before that is done, nothing is sent.
- A form whose answer leads on to an ordinary page needs no question, since that page loads again without the form.

## Printing

The print dialog blocks its page until the person answers it, so the host decides which page may open it, for every module:

| What asks | When the dialog opens |
|---|---|
| The visible page of a view the person controls, or a frame of its site | Always, as in a browser. |
| A frame of another site in such a page, where ads sit | Only after the person has pressed something in that frame; a press in the page or in another frame doesn't count. |
| Any page or frame of a view an agent controls | Never, whether a script or the agent's click asks. |
| A hidden page, such as one in another tab, and its frames | Never, since the dialog would open over the page in front. A frame scrolled out of view in a visible page isn't hidden. |

- A refused `print()` returns at once, and `document.execCommand("print")` answers `false`, so the page goes on.
  The host reports it as `RequestRefused` with `print` and the origin of the frame that asked, and the page's console says why.
- The host keeps no refused `print()` for later, so a page that asked out of sight, such as a receipt that prints as it loads, has to be printed again once it is in front.
- A `print()` of a hidden page is refused when the page asks, also while it loads, so showing the page before it has loaded opens no dialog.
  A `print()` of a visible page that still loads waits for its load, as in a browser, and the whole rule is applied then: when an agent took the page in between, or the page is hidden by then, no dialog opens.
- The runtime part awaits `setControlledAsync` before the agent's first call, and before the first navigation of a view the agent opens, so the rule holds before any script of the page runs.
  When that call fails, the agent doesn't have the view and makes no call in it; a later try may succeed, such as once a busy page answers again.
- While a page waits for its next page's answer, the engine holds back everything sent to the page, the rule too, so `setControlledAsync` doesn't wait for it there (#956).
  The engine runs the rule before any later call of the agent, and the host refuses the agent's `Input` calls, which the engine doesn't hold back, as `Unavailable` until the rule is in.
  The next page then loads before the rule is confirmed, so it opens no dialog, as below.
  An agent that lets go meanwhile costs the next page nothing, since the rule that the page has is the stricter one.
- The host replaces both calls in each page and frame before its scripts run, and judges them in a world of its own, which the page can't read or change.
  A view that gets its kept session back has no page process yet, so the host starts one first, by a load of `http://start.invalid/` that it stops at once and whose request it refuses, and restores the session once the engine has the rule, at most 2 seconds later.
  For this, the engine gives each frame of another process a debugging session, which starts the frame a little later, once the engine has confirmed the rule for that frame.
  When the engine refuses the rule for a frame or takes longer than 2 seconds, the main process logs it, and the frame loads as in a browser, with its scripts, in a person's view, since a payment or sign-in frame must not come up dead; such a frame could open the dialog.
  In a view an agent controls, such a frame loads without its scripts, and when the engine refuses that too within 2 seconds, it stays empty.
  A frame also stays empty when the engine refuses within 2 seconds to keep its file choosers away.
  When one of these two calls gets no answer within 2 seconds, the main process logs which one, and that call no longer holds the frame: the engine takes a session's calls in their order, so the call comes before the one that lets the frame go.
  A refusal that comes later can't hold the frame any more; the main process logs it with the call's name.
  When control of the view changes while the frame waits, the rule for the new owner counts.
  An agent keeps a view in which such a frame starts while it takes the view, since that frame waits for its own rule; a view that holds a frame which loaded with its scripts but without the rule can't be taken by an agent until that frame is gone.
- While the engine hasn't confirmed the rule, a page that loads gets a `Content-Security-Policy` of `sandbox` that allows everything but dialogs, so the engine itself ignores `print()` in the page and its frames, and the main process logs it.
  A PDF gets none, since the engine shows no PDF under such a policy.
  Its `alert()` and `confirm()` don't open either, its console says so, and no `RequestRefused` comes; this lasts until the page is loaded again after the rule has arrived.
- Known limits: a page may still open the dialog when two things come together: the site's own service worker serves it, so its load passes no check of the host and it can't get the policy above, and the engine took longer than 2 seconds to take the rule.
  A script that runs in an isolated world, such as a module's own, calls the engine's `print` itself, and so does the engine's [PDF viewer](#pdf-files), which a view an agent controls doesn't have.
  A page can write the console's line itself and so raise a `RequestRefused` of `print` that nobody refused; it opens nothing.

## Picture in picture

A video can move into the engine's small window, which stays above other programs while the person works elsewhere, whether the site's own button or a module's script asks for it.
The engine asks for a press of the person's, shows one video at a time, and closes the small window with the video's page.

- The view raises `PictureInPicture` with `isOpen` as a video of its page or of one of its frames moves out or comes back, also a video the page keeps out of its document.
  When another video follows, also one of another view or of a view's pop-up, the leave of the first one, if it is raised at all, never has `isAskedBack`.
- The small window's "Back to tab" brings the view's window forward and shows the view's tab; when the person already uses that window with the tab in front, nothing changes.
  The engine doesn't say which button the person pressed, so the host judges by the video, and tells it as `isAskedBack`:

| What the video does as it leaves | `isAskedBack` |
|---|---|
| It plays on, as after "Back to tab" and after the minimize button, which closes the small window too. | `true` |
| It was paused before, so "Back to tab" and closing look the same. | `true` |
| Leaving paused it, as closing the small window does. | `false` |
| It has ended, its page took it back, took it out of the page, wrote itself anew meanwhile or has gone, or its site no longer allows the small window. | `false` |
| An agent's input reached the view within the last second. | `false` |

- A view an agent controls moves no video there: `requestPictureInPicture()` fails with `NotAllowedError`, in the page and in its frames, and the page's console says why.
  A video that gets there another way, such as by a module's script, leaves at once.
  A video the person moved there before the agent took the view stays.
- The host hears the video in the same world of its own as the [print rule](#printing), which the page can't read or change.
  Where no event of the page shows the move, it looks for the video, for 2 seconds and only after a press that can reach the engine's own video buttons: with the mouse, Enter or Space, on a video or on an element that can hide one.
- Known limits: on macOS the small window doesn't stay above another program in full screen.
  A video in a [pop-up](#pop-ups) can move there too, but raises no event, so "Back to tab" brings no window forward.
  A page can pause or play its own video as it leaves, and so change `isAskedBack`.

### The button on a video

In the views of a module with `"videoButton": true` in its [webViews.json](#webviewsjson), the host draws a small button on a video while the person points at it, and a press moves the video into the small window.

- It stands at the top middle of the part of the video on screen, a little below the edge, and shows an icon alone.
  The words "Picture in picture" come beside the icon while the person points at it, and the icon stays in place.
- It goes 3 seconds after the pointer rests, and at once when the pointer leaves the video or the video stops; the next move of the pointer brings it back.
- It comes only on a video that plays, whose part on screen is at least 300 by 170 CSS pixels, and that may move: none on one whose site forbids the small window, on one that is there already, or in a view an agent controls.
  Something fixed in front of the video, such as a dialog, keeps it away; a player's own layer over its video doesn't.
- For a video in a page's full screen or in a modal dialog, the host puts the button inside that element, since the engine lets a press reach nothing outside it.
  Where a press can't reach the button, none shows, as on a video that is in full screen by itself.
  As the page enters or leaves full screen, the engine can say that a resting pointer left the view, so that doesn't hide the button while the pointer is still where it last moved.
  On Windows the engine doesn't say it again when that pointer then leaves without a move in the view, so there the button goes after its 3 seconds.
- It follows the app's Light or Dark, and a frame of the page has it for its own videos.
- The host draws it in a closed shadow root from its world of its own, and keeps its presses from the page.
  The page can see that an element was added, and can remove it.
- Known limits: a video in a closed shadow root or in a [pop-up](#pop-ups) gets no button, and neither does one touched rather than pointed at.
  The keyboard doesn't reach the button.

## Security keys and passkeys

A page asks for a security key or a passkey with `navigator.credentials.get()` or `create()`.
On Windows the system shows its own window for it, with the passkeys the computer has.
On macOS and Linux the engine shows nothing and waits, so the module tells the person instead:

- With `securityKeys` in `webViews.json`, the window part gets `SecurityKeyRequested` as the page starts to wait and `SecurityKeySettled` as the wait ends: the person touched the key, the page gave up, its frame, its page or its view has gone, or an agent took the view.
  Without `securityKeys`, the host refuses each such request at once.
- `origin` and `frameOrigin` come from the engine, never from what the page says; name both when `frameOrigin` isn't null.
- The handle's `answerSecurityKeyAsync(request, null)` cancels: the page gets the standard's own `NotAllowedError` and can offer its other ways to sign in.
  After it, the view refuses each further request at once until the person presses in the page or in its pop-up.
- When the key holds several accounts for the site, `SecurityKeyRequested` comes again with the same `id` and the `accounts`; `answerSecurityKeyAsync(request, account)` signs in with the one the person picks.
  The engine can offer the accounts just before it tells of the request; the host then holds them for up to one second, and refuses them when no request comes.
  It offers accounts only to a request of the same view or pop-up whose frame has the origin of the frame that asked the key, so a frame of another site never gets them.
  Held accounts are refused once the top page goes to another document.
  A frame inside the page that goes to another document of the same origin within that second still matches; the person's choice then goes to the engine's original request, never to the new document.
  When the app's own `IWebViewSession` offers accounts, it gives `onKeyAccounts`'s listener, as the fourth value, the `origin` of the frame that asked; without it, or with `null` for a page without a site, the host refuses them all, a single one included.
- A [pop-up](#pop-ups)'s request comes as its view's.
  When the key holds several accounts, the pop-up itself asks which one, in the system's message box over its own window, since a list in the app's window would stand behind it.
  The box names the site, lists four numbered accounts at a time with their names cut to 80 characters, and has a button for each number and Cancel; `SecurityKeyRequested` doesn't come again.
- A request with `mediation: "conditional"`, for suggestions in a field, waits without an event until the page ends it.
  Passwords and every other kind of credential reach the engine unchanged.

On macOS and Linux the app has no passkeys of the computer's own and no way to use a phone's, and a page that asks hears just that:

- `isConditionalMediationAvailable()` answers `false`, and so do the passkey and phone entries of `getClientCapabilities()`; every other answer stays the engine's.
- A request that only such a passkey can answer is refused at once, without an event.
- So a site that offers a passkey button only where there are passkeys, such as Apple's sign-in page, shows none here.
  That is right and no fault: the button would lead nowhere.
  A site that offers security keys goes on offering them.

A view an agent controls asks for no security key and no passkey, on every system: the request fails with `NotAllowedError`, in the page, in its frames and in its open pop-up, and the page's console says why.
The engine reaches no key for such a view either, so a function the page kept from before gets none: on Windows its request waits until its own time limit ends.
When the engine can't be told so, the agent doesn't get the view.

- On macOS and Linux the host stands in front of the page's functions, so their `toString()` differs from the engine's.
  On Windows a page keeps the engine's own until an agent controls it.
- Known limits: the host can't ask for a key's PIN, so a key that needs one for a site doesn't sign in there on macOS and Linux.
  On Windows a window of the system that is already open when an agent takes the view stays open.

## Limits

| What | Limit |
|---|---|
| Views | Up to 32 per pane, one of them shown. |
| Layers | One per view. |
| A profile key | `^[a-z0-9][a-z0-9-]{0,63}$`. |
| An address | At most 32,768 characters. |
| A relay call's timeout | At most 10 seconds. |
| A relay reply | At most 4 MiB as JSON. |
| A relay event | At most 64 KiB as JSON; the host cuts the longest string values from their ends to one size in bytes as JSON, in one pass, by what the event is over, at whole characters, and sets `isCut`. |
| A view's event backlog | At most 256 events; an overflow drops the oldest and marks the drop. |
| Closed views' histories | Each module's last 25, and at most 8 MiB of them. |
| Declared keys | Up to 32 names, each with up to 4 keys on each platform. |
| New-window requests | Up to 5 a second per view; the host refuses the rest. |
| Downloads | Up to 5 a second per view, up to 3 in all without a press of the person's and 3 more within 5 seconds of each press, one that waits for the person, and one save dialog at a time; the host refuses the rest. |
| A menu's link text and selection | At most 16,384 characters each; a longer one is cut. |
| A downloaded file's name | At most 255 bytes; a longer one is cut before its extension. |
| `RequestRefused` | For each request and origin in a view, one at once after each press of the person's and each load the host starts; those that follow within a second come as one event at its end, and none once the page is gone. |
| A filter's verdict | Within 250 ms, or the request goes on. |
| A cut address | Once for each address in one load; only a `GET` request's. |
| A message of requests to judge | At most 64 requests and 256 KB of addresses; more go in further messages in the same turn. |
| A new page's first requests | Held until the engine shows the page, with no limit while its answer arrives and at most 10 seconds once the answer ended; an `Xhr` request at most 1 second; only for a view whose filter is asked. |
| A page's injection | Within a second; its styles and its script at most 1,048,576 characters each. |
| A page's boxes | One open per view; a text and a field's content at most 10,240 characters each, and one the window doesn't show within 3 seconds is answered. |
| Recent input | The person's input in the last 5 seconds, for `hadRecentInput`. |
| A press's activation | One per press of the person's in a view, used within 5 seconds by one new window or page navigation, for a new window's `fromPress`. |
| A refused page's name | At most 64 characters; the origin it names, at most 256; longer ones are cut. |
| Waiting refused pages | Up to 64 per view; a newer one drops the oldest. |

## What fails closed

- An address the check can't judge is refused.
  In an app with agents a request whose host lookup fails, for a name that doesn't exist or while offline, goes on, so the engine shows its own error; if the engine still connects, the address it reaches is judged when the answer arrives.
- While the engine's [sandbox is off](#sites-while-the-sandbox-is-off), no site loads, unless the app was started with the switch for it.
- While the main process doesn't know the app's endpoint ports, before the runtime answers them, after a failed read or once the runtime has gone, every loopback port is refused; [an app without agents](#an-app-without-agents) holds the names too, until it knows them.
- A page's own top-level `about:srcdoc`, by a link or by `location`, never reaches the check: the engine refuses it itself, loads nothing, and shows its own error page in place of the page; the host reports it as `NavigationRefused`, without a `LoadFailed`.
  A frame's `about:srcdoc` loads.
- A view the host can't open, for a module without `webViews.json`, a pane it doesn't own or a full pane, isn't opened, and `openAsync` fails; the pane shows that no view is available.
- A `<webview>` the main process didn't open, in another profile or with another address, never gets a page; a bind for a page of another window or profile is refused, and the window then closes that view, since a refused bind never ends a view by itself.
- A page whose debugging connection can't be made, when it is bound or after it drops, ends its view; a page that is closing, such as when its window closes, only leaves its view waiting for its next page.
- A call on a closed or unknown view, or on another module's, fails without reaching any view.
- A crash, a cleared profile or a closed view ends every pending call with its kind.
- A reply or an event that doesn't have the expected shape is a failure, never a guess.
- The module's [filter](#the-filter) fails open, on purpose: it only adds to the checks above, which run before it and still refuse what they refuse.
- The [print rule](#printing) fails closed for a page that loads: until the engine has confirmed the rule, the page opens no dialog at all, unless the site's own service worker serves it.
  A page that is already open when an agent takes the view keeps the rule it had until the engine takes the new one, which comes before anything the agent does there; until then, the host refuses the agent's input.
- The [privacy settings](#privacy) fail open, on purpose, and the main process logs it: a page loads without those the engine doesn't take in time.
- A method, an event or a parameter outside `webViews.json` is refused, and so is a view for a module without the file.

## What stays product-neutral

- The host names no site, app or module: profile keys and origins are data, and the host reads no meaning into a key.
- The relay knows nothing of the module's tools; the app's shortcuts reach it as data from the host.
- Any module with views of its own uses the same bridge, controls and relay, under its own `webViews.json`.
