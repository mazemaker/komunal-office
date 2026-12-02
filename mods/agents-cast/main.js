// Modified from Herdr's shipped `agents` mod (Apache-2.0, LICENSE-Herdr.txt).
// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
// agents-cast: Herdr's Agents list (cloned from "agents") showing each agent as its character in the
// 3D voxel office (the bullpen mod), with what it is doing under its name.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, run, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout, readTextFile, appHome, exec, home } from "herdr";

// Working: "Stars", after boardui's agent-thinking indicator. Five four-point sparkles in a box
// (one big in the middle, four small around it), each growing in and fading out over about 1.4 s.
// A loop swings there and back and can't be delayed, so instead of boardui's 0.196 s stagger each
// star has its own period: they drift apart and twinkle in turn. Size changes about the star's centre.
const STARS = [
  { x: 50, y: 46, scale: 1, period: 1400 },
  { x: 18, y: 22, scale: 0.55, period: 1610 },
  { x: 82, y: 26, scale: 0.45, period: 1190 },
  { x: 78, y: 76, scale: 0.55, period: 1820 },
  { x: 22, y: 78, scale: 0.4, period: 1330 },
];
function stars(id, color, box = 16) {
  const unit = box / 1.5, easing = "ease-in-out", w = window();
  if (w && !(w.active && w.visible)) {          // window in the background: one still star, nothing looping
    const size = unit * 0.9;
    return div().id(id).relative().w(box).h(box).flex_none()
      .child(svg("mods/agents-cast/star.svg").absolute().left((box - size) / 2).top((box - size) / 2).w(size).h(size).text_color(color));
  }
  return div().id(id).relative().w(box).h(box).flex_none().children(STARS.map((s, i) => {
    const size = unit * s.scale, cx = (s.x / 100) * box, cy = (s.y / 100) * box, period = s.period;
    return svg("mods/agents-cast/star.svg").id(`${id}-${i}`).absolute().left(cx - size / 2).top(cy - size / 2).w(size).h(size).text_color(color)
      .loop("width", { from: 0, to: size, period, easing })
      .loop("height", { from: 0, to: size, period, easing })
      .loop("left", { from: cx, to: cx - size / 2, period, easing })
      .loop("top", { from: cy, to: cy - size / 2, period, easing })
      .loop("opacity", { from: 0, to: 1, period, easing });
  }));
}

// An agent's character, head and shoulders, from its standing (help-desk queue) sprite, framed the
// way the 3D voxel office's own list frames it.
function face(fr, size, t) {
  const k = (size * 1.2) / fr.w;
  return div().relative().flex_none().w(size).h(size).rounded(7).bg(t.raised).border_1().border_color(t.border).overflow_hidden()
    .child(image("mods/bullpen/" + fr.file).absolute().left((size - fr.w * k) / 2).top(-Math.round(14 * k)).w(fr.w * k).h(fr.h * k));
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it,
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Agents extends View {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    this.folded = new Set();
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    try { this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]"); } catch { this.pendingPins = []; }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem("pins");
    this.migratingPins = new Set();
    cx.timer.every(30000, (cx) => cx.notify());
    // Who plays whom in the 3D voxel office (bullpen-cast.json, kept by its panel) and what each
    // agent is doing (bullpen-doing.json, Bullpen's last tool), looked at every 3 s; the office's
    // sprites give the faces. Without them, rows keep the program's icon.
    this.cast = {}; this.doing = {}; this.faces = null;
    cx.spawn(async (cx) => {
      try {
        const sp = JSON.parse((await readTextFile(appHome() + "/mods/bullpen/sprites.json")) || "null");
        this.faces = sp?.groups?.queue?.sprites || null;
        this.canSelect = Boolean(sp?.select);   // the panel's character select window has its sprites
      } catch { this.faces = null; }
      let last = null;
      for (;;) {
        let cast = "", doing = "";
        try { cast = (await readTextFile(appHome() + "/bullpen-cast.json")) || ""; } catch { /* none yet */ }
        try { doing = (await readTextFile(appHome() + "/bullpen-doing.json")) || ""; } catch { /* none yet */ }
        if (cast + "\u0000" + doing !== last) {
          last = cast + "\u0000" + doing;
          try { this.cast = JSON.parse(cast || "{}").cast || {}; } catch { this.cast = {}; }
          try { this.doing = JSON.parse(doing || "{}").doing || {}; } catch { this.doing = {}; }
          cx.notify();
        }
        await cx.sleep(3000);
      }
    });
    // Claude Code's own sub-agents (the Agent tool) have no pane, so Herdr doesn't list them: the
    // bullpen mod's subagents.pl reads them from each agent's session folder, every 3 s (10 s while the window
    // is in the background). A session it can't tell yet (a recap starting) keeps what it had.
    this.ccSubs = {};
    cx.spawn(async (cx) => {
      let last = "";
      for (;;) {
        const terms = agents().map((a) => a.address).filter((x) => !x.includes("/"));
        if (terms.length) {
          try {
            const r = await exec("perl", [appHome() + "/mods/bullpen/subagents.pl", home(), ...terms]);
            const got = JSON.parse(r.stdout || "{}"), next = {};
            for (const x of terms) next[x] = got[x]?.unsure ? this.ccSubs[x] || [] : got[x]?.subs || [];
            // the agents that run as herdr-chat chats (subagents.pl reads its registry)
            this.chats = new Set(terms.filter((x) => got[x]?.chat));
            const key = JSON.stringify(next);
            if (key !== last) { last = key; this.ccSubs = next; cx.notify(); }
          } catch { /* perl missing or a bad read: try again next time */ }
        }
        const w = window();
        await cx.sleep(w && !(w.active && w.visible) ? 10000 : 3000);
      }
    });
  }

  // Goes to an agent, and the Chat layout's chat with it (shared "agent-chat.target"). One run as a
  // herdr-chat chat goes to its chat pane in the same tab: its host's pane is hidden.
  go(a) {
    const pane = this.chats && this.chats.has(a.address) ? panes().find((p) => p.tab === a.tab && p.mod === "chat") : null;
    run("pane.focus", pane ? { pane: pane.pane } : { pane: a.pane });
    setShared("agent-chat.target", { terminal: a.address, at: Date.now() });
  }

  // Bullpen's character select window (the bullpen mod as a dialog), opened on this agent.
  pickCharacter(a) {
    openOverlay({ mod: "bullpen", kind: "dialog", width: 900, height: 620, props: { select: a.address } });
  }

  faceOf(a) {
    const cid = this.cast?.[a.address];
    return (cid && this.faces?.[cid]?.blocked?.[0]) || null;
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  // Keep offline pins until their terminal returns, and keep each pending until
  // core echoes the label so a failed write doesn't erase the old pin.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Sort agents"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared("agents.sort", s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it. `more`: rows
  // follow them (Claude Code's own sub-agents), so the last one isn't the end of the tree.
  tree(all, addr, lead = [], more = false) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1 && !more;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  // Every sub-agent row of `addr`: the pane ones (tree), then Claude Code's own, newest last. One of
  // Claude Code's is working until its parent hears back, then done for a while (subagents.pl).
  kids(all, addr) {
    const cc = this.ccSubs?.[addr] || [];
    const panes = this.tree(all, addr, [], cc.length > 0);
    return [...panes, ...cc.map((c, i) => ({
      t: { address: `${addr}#${c.id}`, status: c.running ? "working" : "done", cc: c, parent: addr },
      lines: [i === cc.length - 1 ? "└" : "├"],
    }))];
  }

  // A Claude Code sub-agent: what it was asked to do, what it's doing (its last tool), how long
  // it has run. It has no pane: a click goes to its parent.
  ccRow(t, s, now) {
    const k = s.t, c = k.cc, a = this.listedAgents.get(k.parent);
    const what = c.running ? c.doing || [c.type, c.model].filter(Boolean).join(" \u00b7 ") : "Done";
    const H = 36;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(H)
      .flex_none()
      .gap(0)
      .items_center()
      .cursor_pointer()
      .hover((st) => st.bg(t.hover))
      .tooltip([c.desc, [c.type, c.model, c.background ? "background" : ""].filter(Boolean).join(" \u00b7 ")].filter(Boolean).join("\n"))
      .on_click(() => { if (a) { this.go(a); } })
      .children(s.lines.map((l) => div().self_start().mt(-4).w(9).h(l === "\u2514" ? 17 : H + 4).mr(4).flex_none().relative()
        .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
        .when(l === "\u2514", (el) => el.border_b(1.5).rounded_bl(6))
        .when(l === "\u251c", (el) => el.child(div().absolute().left(0).top(0).w(9).h(17).border_b(1.5).border_color(t.input).rounded_bl(6)))))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().min_w(0).truncate().text_size(12.5).text_color(c.running ? t.foreground : t.muted).child(c.desc || c.type || "Sub-agent"))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(what)))
      .when(c.running, (el) => el.child(div().flex_none().ml(6).text_size(11).text_color(t.dim).child(duration(now - c.started))))
      .child(div().ml(6).child(this.status(t, { address: k.address, status: c.running ? "working" : "done" }, true)));
  }

  subRow(t, s, shown, compact) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(26)
      .flex_none()
      .gap(0)
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : this.peek(k.address)))
      .children(s.lines.map(l => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(l), el => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(this.status(t, { status: st }, compact));
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false) {
    const color = t[a.status] ?? t.dim;
    if (a.status === "working") return stars(`st-${a.address}`, t.working);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    // Idle: a ring; done: a dot.
    if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
  }

  render(cx) {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    const collapsed = narrow();
    const sort = sortOf();
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    this.listedAgents = new Map(list.map((a) => [a.address, a]));
    const all = terminals();
    this.migratePins(all);
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);
    // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
    // it, it gets no row of its own, unless it's pinned.
    const nested = new Set(collapsed ? [] : list.flatMap((a) => this.tree(all, a.address).map((s) => s.t.address)));
    list = list.filter((a) => a.pinned || !nested.has(a.address));
    const tabCounts = new Map();
    for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const byPriority = sort.id === "priority";
    // A helper's done is its own row's news: it doesn't pull a working parent out of Working.
    const kidRank = (k) => { const s = kidStatus(k, this.listed); return RANK[s === "done" ? "idle" : s] ?? 0; };
    const urgency = new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...this.kids(all, a.address).map((s) => kidRank(s.t)))]));
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];
    setAgentOrder(list.map((a) => a.address));

    const withKids = (a, i) => {
      const subs = collapsed ? [] : this.kids(all, a.address);
      const r = row(a, i, subs);
      if (this.folded.has(a.address)) return [r];
      return [r, ...subs.map((s) => (s.t.cc ? this.ccRow(t, s, now) : this.subRow(t, s, shown, byPriority)))];
    };

    // The fold chevron; folded, the count too, colored by the most urgent one.
    const fold = (a, subs) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const open = !this.folded.has(a.address);
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(11)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open ? this.folded.add(a.address) : this.folded.delete(a.address);
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
        .when(!open, (el) => el.child(String(subs.length)));
    };

    // A row reads "space \u00b7 detail": the detail is a tab someone named or the
    // agent's own title, never an automatic tab number unless two rows would
    // otherwise read the same.
    // Read the pane snapshot once: every host read copies the whole list into JS.
    const leads = leadPanes(panes());
    const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
    const labels = new Map(list.map(a => {
      const tab = tabs.get(a.tab);
      const many = tabCounts.get(a.tab) > 1;
      return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (a.title || a.program?.name || "")];
    }));
    const label = (a) => labels.get(a.address);
    const detail = new Map(list.map(a => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
    const seen = {};
    for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
    for (const a of list) {
      if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, label(a));
    }

    const row = (a, i, subs = []) => {
      const fr = this.faceOf(a);
      const pic = fr ? face(fr, 28, t) : icon(a.program, 16, t.foreground);
      const more = detail.get(a.address);
      // Bullpen's last tool, else the terminal's title when the row doesn't already say it
      const doing = fr ? this.doing?.[a.address] || (a.title && a.title !== more ? a.title : "") : "";
      // An agent on another machine (`vps/t7`) says which.
      const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .mx(6)
          .px(2)
          .rounded(6)
          .flex_none()
          .items_center()
          .gap(4)
          .when(a.focused, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click(() => { this.go(a); })
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.status(t, a, true)));
      }
      const when = this.since(a);
      const idle = a.status === "idle" && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !isPinned });
          // The row moves away from under the pointer, and no hover-out comes.
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      // Under a space header the space goes without saying; an automatic tab number says nothing.
      // Without a space header above (priority, pinned) the row names its space.
      const full = byPriority || isPinned;
      const name = full ? a.space_name || label(a) : more ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a));
      return h_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .h(fr ? 44 : 30)
        .flex_none()
        .rounded(8)
        .items_center()
        .gap(9)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => { this.go(a); })
        // the face (and a right click on the row): Bullpen's character select window, for this agent
        // (sub-agents fold with the chevron)
        .when(Boolean(fr) && this.canSelect, el => el.on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.pickCharacter(a); }))
        .when(Boolean(pic), el => el.child(div().id(`agent-face-${a.address}`).rounded(8).border_1().border_color("#00000000")
          .when(Boolean(fr) && this.canSelect, el => el.cursor_pointer().tooltip("Change character")
            .hover((s) => s.border_color(t.accent))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); this.pickCharacter(a); }))
          .child(pic)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().min_w(0).gap(5).items_center()
            .child(div().min_w(0).max_w(full && more ? 120 : 200).truncate().text_color(idle ? t.muted : t.foreground).when(Boolean(fr), el => el.font_semibold()).child(name))
            .when(full && Boolean(more), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`\u00b7 ${more}`))))
          .when(Boolean(doing), el => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(doing))))
        .when(Boolean(machine), el => el.child(div().text_size(10).text_color(t.dim).child(machine)))
        .when(subs.length > 0, el => el.child(fold(a, subs)))
        .when(this.hovered === a.address, el => el.child(pin))
        .when(this.hovered !== a.address && Boolean(when), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(now - when))))
        .child(this.status(t, a, byPriority && !isPinned));
    };

    // Groups in list order: spaces (grouped) or priority sections. Agents of a
    // space are next to each other in agents(), so neighbours make a group.
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", status: null, members: pinned }] : [];
    for (const a of rest) {
      const r = rankOf(a) || RANK.idle;
      const id = byPriority ? `sec-${r}` : `sp-${a.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
      else groups.push({ id, label: byPriority ? SECTION[r] : a.space_name || "", status: byPriority ? SECTION_STATUS[r] : null, members: [a] });
    }

    // A group's header; it folds the group. Folded, it says how many and the most urgent state.
    const header = (g) => {
      const open = !this.folded.has(g.id);
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      return h_flex()
        .id(g.id)
        .px(8)
        .pt(8)
        .h(30)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(11)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          open ? this.folded.add(g.id) : this.folded.delete(g.id);
          cx.notify();
        })
        .child(div().truncate().text_color(t[g.status] ?? t.dim).child(g.label))
        .when(byPriority || !open, (el) => el.child(div().text_color(t.dim).child(String(g.members.length))))
        .child(div().flex_1())
        .when(!open, (el) => el
          .when(!byPriority && top && top !== "idle", (el) => el.child(this.status(t, { status: top }, true)))
          .child(svg("mods/workspace-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));
    };
    const rows = collapsed
      ? list.flatMap(withKids)
      : groups.flatMap((g) => [header(g), ...(this.folded.has(g.id) ? [] : g.members.flatMap(withKids))]);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .px(16)
            .h(41)
            .pt(14)
            .pb(5)
            .flex_none()
            .items_center()
            .justify_between()
            .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
            .child(
              div()
                .id("ag-sort")
                .text_size(11)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => openOverlay({ mod: "agents-cast", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
                .tooltip(`Sort agents: ${sort.label}`)
                .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14)),
            ),
        ),
      )
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")),
      )
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").children(rows))
      .when(collapsed, (el) =>
        el.child(
          h_flex()
            .h(28)
            .items_center()
            .justify_center()
            .child(
              div()
                .id("collapse")
                .text_size(13)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }
}
