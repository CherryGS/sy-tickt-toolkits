# TickT Toolkits

TickT Toolkits adds seven tools for reading and organizing notes in
**SiYuan 3.9.0 or later**. All seven start on. You can turn each one off separately.

## Features

- **Hover outline** — On desktop, hover to search headings, jump between sections or fold branches. Drag or pin the panel as you read.
- **Page bookmarks** — Mark a block in an editable desktop document, optionally name it and jump back from the hover outline.
- **Keep tab open** — Enable **Open in the current tab** on desktop, then press **Ctrl+S** (**⌘S** on macOS) to keep a document open without editing it or pinning the tab.
- **Coded tags** — Use automatic sorting to group tags by code without renaming them. Expand or collapse the tree one level at a time.
- **Link previews** — Hover over a link to see Bilibili video details or a public GitHub repository summary without leaving your note.
- **Block move** — After a local check on Windows desktop, mark nonadjacent blocks and move them together to a specific spot in another document.
- **Fit table columns** — Size a text table’s columns to their contents in one step. Short columns get even spacing and longer ones share the remaining width.

> **Link previews contact external services.** Hovering over a link can send
> a video ID to Bilibili or a repository owner and name to GitHub. In
> **Link previews**, disable either site or require Ctrl or Alt while hovering.

## Quick start

1. If you downloaded `package.zip`, open **Marketplace → Downloaded → Install local package**
   in SiYuan. Select the ZIP and enable **TickT Toolkits**.
2. On desktop, open a document. Hover over the block slider or the up/down arrows on the right
   for 300 ms to see the outline.
3. Click a heading to jump there. The outline stays open by default so you
   can jump again. Press **Esc** to close an unpinned outline.

Open **TickT Toolkits → General** in desktop plugin settings to choose a tool,
or search for a setting. The switch beside each tool’s title turns it on or off.

## Hover outline

Jump between headings in the same pane. The outline centers the current
section when it opens and highlights your position as you read. Search
headings, fold branches or choose how many levels to show.

- **Move the outline** by dragging its title bar, even while pinned.
  It opens beside the controls again next time.
- **While writing**, pin the outline even in a short or blank document.
  It updates as you add or remove headings. Unpin it to resume
  automatic closing.
- **To close a pinned outline**, click **×** in the upper right or press
  **Esc** while focus is inside the outline. Esc in the editor leaves it
  open. Switching documents closes it.
- **While browsing**, move the pointer away from both the controls and the
  outline. It closes after 500 ms by default. This window remembers folds
  until you close the last view of the document.
- **In settings**, adjust the open and close delays, width, initial depth,
  fold memory, automatic positioning and whether to close after a jump.

## Page bookmarks

In an editable desktop document, click a single block’s gutter icon. Under
**Plugin → TickT Toolkits**, choose **Add page bookmark** or **Add named page bookmark…**.
A small bookmark appears beside the block. Use the same menu to rename
or remove it. Clear the name to show the first 12 characters of the current
text, with an ellipsis only when there’s more.

Press **Ctrl+Alt+Shift+B** (**⌥⇧⌘B** on macOS) at the caret to add or remove
a bookmark. To reassign the shortcut, search for **Toggle page bookmark**
in SiYuan’s keyboard shortcut settings.

In **Hover outline**, search by name or excerpt, then click a row to jump.
Bookmarks appear in reading order. A bookmarked heading has one row.
Click the bookmark icon to see only this document’s bookmarks, even without
headings. Click again to return to the tree. A jump into a folded section
can open the block in focus without expanding the section.

Each mark uses a custom block attribute. The native name and bookmark stay
intact. Moving the block carries the mark with it. Replacing the block
without its attributes can lose it. Turning off Page bookmarks hides marks
and commands while keeping the data. You can still edit bookmarks with
Hover outline off.

## Keep tab open

Enable **Open in the current tab** in SiYuan settings. On desktop, press
**Ctrl+S** (**⌘S** on macOS) to keep the current tab open as if you had
edited the document.

For example, open your project plan and press Ctrl+S. Open one reference
note, then another. The second replaces the first if you left it unedited
and didn’t keep it. Your plan stays open alongside the second note.

The shortcut leaves the document, undo history and pin status unchanged.
Close the tab as usual. To reassign the shortcut, search for
**Keep current document tab open** in SiYuan’s keyboard shortcut settings.

## Coded tags

Choose automatic sorting in the desktop or mobile tag panel. With these
four standalone tags, the panel shows a tree.

```text
C - Computing
├─ C1 - Programming
│  └─ C11 - Python
└─ C2 - Operating systems
```

**Naming tags**

- Use `Code - Title` with one space on each side of the hyphen. Start with
  `A` through `Y`. Each additional digit or uppercase English letter adds a
  level, including zero.
- Group the characters after the first letter in threes, separated by periods.
  The panel places `C123.12 - Mystery` under `C123.1 - Fiction` and leaves
  `C123.1.2 - Mystery` ungrouped.
- Use unique formal codes across the workspace. Titles can repeat. The
  panel skips missing or duplicated parent codes to find the nearest unique
  ancestor. Siblings follow ASCII order, so `C9` precedes `CA`. Temporary
  tags starting with `Z` can share codes. They and native slash paths keep
  their original structure.

**Browsing tags**

Click an arrow to toggle a branch or a name to search for that tag. Each
click on **Expand** reveals one level of children. **Collapse** closes the
deepest open level in each branch. While filtering, these actions affect
only matching paths. Clear the filter to restore your previous folds.
Fold memory lasts for the current panel.

Grouping leaves tag names, counts, notes and saved order unchanged. Switch
to manual sorting to reorder tags. The toolbar still works one level at a
time. You can turn grouping and one-level actions off independently. If the
panel is incompatible, SiYuan displays its ordinary tree.

## Link previews

Hover over a text link in a note while editing, reading or previewing.
Move onto the card to scroll, or press **Esc** to dismiss it. Click the
original link to open it as usual.

| Supported link | Details you can see |
| --- | --- |
| Direct Bilibili video link, including a specific part | Title, uploader, duration, cover and part information |
| Public GitHub repository home page | Description, main language and star count |

The plugin skips short links and deeper repository pages. Public lookups
exclude note text and account credentials. Video covers come from Bilibili’s
image service. Turning covers off skips the image requests.

Each window caches successful results in memory for ten minutes by default.
Set the cache duration to zero to disable reuse. You can also adjust the
open and close delays. If a preview fails, move away and hover again later.
Service limits may delay retries.

## Block move

On **Windows desktop**, open **Block move** and choose **Verify block moves**.
The check starts a temporary copy of the SiYuan desktop and kernel with
test notes in an isolated workspace. Close settings and return later to see progress.
Each computer needs its own successful check after a SiYuan version change.

### Move several blocks to another document

1. Select blocks in one document. Open the block menu and choose
   **Plugin → TickT Toolkits → Block move → Mark for moving**. Ctrl-select to include
   nonadjacent blocks.
2. **Check the amber highlights.** Marks leave the note unchanged. A folded
   heading carries its hidden section and a list item carries its children.
3. Open the destination document in the same window. In the target block’s
   **Plugin → TickT Toolkits → Block move** menu, choose **Move before this block** or
   **Move after this block**. The blocks retain their original order.
   For a folded heading, **Move after folded section** places the blocks
   after its hidden contents.

**Choosing a destination moves the blocks immediately by default.** You can
require confirmation for cross-document moves or for every move. Cancelling
keeps the marks. Use SiYuan’s undo to reverse a completed move. If the result
is uncertain, check both locations before retrying.

### Adjust what moves

- **Add or remove blocks.** Keep all source blocks loaded in one editor.
  **Add to marked blocks** adds only new blocks from a mixed selection.
  Select only marked blocks to use **Remove from marked blocks**. Removing
  the last block or choosing **Clear mark** clears the selection. Mark the
  source again if its content changes.
- **List items.** Select across parents and depths. Adding a parent replaces
  its marked descendants. Adding a descendant replaces its marked ancestors.
  SiYuan may select a whole sublist when it contains just one item.
- **Whole lists and databases.** Use the container’s gutter to keep its
  original block ID. For a whole list, choose a paragraph as the destination.
  The plugin disables targets that could discard the list ID. Use the
  database’s own controls for its rows and columns.

You can adjust highlight color and opacity, hide the highlight or mute
success messages. Warnings still appear. Switching off block moves clears
the mark and stops a running check. A completed pass stays valid for the
matching environment.

## Fit table columns

Click the block icon beside one editable table and choose **Plugin → TickT Toolkits → Fit table columns**.
The tool measures headers and body text. Short columns get an even gap where
possible. Longer ones share the remaining space according to their contents.
Scroll horizontally if the table still needs more room.

SiYuan saves the widths in the document. Use **Undo** to restore the previous
widths. Editing, resizing or reopening the document leaves the widths alone.
Run the command again whenever you want to recalculate them.

The command is available for fully loaded text tables. It skips databases,
embedded views, merged cells, tables containing images or complex blocks,
and tables set to fit the available width.

## Settings and sync

Switches and preferences save automatically. Other devices running the same
plugin version follow when SiYuan syncs workspace plugin data. **Reset this page**
preserves the switch and local verification. Turning a tool off keeps its
preferences and completed changes. An action already submitted to SiYuan
can still finish.

The plugin follows SiYuan’s interface language at startup. Chinese variants
use Simplified Chinese. Other languages use English.
