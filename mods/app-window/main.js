// App window: a Swift app's own Mac window at any size, and pictures of its screens at every size, without a simulator.
// tabs-chat's App window button opens the panel and says which project (shared "app-window.project"); the panel opens
// the pictures. What a project's app needs is described in data/app-window/<name>.json, see app.pl.

import { View } from "gpui-kit";
import { props } from "herdr";
import { Panel } from "./panel.js";
import { Pictures } from "./pictures.js";

export default class AppWindow extends View {
  init(_props, cx) { this.part = props()?.show === "pictures" ? new Pictures(cx) : new Panel(cx); }
  render(cx) { return this.part.render(cx); }
}
