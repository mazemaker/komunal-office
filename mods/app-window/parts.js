// What the panel and the pictures share: the helper, a project's state, and a button.

import { Button } from "gpui-base";
import { appHome, checking, exec, run, spaces } from "herdr";

const helper = () => `${appHome()}/mods/app-window/app.pl`;

export async function ask(...args) {
  const r = await exec("/usr/bin/perl", [helper(), ...args.map(String)], { timeout: 600000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "The App window helper failed");
  return JSON.parse(r.stdout || "{}");
}

// What app.pl says of the project, kept up to date: it sleeps in "app.pl wait" until something changes.
export class Project {
  constructor(changed = (_cx) => {}) {
    this.changed = changed;
    this.folder = null;
    this.state = null;   // null until it has answered; { error } when it can't
    this.turn = 0;
  }

  watch(folder, cx) {
    if (folder === this.folder) return;
    this.folder = folder;
    this.state = null;
    const turn = ++this.turn;
    if (folder && !checking()) cx.spawn((cx) => this.follow(folder, turn, cx));
  }

  async follow(folder, turn, cx) {
    for (let mark = null; ;) {
      let state;
      try { state = mark === null ? await ask("state", folder) : await ask("wait", folder, mark); } catch (e) { state = { error: String(e.message ?? e) }; }
      if (turn !== this.turn) return;
      mark = state.error ? null : state.mark;
      this.state = state;
      this.changed(cx);
      cx.notify();
      if (state.error) await cx.sleep(5000);
    }
  }

  // In a tab, so its output can be read. It goes on without the panel, and ends its own terminal, and so the tab, unless
  // something went wrong. Done once the build is seen to have begun.
  async build(cx, ...then) {
    const was = this.state?.mark, space = spaces().find((s) => s.active)?.id;
    run("tab.new", { name: "Build", space, folder: this.folder, focus: false,
      argv: ["/bin/zsh", "-lc", '/usr/bin/perl "$0" build "$@" && exec hc kill "$HC_TERMINAL_ID"', helper(), this.folder, ...then] });
    for (let i = 0; i < 40 && this.state?.mark === was; i++) await cx.sleep(250);
  }
}

export const hold = (_e, cx) => cx.stop_propagation();   // a press elsewhere drags the window

// main: the one thing to do next. Without an action it says what is going on and can't be pressed.
export function button(id, label, action, t, main = false) {
  const b = Button.new(id).h(32).px(12).min_w(0).flex().items_center().justify_center().rounded(7).border(1).text_size(12.5).font_medium()
    .on_mouse_down("left", hold).focus((s) => s.border_color(t.accent));
  if (!action) return b.bg(t.selected).border_color(t.selected).text_color(t.muted).cursor_not_allowed().child(label);
  if (main) return b.bg(t.foreground).border_color(t.foreground).text_color(t.surface).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(action).child(label);
  return b.border_color(t.border).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action).child(label);
}

export function closeButton(id, close, t) {
  return Button.new(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).border(1).border_color(t.surface).text_size(12).text_color(t.muted).cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).focus((s) => s.border_color(t.accent)).accessibility_label("Close").tooltip("Close (Esc)")
    .on_mouse_down("left", hold).on_click(close).child("✕");
}
