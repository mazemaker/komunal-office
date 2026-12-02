# Komunal Office

**A Herdr layout where your coding agents live in an isometric voxel-style office.**

Every agent you run in [Herdr](https://herdr.dev) gets a voxel character. Working agents sit at a
desk with a bubble saying what they are doing, idle ones hang out in the lounge, and the ones
that need you line up at the help desk. Next to it: what each agent has been doing, today's
numbers, and an arcade-style screen for picking characters.

![Komunal Office](preview.png)

https://github.com/user-attachments/assets/7e49aa41-49e9-480b-a3e0-013b3b0b1ab1

## What you get

| Part | What it does |
|---|---|
| **The office** (right panel) | Each agent is a character. Desk = working, lounge = idle, help desk = needs you. A bubble over a working agent's head says what it's doing ("Edited main.js"); a red one says "Needs you". Zoom to an area with the chips under it, and pick one of 7 room themes. |
| **Activity** (under the office) | A live feed of what your agents do: commands, edits, what they were asked. The **All agents ▾** button filters it to one agent. |
| **Agents list** (left sidebar) | Herdr's agent list, with each agent's character face. **Click a face** to pick another character. |
| **Character select** | An arcade-style window: the character large and animated, with its stats. ← → to browse, Enter to pick, Esc to close. Picking one another agent has swaps the two. |
| **Tab bar** | Herdr's tabs with a **+** right after the last one. |

## Install

In Herdr, ask your agent:

> Add the Herdr layout herdr.dev/layouts/mazemaker/komunal-office

Or by hand: copy `layouts/` and `mods/` from this repo into `~/.config/herdr-app/`, then run

```sh
herdr-app do layout.switch '{"name":"komunal-office"}'
```

Your own layout stays as it was: **Ctrl-Shift-L** switches back.

**Needs:** Herdr 0.1.18 or newer (tested on macOS) and `perl` (macOS has it). The activity feed,
the bubbles and the sub-agent helpers read **Claude Code**'s transcripts; other agents (Codex, Pi, …)
still get a character and their status, without the details.

## Using it

- **Change an agent's character:** click its face in the Agents list (or right-click its row).
- **See one agent's activity:** Activity → **All agents ▾** → pick the agent.
- **Change the room:** the **Theme** chip on the office. Oak, Nordic, Walnut, Studio, Sakura,
  Midnight, Linen.
- **Zoom:** the chips under the office (Desks, Lounge, Meeting, Gaming, Help desk), the mouse wheel,
  or a double-click. **All** shows the whole room.
- **Look at an agent's terminal:** click its character. **Right-click** (or **Go** on a card) goes to it.
- **A key for the character select** (optional): add `"alt-c": "bullpen:select"` to
  `~/.config/herdr-app/keys.json`. It opens for the focused agent.

## What it reads and runs

Everything stays on your computer. The mods:

- read Claude Code's transcripts (`~/.claude/projects/`) and Herdr's own resume notes, to show
  what agents are doing;
- run small local commands for that: `sh`, `perl`, `tail`, `wc`, `head`, `find`, `ls`, `test`;
- talk only to `127.0.0.1` (an optional local Bullpen server), never to the internet.

`agents-cast` uses the faces and the sub-agent script from `bullpen`, so keep the three mods together.

## Works with herdr-chat (optional)

You don't need [herdr-chat](https://github.com/ChmaraX/herdr-chat). If it's installed, **+** opens
its launcher (agents as chats) and its chats show up in the office and the feed like any agent.
Without it, **+** opens Herdr's own new menu.

## Remove

Delete `layouts/komunal-office.json` and `mods/bullpen`, `mods/agents-cast`, `mods/tabs-chat` from
`~/.config/herdr-app/`, and switch to another layout.

## Credits

- Characters, office and art: rendered from [Bullpen](https://github.com/screenagers-io/bullpen)
  (MIT, © Screenagers).
- `mods/tabs-chat` and `mods/agents-cast` are Herdr's own `tabs` and `agents` mods, changed
  (Apache-2.0, see `LICENSE-Herdr.txt` in each).
- Everything else: MIT, see [LICENSE](LICENSE).
