# TickT Toolkits

A personal SiYuan plugin for small, repetitive tasks.

## Night image filters

In dark mode, local images in notes and the enlarged viewer appear inverted.
Open the image menu in the note and choose **降低亮度** under Plugins to
show that image in its original colors at 70% brightness. Choose **恢复反色**
to switch back. The choice is saved per asset address in workspace plugin
data. Reopen other windows to pick up changes.

Light mode, printing and exports use the original appearance. The filter
leaves notes and image files unchanged. If saving fails, reopen the image
menu to check the saved choice, then reopen it to see the available action.

## Automatic AVIF conversion on paste

For static PNG, JPEG and WebP files pasted into the editor, the plugin
tries local AVIF compression. It passes the AVIF to SiYuan only when it
saves at least 10% and keeps the displayed dimensions, orientation and
transparency. Small text and fine lines may lose detail. Metadata may
be removed. **Only the selected version is uploaded.** Keep a separate
copy if you need the original clipboard image.

The whole batch has three seconds. Unfinished, unsupported or unprofitable
items keep their originals. Pasting a path, dropping files and using the
file picker bypass conversion. Existing notes and assets stay unchanged.
