// The files-tree right-click menu, opened as a popup at the pointer. The panel puts its items in
// a shared store ({ label, danger?, confirm?, run } or { separator }); picking one hands it back
// to the panel (menus.chosen), which runs it. An item with `confirm` asks first, in place.
// ↑/↓ move, Enter picks, Esc closes.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme } from "herdr";

const menus = globalThis[Symbol.for("files-tree.menu.v1")] ??= { open: null };

export default class FilesTreeMenu extends View {
  init(_props, cx) {
    this.at = 0;
    this.asking = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  pick(item, cx) {
    if (!item) return;
    if (item.confirm && this.asking !== item) { this.asking = item; cx.notify(); return; }
    menus.chosen = item;
    closeOverlay(props()?.overlay);
  }

  render(cx) {
    const t = theme();
    const all = menus.open?.items ?? [];
    const list = all.filter((i) => !i.separator);
    const ask = this.asking;
    const button = (id, label, bg, fg, onClick) => h_flex().id(id).h(28).px(12).items_center().rounded(7).bg(bg).text_color(fg)
      .cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick).child(label);
    return v_flex().id("files-tree-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (ask) {
          if (e.key === "enter") this.pick(ask, cx);
          else if (e.key === "escape") { this.asking = null; cx.notify(); }
          else return;
          cx.stop_propagation();
          return;
        }
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.pick(list[this.at], cx);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.notify();
      })
      .when(Boolean(ask), (el) => el.p(10).gap(10)
        .child(div().text_color(t.foreground).child(ask.confirm))
        .child(div().text_size(11.5).text_color(t.dim).child("It moves to the Trash; nothing is deleted."))
        .child(h_flex().gap(8).justify_end().text_size(12)
          .child(button("ftm-no", "Cancel", t.raised, t.foreground, (_e, cx) => { this.asking = null; cx.notify(); }))
          .child(button("ftm-yes", "Move to Trash", t.blocked, t.solid_foreground, (_e, cx) => this.pick(ask, cx)))))
      .when(!ask, (el) => el.children(all.map((item, i) => {
        if (item.separator) return div().id(`ftm-sep-${i}`).mx(7).my(4).h(1).bg(t.border);
        const n = list.indexOf(item);
        return h_flex().id(`ftm-${i}`).h(28).px(9).rounded(7).items_center()
          .text_color(item.danger ? t.blocked : t.foreground)
          .when(n === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => this.pick(item, cx))
          .child(div().flex_1().min_w(0).truncate().child(item.label));
      })));
  }
}
