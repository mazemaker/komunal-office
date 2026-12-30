# Changelog

## Unreleased

### Added
- Prompt queue in the Tasks tab: a task is sent and submitted once its agent is free.
- Inbox at the top of Activity: finished answers with the files changed, and a Commit… button.
- Files tab: what agents wrote and edited.
- Review window: the diff of an agent's repository, with Commit… and Commit & PR….
- Group chat: drop files on it or pick them with Browse…, and open them from the thread.
- Usage tab: tokens used by Claude Code, Codex, Hermes and Gemini CLI (last 5 hours, today, 7 days, per day
  and per model), and Codex's plan limits with their reset time.
- Spaces list: each space shows its project's app icon or favicon, or the `.idea/icon.svg` a team shares.
  Right-click a space to choose another image or hide it; the choice is kept for the project.
- Image viewer: Cmd-click (Ctrl-click) an image's path in a terminal to see it in a window beside it.
- Layout Host button (only where that app is installed): opens a space's Expo project on any iPhone or iPad size,
  behind the other windows, and switches the device from a small panel.
- App window button (only for projects you describe in a file): builds a Mac app and opens it at the size you pick, behind
  the other windows, and shows one of its screens at every size without opening it.
- Usage tab: tokens saved by graft and Token Optimizer, today and in 7 days, in US dollars at list prices and as a share of Claude Code's tokens.

### Fixed
- Agents are named after their tab when you rename it, and a group you didn't name follows its members' names.
- Group chat: an answer no longer goes missing when one of the agent's background tasks finishes before it answers,
  and an answer to a picture you sent the agent itself no longer lands in the group.

## 0.2.0

### Added
- Drop a folder onto the Spaces list to open it as a new space.
- Space rooms: each space has its own row of desks, with a name plate (Settings › Look).
- "Needs you" markers on spaces, and a bar that jumps to the agent waiting longest.
- Tasks tab: your own tasks and items pinned from agents' lists; copy, tick off, send to an agent.
- Group Chat tab: write to several agents at once; they reach each other with @mentions, at most
  6 times per message. Type `@` to pick a member from a list.

### Changed
- The tabs under the office have icons.

### Note
- Group chat submits text to your agents. See "What it reads and runs" in the README.

## 0.1.0

- First version: the voxel office, the activity feed, the agents list with characters.
