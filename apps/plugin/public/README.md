# TickT Toolkits

A personal SiYuan plugin for small, repetitive tasks.

## Tool switches

Open **TickT Toolkits** in the desktop plugin settings. All six switches
start on. Each change saves immediately for the current workspace. The
AVIF switch controls both paste compression and image menu conversion.
Other devices running this version follow once SiYuan syncs plugin data.

Turning a tool off keeps its saved preferences and previous changes.
For example, disabling shorthand stops phones from applying new destinations
and leaves their current paths in place. Turning it back on resumes normal
delivery. A change already submitted to SiYuan can still finish.

## Move marked blocks

On Windows desktop, open **块移动** in the plugin settings and choose
**验证块移动**. The check uses temporary test notes. You can close settings
and return to see progress. Each desktop needs its own successful check
after a version change.

Select blocks and choose **插件 → 标记为移动源** from the block menu.
An amber bar and tint identify each selected source in the editor.
These marks leave the note unchanged. A folded heading carries its hidden
section and a list item carries its children. In the same window, open a
target block's menu and choose **移动到此块前** or **移动到此块后**.
The move starts immediately. Use SiYuan's undo to reverse it.

Choose **取消标记** to clear the selection. If a target is refused,
choose another. If the source changed, mark it again. If the result is
uncertain, check both locations before retrying. Switching block moves
off clears the mark and stops a running check. A completed pass remains
valid for its matching environment.

## Mobile shorthand settings

On desktop, open **TickT Toolkits → 闪念速记** in the plugin settings.
Select an open, unencrypted notebook. Enter a path or choose **填入日记路径**
to copy its current plain daily note path template. Choose **保存设置**.
Leaving the path blank tells SiYuan to create one document per capture.

Enable this plugin on each phone and sync workspace plugin data. The
desktop shows the last saved destination. Each phone applies a new one
once and reports the result locally. Later changes on the phone persist
until the next change from desktop. If the notebook is unavailable, open
it on the phone and restart SiYuan after syncing.

SiYuan imports captures using the settings active at import time. It
evaluates the path then, so a batch can land on the following day. A
template error can produce separate documents. The daily note body
template is not applied. Existing notes stay unchanged.

## Night image filters

In dark mode, local images in notes and the enlarged viewer appear inverted.
Open the image menu in the note and choose **降低亮度** under Plugins to
show that image in its original colors at 70% brightness. Choose **恢复反色**
to switch back. The choice is saved per asset address in workspace plugin
data. Reopen other windows to pick up changes.

Light mode, printing and exports use the original appearance. The filter
leaves notes and image files unchanged. If saving fails, reopen the image
menu to check the saved choice, then reopen it to see the available action.

## AVIF image compression

For static PNG, JPEG and WebP files pasted into the editor, the plugin
tries local AVIF compression. It passes the AVIF to SiYuan only when it
saves at least 10% and keeps the displayed dimensions, orientation and
transparency. Small text and fine lines may lose detail. Metadata may
be removed. **Only the selected version is uploaded.** Keep a separate
copy if you need the original clipboard image.

Both paste and manual conversion use sRGB pixels. Common RGB ICC profiles
such as Display P3 are supported. Colors outside sRGB can lose saturation.
Unsupported profiles, animations and multi-picture files keep their originals.

The whole batch has three seconds. Unfinished, unsupported or unprofitable
items keep their originals. Pasting a path, dropping files and using the
file picker bypass conversion. Existing notes and assets stay unchanged.
The message reports which files the plugin selected. SiYuan handles the
subsequent upload and insertion.

For an existing local image in an editable ordinary notebook, open its image
menu and choose **转换为 AVIF** under Plugins. **One click replaces references
across notebooks**, including available databases, when the AVIF is smaller
by any amount. Reading and converting the image can take up to 30 seconds.
SiYuan then stores the AVIF and checks the references before replacing them.
Encrypted notebooks and unavailable databases are skipped.

The original remains stored. The message compares image file sizes and
counts the reference locations reported by SiYuan. An interrupted operation
can leave an unused AVIF or change only some references. Check the references
before retrying. SiYuan's unused asset cleanup can remove unreferenced files.

## Tags panel

On desktop and mobile, each click on **Expand** or **Collapse** in the
toolbar moves each branch one level in every sort order, including manual.
Expand reveals the immediate children of each visible folded tag. Collapse
closes the deepest open branches under each tag. If a deeper branch is
still open, its siblings stay visible for this step.

In any sort order except manual, the panel also groups
standalone labels such as `C - Books`, `C123 - Fiction` and
`C123.01 - Mystery`. Start with one uppercase English letter, add up to
three digits, then add levels with a dot and one or more digits. Use one
space on each side of the hyphen. Leading zeroes matter. A missing or
duplicated code is skipped when looking for a parent. Slash paths stay
in their usual branches.

Use a row arrow to toggle a single branch and the name to search for that
tag. While filtering, the buttons and arrows affect only the matching paths.
Clear the filter to restore your previous folds. Folds last only in the
current panel. Switch to manual sorting to reorder the original tags.
Grouping leaves names, counts, notes and saved order unchanged. If the
panel is incompatible, SiYuan continues to show its ordinary tree.

## Link previews

Pause the mouse over a direct Bilibili video link or GitHub repository
home page in a note, including read-only and preview modes. Move onto
the card to scroll, or press Escape to dismiss it. Open the original
link as usual. Short links and deeper repository pages are skipped.

After the pause, SiYuan requests public details anonymously using just
the video ID or repository name. Video covers come from Bilibili's
image service. Each window reuses successful results for ten minutes
in memory. If details are unavailable, leave and hover again later.
Service limits may delay retries.
