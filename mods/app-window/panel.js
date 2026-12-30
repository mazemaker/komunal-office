// The panel: builds the project's app, opens it behind the other windows and chooses its size.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openOverlay, setShared, shared, theme } from "herdr";
import { ask, button, closeButton, Project } from "./parts.js";
import { Select } from "./select.js";

const WIDTH = 300, PAD = 14;
const close = () => setShared("app-window.open", false);

export class Panel {
  constructor(cx) {
    this.project = new Project();
    this.busy = null;      // { folder, text } while something is asked for
    this.problem = null;   // { folder, text }
    this.size = null;      // chosen before the app is open
    this.sizes = new Select("aw-size", "Size", cx);
    this.root = cx.focus_handle();
  }

  // One thing at a time; what goes wrong is said in the panel.
  work(text, cx, job) {
    if (this.busy) return;
    const folder = this.project.folder;
    this.busy = { folder, text };
    this.problem = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const { error } = (await job(cx)) ?? {};
        if (error) throw new Error(error);
      } catch (e) { this.problem = { folder, text: String(e.message ?? e) }; }
      this.busy = null;
      cx.notify();
    });
  }

  open(size, cx) {
    this.size = size;
    this.work("Opening…", cx, () => ask("open", this.project.folder, size ?? ""));
  }

  build(cx) {
    const size = this.size ?? this.project.state.size ?? "";
    this.work("Building…", cx, (cx) => this.project.build(cx, "open", size));
  }

  render(cx) {
    const t = theme(), folder = shared("app-window.project") ?? null, p = this.project;
    if (folder !== p.folder) { this.size = null; p.watch(folder, cx); }
    const s = p.state, mine = this.busy?.folder === folder;
    const status = !s || s.error ? "" : s.building ? "Building…" : s.running ? "Open" : "Not open";
    return v_flex().id("app-window").w(WIDTH).bg(t.surface).track_focus(this.root)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); close(); } })
      .child(h_flex().h(38).pl(PAD).pr(8).items_center().justify_between()
        .child(div().text_size(12.5).font_medium().text_color(t.foreground).child("App window"))
        .child(closeButton("aw-close", close, t)))
      .child(v_flex().px(PAD).pb(PAD).gap(10)
        .child(h_flex().items_center().justify_between().gap(8)
          .child(div().min_w(0).truncate().text_size(14).font_semibold().text_color(t.foreground).child(s?.name ?? folder?.split("/").pop() ?? ""))
          .child(div().flex_none().text_size(12).text_color(t.muted).child(status)))
        .children(this.body(s, mine, t)));
  }

  body(s, mine, t) {
    const say = (words, color = t.muted) => div().w_full().text_size(12.5).line_height(1.45).text_color(color).child(words);
    if (!s) return [say("Looking at the project…")];
    if (s.error) return [say(s.error)];
    const parts = [], line = () => div().h(1).w_full().bg(t.border);
    if (this.problem?.folder === this.project.folder) parts.push(say(this.problem.text, t.blocked));
    else if (s.ended === "failed" && !mine) parts.push(say("The last build failed. Its tab says why.", t.blocked));
    else if (s.ended === "unopened" && !mine) parts.push(say("It was built but didn't open. Its tab says why.", t.blocked));
    parts.push(...this.actions(s, mine, say, t));
    if (s.sizes.length) parts.push(line(), this.choice(s, t));
    if (s.canPicture) parts.push(line(), button("aw-pictures", "See every size", () => openOverlay({
      mod: "app-window", kind: "window", key: "app-window-pictures", width: 0.86, height: 0.84, props: { show: "pictures", folder: this.project.folder },
    }), t).w_full());
    return parts;
  }

  actions(s, mine, say, t) {
    const folder = this.project.folder, size = this.size ?? s.size;
    if (s.building) return [say("Its tab shows the progress. The app opens behind Herdr when it's done."), button("aw-open", "Building…", null, t).w_full()];
    if (this.busy) return [button("aw-open", mine ? this.busy.text : "Another project is opening…", null, t).w_full()];
    const pair = (...two) => h_flex().w_full().gap(8).children(two.map((el) => div().flex_1().min_w(0).child(el.w_full())));
    const build = (label) => button("aw-build", label, (_e, cx) => this.build(cx), t, true);
    const open = (label, main) => button("aw-open", label, (_e, cx) => this.open(size, cx), t, main);
    if (!s.built) {
      return s.canBuild ? [say("Builds in a new tab, then opens the app behind Herdr."), build("Build and open").w_full()]
        : [say("Not built yet. Once it is, it can be opened here.")];
    }
    const stale = s.changed && s.canBuild;
    if (s.running) {
      return [
        ...(stale ? [say("The code changed since this build. Rebuilding starts the app over."), build("Rebuild and reopen").w_full()] : []),
        pair(button("aw-front", "Show window", (_e, cx) => this.work("Showing…", cx, () => ask("front", folder)), t),
          button("aw-quit", "Quit", (_e, cx) => this.work("Quitting…", cx, () => ask("quit", folder)), t)),
      ];
    }
    if (stale) return [say("The code changed since the last build. Opens behind Herdr, so you can keep working."), pair(build("Build and open"), open("Open last build", false))];
    return [say("Opens behind Herdr, so you can keep working."), open("Open", true).w_full()];
  }

  choice(s, t) {
    const still = this.busy || s.building;
    const choose = (id, cx) => { if (this.project.state?.running) this.open(id, cx); else this.size = id; };
    return v_flex().w_full().gap(8)
      .child(this.sizes.render({
        items: s.sizes.map((d) => ({ id: d.id, name: d.name, note: `${d.w} × ${d.h}` })),
        chosen: this.size ?? s.size, choose: still ? null : choose, width: WIDTH - 2 * PAD,
      }, t))
      .when(s.running && !still, (el) => el.child(div().text_size(12).text_color(t.muted).child("Another size starts the app over.")));
  }
}
