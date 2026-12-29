// The image viewer: a window over the layout, opened by link.js. The terminal beside it stays usable.
// Props: { images: [{ path, file, w, h }], at }. `path` is the image, `file` what image() draws.
//
//   ← →              the other images the terminal printed
//   + − 0            zoom in, zoom out, fit (also a pinch, or Cmd / Ctrl + scroll at the pointer)
//   scroll, drag     move an image that is larger than the window
//   Esc              close

import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, exec, notify, props, settings, theme, window } from "herdr";

const STEP = 1.25, MOST = 8;   // one zoom step; the largest zoom
const nameOf = (path) => path.split(/[\\/]/).pop();
const uiZoom = () => settings()?.zoom || 1;   // events and sizes come in window px, drawing is in layout px

export default class ImageViewer extends View {
  init(_props, cx) {
    this.images = props()?.images ?? [];
    this.at = props()?.at ?? 0;
    this.frame = null;   // the picture area's size
    this.drag = null;
    this.fit();
    this.focus = cx.focus_handle();
    this.focus.focus();
  }

  get img() { return this.images[this.at]; }

  // zoom null: as large as fits. x, y: how far the image's center is from the area's.
  fit() { this.zoom = null; this.x = 0; this.y = 0; }

  // Small pictures aren't blown up to fit; an svg stays sharp, so it is.
  fitScale() {
    const { w, h } = this.img, f = this.frame ?? { w: 800, h: 600 };
    return Math.min(f.w / w, f.h / h, /\.svg$/.test(this.img.file) ? MOST : 1);
  }

  scale() { return this.zoom ?? this.fitScale(); }

  // The point (px, py) of the area, counted from its center, stays where it is.
  zoomTo(scale, px = 0, py = 0) {
    const was = this.scale();
    this.zoom = Math.min(Math.max(MOST, this.fitScale()), Math.max(Math.min(0.1, this.fitScale()), scale));
    const k = this.zoom / was;
    this.move(px - (px - this.x) * k, py - (py - this.y) * k);
  }

  // No further than the image's edge at the area's edge.
  move(x, y) {
    const s = this.scale(), f = this.frame ?? { w: 800, h: 600 };
    const mx = Math.max(0, (this.img.w * s - f.w) / 2), my = Math.max(0, (this.img.h * s - f.h) / 2);
    this.x = Math.min(mx, Math.max(-mx, x));
    this.y = Math.min(my, Math.max(-my, y));
  }

  larger() {
    const s = this.scale(), f = this.frame;
    return Boolean(f) && (this.img.w * s > f.w + 1 || this.img.h * s > f.h + 1);
  }

  go(step) {
    const n = this.images.length;
    if (n < 2) return;
    this.at = (this.at + step + n) % n;
    this.fit();
  }

  key(e) {
    const k = e.key_char || e.key;
    if (e.key === "escape") closeOverlay(props().overlay);
    else if (e.key === "left") this.go(-1);
    else if (e.key === "right") this.go(1);
    else if (k === "+" || k === "=") this.zoomTo(this.scale() * STEP);
    else if (k === "-") this.zoomTo(this.scale() / STEP);
    else if (k === "0") this.fit();
    else return false;
    return true;
  }

  // In the system's own app, or shown in its folder.
  open(folder, cx) {
    const { path } = this.img, os = window()?.platform;
    const [app, ...args] = os === "macos" ? ["open", ...(folder ? ["-R"] : []), path]
      : os === "windows" ? ["explorer", folder ? `/select,${path}` : path]
        : ["xdg-open", folder ? path.replace(/\/[^/]*$/, "") || "/" : path];
    cx.spawn(async () => {
      let ok = false;
      try { ok = (await exec(app, args)).code === 0 || os === "windows"; } catch { /* not there */ }   // explorer always answers 1
      if (!ok) notify({ title: `Can't open ${nameOf(path)}`, body: "It may have been moved or removed.", level: "error" });
    });
  }

  // Where an event was, from the area's center.
  point(e) {
    const k = uiZoom(), p = e.local_position;
    return p ? [p.x / k - this.frame.w / 2, p.y / k - this.frame.h / 2] : [0, 0];
  }

  render() {
    const t = theme();
    if (!this.img) return div().size_full().bg(t.surface);
    const { w, h, file, path } = this.img, s = this.scale(), n = this.images.length;
    const hold = (_e, cx) => cx.stop_propagation();   // a press elsewhere drags the window
    const button = (id, label, tip, action) => h_flex().id(id).flex_none().h(26).min_w(26).px(8).items_center().justify_center()
      .rounded(6).text_size(12).text_color(t.muted).cursor_pointer().hover((x) => x.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_mouse_down("left", hold).on_click((_e, cx) => { this.focus.focus(); action(cx); cx.notify(); }).child(label);

    const bar = h_flex().flex_none().h(40).pl(14).pr(8).gap(2).items_center().border_b(1).border_color(t.border)
      .child(div().id("iv-name").min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).tooltip(path).child(nameOf(path)))
      .child(div().flex_none().pl(8).text_size(11.5).text_color(t.dim).child(`${Math.round(w)} × ${Math.round(h)}`))
      .child(div().flex_1())
      .when(n > 1, (el) => el
        .child(button("iv-prev", "‹", "Previous image (←)", () => this.go(-1)))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child(`${this.at + 1} / ${n}`))
        .child(button("iv-next", "›", "Next image (→)", () => this.go(1)))
        .child(div().flex_none().w(8)))
      .child(button("iv-out", "−", "Zoom out (−)", () => this.zoomTo(this.scale() / STEP)))
      .child(button("iv-fit", `${Math.round(s * 100)}%`, "Fit to the window (0)", () => this.fit()).min_w(48))
      .child(button("iv-in", "+", "Zoom in (+)", () => this.zoomTo(this.scale() * STEP)))
      .child(div().flex_none().w(8))
      .child(button("iv-open", "Open", "Open in the system's app", (cx) => this.open(false, cx)))
      .child(button("iv-folder", "Show", "Show in its folder", (cx) => this.open(true, cx)))
      .child(button("iv-close", "✕", "Close (Esc)", () => closeOverlay(props().overlay)));

    const W = w * s, H = h * s, f = this.frame;
    const area = div().id("iv-area").flex_1().min_h(0).w_full().relative().overflow_hidden().bg(t.canvas ?? t.background)
      .on_size_change((size, cx) => {
        const k = uiZoom();
        this.frame = { w: size.width / k, h: size.height / k };
        this.move(this.x, this.y);
        cx.notify();
      })
      .when(this.larger(), (el) => (this.drag ? el.cursor_grabbing() : el.cursor_grab()))
      .on_mouse_down("left", (e, cx) => {
        this.focus.focus();
        if (!this.larger()) return;
        cx.stop_propagation();
        this.drag = { x: e.position.x, y: e.position.y, fromX: this.x, fromY: this.y };
        cx.notify();
      })
      .on_window_mouse_move((e, cx) => {
        const d = this.drag;
        if (!d) return;
        if (e.pressed_button !== "left") this.drag = null;   // released outside Herdr
        else this.move(d.fromX + (e.position.x - d.x) / uiZoom(), d.fromY + (e.position.y - d.y) / uiZoom());
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.drag) { this.drag = null; cx.notify(); } })
      .on_scroll_wheel((e, cx) => {
        cx.stop_propagation();
        if (!this.frame) return;
        if (e.modifiers.platform || e.modifiers.control) this.zoomTo(this.scale() * Math.exp(e.delta.y / 200), ...this.point(e));
        else this.move(this.x + e.delta.x / uiZoom(), this.y + e.delta.y / uiZoom());
        cx.notify();
      })
      .on_pinch((e, cx) => {
        cx.stop_propagation();
        if (this.frame) this.zoomTo(this.scale() * (1 + e.delta), ...this.point(e));
        cx.notify();
      })
      // Drawn once the area's size is known, so it never jumps.
      .when(Boolean(f), (el) => el.child(div().absolute().left((f.w - W) / 2 + this.x).top((f.h - H) / 2 + this.y).w(W).h(H)
        .child(image(file).size_full())));

    return v_flex().id("image-viewer").size_full().bg(t.surface)
      .track_focus(this.focus)
      .on_key_down((e, cx) => {
        const m = e.modifiers;
        if (m.platform || m.control || m.alt || !this.key(e)) return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(bar).child(area);
  }
}
