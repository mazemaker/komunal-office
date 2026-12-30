// A dropdown: the chosen one on a button, all of them in a list under it. app-window and layout-host have the same file,
// as each works without the other.
//
//   Enter, Space, ↑ ↓   open the list
//   ↑ ↓, Home, End      move in it
//   Enter, Space        choose
//   Esc, Tab            close it

import { div, svg } from "gpui-kit";
import { Button, h_flex, Popup, v_flex } from "gpui-base";

const hold = (_e, cx) => cx.stop_propagation();   // a press elsewhere drags the window

export class Select {
  constructor(id, label, cx) {
    this.id = id;
    this.label = label;
    this.at = null;          // the marked row, null while the list is closed
    this.pressed = false;    // Enter or Space went down in the list: it chooses when it comes up, so the button doesn't get it
    this.over = false;       // the pointer is on the button, which closes the list itself
    this.trigger = cx.focus_handle();
    this.list = cx.focus_handle();
  }

  show(at) { this.at = Math.max(0, at); this.pressed = false; this.list.focus(); }
  hide() { this.at = null; this.trigger.focus(); }

  // items: [{ id, name, note, off }], off being why it can't be chosen. none: what the button says while none is chosen.
  // choose(id, cx) is told of another one than the chosen; without it nothing can be chosen now.
  render({ items, chosen, choose, width, none = "Choose one" }, t) {
    const now = items.findIndex((d) => d.id === chosen), name = items[now]?.name ?? none;
    if (!choose) this.at = null;
    const pick = (i, cx) => {
      this.hide();
      if (i !== now) choose(items[i].id, cx);
      cx.notify();
    };
    const button = Button.new(this.id).w(width).h(32).px(10).flex().items_center().gap(10).rounded(7).border(1).border_color(this.at === null ? t.border : t.accent)
      .text_size(12.5).track_focus(this.trigger).focus((x) => x.border_color(t.accent)).accessibility_label(`${this.label}: ${name}`)
      .on_mouse_down("left", hold).on_hover((over) => { this.over = over; })
      .child(div().flex_none().text_color(t.muted).child(this.label))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(choose && now >= 0 ? t.foreground : t.muted).child(name))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(13).flex_none().text_color(t.muted))
      .when(!choose, (el) => el.bg(t.selected).border_color(t.selected).cursor_not_allowed())
      .when(Boolean(choose), (el) => el.cursor_pointer().hover((x) => x.bg(t.hover))
        .on_click((_e, cx) => { if (this.at === null) this.show(now); else this.hide(); cx.notify(); })
        .on_key_down((e, cx) => {
          if (e.key !== "down" && e.key !== "up") return;
          cx.stop_propagation();
          this.show(now);
          cx.notify();
        }));
    return Popup.new(this.id + "-list", button).anchor("top_left").when(this.at !== null, (el) => el.content(this.rows(items, now, pick, width, t)));
  }

  rows(items, now, pick, width, t) {
    const chooses = (e) => e.key === "enter" || e.key === "space";
    // To the first that can be chosen from there on, in steps of one; the mark stays where it is without one.
    const move = (from, step) => { for (let i = from; items[i]; i += step) if (!items[i].off) { this.at = i; return; } };
    const row = (d, i) => h_flex().id(`${this.id}-${d.id}`).h(30).px(8).gap(8).items_center().rounded(5).text_size(12.5)
      .role("list_box_option").aria_selected(i === now).accessibility_label([d.name, d.note, d.off].filter(Boolean).join(", "))
      .when(i === this.at, (el) => el.bg(t.selected).aria_active_descendant())
      .when(Boolean(d.off), (el) => el.cursor_not_allowed().tooltip(d.off))
      .when(!d.off, (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); pick(i, cx); })
        .on_hover((over, cx) => { if (over && this.at !== null && this.at !== i) { this.at = i; cx.notify(); } }))
      .child(div().w(12).flex_none().text_color(t.accent).child(i === now ? "✓" : ""))
      .child(div().flex_1().whitespace_nowrap().text_color(d.off ? t.dim : t.foreground).when(i === now, (el) => el.font_medium()).child(d.name))
      .child(div().flex_none().text_size(12).text_color(d.off ? t.dim : t.muted).child(d.note ?? ""));
    return v_flex().id(this.id + "-rows").role("list_box").accessibility_label(this.label).track_focus(this.list)
      .min_w(width).mt(4).p(4).rounded(8).border(1).border_color(t.border).bg(t.popover).shadow_md()   // above the panel it covers
      .on_mouse_down("left", hold)
      .on_mouse_down_out((_e, cx) => { if (!this.over) { this.at = null; cx.notify(); } })
      .on_key_down((e, cx) => {
        cx.stop_propagation();
        if (e.key === "down") move(this.at + 1, 1);
        else if (e.key === "up") move(this.at - 1, -1);
        else if (e.key === "home") move(0, 1);
        else if (e.key === "end") move(items.length - 1, -1);
        else if (e.key === "escape" || e.key === "tab") this.hide();
        else { if (chooses(e)) this.pressed = true; return; }
        cx.notify();
      })
      .on_key_up((e, cx) => { if (this.pressed && chooses(e)) { cx.stop_propagation(); pick(this.at, cx); } })
      .children(items.map(row));
  }
}
