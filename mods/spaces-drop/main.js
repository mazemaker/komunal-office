// Modified from Herdr's shipped `sheet-side` mod (Apache-2.0, LICENSE-Herdr.txt): its Spaces part
// alone, plus drag and drop: drop a folder (or several) from Finder onto the list and each opens
// as a new space. A dropped file opens its parent folder. A space shows its project's icon (icon.pl), and
// its menu (this mod too, as a popup) can choose another. The sidebar's other parts stay Herdr's own.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { checking, exec, keys, layout, props, run, spaces, theme, window } from "herdr";
import { SpaceList, blockedAgents } from "./spaces.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode } from "./sidebar.js";
import { SidebarMenu, formatShortcut, icon } from "./menus.js";

const parentOf = p => p.replace(/\/+$/, "").replace(/\/[^/]*$/, "") || "/";

async function folderOf(path) {
  try {
    return (await exec("test", ["-d", path])).code === 0 ? path : parentOf(path);
  } catch {
    return path;
  }
}

async function openDropped(paths) {
  const seen = new Set();
  for (const p of paths) {
    const folder = await folderOf(p);
    if (seen.has(folder)) continue;
    seen.add(folder);
    run("space.new", { folder });
  }
}

export default class SpacesDrop extends View {
  init(_props, cx) {
    const options = props();
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    this.spaces = new SpaceList(cx, !checking());
    this.scroll = ScrollHandle.new();
  }

  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(icon(glyph, 15));
  }

  search(t, mac, width) {
    const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
    return h_flex().id("sheet-search").h(28).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
      .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
      .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint)));
  }

  heading(t, title) {
    return h_flex().h(30).flex_none().px(8).items_center().justify_between()
      .text_size(11.5).font_medium().text_color(t.dim).child(title);
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0) this.scroll.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  // Above the list, whatever space is shown: how many agents wait for you, and a way to the first.
  needsBar(t, narrow) {
    const waiting = blockedAgents();
    if (!waiting.length || narrow) return null;
    const first = waiting[0];
    return h_flex().id("spaces-needs").flex_none().h(28).mx(8).mb(4).px(9).gap(7).items_center().rounded(7)
      .bg(t.blocked).text_color(t.chrome).text_size(12).font_semibold().cursor_pointer()
      .hover(s => s.opacity(0.88))
      .tooltip(`${first.space_name}: ${first.title || first.app || "an agent"}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => run("agent.focus", { terminal: first.address }))
      .child(div().flex_1().min_w(0).truncate().child(waiting.length === 1 ? "1 agent needs you" : `${waiting.length} agents need you`))
      .child(div().flex_none().child("→"));
  }

  render() {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    const node = findNode(layout(), SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    const mac = window()?.platform === "macos";
    const searchRow = mac && !narrow && !window()?.fullscreen;
    const allSpaces = spaces();
    const spaceRows = this.spaces.rows(t, narrow, allSpaces);
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }
    return v_flex().id("spaces-drop").size_full().min_h(0).text_size(13)
      .on_drop(e => { if (e.paths?.length) openDropped(e.paths); })
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      .when(searchRow, el => el.child(h_flex().flex_none().px(8).child(this.search(t, mac, width))))
      .children([this.needsBar(t, narrow)].filter(Boolean))
      .child(this.heading(t, narrow ? "" : "Spaces").mt(1).mx(narrow ? 0 : 8)
        .when(narrow, el => el.justify_center().px(0))
        .child(this.button(t, "sheet-new-space", "plus", "New space", () => run("space.new"))))
      .child(v_flex().id("sheet-spaces").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
        .on_size_change((_size, cx) => {
          if (this.spaces.activeAt < 0) return;
          this.revealSpace();
          cx.notify();
        })
        .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx))
        .children(spaceRows));
  }
}
