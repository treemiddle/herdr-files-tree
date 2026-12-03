// Cmd-click a file path in a terminal (`Foo.kt`, `Foo.kt:42`, `Foo.kt:42:7`): the Files panel
// opens it, at that line. A path on another machine, or a layout without the right panel's
// `panel` / `panel-body` / `files` nodes, passes to Herdr's own opener.
import { run, layout } from "herdr";

const NODES = ["panel", "panel-body", "files"];

function has(node, id) {
  if (!node || typeof node !== "object") return false;
  return node.id === id || (Array.isArray(node.children) && node.children.some((c) => has(c, id)));
}

function panelMissing() {
  try {
    const tree = layout();
    return Boolean(tree) && !NODES.every((id) => has(tree, id));
  } catch {
    return false;
  }
}

export async function handleLink({ link }) {
  if (!link.path || panelMissing()) return "pass";
  try {
    await run("layout.show", { id: "panel" });
    await run("layout.select", { stack: "panel-body", child: "files" });
  } catch {
    return "pass";
  }
  // The panel reads it from the storage it shares with this handler (its props are null too).
  localStorage.setItem("files-tree.link", JSON.stringify({ path: link.path, line: link.line ?? null, column: link.column ?? null, at: Date.now() }));
  return "handled";
}
