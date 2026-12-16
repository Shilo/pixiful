# Used by

Applications that embed or ship Pixiful. Listing them shows what the editor has to keep working for, and gives real-world examples of each way to embed it.

- **Internal:** apps by Pixiful's owner.
- **External:** apps by anyone else. Add one when you learn of it, and ask its maintainers before listing a private app.

## Internal

| App | What it is | How it uses Pixiful | Links |
|---|---|---|---|
| **PixelDoll** | Dress up your 2D game characters with pixel-perfect paper dolling. Generate swappable, frame-aligned equipment layers with PixelLab AI and export them to any game engine. Not an official PixelLab app. | Through the [host controller](../architecture/host-controller.md): PixelDoll loads its own layers and frames, sets an edit policy and keeps its own storage. Studio opens Pixiful in its Image Editor dialog. Its adapter is described in [host-controller.md](../architecture/host-controller.md) §7. | [Repository](https://github.com/Shilo/PixelDoll) · [pixeldoll.app](https://pixeldoll.app/) |

PixelDoll is also where the codename "pixeldoll" came from; the two are separate products. Its dogfood testing produced the `pixeldoll-fixes` regression tests in `test/unit/` and `test/e2e/`. The open re-check of PixelDoll against current `main` is with the PixelDoll session; its findings come back here as new board cards.

## External

None known yet.

## Adding an app

Add a row with:
- **App:** the app's name.
- **What it is:** the exact description from the app's README.
- **How it uses Pixiful:** one of
  - `editImage` (one call, full-screen),
  - `createPixelEditor` or `<pixiful-editor>` (embedded),
  - the host controller,
  - the standalone app.

  Also name any options that matter to it, such as a fixed structure, a host Save button or `closable`.
- **Links:** a repository or website.

If a change to Pixiful could break a listed app, say so in the pull request.
