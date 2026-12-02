# Recipe: Komunal Office

A Herdr layout: Herdr's main layout (sidebar, tabs, the active tab's panes, status bar) with a
panel on the right where every agent is a character in a voxel office. The files here are one
build of this recipe; README.md says what a person gets.

## The layout (`layouts/komunal-office.json`)

Herdr's main layout, with three changes:
- the `tabs` block shows `tabs-chat`, the `agents` block shows `agents-cast`;
- the work row gets a right block `bullpen-panel` (420 px, 44 to 900, resizable) showing `bullpen`.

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
  you"); an office cat; zoom chips (All, Desks, Lounge, Meeting, Gaming, Help desk), wheel and
  double-click zoom, drag to pan; click a character to peek at its terminal, right-click to go there.
- **Under the room:** who needs you (with Go), status counts, today's numbers (turns, edits,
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

## `agents-cast`: the Agents list

Herdr's `agents` mod, with each row's face from the panel's cast (`bullpen-cast.json` and the
queue sprites), what it is doing under its name, and Claude Code sub-agents as rows under their
agent. Clicking a face (or right-clicking a row) opens the character select for that agent.

## `tabs-chat`: the tab bar

Herdr's `tabs` mod with **+** right after the last tab: herdr-chat's launcher when `mods/new-chat`
is installed, else Herdr's `new-menu`.
