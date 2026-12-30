# Recipe: Komunal Office

A Herdr layout: Herdr's main layout as of 0.1.19 (sidebar, tabs joined to the terminal "sheet",
pane headers with the git branch, no status row) with a panel on the right, inside the sheet, where
every agent is a character in a voxel office. The files here are one
build of this recipe; README.md says what a person gets.

## The layout (`layouts/komunal-office.json`)

Herdr's main layout (0.1.20: `sheet-side` sidebar parts, `sheet-pane` headers with
`program_background`, bare `files` and `changes`, rounded `sheet`), with these changes:
- `title` "Komunal Office", `preview` `layouts/komunal-office.svg`;
- the `tabs` block shows `tabs-chat`, the `agents` block shows `agents-cast`, the `spaces` block
  shows `spaces-drop` (the sidebar's top and footer stay Herdr's `sheet-side`);
- the `sheet` row gets a last child, column `bullpen-panel` (420 px, 44 to 900, behind the sheet's
  divider) holding block `bullpen-body` showing `bullpen`; a column so Pane gaps can round it;
- `link_handlers`: `image-viewer`, so a Cmd-click on an image's path in a terminal shows it here;
- options: Herdr's four (`pane_gaps`, whose `set` also rounds `bullpen-panel` like `panel`;
  `sidebar_button`; `space_marks`; `helpers`), then `office` (switch, off hides `bullpen-panel`),
  `office_banter`, `space_rooms` and `office_cat` (switches the mod reads with `layoutOptions()`).

## `bullpen`: the office panel

- **The room:** a picture of Bullpen's 3D office (github.com/screenagers-io/bullpen, MIT), rendered
  once with every desk switched off: one @2x picture for the whole room plus 4x tiles for zooming
  (only the tiles in view are drawn). Seven themes, each its own pictures and furniture cut-outs.
- **The cast:** each agent (`agents()`) gets one of Bullpen's ten characters, kept per terminal
  address; nobody shares one until there are more agents than characters. Characters are
  pre-rendered sprites per spot and state (`sprites.json`): working and done at a desk (with the
  monitor lit), blocked in the help-desk queue, idle at a lounge spot (sofa, armchair, games,
  meeting table, coffee, bed). An agent that starts working beams to its desk (ring and beam).
- **Over the room:** speech bubbles for lounge banter (`banter.json`); a dark bubble over a working
  agent saying its newest tool call ("Edited main.js"), a red one over a blocked agent ("Needs
  you", or the question on its screen); a working agent without a transcript (Codex, Pi) says the
  newest line on its screen; an office cat; how long since a state changed is `AgentInfo.since`; zoom chips (All, Desks, Lounge, Meeting, Gaming, Help desk), wheel and
  double-click zoom, drag to pan; click a character to peek at its terminal, right-click to go there.
- **Under the room:** who needs you (with Go; a blocked agent's card shows the question on its
  screen, read with `terminalRows`, and for Claude Code or Codex **Yes** and **Esc**, sent with
  `terminal.send_key` `enter` / `escape`), status counts, today's numbers (turns, edits,
  commands), working agents over the last hour, and the Activity feed.
- **Activity:** Claude Code transcripts (session from herdr-core's resume note
  `~/.local/state/herdr-core-resume/default/<terminal>.json`, transcript under `~/.claude/projects/`),
  read with `wc` then `tail` every 3 s: tool calls ("Ran <description>", "Edited <file>"), failures,
  and what the agent was asked; runs of the same tool fold ("Read ×4"). One menu button, "All
  agents ▾", opens a Herdr popup (this mod again) to filter to one agent.
- **Sub-agents:** `subagents.pl` reads `<session>/subagents/agent-*.meta.json`; a running one is a
  helper huddling at its agent's desk.
- **Character select:** this mod again as a dialog (props `{select: address}`): the character large
  in its idle loop (60 frames, `select/`, rendered from Bullpen standing front-on, the loop's ends
  crossfaded), its number, title, quote, bio and stats from Bullpen's roster, and the roster
  below. ← → browse, ↑ ↓ agent, Enter picks (swapping with the agent that had it), Esc closes.
  Copies of a mod don't share localStorage: the window reads the cast the panel writes
  (`<app home>/bullpen-cast.json`) and sends a pick back through `shared("bullpen.pick")`.
- Optional: an agent run by herdr-chat is read from herdr-chat's registry
  (`<app home>/data/herdr-chat/chats/`) when it exists.

- **Space rooms:** each space keeps its own row of desks, with a name plate (amber when one of its
  agents is blocked).
- **Tasks tab:** your own tasks and items pinned from the lists in agents' answers, with a three-dot
  popup (this mod again, props `{taskMenu}`; actions come back through
  `shared("bullpen.taskAction")`). **Send to** focuses the agent and runs `terminal.paste`, only once
  that terminal has the focus, never for a blocked agent.
- **Group Chat tab:** groups kept in localStorage. Messages go out with `hc send`, tagged
  `[group-chat <id>]`; a reply is a transcript answer with `stop_reason: "end_turn"` to a tagged
  prompt. A line of a reply starting with `@name` / `@all` passes it on, 6 times at most per message of the
  person's. Typing `@` shows the members above the message box.

## `spaces-drop`: the Spaces list

The Spaces part of Herdr's `sheet-side` mod, plus: a folder dropped on it opens as a new space
(`space.new {folder}`), "needs you" (a pill on the space, a bar above the list), and project icons.

- **Icons:** `icon.pl` takes the project's `.idea/icon.svg`, else ranks the icon files of the project the
  first terminal is in (app icon, favicon, svg, logo; then those in `docs/`, `website/` and `.github/`). It
  skips the ones from starter templates (`starters.txt`, by sha1), blank ones, banners and links out of the
  project, and prefers one that fills its square. `image()` only shows files in the app's folder, so a 64px
  copy without its see-through edges goes to `data/spaces-drop/icons`; a see-through drawing gets a light or
  dark square behind it. Looked for when a space's folder changes, and every 10 minutes.
- **Without `sips`** (Linux, Windows) `icon.pl` reads png and ico itself and copies svg, webp, jpg and gif as
  they are. On Windows it runs with the `perl.exe` of Git for Windows, found from `git --exec-path`.
- **The person's choice** is `shared("project.icons")`: `{ <repository or folder>: { icon: "<image path>" |
  "none", repo } }`; in the home folder, which is no project, `shared("space.icons")`: `{ <space id>: … }`.
  Colors (`space.colors`) are left alone.
- **The space menu** is this mod as a popup (`props.menu`), not `sheet-side`'s, for its two icon items.

## `agents-cast`: the Agents list

The Agents part of Herdr's `sheet-side` mod (`agents.js`, its heading "Agents 6 · 2 need you", the
rail), with each row's face from the panel's cast (`bullpen-cast.json` and the queue sprites), what
it is doing under its name, Claude Code sub-agents (`subagents.pl`) as helpers after the pane ones,
working shown as twinkling stars, and ages from `AgentInfo.since`. Clicking a face (or
right-clicking a row) opens the character select for that agent; the sort button opens Herdr's own
`agents` sort menu.

## `tabs-chat`: the tab bar

Herdr's `sheet-tabs` mod (the active tab joins the sheet and takes the program's background) with
**+** opening herdr-chat's launcher when `mods/new-chat` is installed (a right click: Herdr's
`new-menu`), else Herdr's `new-menu`. In a layout with a `chat-body` stack (herdr-chat's chat
layout) it switches that stack between the chat and the tab's own panes.

## `image-viewer`: images from a terminal

A terminal link handler and the window it opens.

- **`link.js`** gets the Cmd-click on an image's path. It reads the terminal's text (`hc read`, 200 lines above
  the screen) for other image paths, has `image.pl` make them ready, and opens the window. When the clicked one
  can't be shown it answers `"pass"`, so the system's app opens it.
- **`image.pl`** reads each image's kind and size from its content and links it into `data/image-viewer`, since
  `image()` only shows files in the app's folder. The link is named after the file's path, time and size, so a new
  version is drawn anew; links of the window before are removed. heic, avif and very large images become a png with
  `sips` (macOS); an svg gets a larger size, as it is drawn once and then stretched.
- **`main.js`** is a window (`kind: "window"`, one at a time by its `key`), not a dialog: you can go on typing to the
  agent while you look. It fits the image, and zooms at the pointer.

## `layout-host`: an Expo project on any device

The control panel of Layout Host, a separate macOS app. Optional: `host.pl find` answers nothing without the app, and
then there is no button.

- **`tabs-chat`** asks `host.pl find` once per visit of a space whether its folder holds an Expo project, shows the
  button, and opens the panel as a window (`kind: "window"`). Shared state: `layout-host.project` (its folder),
  `layout-host.open`, `layout-host.at` (under the button). In a space without a project the window closes, and comes
  back in one with it.
- **`main.js`** never polls. `host.pl wait` sleeps on the notification `io.screenagers.layout.state`, whose number holds
  the device, orientation, appearance, zoom, hinge and Metro's port; every control answers with a notification of its own.
  Nothing runs while the panel is closed.
- **`host.pl`** also compares the project's pods with the ones Layout Host was built with, finds a free port, and opens the
  project behind the other windows. Metro gets `nice -n 10` and three workers: as fast here as its own choice, at half
  the memory.

## `app-window`: a Mac app at any size

A panel that builds a project's Mac app and opens it at a size, and a window with one screen at every size. Optional:
without a description in `data/app-window` there is no button.

- **`tabs-chat`** treats it like `layout-host`: its `TOOLS` lists both, with the helper that finds the project. A space
  gets one button, for the first that finds something. Shared state: `app-window.project`, `app-window.open`, `app-window.at`.
- **`app.pl`** does the work. `find` matches a space's folder with the descriptions; `build` runs in the tab and holds a lock
  on `data/app-window/<name>/build`, so a build that was killed isn't taken for one that runs, and ends with `done`,
  `failed` or `unopened` in it; `open` copies the app (`cp -c`, which takes no room on the same disk) and opens it with
  `open -g -n`, so a build never writes over the program that runs.
- **`parts.js`** follows the project with `app.pl wait`, which looks twice a second at the process, the build and the
  newest source file, and answers when one changed. It ran at 0.4% of one core here, and only while a window is open.
- **`select.js`** is the size dropdown: a `Popup` under its button. The kit draws no list and moves no mark, so the arrow
  keys, Enter and Esc are handled there. `layout-host` has the same file for its devices, as each mod works without the
  other: change both.
- **`pictures.js`** draws each size's outline first, at the place its picture gets. Up to half the cores make pictures at
  the same time. Each run has a folder of its own, since Herdr keeps an image by its path; the last three stay.
