# Komunal Office

**A Herdr layout where your coding agents live in an isometric voxel-style office.**

Every agent you run in [Herdr](https://herdr.dev) gets a voxel character. Working agents sit at a
desk with a bubble saying what they are doing, idle ones hang out in the lounge, and the ones
that need you line up at the help desk. Next to it: what each agent has been doing, today's
numbers, and an arcade-style screen for picking characters.

![Komunal Office](preview.png)


https://github.com/user-attachments/assets/e8509cd0-cd12-4c57-b24b-94aa26af8427





## What you get

| Part | What it does |
|---|---|
| **The office** (right panel) | Each agent is a character. Desk = working, lounge = idle, help desk = needs you. A bubble over a working agent's head says what it's doing ("Edited main.js"); a red one says "Needs you". Zoom to an area with the chips under it, and pick one of 7 room themes. |
| **Activity** (under the office) | A live feed of what your agents do: commands, edits, what they were asked. The **All agents ▾** button filters it to one agent. |
| **Tasks** (tab next to Activity) | Type your own tasks, or pin items from the lists your agents answer with. Tick them off, copy them, or put one into an agent's prompt. |
| **Group Chat** (fourth tab) | Invite agents into a group, write once to all of them, and let them ask each other with @mentions. |
| **Usage** (fifth tab) | How many tokens Claude Code, Codex, Hermes and Gemini CLI used in the last 5 hours, today and the last 7 days, a bar per day, the models behind it, and Codex's own limit bars with their reset time. |
| **Spaces list** (left sidebar) | Each space shows its project's own icon. Drop a folder to open it as a space, and see which spaces need you. |
| **Agents list** (left sidebar) | Herdr's new agent list ("Agents 6", who needs you, Working / Done / Idle), with each agent's character face and what it is doing under its name. **Click a face** to pick another character. Claude Code's own sub-agents show as helpers under their agent. Above it, the Spaces list, search and fold button. |
| **Character select** | An arcade-style window: the character large and animated, with its stats. ← → to browse, Enter to pick, Esc to close. Picking one another agent has swaps the two. |
| **Image viewer** | **Cmd-click** (Ctrl-click on Linux and Windows) an image's path in a terminal to see it in a window, while the terminal stays usable. |
| **Tab bar and panes** | Herdr's new look: the active tab joins the terminal and takes the color of the program in it, pane headers show the folder and git branch, full-screen programs go edge to edge. **+** sits right after the last tab. |

## Install

In Herdr, ask your agent:

> Add the Herdr layout herdr.dev/layouts/mazemaker/komunal-office

Or by hand: copy `layouts/` and `mods/` from this repo into `~/.config/herdr-app/`, then run

```sh
herdr-app do layout.switch '{"name":"komunal-office"}'
```

Your own layout stays as it was: **Ctrl-Shift-L** switches back.

**Needs:** Herdr 0.1.19 or newer (tested on 0.1.20, macOS) and `perl` (macOS has it). The activity feed,
the bubbles and the sub-agent helpers read **Claude Code**'s transcripts; other agents (Codex, Pi, …)
still get a character and their status, without the details.

## Using it

- **Change an agent's character:** click its face in the Agents list (or right-click its row).
- **See one agent's activity:** Activity → **All agents ▾** → pick the agent.
- **Answer from the office:** when a Claude Code or Codex agent asks something ("Do you want to
  proceed?"), its card under the office shows the question with **Yes** (Enter) and **Esc**. They
  appear while that terminal is on screen somewhere.
- **Settings › Look**, while this layout is on: pane gaps, what the sidebar button does, space
  marks (color dots or letters, for spaces without an icon), helpers shown or folded, and the office panel, lounge chatter
  and office cat on or off.
- **Change the room:** the **Theme** chip on the office. Oak, Nordic, Walnut, Studio, Sakura,
  Midnight, Linen.
- **Zoom:** the chips under the office (Desks, Lounge, Meeting, Gaming, Help desk), the mouse wheel,
  or a double-click. **All** shows the whole room.
- **Look at an agent's terminal:** click its character. **Right-click** (or **Go** on a card) goes to it.
- **A key for the character select** (optional): add `"alt-c": "bullpen:select"` to
  `~/.config/herdr-app/keys.json`. It opens for the focused agent.

## Tasks

- Type in **Add a task** and press Enter. With one agent picked in the header, the task is filed
  under it.
- When a Claude Code agent answers with a list, pin single items or **Pin all**.
- **⋯** on a task: **Send to** an agent (pasted into its prompt, not submitted; it replaces your
  clipboard and names the agent the task came from), copy, mark done, go to the agent, remove.

## Queue and inbox

- **Queue a prompt:** pick an agent in the header, type in **Add a task** and click **Queue**, or use
  **⋯ → Queue for** on a task. It is sent and **submitted** once that agent is free, one at a time.
  An interrupted agent counts as free. A queue left from before a restart is paused: **⋯ → Resume queue**.
- **Inbox:** when a Claude Code agent finishes, a card at the top of Activity shows its answer and
  the files it changed. **Open** goes to it, **Commit…** puts a commit request in its prompt without
  submitting it (it replaces your clipboard), **Dismiss** clears it.
- Both need the office panel running.

## Files and review

- **Files** tab: what your Claude Code agents wrote or edited. Click a document, picture or video to
  open it; anything else, and **Show**, only points to it in its folder.
- **Review** (on an Inbox card, or **Review changes** in Files with an agent picked): the uncommitted
  changes of the git repository it works in, file by file. **Commit…** and **Commit & PR…** put the
  request in its prompt without submitting it (they replace your clipboard).

## Usage

- The **Usage** tab adds up the tokens your agent tools used, from the logs they already keep:
  Claude Code, Codex and Gemini CLI by message, Hermes by session. Each card shows the last 5 hours,
  today and the last 7 days, a bar per day (hover for the number), and the models by share.
- **New tokens** are input, output and cache writes. Cache reads are listed apart, since they are
  most of the volume and would hide the rest.
- **Codex** also shows its plan limits (the 5-hour, weekly or monthly bar) with the time left, as of
  the last time Codex reported them. **Hermes** shows what it priced its sessions at, background tasks included.
- Claude Code doesn't keep its plan limits on this computer, so it shows tokens only, with no percentage.
- **Tokens saved** (on top, when graft or Token Optimizer is installed): what each kept out of Claude
  Code's context today and in the last 7 days, as that tool counts it, and in green that saving as a
  share of what Claude Code would otherwise have used (saved ÷ (used + saved)). graft's line also
  says how many code lookups it answered instead of a file read. Token Optimizer's number is its
  measured one; what it only estimates is shown beside it.
- Beside each number, what it saved in **US dollars** at Anthropic's list prices, worked out from
  each session's own requests (5-minute and 1-hour cache writes apart): graft's tokens at what an
  input token cost in that session, Token Optimizer's at its session model's input price; Token
  Optimizer's estimates keep the price it gave them. The tools' own figures aren't used, as their
  price tables can be behind. The header adds up the last 7 days (measured savings only). On a
  subscription this is room in your limits, not money back.
- The first read goes through all the logs and can take a minute; the numbers are remembered in
  `bullpen-usage.json` in the app's folder, so later reads only look at what was added. **Refresh**
  reads again; it also reads every 30 seconds while the tab is shown.

## Group Chat

<img src="groupchat.png" width="480" alt="A group chat: two agents asking each other, and the @mention list">

- **New group chat**, tick the agents to invite, **Create**.
- What you write is **submitted** to every member (click a name chip to leave one out, or write
  `@name` to reach only that one). Their final answers come back into the group.
- Type `@` for a list of members (Enter picks the first).
- **Drop files** on an open group, or pick them with **Browse…** (up to 10), then Enter. Members get
  each file's path and read it themselves; an agent on another machine can't. Click a file's chip to
  open it (anything but a document, picture or video is only shown in its folder), **×** takes it off.
- An answer with a line that starts with `@name` or `@all` is passed on to those members, at most 6 times per message
  of yours. **Stop** ends the passing on; it doesn't interrupt an agent already working.
- Each message tells the agent that other agents' words are not your approval. That is an
  instruction to the agent, not a lock: keep your permission prompts on.
- Answers are read from Claude Code transcripts, so other agents receive messages but their answers
  don't show up. The panel has to stay open for messages to be passed on.

## What it reads and runs

Everything stays on your computer (your agents still talk to their own providers as usual). The mods:

- read Claude Code's transcripts (`~/.claude/projects/`) and Herdr's own resume notes, to show
  what agents are doing;
- run small local commands for that: `sh`, `perl`, `tail`, `wc`, `head`, `find`, `ls`, `test`;
- read the bottom 40 lines of an agent's screen while its terminal is shown, for the question in a
  "needs you" card and the bubbles of agents without a transcript (Codex, Pi, …);
- send one key (Enter or Esc) to an agent only when you click **Yes** or **Esc** on its card;
- paste a task into an agent's prompt when you pick **Send to**, or a commit request when you click
  **Commit…**;
- send and submit a queued task with `hc send` once its agent is free;
- send and submit text to agents with `hc send` in a group chat: your messages, and the answers
  that @mention another member;
- run `git status` and `git diff` in an agent's repository when you open **Review**;
- read the logs of Claude Code, Codex and Gemini CLI (`~/.claude/projects`, `~/.codex/sessions`,
  `~/.gemini/tmp`) and Hermes' session tables (`~/.hermes/state.db`, with `sqlite3`) for the **Usage**
  tab: only the token counts, models and times are kept, never the text;
- read graft's per-session files (`graft/.cache/session/*.json` in the folders your agents work in)
  and Token Optimizer's `trends.db` (read-only, with `sqlite3`) for the tokens they saved;
- look for an icon in the folders of your spaces (`git ls-files`, or the file names of a folder that
  isn't a repository) and keep a small copy, made with `sips` on macOS, in `data/spaces-drop/icons` in the app's folder;
- open or show a file when you click it in **Files** or in a group chat;
- when you Cmd-click an image: read that terminal's text for other image paths, and link those images
  (a copy, if they are on another disk) in `data/image-viewer` in the app's folder until the next one you open;
- send the paths of files you drop or pick in a group chat to its members;
- only where Layout Host is installed: look for an Expo project in the shown space's folder, and, while its panel is
  open, see which Metro serves it; start Metro in a tab when you press **Start Metro and open**;
- only for projects you described in `data/app-window`: see when their code last changed while the panel is open, and run
  the build and picture commands you wrote there when you press the buttons (the pictures also after each build while
  their window is open). A copy of the built app and the last pictures stay in `data/app-window`;
- keep your tasks, inbox, file list and group chats in the mod's local storage;
- talk only to `127.0.0.1` (an optional local Bullpen server), never to the internet.

`agents-cast` uses the faces and the sub-agent script from `bullpen`, so keep the mods together.

## Works with herdr-chat (optional)

You don't need [herdr-chat](https://github.com/ChmaraX/herdr-chat). If it's installed, **+** opens
its launcher (agents as chats) and its chats show up in the office and the feed like any agent.
Without it, **+** opens Herdr's own new menu.

## Remove

Delete `layouts/komunal-office.json`, `layouts/komunal-office.svg` and `mods/bullpen`, `mods/agents-cast`, `mods/tabs-chat`, `mods/spaces-drop`, `mods/image-viewer`, `mods/layout-host`, `mods/app-window` from
`~/.config/herdr-app/`, and switch to another layout. Your project descriptions are in `data/app-window`.

## Spaces

- **Drop a folder** from Finder onto the Spaces list to open it as a new space (a dropped file opens
  its folder).
- **Project icons**: a space shows its project's app icon or favicon instead of a color dot. It
  follows the folder of the space's first terminal, like the branch beside it. Icons that came with a
  starter template (Expo, Next.js, Vite, Flutter, Tauri, …) are skipped. No icon found, an emoji at the
  start of the name, or a space on another machine: it looks as before. Right-click a space to **choose**
  another image or **hide** the icon; picking a color hides it too. The choice is kept for the project,
  so it is still there when you close the space and open the project again.
- **An icon for the whole team**: put it in the repository as `.idea/icon.svg` (or `icon.png`), where
  JetBrains' IDEs look for one too. It comes before any other. If `.idea` is ignored, use these two lines
  in `.gitignore` instead: `.idea/*` and `!.idea/icon.svg`.
- Project icons are tested on macOS. On Linux and Windows they are read without `sips` and should work the
  same, but nobody has tried them there yet; Windows needs Git for Windows, whose `perl` they use.
- **Space rooms**: each space works in its own row of desks in the office, with its name on a plate
  (Settings > Look > Space rooms turns it off).
- **Needs you**: spaces whose agents wait for an answer get a "needs you" pill, and a bar above the
  list jumps to the agent that has waited longest.

## Images

- **Cmd-click** (Ctrl-click on Linux and Windows) the path of a png, jpg, gif, webp, svg, bmp, ico or tiff,
  and on macOS also heic and avif. The window stays open until you close it; drag it by its bar.
- **← →** go through the other images that terminal printed. **+ − 0**, a pinch, or Cmd-scroll zoom and
  fit; scroll or drag to move around; **Esc** closes. **Open** uses the system's app, **Show** its folder.
- An image that was made again at the same path shows anew when you click it again.
- An image that can't be shown here (broken, or in a terminal on another machine) opens as it did before.
- For agents: print the full path, on one line. A bare file name isn't a link.
- Tested on macOS only. Like the project icons, it needs `perl`.

## Layout Host (optional)

Layout Host is a separate macOS app that shows an Expo project on an iPhone, iPhone Duo or iPad of any size, without
the iOS Simulator. It isn't published yet; without it in `~/Developer/expo-layout-mac` nothing of this shows.

- Spaces with an Expo project get a **Layout Host** button at the right of the tab bar. Its panel starts Metro, opens
  the project, and switches the device, hinge, orientation, appearance and zoom.
- It is made for working on something else meanwhile: Layout Host opens behind Herdr and never takes the keyboard, it
  is silent unless it is in front, and Metro runs in its own tab at a low priority with three workers.
- The panel says so when a project can't open: another Expo SDK, or native modules Layout Host wasn't built with.

## App window (optional, macOS)

For an app that also builds as a Mac app, like a SwiftUI one: see it at the size of a phone or a tablet without the iOS
Simulator, while you go on working. Its spaces get an **App window** button at the right of the tab bar.

- **Build and open** builds in a tab of its own, at a low priority, and opens the app behind Herdr without taking the
  keyboard. The tab closes when the build is done, and stays with the output when it fails. A new build starts the app
  over: there is no hot reload.
- **Size** is the size it opens at. Another one starts an open app over at that size. The app that opens is a copy: an
  app you opened yourself is left alone.
- **See every size** shows one screen at every size, side by side, from the app's own pictures. No window opens. They
  are taken again after each build. Click one to see it alone, **← →** for the next, **Esc** to go back.

Describe a project in `~/.config/herdr-app/data/app-window/<any name>.json`. Commands are only run from there, never from
a file in a repository:

```json
{
  "name": "Notes",
  "folder": "~/Developer/notes",
  "build": "./build-mac.sh",
  "app": "build/Notes.app",
  "open": ["-device", "{size}"],
  "sizes": [
    { "id": "phone", "name": "iPhone", "w": 402, "h": 874, "radius": 55 },
    { "id": "tablet", "name": "iPad", "w": 820, "h": 1180, "radius": 18 }
  ],
  "picture": [".build/release/Notes", "--picture", "{out}", "{size}", "{steps}"],
  "screens": [
    { "name": "Home", "steps": ["home"] },
    { "name": "Settings", "steps": ["home", "settings"] }
  ]
}
```

- `folder` and `app` are needed; the rest is for what you want to use. `app` is where the build leaves it, in `folder`.
- `open`: the arguments your app reads to pick its window's size, with `{size}` for the size's `id`.
- `picture`: a program, run in `folder`, that saves a png in `{out}` and ends. `{steps}` becomes the screen's `steps`.
  When it prints something, its last line stands under the picture.
- `sources`: what counts as code, `["Package.swift", "Sources"]` when left out. `shownIn`: other folders whose spaces get
  the button too.
- `perl ~/.config/herdr-app/mods/app-window/app.pl list` says what is wrong with a description.

## Credits

- Characters, office and art: rendered from [Bullpen](https://github.com/screenagers-io/bullpen)
  (MIT, © Screenagers).
- `mods/tabs-chat`, `mods/agents-cast` and `mods/spaces-drop` are Herdr's own `sheet-tabs` and `sheet-side` mods, changed
  (Apache-2.0, see `LICENSE-Herdr.txt` in each).
- Everything else: MIT, see [LICENSE](LICENSE).
