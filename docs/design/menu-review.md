# Pixiful menu review

The Before column describes the branch after fast-forwarding to local `main` at `25f2c2f`. The After column describes the implemented menu design for the standalone editor and its embedded controls. Panel ownership, host callbacks, layout fallbacks, and permission checks are part of the design.

## What changed on main

- Panel definitions now own availability, default visibility, the enabled preference, launchers, and the optional Main command group. In constrained layouts, a launcher or the scrollable controls dock moves the live panel rather than rebuilding it.
- Layers and Animate share inline actions and menu rows. Main builds a subgroup for each available registration with a menu. Fixed-policy Layers hides More when all of its actions are unavailable. Compact Frame actions keeps the commands that overflow.
- Zoom gained whole-pixel fit and distinct fit and actual-size icons. The readout can move into Colors. Both positions already use the same five rows as View → Zoom. Fit now fills the exact safe area by default.
- Cascading submenus use fractional layout bounds. The Pixiful submenu already has a divider above problem reporting. The standalone app still offers one prior recovery record through the existing host action slot.

## Before and after

Each cell lists rows in display order. A vertical bar is a divider. Brackets indicate conditional rows. The links and toggles in the prototype simulate their effect.

| Menu | Before | After |
|---|---|---|
| **Main** | Open… · New… · Save project / host label · Export… \| [Full screen] · [host rows, including Recover previous drawing (“title”)] \| Edit · Drawing · View · [registered panel groups] · Palette \| Shortcuts and gestures · Pixiful [version] | New… · Open… · Save project / host label · [Download project file] · Export… \| [host rows, including Recover “title”] \| Edit · Drawing · View · [registered panel groups] · Palette \| Help |
| **Edit** | Undo · Redo \| Cut · Copy \| Select all · [Deselect] | Undo · Redo \| Cut · Copy \| Select all · Select everything else · Deselect \| Erase selection |
| **Drawing** | Rename… · Canvas size… · [Download project file] | Rename… · Canvas size… |
| **View** | Zoom \| Background · Show/Hide pixel grid · Show/Hide rulers \| [Panels] · Hide/Show controls | Zoom \| Background · Pixel grid ✓ · Rulers ✓ \| [Panels] · Zen mode ✓ · [Enter/Exit full screen] |
| **View → Zoom** | Zoom in · Zoom out \| Fit to window · Fit to whole pixels · Actual size (1×) | Zoom in · Zoom out \| Fit · Fit to whole pixels · Actual size (1×) |
| **View → Background** | Match theme · Light · Dark | Match theme · Light · Dark |
| **View → Panels** | Tools · Tool options · Colors · Zoom · Layers · [Animate] | Tools ✓ · Tool options ✓ · Colors ✓ · Zoom ✓ \| Layers ✓ · [Animate ✓] (example defaults) |
| **Layers** | Show/Hide layers · New layer \| Rename · Opacity… · Lock/Unlock transparency \| Duplicate · Move up · Move down · Merge with layer below \| Delete layer | New layer · Duplicate layer \| Rename · Opacity… \| Draw only on existing pixels ✓ \| Move up · Move down \| Merge with layer below · Delete layer |
| **Animate** | Show/Hide Animate panel · Play/Pause · New frame \| Previous frame · Next frame · Show/Hide onion skin \| Frame duration… · Duplicate frame · Move earlier · Move later \| Delete frame | Play/Pause · Previous frame · Next frame \| Onion skin ✓ \| New frame · Duplicate frame · Frame duration… \| Move earlier · Move later \| Delete frame |
| **Other registered panel groups** | [Show/Hide panel] · registered commands | Registered commands, in their panel's order |
| **Palette** | Load palette… · Save palette (.hex) \| Colors used in image · Default palette | Load palette… · Save palette \| Replace with artwork colors · Restore default palette |
| **Pixiful → Help** | [app actions, including install] · [Pixiful.app] · GitHub source \| Report a problem | Pixiful [version] [(short hash)] (copy version details) · [Pixiful.app website ↗] · Source code on GitHub ↗ \| [Install Pixiful… and other app actions] \| Shortcuts and gestures · Report a problem ↗ |

The tick represents a checkbox, not a checked state. Background uses three radio choices. The full screen row appears wherever the browser allows full screen, including phones without F11, and uses host-supplied labels when given. It reads Exit full screen in F11 browser full screen too, and then names the key because pages cannot leave it. The exact Help website check remains `!/^(www\.)?pixiful\.app$/.test(location.hostname)`.

## Panel ownership and entry points

Use the current registration for named panel groups and the existing shared action builders for rows. Each panel with menu commands supplies one ordered definition. Main uses the complete applicable group under its name. Local More uses the same rows and can filter actions already accessible inline. Controls can keep their own Back row, anchor, and overflow filtering. Filter rows before inserting separators.

| Owner | Main path | Local entry points and projection |
|---|---|---|
| Zoom | View → Zoom | The Zoom readout and the readout folded into Colors use all five rows in the same order. Inline step and fit buttons invoke the same operations. |
| Workspace visibility | View → Panels | The toolbar Panels button uses the same checklist. Named shortcuts, launchers, and the dock still give access to live panel controls. |
| Layers | Layers | The Layers handle (icon and name) opens the relevant active-layer rows, then the shared window rows: Place on the left or right, Float over artwork, and Reset size once resized. It omits New layer when the adjacent button is available. A fixed-policy panel keeps its handle with the window rows alone. |
| Animate | Animate | The Animate handle (its icon) keeps arrangement and other commands that have overflowed, following the Animate group order, then Place at the top or bottom and Float over artwork. Inline transport, duration, and frame commands reuse their handlers. |
| Colors | Palette | Palette actions uses the same file and replacement rows. The Back to Colors row belongs only to the drill-in presentation. Pinning and live color controls stay with Colors. |
| Registered side panels | Each available panel's own named subgroup | A panel with commands gets the shared handle, which opens them with the window rows, including in a launcher. Panel registration order stays stable. |

Tool selection and Tool options are live controls rather than command-menu copies. Keep the existing tool picker order and only show allowed tools. The Export format picker keeps **Picture of this frame (PNG)**, **Animation (GIF)**, and **All frames on one sheet (PNG)** where supported. With one frame it uses **Picture (PNG)**. Host pickers remain owned by their host.

## Decisions by group

**Main and Drawing.** New is clear beside Open and Save. Open still opens images or project files. Save retains the host label and policy, and a separate editable copy sits next to it when the host permits **Download project file**. Export keeps the label shared with its toolbar button. Its dialog communicates whether it will download or copy artwork. Drawing groups changes to the current artwork. Rename drawing changes the editor title and supplies the default name for a new file. A subsequent save through an existing file handle keeps its filename. Keep Canvas size rather than Resize because it adds or trims canvas area without scaling the art. If dimensions are shown, use a trailing value separate from shortcuts.

**Recovery.** The later [shared chooser design](menu-guidelines.md#recovery) replaces the proposed direct **Recover “title”** row. Standalone has one previous drawing and swaps it with the current one. Embedded editors can supply several records and optional confirmed discard. Both use one conditional Main command and require an explicit Recover action, even with one record.

**Edit.** Keep action-specific Undo and Redo labels and stable positions. Cut requires a selection or floating content. Copy describes what it copied in feedback, including the active frame when relevant. Use the editor's selection eligibility for Move-only embeds. Give the existing invert and erase actions a menu path. Keep Select everything else and Deselect disabled without a selection. The invert shortcut's existing no-selection fallback stays valid in the editor. Test floating pixels before advertising a selection shortcut or promising a particular placement result. A menu Paste action and its browser permission and editor-buffer rules remain a separate slice of work.

**View and Panels.** Zoom remains a subgroup because its readouts open that same group in one step. Keep the related step pair and fit/actual-size group, use the short **Fit** in context, and keep any host fit label. Exact Fit remains the default. Whole-pixel fit uses the largest whole-device-pixel scale that fits, with an exact-fit fallback below 1× and the existing notice. Background names the viewing control, with Match theme, Light, and Dark in that order. Grid and Rulers are persistent settings, so show them as checked options. Full screen belongs with workspace view commands. Hide/Show controls remains a reversible action because it changes the chrome that contains the menu.

Start with the available panel registrations. Stable-partition them by `defaultVisible`, and add a divider only when both sets have rows. An unspecified default is off, matching the existing registration behavior. The checkmark describes whether that panel is enabled in the workspace, including when narrow layout represents it with a launcher. Moving a panel into a launcher, toggling it, or changing its layout leaves the groups and row order alone. "Zoom controls" repeats what the Panels path tells the reader. "Tool options" distinguishes settings for the active tool from choosing a tool. Keep the layout's routes to Panels and named launchers, and use the single visibility model across them. Hide Controls still keeps a path to restore the full workspace.

**Layers.** Keep New layer next to Duplicate layer. Rename and Opacity already identify their target under Layers and the Layers menu. Rename uses the inline field when visible and a host-local dialog when the panel is collapsed behind a launcher. **Draw only on existing pixels** names the paint restriction. Pencil, Shapes, and Fill skip empty pixels, while Eraser and selection edits can still change pixels. The toggle closes the menu so Edit can show current history. Gate Rename, Opacity, and the painting setting using the correct host policy. Move up/down follow the displayed stack and disable at the ends. Merge and Delete reduce the layer count, so put them last, keep undo, and prevent deletion of the only layer.

**Animate.** Play/Pause is clear within Animate. Previous/Next step within the current sequence, including host clips and wraparound. Enter has other actions depending on focus and floating content, so leave it off a menu row promising playback. **Onion skin** is the existing feature name. Explain faint before-and-after frames in the panel and shortcuts help, and use its state consistently. Group blank and duplicate frame creation together, then timing. Earlier/Later follow frame order and disable at the ends. Deleting the last frame stays unavailable. Preserve timing, clip, display, and frame-mutation restrictions.

**Palette.** Load reads a file into the current project. That differs from Main's Open, which opens an image or project. Save writes the palette to a file. Opus preferred Download palette to distinguish this from saving the project. The Palette path supplies context for the familiar Save verb, and feedback should say “Saved palette as [filename].hex” so the file destination is clear. **Replace with artwork colors** names the replacement and points to the pixels in all layers and frames. Give an empty-project notice and keep replacement and restoring defaults undoable. Preserve the policy guards and any allowed palette-file saving route for read-only embeds. In an embed with a paint-palette override, verify that an action affecting the saved document palette names the right target.

**Help.** Start with an active version row that copies the running Pixiful build and any public build details supplied by the host. Use Lucide’s Grid 2×2 icon on the left, a trailing copy icon, and the accessible description “Copy version details.” Keep the version row with the site and source links. Show a parenthesized short hash only when real build metadata supplies it and it helps identify a development build. Keep dividers before and after install or other host app actions when offered. Follow those actions with Shortcuts and gestures and Report a problem. Keep the website visibility rule even in embeds. Keep **Report a problem** last. Use a consistent trailing external-link icon and accessible “Opens in a new tab” on external links, including reports. Keep the submenu chevron for drill-downs. Existing host callbacks need an explicit link type or metadata to earn that indicator. [W3C new-window guidance](https://www.w3.org/WAI/WCAG21/Techniques/general/G201)

## Regression scenarios

1. Compare complete Main groups with their More projections in wide, compact, and launcher layouts, including Zoom folded into Colors. Click the same command in each location and verify it acts on the same target with the same policy, labels, and shortcuts.
2. Register an extra panel and vary defaults, registration order, and availability. Check no divider for a single populated default group. Check that opening Layers or toggling Zoom leaves the divider and rows in place, including at minimum layout and in a host.
3. Try first-use tasks for rename, canvas size, recovery, opening a hidden panel, and saving a palette. Verify recovery with a long name, an empty title, no record, and a successful swap-back. Test fixed-policy, Move-only, read-only palette, and host clips.
4. Test Help on `pixiful.app`, `www.pixiful.app`, and an embed on another hostname. Check install-present and install-absent paths, version exposure, the links' destinations and indicators, and shortcut access.
5. Exercise action, checkbox, radio, disabled, and link rows by mouse, touch, and keyboard. Verify focus when drilling back, opening or closing a launcher, hiding controls, entering or leaving a dialog, and losing a responsive anchor.

Source references: [Workspace menu builders](../../src/ui/workspace.ts), [Panel registration](../../src/ui/panels.ts), [Shared panel actions](../../src/ui/panel-action.ts), [Menu interaction](../../src/ui/menu.ts), [Standalone menu callbacks](../../app/main.ts), [Recovery storage](../../app/autosave.ts), and the [menu design guidelines](menu-guidelines.md).
