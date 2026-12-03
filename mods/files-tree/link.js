// Cmd-click a file path in a terminal (`Foo.kt`, `Foo.kt:42`, `Foo.kt:42:7`): the Files panel
// opens it, at that line. A path on another machine passes to Herdr's own opener.
import { run } from "herdr";


export async function handleLink({ link }) {
  if (!link.path) return "pass";
  // The panel reads it from the storage it shares with this handler (its props are null too).
  localStorage.setItem("files-tree.link", JSON.stringify({ path: link.path, line: link.line ?? null, column: link.column ?? null, at: Date.now() }));
  try { run("layout.show", { id: "panel" }); run("layout.select", { stack: "panel-body", child: "files" }); } catch {}
  return "handled";
}
