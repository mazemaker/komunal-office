// Layout Host: the Expo project of the shown space on a device of any size, in Layout Host's own window. This is its
// control panel, a small window over the layout; tabs-chat's Layout Host button opens it and says which project.
//
// It keeps out of the way: Layout Host opens behind the other windows and never takes the keyboard, Metro runs in a tab
// of its own at a low priority, and the panel sleeps until Layout Host tells of a change (host.pl wait).

import { View, div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, run, setShared, shared, spaces, theme } from "herdr";
import { Select } from "./select.js";

const TELL = "io.screenagers.layout.";   // Layout Host listens to notifications with these names
const WIDTH = 300, PAD = 14;
// In the order of Layout Host's layout-devices.json: it tells a device by its place there.
const DEVICES = [
  ["iphone-x", "iPhone X", 375, 812],
  ["iphone-16e", "iPhone 16e", 390, 844],
  ["iphone-18-pro", "iPhone 17, 17 Pro, 18 Pro", 402, 874],
  ["iphone-air", "iPhone Air", 420, 912],
  ["iphone-18-pro-max", "iPhone 17 and 18 Pro Max", 440, 956],
  ["iphone-duo", "iPhone Duo, closed", 466, 678],
  ["iphone-duo-open", "iPhone Duo, open", 669, 951],
  ["ipad-mini", "iPad mini", 756, 1158],
  ["ipad", "iPad", 820, 1180],
  ["ipad-pro-11", "iPad Pro 11-inch", 834, 1210],
  ["ipad-pro-13", "iPad Pro 13-inch", 1032, 1376],
].map(([id, name, w, h]) => ({ id, name, w, h }));

// The number Layout Host tells (LayoutMenu.m packs it), or null when it isn't running.
export function read(told) {
  if (!told) return null;
  const bits = (from, count) => Math.floor(told / 2 ** from) % 2 ** count;
  const hinge = bits(20, 8);
  return {
    device: DEVICES[bits(1, 4)] ?? DEVICES[2],
    side: bits(5, 1) === 1, turns: bits(6, 1) === 1, dark: bits(7, 1) === 1, fit: bits(8, 1) === 1, phoneOnly: bits(9, 1) === 1,
    zoom: bits(10, 10), hinge: hinge === 255 ? null : hinge, port: bits(28, 16), sound: bits(44, 1) === 1,
  };
}

async function ask(...args) {
  const r = await exec("/usr/bin/perl", [`${appHome()}/mods/layout-host/host.pl`, ...args.map(String)], { timeout: 120000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "Layout Host's helper failed");
  return JSON.parse(r.stdout);
}

const tell = (name) => { exec("/usr/bin/notifyutil", ["-p", TELL + name]).catch(() => {}); };
const close = () => setShared("layout-host.open", false);
const hold = (_e, cx) => cx.stop_propagation();   // a press elsewhere drags the window

export default class LayoutHost extends View {
  init(_props, cx) {
    this.folder = null;    // the project's folder
    this.project = null;   // what host.pl says of it; null until it has
    this.told = 0;
    this.busy = null;      // { folder, text } while something is being opened
    this.problem = null;   // { folder, text }
    this.wish = null;      // a device chosen before Layout Host runs
    this.devices = new Select("lh-device", "Device", cx);
    this.all = false;
    this.root = cx.focus_handle();
    if (!checking()) cx.spawn((cx) => this.follow(cx));
  }

  // Sleeps in host.pl until Layout Host tells something new, at most a minute: then the project is looked at again,
  // as its Metro may have ended meanwhile.
  async follow(cx) {
    for (;;) {
      try {
        const was = this.told, { up, told } = await ask("wait", was);
        this.hear(up ? told : 0);
        cx.notify();
        if (told === was || read(told)?.port !== read(was)?.port) await this.look(cx);
      } catch { await cx.sleep(5000); }
    }
  }

  hear(told) {
    this.told = told;
    if (told && this.wish) { tell("device." + this.wish.id); this.wish = null; }
  }

  async look(cx) {
    const folder = this.folder;
    if (!folder) return;
    let project;
    try { project = await ask("state", folder); } catch (e) { project = { error: String(e.message ?? e) }; }
    if (folder !== this.folder) return;
    this.project = project;
    if (!project.error) this.hear(project.told);
    cx.notify();
  }

  // One thing at a time; what goes wrong is said in the panel.
  work(text, cx, job) {
    if (this.busy) return;
    const folder = this.folder;
    this.busy = { folder, text };
    this.problem = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try { await job(cx); } catch (e) { this.problem = { folder, text: String(e.message ?? e) }; }
      this.busy = null;
      await this.look(cx);
      cx.notify();
    });
  }

  async open(port, cx) {
    const { error } = await ask("open", port);
    if (error) throw new Error(error);
    // Until its first screen is there.
    for (let i = 0; i < 80 && read(this.told)?.port !== port; i++) await cx.sleep(250);
  }

  start(cx) {
    const space = spaces().find((s) => s.active)?.id, folder = this.folder;
    this.work("Starting Metro…", cx, async (cx) => {
      const { port } = await ask("free");
      // Three workers bundle as fast here as Metro's own choice, with half the memory. The tab stays when Metro stops, to show why.
      const line = `nice -n 10 npx expo start --dev-client --localhost --max-workers 3 --port ${port}`;
      run("tab.new", { name: "Metro", space, folder, argv: ["/bin/zsh", "-lc", line], focus: false });
      await this.open(port, cx);
    });
  }

  pick(d) {
    if (this.told) tell("device." + d.id);
    else this.wish = d;
  }

  render(cx) {
    const t = theme(), folder = shared("layout-host.project") ?? null;
    if (folder !== this.folder) {
      this.folder = folder;
      this.project = null;
      this.all = false;
      if (folder && !checking()) cx.spawn((cx) => this.look(cx));
    }
    const p = this.project;
    const status = !p || p.error ? "" : !p.installed || p.sdk !== p.hostSdk || p.missing.length ? (p.sdk ? `Expo SDK ${p.sdk}` : "") : p.port ? `Metro on ${p.port}` : "Metro is off";
    const head = h_flex().h(38).pl(PAD).pr(8).items_center().justify_between()
      .child(div().text_size(12.5).font_medium().text_color(t.foreground).child("Layout Host"))
      .child(Button.new("lh-close").size(26).flex().items_center().justify_center().rounded(6).text_size(12).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).focus((s) => s.bg(t.selected)).accessibility_label("Close").tooltip("Close (Esc)")
        .on_mouse_down("left", hold).on_click(close).child("✕"));
    const title = h_flex().items_center().justify_between().gap(8)
      .child(div().min_w(0).truncate().text_size(14).font_semibold().text_color(t.foreground).child(p?.name ?? folder?.split("/").pop() ?? ""))
      .child(div().flex_none().text_size(12).text_color(t.muted).child(status));
    return v_flex().id("layout-host").w(WIDTH).bg(t.surface).track_focus(this.root)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); close(); } })
      .child(head)
      .child(v_flex().px(PAD).pb(PAD).gap(10).child(title).children(this.body(p, t)));
  }

  body(p, t) {
    const say = (words, color = t.muted) => div().w_full().text_size(12.5).line_height(1.45).text_color(color).child(words);
    const again = () => this.button("lh-again", this.busy?.text ?? "Look again", false, (_e, cx) => this.work("Looking…", cx, async () => {}), t);
    if (!p) return [say("Looking at the project…")];
    if (p.error) return [say(p.error), again()];
    if (!p.installed) return [say("Its packages aren't installed yet. Run npm install in the project, then look again."), again()];
    if (p.sdk !== p.hostSdk) return [say(`Can't open here. Your Layout Host was built for Expo SDK ${p.hostSdk}.`)];
    if (p.missing.length) return [say(`Can't open here yet. This project uses ${p.missing.length} native ${p.missing.length === 1 ? "module" : "modules"} that your Layout Host wasn't built with.`), ...this.lacks(p.missing, t)];

    const now = read(this.told), busy = this.busy, mine = busy?.folder === this.folder, parts = [];
    if (this.problem?.folder === this.folder) parts.push(say(this.problem.text, t.blocked));
    if (now && p.port && now.port === p.port && !mine) {
      parts.push(h_flex().w_full().gap(8)
        .child(div().flex_1().child(this.button("lh-reload", "Reload", false, () => tell("reload"), t)))
        .child(div().flex_1().child(this.button("lh-front", "Show window", false, () => { exec("/usr/bin/perl", [`${appHome()}/mods/layout-host/host.pl`, "front"]).catch(() => {}); }, t))));
    } else {
      if (!busy) parts.push(say(!p.port ? "Starts Metro in a new tab, then opens the project behind Herdr."
        : now && p.showing ? `Layout Host is showing ${p.showing}. Opening replaces it.` : "Opens behind Herdr, so you can keep working."));
      parts.push(busy ? this.button("lh-open", mine ? busy.text : "Opening another project…", true, null, t)
        : p.port ? this.button("lh-open", "Open in Layout Host", true, (_e, cx) => this.work("Opening…", cx, (cx) => this.open(p.port, cx)), t)
          : this.button("lh-open", "Start Metro and open", true, (_e, cx) => this.start(cx), t));
    }
    const line = () => div().h(1).w_full().bg(t.border);
    parts.push(line(), this.device(now, t));
    if (now) parts.push(line(), this.controls(now, t));
    return parts;
  }

  // main: the one thing to do next. While something is being opened it says so and can't be pressed.
  button(id, label, main, action, t) {
    const b = Button.new(id).h(32).w_full().min_w(0).flex().items_center().justify_center().rounded(7).border(1).text_size(12.5).font_medium()
      .on_mouse_down("left", hold).focus((s) => s.border_color(t.accent));
    if (this.busy || !action) return b.bg(t.selected).border_color(t.selected).text_color(t.muted).child(label);
    if (main) return b.bg(t.foreground).border_color(t.foreground).text_color(t.surface).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(action).child(label);
    return b.border_color(t.border).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action).child(label);
  }

  // The native modules the project has and Layout Host wasn't built with.
  lacks(missing, t) {
    const few = 5, shown = this.all ? missing : missing.slice(0, few);
    const names = v_flex().w_full().gap(4).children(shown.map((name) => div().truncate().text_size(12.5).text_color(t.foreground).child(name)));
    if (missing.length <= few) return [names];
    return [names, h_flex().child(Button.new("lh-all").text_size(12.5).text_color(t.accent).cursor_pointer().hover((s) => s.opacity(0.8)).focus((s) => s.opacity(0.8))
      .on_mouse_down("left", hold).on_click((_e, cx) => { this.all = !this.all; cx.notify(); }).child(this.all ? "Show fewer" : `Show all ${missing.length}`))];
  }

  device(now, t) {
    const phoneOnly = (d) => now?.phoneOnly && d.id.startsWith("ipad") ? "This app is for iPhone only" : null;
    return this.devices.render({
      items: DEVICES.map((d) => ({ id: d.id, name: d.name, note: `${d.w} × ${d.h}`, off: phoneOnly(d) })),
      chosen: (now?.device ?? this.wish)?.id, none: "The last one you used", width: WIDTH - 2 * PAD,
      choose: (id) => this.pick(DEVICES.find((d) => d.id === id)),
    }, t);
  }

  controls(now, t) {
    const part = (id, label, on, action, tip) => {
      const b = Button.new(id).h(24).px(10).flex().items_center().justify_center().rounded(5).border(1).border_color(on ? t.selected : t.chrome).text_size(12.5)
        .on_mouse_down("left", hold).focus((s) => s.border_color(t.accent)).text_color(on ? t.foreground : action ? t.muted : t.dim)
        .when(on, (el) => el.bg(t.selected)).when(Boolean(tip), (el) => el.tooltip(tip).accessibility_label(tip));
      return (action && !on ? b.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(action) : b).child(label);
    };
    const row = (label, ...parts) => h_flex().w_full().h(34).items_center().justify_between()
      .child(div().text_size(12.5).text_color(t.muted).child(label))
      .child(h_flex().p(2).rounded(7).bg(t.chrome).items_center().children(parts));
    // Two choices of which only a change is told: the one that is on does nothing.
    const pair = (id, label, first, second, isSecond, name, held) => row(label,
      part(id + "-a", first, !isSecond, held || !isSecond ? null : () => tell(name), held),
      part(id + "-b", second, isSecond, held || isSecond ? null : () => tell(name), held));
    return v_flex().w_full()
      .when(now.hinge !== null, (el) => el.child(row("Hinge",
        part("lh-shut", "Closed", now.hinge < 5, () => tell("fold")),
        part("lh-half", "Half", now.hinge >= 5 && now.hinge < 175, () => tell("half")),
        part("lh-flat", "Open", now.hinge >= 175, () => tell("unfold")))))
      .child(pair("lh-turn", "Orientation", "Portrait", "Landscape", now.side, "turn", now.turns ? null : `The app keeps this device in ${now.side ? "landscape" : "portrait"}`))
      .child(pair("lh-dark", "Appearance", "Light", "Dark", now.dark, "dark"))
      .child(row("Zoom",
        part("lh-out", "−", false, now.zoom > 25 ? () => tell("out") : null, "Zoom out"),
        div().w(44).text_center().text_size(12.5).text_color(t.foreground).child(`${now.zoom}%`),
        part("lh-in", "+", false, now.zoom < 200 ? () => tell("in") : null, "Zoom in"),
        part("lh-fit", "Fit", now.fit, () => tell("fit"))))
      .child(pair("lh-sound", "Sound", "In front only", "Always", now.sound, "sound"));
  }
}
