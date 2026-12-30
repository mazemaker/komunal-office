// The pictures: one screen of the project's app at every size, side by side at one scale. Taken without a window, and
// again by themselves after each build while this is open. Props: { folder }.
//
//   a picture     that size alone, as large as fits
//   ← →           the size before and after it
//   Esc           back to every size, then close

import { div, image } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { closeOverlay, props, settings, theme } from "herdr";
import { ask, button, closeButton, hold, Project } from "./parts.js";

const PAD = 24, GAP = 20, CAPTION = 60;   // around the pictures, between them, and the room for their names
const uiZoom = () => settings()?.zoom || 1;   // sizes come in window px, drawing is in layout px
const close = () => closeOverlay(props().overlay);

export class Pictures {
  constructor(cx) {
    this.project = new Project((cx) => this.look(cx));
    this.screen = null;
    this.shown = null;     // { screen, pictures, built }
    this.wanted = null;    // the screen being taken, null when none is
    this.again = false;    // another was asked for meanwhile
    this.tried = null;     // the build they were last taken of
    this.problem = null;
    this.alone = null;     // the size shown alone
    this.frame = null;     // the room for the pictures
    this.root = cx.focus_handle();
    this.root.focus();
  }

  // After a build, and when the window opens.
  look(cx) {
    const s = this.project.state;
    if (s.error || !s.built || !s.canPicture) return;
    this.screen ??= s.screen;
    if (this.tried !== s.built) this.take(this.screen, cx);
  }

  // The last one asked for is the one shown, also when it is asked for while another is taken.
  take(screen, cx) {
    const busy = this.wanted !== null;
    this.screen = this.wanted = screen;
    this.problem = null;
    cx.notify();
    if (busy) { this.again = true; return; }
    cx.spawn(async (cx) => {
      do {
        this.again = false;
        const name = this.wanted, built = this.tried = this.project.state.built;
        let got;
        try { got = await ask("pictures", this.project.folder, name); } catch (e) { got = { error: String(e.message ?? e) }; }
        if (this.again) continue;
        if (got.error) this.problem = got.error;
        else this.shown = { ...got, built };
      } while (this.again);
      this.wanted = null;
      cx.notify();
    });
  }

  key(e) {
    const sizes = this.project.state?.sizes ?? [], at = sizes.findIndex((d) => d.id === this.alone);
    if (e.key === "escape") { if (at < 0) close(); else this.alone = null; }
    else if (at >= 0 && (e.key === "left" || e.key === "right")) this.alone = sizes[(at + (e.key === "left" ? -1 : 1) + sizes.length) % sizes.length].id;
    else return false;
    return true;
  }

  render(cx) {
    this.project.watch(props()?.folder ?? null, cx);
    const t = theme(), s = this.project.state;
    const ready = s && !s.error && s.built && s.canPicture;
    const status = this.wanted ? "Taking pictures…" : s?.building ? "Building…" : "";
    return v_flex().id("app-window-pictures").size_full().bg(t.surface).track_focus(this.root)
      .on_key_down((e, cx) => {
        const m = e.modifiers;
        if (m.platform || m.control || m.alt || !this.key(e)) return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().flex_none().h(46).pl(PAD).pr(10).gap(12).items_center()
        .child(div().min_w(0).truncate().text_size(14).font_semibold().text_color(t.foreground).child(s?.name ? `${s.name} at every size` : "Every size"))
        .child(div().flex_1().text_size(12).text_color(t.muted).child(status))
        .when(Boolean(ready), (el) => el.child(button("aw-again", "Take again", this.wanted ? null : (_e, cx) => { this.root.focus(); this.take(this.screen, cx); }, t).h(28)))
        .child(closeButton("aw-pictures-close", close, t)))
      .when(Boolean(ready), (el) => el.child(this.screens(s, t)))
      .children(this.notices(s, t))
      .child(div().id("aw-room").flex_1().min_h(0).w_full().overflow_hidden().bg(t.canvas ?? t.background)
        .on_size_change((size, cx) => { this.frame = { w: size.width / uiZoom(), h: size.height / uiZoom() }; cx.notify(); })
        .child(this.room(s, ready, t)));
  }

  screens(s, t) {
    return h_flex().flex_none().w_full().px(PAD - 9).pb(10).gap(2).flex_wrap().children(s.screens.map((name, i) => {
      const on = name === this.screen;
      return Button.new("aw-screen-" + i).h(28).px(9).flex().items_center().rounded(6).border(1).border_color(on ? t.selected : t.surface).text_size(12.5)
        .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected)).focus((x) => x.border_color(t.accent))
        .on_mouse_down("left", hold)
        .when(!on, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.take(name, cx)))
        .child(name);
    }));
  }

  notices(s, t) {
    const note = (words, action, color = t.foreground) => h_flex().flex_none().w_full().px(PAD).py(8).gap(12).items_center().justify_between().border_t(1).border_color(t.border)
      .child(div().min_w(0).text_size(12.5).line_height(1.45).text_color(color).child(words)).when(Boolean(action), (el) => el.child(action));
    if (!s || s.error || s.building) return [];
    if (this.problem) return [note(this.problem, null, t.blocked)];
    if (s.ended === "failed") return [note("The last build failed. Its tab says why.", s.canBuild ? this.build("Build again", t) : null, t.blocked)];
    if (s.built && s.changed && s.canBuild) return [note("The code changed after these pictures.", this.build("Build and take again", t))];
    return [];
  }

  build(label, t) { return button("aw-pictures-build", label, (_e, cx) => { this.root.focus(); cx.spawn((cx) => this.project.build(cx)); }, t).h(28).flex_none(); }

  room(s, ready, t) {
    const middle = (...parts) => v_flex().size_full().items_center().justify_center().gap(12).children(parts);
    const say = (words) => div().max_w(420).text_size(13).line_height(1.45).text_color(t.muted).child(words);
    if (!s) return middle(say("Looking at the project…"));
    if (s.error) return middle(say(s.error));
    if (!s.canPicture) return middle(say("The project's description has no \"picture\", \"screens\" or \"sizes\"."));
    if (!ready) return s.building ? middle(say("Building. The pictures come when it's done.")) : middle(say("Not built yet."), ...(s.canBuild ? [this.build("Build and take pictures", t)] : []));
    const f = this.frame;
    if (!f) return div();
    const one = s.sizes.find((d) => d.id === this.alone);
    if (one) {
      const scale = Math.min((f.w - 2 * PAD) / one.w, (f.h - PAD - CAPTION) / one.h, 1);
      return v_flex().size_full().items_center().justify_center().child(this.picture(one, scale, null, "Back to every size", t));
    }
    const sum = s.sizes.reduce((w, d) => w + d.w, 0), tallest = Math.max(...s.sizes.map((d) => d.h));
    const scale = Math.max(0.05, Math.min((f.w - 2 * PAD - GAP * (s.sizes.length - 1)) / sum, (f.h - PAD - CAPTION) / tallest, 1));
    return h_flex().size_full().items_end().justify_center().gap(GAP).pb(4).children(s.sizes.map((d) => this.picture(d, scale, d.id, "See it alone", t)));
  }

  // Its outline is there before the picture is, at the same place and size.
  picture(d, scale, then, tip, t) {
    const got = this.shown?.screen === this.screen ? this.shown.pictures.find((p) => p.size === d.id) : null;
    const w = Math.round(d.w * scale), h = Math.round(d.h * scale), r = (d.radius ?? 0) * scale, under = got?.said ?? "";
    const words = got?.error ?? (got || !this.wanted ? "" : "…");
    return v_flex().w(w).flex_none().gap(8)
      .child(Button.new("aw-picture-" + d.id).w(w).h(h).rounded(r).border(1).border_color(t.border).overflow_hidden().accessibility_label(`${d.name}, ${this.screen}`)
        .focus((x) => x.border_color(t.accent)).hover((x) => x.border_color(t.foreground)).on_mouse_down("left", hold)
        .cursor_pointer().tooltip(tip).on_click((_e, cx) => { this.root.focus(); this.alone = then; cx.notify(); })
        .child(got?.file ? image(got.file).w(w).h(h).rounded(r)
          : h_flex().size_full().p(8).items_center().justify_center().text_size(12).line_height(1.4).text_color(got?.error ? t.blocked : t.muted).child(words)))
      .child(v_flex().h(CAPTION - 14).w_full().items_center().text_size(12.5)
        .child(div().max_w_full().truncate().font_medium().text_color(t.foreground).child(d.name))
        .child(div().max_w_full().truncate().text_size(12).text_color(t.muted).child(under || `${d.w} × ${d.h}`)));
  }
}
