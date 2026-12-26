# TickT Toolkits

Five tools for SiYuan 3.9.0 or later. Browse headings, move blocks across
documents, set a destination for mobile quick notes, group coded tags and
preview links.

## Getting started

The plugin follows SiYuan’s interface language at startup. Chinese variants
use Simplified Chinese. Other languages use English.

Open **TickT Toolkits** in the desktop plugin settings. Choose a tool in
**General** or use the search field. Each tool has a switch beside its title.
All five start on. Switches and ordinary preferences save automatically.
Other devices running this version follow once SiYuan syncs plugin data.
Resetting a page preserves its switch and local verification.
In **Quick notes**, save the destination manually or revert the draft.

Turning a tool off keeps its saved preferences and previous changes.
For example, disabling **Quick notes** stops phones from applying new destinations
and leaves their current paths in place. Turning it back on resumes normal
delivery. A change already submitted to SiYuan can still finish.

## Hover outline

On desktop, hover over the block slider or up/down arrows on the right of
a document for 300 ms. A document that fits on one screen or has no headings
needs no panel. Search titles, fold branches, or pick an expansion level.
Click a title to jump in the same pane, including in a long document.
The panel stays open for another jump. The current section is centered
on opening and highlighted as you read.

Leave both areas for 500 ms or press Escape to close. Pin to keep the
outline open while editing. Unpin, switch documents or press Escape to
dismiss it. Folds are remembered in this window until the last view of
the document closes. In **Hover outline**, adjust both delays, width, initial
depth, fold memory, initial positioning and whether to close on a jump.

## Block move

On Windows desktop, open **Block move** in the plugin settings and choose
**Verify block moves**. The check uses temporary test notes. You can close settings
and return to see progress. Each desktop needs its own successful check
after a version change.

Select blocks and open the block menu. Choose **Plugin → Block move → Mark for moving**.
For more blocks from the same document, use
**Add to marked blocks**. Ctrl-select a group to add several at once. A mixed group
adds only new blocks. Select only marked blocks to use **Remove from marked blocks**.
Removing the last one cancels the mark. Keep the whole set loaded in one
editor while revising it. The move follows document order, including
across documents.

Use the gutter of a whole database or list to move it with its original
ID. Database rows and columns have their own operations. List items can
come from different parents and depths. Adding a parent replaces its
marked descendants, and adding a descendant replaces its marked ancestors.
SiYuan may select a whole sublist when it contains just one item. Check
the highlight before moving. To keep a list intact, choose a paragraph
as the destination. Dropping a whole list beside an item could discard
the list ID and is unavailable.

By default, an amber bar and tint identify each selected source. You can
change the color and fill opacity or hide the highlight while keeping the selection.
These marks leave the note unchanged. A folded heading carries its hidden
section and a list item carries its children. In the same window, open a
target block's **Plugin → Block move** submenu. Choose **Move before this block**
or **Move after this block**. For a folded heading, **Move after folded section**
places the blocks after its hidden contents.
Moves start immediately by default. You can require confirmation for
cross-document moves or for every move. Cancel to keep the selection.
You can mute success messages. Warnings still appear. Use SiYuan’s undo
to reverse a completed move.

Choose **Clear mark** to clear the selection. If a target is refused,
choose another. If the source changed, mark it again. If the result is
uncertain, check both locations before retrying. Switching block moves
off clears the mark and stops a running check. A completed pass remains
valid for its matching environment.

## Quick notes on mobile

On desktop, open **TickT Toolkits → Quick notes** in the plugin settings.
Select an open, unencrypted notebook. Enter a path or choose **Use Daily Note path**
to copy its current plain Daily Note path template. Choose **Save settings**.
The preview uses today's date for simple date templates. **Revert draft**
returns to the last saved destination without publishing a change.
Leaving the path blank tells SiYuan to create one document per capture.

Enable this plugin on each phone and sync workspace plugin data. The
desktop shows the last saved destination. **Each phone overwrites its local
notebook and path once** when it receives a new destination, then reports
the result locally. Later changes on the phone persist
until the next change from desktop. If the notebook is unavailable, open
it on the phone and restart SiYuan after syncing.

SiYuan imports captures using the settings active at import time. It
evaluates the path then, so a batch can land on the following day. A
template error can produce separate documents. The daily note body
template is not applied. Existing notes stay unchanged.

## Coded tags

In **Coded tags**, grouping and one-level toolbar actions can be turned off
independently. Both start on. On desktop and mobile, each click on **Expand** or **Collapse** in the
toolbar moves each branch one level in every sort order, including manual.
Expand reveals the immediate children of each visible folded tag. Collapse
closes the deepest open branches under each tag. If a deeper branch is
still open, its siblings stay visible for this step.

In automatic sort modes, the panel groups standalone tags written as
`Code - Title` with one space on each side of the hyphen. Start with
`A`–`Y`. Each additional digit or uppercase English letter adds a level,
including zero. Group the characters after the first letter in threes,
separating groups with a period. For example, `C123.12 - Mystery` belongs
under `C123.1 - Fiction`. The panel leaves `C123.1.2 - Mystery` ungrouped.

Use unique formal codes across the workspace. Titles can repeat. The panel
skips missing or duplicated parent codes and sorts formal siblings in ASCII
order, so `C9` precedes `CA`. Temporary tags beginning with `Z` can share
codes. They and native slash paths keep their original structure.

Use a row arrow to toggle a single branch and the name to search for that
tag. While filtering, the buttons and arrows affect only the matching paths.
Clear the filter to restore your previous folds. Folds last only in the
current panel. Switch to manual sorting to reorder the original tags.
Grouping leaves names, counts, notes and saved order unchanged. If the
panel is incompatible, SiYuan continues to show its ordinary tree.

## Link previews

In **Link previews**, control Bilibili and GitHub separately. You can require
Ctrl or Alt while hovering, change open and close delays, hide video
covers or set the shared cache lifetime to zero to disable reuse.

Pause the mouse over a direct Bilibili video link or GitHub repository
home page in a note, including read-only and preview modes. Move onto
the card to scroll, or press Escape to dismiss it. Open the original
link as usual. Short links and deeper repository pages are skipped.

After the pause, SiYuan requests public details anonymously using just
the video ID or repository name. Video covers come from Bilibili's
image service. Each window reuses successful results for ten minutes
in memory by default. If details are unavailable, leave and hover again later.
Service limits may delay retries.
