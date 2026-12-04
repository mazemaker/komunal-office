// Modified from Herdr's shipped `sheet-side` mod (Apache-2.0, LICENSE-Herdr.txt), its agents list:
// each agent shows as its character in the voxel office (the bullpen mod), with what it is doing
// under its name; Claude Code's own sub-agents show as helpers; the face opens the character select.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, hc, run, shared, setShared, setAgentOrder, window, layoutOptions, openOverlay, readTextFile, appHome, exec, home } from "herdr";

// Working: "Stars", after boardui's agent-thinking indicator. Five four-point sparkles in a box
// (one big in the middle, four small around it), each growing in and fading out over about 1.4 s.
// Each star has its own period, so they drift apart and twinkle in turn.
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

// An agent's character, head and shoulders, from its standing (help-desk queue) sprite.
function face(fr, size, t) {
  const k = (size * 1.2) / fr.w;
  return div().relative().flex_none().w(size).h(size).rounded(7).bg(t.raised).border_1().border_color(t.border).overflow_hidden()
    .child(image("mods/bullpen/" + fr.file).absolute().left((size - fr.w * k) / 2).top(-Math.round(14 * k)).w(fr.w * k).h(fr.h * k));
}

const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
const urgency = status => rank[status] ?? 0;
const sections = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

// Keep the same title rules as the shipped Agents list.
const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== (lead?.terminal ?? lead?.address) && live !== program && !path && !live.includes("@") && live.toLowerCase() !== lead?.program?.key;
    const label = tab ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name) : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, detail, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function mark(t, status, compact = false, id = null) {
  if (status === "blocked") return h_flex().h(18).px(compact ? 4 : 6).flex_none().items_center().justify_center().rounded(5)
    .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold().child(compact ? "!" : "Needs you");
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return id ? slot.w(16).child(stars(id, t.working)) : slot.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900));
  const dot = div().size(7).rounded_full();
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return status === "done" ? slot.child(dot.bg(t.done)) : slot;
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose. Read fresh
// each time: several copies of this mod share the store, and none may write over another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });

    // Who plays whom in the voxel office (bullpen-cast.json, kept by its panel) and what each agent
    // is doing (bullpen-doing.json), looked at every 3 s; the office's sprites give the faces.
    // Without them, rows keep the program's icon.
    this.cast = {}; this.doing = {}; this.faces = null; this.ccSubs = {};
    if (!persist) return;
    cx.spawn(async cx => {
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
    // bullpen mod's subagents.pl reads them from each agent's session folder, every 3 s (10 s while
    // the window is in the background). A session it can't tell yet keeps what it had.
    cx.spawn(async cx => {
      let last = "";
      for (;;) {
        const terms = agents().map(a => a.address).filter(x => !x.includes("/"));
        if (terms.length) {
          try {
            const r = await exec("perl", [appHome() + "/mods/bullpen/subagents.pl", home(), ...terms]);
            const got = JSON.parse(r.stdout || "{}"), next = {};
            for (const x of terms) next[x] = got[x]?.unsure ? this.ccSubs[x] || [] : got[x]?.subs || [];
            // the agents that run as herdr-chat chats (subagents.pl reads its registry)
            this.chats = new Set(terms.filter(x => got[x]?.chat));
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
    const pane = this.chats?.has(a.address) ? panes().find(p => p.tab === a.tab && p.mod === "chat") : null;
    run("pane.focus", pane ? { pane: pane.pane } : { pane: a.pane });
    setShared("agent-chat.target", { terminal: a.address, at: Date.now() });
  }

  // The office's character select window (the bullpen mod as a dialog), opened on this agent.
  pickCharacter(a) {
    openOverlay({ mod: "bullpen", kind: "dialog", width: 900, height: 620, props: { select: a.address } });
  }

  faceOf(a) {
    const cid = this.cast?.[a.address];
    return (cid && this.faces?.[cid]?.blocked?.[0]) || null;
  }

  // When the agent's state last changed: Herdr's own time when the core reports it (Herdr 0.1.19+),
  // else the time this list first saw the state.
  changedAt(a) {
    return typeof a.since === "number" ? a.since : this.changed[a.address].at;
  }

  restorePins(all) {
    const stored = localStorage.getItem("agents.pendingPins");
    if (!stored) return;
    let pins;
    try { pins = JSON.parse(stored); } catch { return; }
    if (!Array.isArray(pins) || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    // The core's label is the confirmation, even if the write was sent earlier.
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
  }

  togglePin(agent, cx) {
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    cx.notify();
    // The feedback can expire while an older request still holds up this one.
    cx.timer.after(4000, cx => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      cx.notify();
    });

    // Use the same core label as terminal.pin, with a result we can check.
    // Serialize clicks on one row so a slow pin cannot overwrite a newer unpin.
    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async cx => {
      try {
        for (let next = this.pendingPins.get(address); next; next = this.pendingPins.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (this.pendingPins.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else this.pendingPins.delete(address);
          cx.notify();
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    // A fold outlives its agent only as long as the agent's age record does.
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) { for (const a of stale) delete choices[a]; saveHelperChoices(choices); }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }

  row(t, a, { label, detail }, members, now, byPriority, folded, forced) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const duration = age(now - this.changedAt(a));
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const fr = this.faceOf(a);
    const pic = fr ? face(fr, 28, t) : appIcon(a.program, 15, t);
    // the office's last tool, else the terminal's title when the row doesn't already say it
    const doing = fr ? this.doing?.[a.address] || (a.title && a.title !== detail && a.title !== label ? a.title : "") : "";
    const full = byPriority || a.pinned;
    const title = full ? a.space_name || label : detail ?? (/^\d+$/.test(label) ? a.program?.name || label : label);
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    return h_flex().id(`agent-${a.address}`).h(fr ? 44 : 30).px(8).gap(fr ? 9 : 7).rounded(7).flex_none().items_center()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, detail, machine].filter(Boolean).join(" · "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => this.go(a))
      // the face (and a right click on the row): the character select window, for this agent;
      // without a face, the program's icon folds the helpers as in Herdr's list
      .when(Boolean(fr) && this.canSelect, el => el.on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.pickCharacter(a); }))
      .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().rounded(8).border_1().border_color("#00000000").child(pic)
        .when(Boolean(fr) && this.canSelect, icon => icon.cursor_pointer().tooltip("Change character")
          .hover(s => s.border_color(t.accent))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.pickCharacter(a); }))
        .when(!fr && members.length > 0 && !forced, icon => icon.on_click(toggle))))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().min_w(0).items_center().gap(5)
          .child(div().min_w(0).max_w(full && detail ? 112 : 200).truncate().text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).when(Boolean(fr), el => el.font_semibold()).child(title))
          .when(full && Boolean(detail), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${detail}`))))
        .when(Boolean(doing), el => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(doing))))
      .when(Boolean(machine), el => el.child(div().text_size(10).text_color(t.dim).child(machine)))
      .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
        .text_size(11.5).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
        .when(!forced, btn => btn.h(18).px(3).rounded(4).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .when(folded, btn => btn.child(String(members.length)))))
      .when(this.hovered === a.address, el => el.child(
        div().id(`pin-${a.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(a.pinned ? "Unpin" : "Pin to the top")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.togglePin(a, cx);
          })
          .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13))))
      .when(this.hovered !== a.address, el => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(duration)))
      .child(mark(t, a.status, byPriority && !a.pinned, `st-${a.address}`));
  }

  // A Claude Code sub-agent: what it was asked to do, what it's doing (its last tool), how long it
  // has run. It has no pane: a click goes to its parent.
  ccRow(t, parent, { terminal: k, lines }, byPriority, now) {
    const c = k.cc, a = agents().find(x => x.address === parent);
    const what = c.running ? c.doing || [c.type, c.model].filter(Boolean).join(" · ") : "Done";
    const H = 36;
    return h_flex().id(`helper-${k.address}`).h(H).pl(28).pr(8).rounded(7).flex_none().items_center()
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([c.desc, [c.type, c.model, c.background ? "background" : ""].filter(Boolean).join(" · ")].filter(Boolean).join("\n"))
      .on_click(() => { if (a) this.go(a); })
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(line === "└" ? 22 : H + 4).mr(4).flex_none().relative()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└", el => el.border_b(1.5).rounded_bl(6))
        .when(line === "├", el => el.child(div().absolute().left(0).top(0).w(9).h(22).border_b(1.5).border_color(t.input).rounded_bl(6)))))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().min_w(0).truncate().text_size(12.5).text_color(c.running ? t.foreground : t.muted).child(c.desc || c.type || "Sub-agent"))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(what)))
      .when(c.running, el => el.child(div().flex_none().ml(6).text_size(11.5).text_color(t.dim).child(age(now - c.started))))
      .child(div().ml(6).child(mark(t, c.running ? "working" : "done", byPriority, `st-${k.address}`)));
  }

  subRow(t, parent, { terminal: k, status, lines }, shown, listed, byPriority) {
    const pic = appIcon(k.program, 14, t);
    return h_flex().id(`helper-${parent}-${k.address}`).h(26).pl(28).pr(8).rounded(7).flex_none().items_center()
      .when(k.address === shown, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(k.address === shown ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(mark(t, status, byPriority));
  }

  rows(t, rail) {
    const all = terminals();
    if (this.persist) this.restorePins(all);
    const list = agents().map(agent => {
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    });
    const listed = new Map(list.map(a => [a.address, a.status]));
    const families = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!families.has(k.parent)) families.set(k.parent, []);
      families.get(k.parent).push(k);
    }
    const tree = (parent, lead = [], more = false) => {
      const members = families.get(parent) ?? [];
      return members.flatMap((k, i) => {
        const last = i === members.length - 1 && !more;
        const status = listed.get(k.address) ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
        return [{ terminal: k, status, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
      });
    };
    // Pane helpers, then Claude Code's own sub-agents (working until their parent hears back, then
    // done for a while).
    const ccKids = a => (this.ccSubs?.[a.address] ?? []).map((c, i, cc) => ({
      terminal: { address: `${a.address}#${c.id}`, cc: c }, status: c.running ? "working" : "done",
      lines: [i === cc.length - 1 ? "└" : "├"],
    }));
    const helpers = new Map(list.map(a => { const cc = ccKids(a); return [a.address, [...tree(a.address, [], cc.length > 0), ...cc]]; }));
    const nested = new Set([...helpers.values()].flatMap(ks => ks.filter(k => !k.terminal.cc).map(k => k.terminal.address)));
    const status = a => [a.status, ...helpers.get(a.address).map(k => k.status === "done" ? "idle" : k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.track(list, now);
    const top = list.filter(a => rail || a.pinned || !nested.has(a.address)).map(a => ({ agent: a, state: status(a) }));
    const byPriority = !groupedBySpace();
    if (byPriority) top.sort((a, b) => urgency(b.state) - urgency(a.state)
      || this.changedAt(b.agent) - this.changedAt(a.agent)
      || b.agent.seq - a.agent.seq);
    const pinned = top.filter(item => item.agent.pinned);
    const rest = top.filter(item => !item.agent.pinned);

    const ordered = [...pinned, ...rest];
    setAgentOrder(ordered.map(({ agent }) => agent.address));
    // A fixed cell centered in the rail: the rail is wider where window buttons sit above it.
    if (rail) return ordered.map(({ agent: a }, i) => h_flex().flex_none().justify_center().child(h_flex().id(`agent-${a.address}`).w(36).h(26).px(1).gap(3)
      .rounded(6).flex_none().items_center().when(a.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .tooltip(`${a.space_name} · ${a.tab_name}`).on_click(() => this.go(a))
      .child(h_flex().flex_1().min_w(0).justify_end().child((this.faceOf(a) && face(this.faceOf(a), 20, t)) ?? appIcon(a.program, 15, t) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
      .child(mark(t, a.status, true))));

    const titles = labelsFor(ordered.map(({ agent }) => agent));
    const shown = focused()?.agent;
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({ id, label: byPriority ? sections[section] : agent.space_name, members: [item], state: byPriority ? section : null });
    }
    return groups.flatMap(({ id, label, members, state }) => {
      const idle = state === "idle";
      const open = idle ? this.idleOpen : !this.folded.has(id);
      const top = members.reduce((top, { agent }) => urgency(agent.status) > urgency(top) ? agent.status : top, null);
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11.5)
        .text_color(idle ? t.muted : t[state] ?? t.dim).child(div().font_medium().truncate().child(label))
        .when(byPriority || !open, el => el.child(div().text_color(t.dim).child(String(members.length))))
        .rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => {
          if (idle) {
            this.idleOpen = !open;
            if (this.persist) localStorage.setItem("idle.open", String(this.idleOpen));
          } else if (open) this.folded.add(id);
          else this.folded.delete(id);
          cx.notify();
        })
        .child(div().flex_1())
        .when(!open && !byPriority && top && top !== "idle", el => el.child(mark(t, top, true)))
        .when(!open || idle, el => el.child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).text_color(t.dim)));
      const choices = helperChoices();
      return [header, ...(open ? members.flatMap(({ agent: a }) => {
        const kids = helpers.get(a.address);
        const forced = kids.some(k => k.status === "blocked");
        // Until the person chooses, the layout's option decides; a helper that needs you always shows.
        const folded = (choices[a.address] ?? layoutOptions().helpers === "folded") && !forced;
        return [this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced),
          ...(folded ? [] : kids.map(k => k.terminal.cc ? this.ccRow(t, a.address, k, byPriority, now) : this.subRow(t, a.address, k, shown, listed, byPriority)))];
      }) : [])];
    });
  }
}
