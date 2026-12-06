# Menu design guidelines

A person should be able to predict where a command lives, what it affects, and what happens when they choose it. Read the whole path aloud as a first-time pixel artist would. “Layers → Merge with layer below” names both the affected object and the result.

## Choose the home before the wording

- Keep project entry points one step from the main menu. Use the main menu for predictable access and a toolbar or panel for actions people repeat while working.
- Let each panel own its command group. Its context or More menu and its named Main submenu both consume that group. Share command IDs, labels, handlers, shortcuts, eligibility, and relative order. Use the existing panel registration and shared actions where they fit.
- Give a submenu a name people would search for before they know its contents. Keep a panel's group together under that name, including View → Zoom. The extra level earns its place when the panel gives a fast direct path and Main gives a predictable fallback. Avoid deeper nesting for unrelated commands.
- Let each surface supply its own Back row, panel visibility entry, or overflow projection. An overflow can omit actions already available next to it. It should preserve the relative order and meaning of every row it shares.
- Order Panels from registration defaults. Filter by availability, then keep default-on panels first and default-off panels after one divider when both groups are present. Use registration order within each group. Checkmarks track the current enabled preference. A toggle, launcher, or resize should never move a row between the default groups.
- Keep category paths stable across window sizes, touch, and host configurations. Filter empty groups and stranded dividers after applying capabilities.

## Make the action predictable

- Use sentence case and familiar words. Start commands with a verb and let the path supply the object when that is clear. New is sufficient next to Open and Save. Spell out the object when adjacent objects, scope, or consequences can be confused. Use parallel labels for neighboring actions. Put the meaning in the single-line label. For terminology that still needs explanation, use the feature's existing help or its panel.
- Say what the user gets. Keep conventional file verbs when the destination is clear. Save project, Download project file, and Export describe different results. Use the dialog or feedback to identify the output format or location. Use an ellipsis when a picker, form, or prompt needs a further choice.
- Use a checked row for a persistent on/off setting, radio rows for one choice among several, and verbs for actions such as Play and Pause. Keep view checkboxes open for repeated changes. Close on a toggle that changes edit history so the next menu opens with current history. Group similar states together. Give shortcuts and current values distinct treatments beside the label. Icons and tooltip explanations support the words and should be optional for understanding them.
- Name destructive commands and their targets explicitly. Put them at the end of the relevant group, with space from routine actions. Offer undo for reversible edits. Protect unsaved work before replacing it. Give external links a consistent arrow-out icon, distinct from the submenu chevron. Where a link opens a new tab, expose that fact to assistive technology.

## Make order and availability deliberate

- Put the common starting action first. Follow task sequence and familiar pairs such as Undo/Redo, Cut/Copy/Paste, Previous/Next, and Move up/down. Put creation and duplication near each other. Put optional settings and destructive actions later. Recheck the order when the group loses rows.
- A temporarily unavailable command should keep its place when finding it teaches the path. Keep disabled menu items reachable with the arrow keys and expose their disabled state. Give an actionable reason if a user cannot infer the cause. Omit commands permanently outside the current host's capabilities. A restricted mutation and an unavailable selection, document state, or browser capability need distinct handling.
- Keep custom host actions and labels working. Keep a host's Save distinct from downloading a project file and exporting artwork. Display save progress or errors as status, with accessible feedback. Use a single line of build information when it helps identify the product or version.
- Preserve navigation by mouse, touch, and keyboard. A narrow menu should scroll within the editor and give a named way back. Support arrow navigation, Escape, visible focus, text search by initial letter, and focus return to the trigger or a sensible successor. Check that toggles expose their state and that every action works without hover. Give common tasks a visible path. Gesture modifiers and tool-local shortcuts can live in the shortcut sheet.

## Recovery

- Main shows one **Recover work…** command when recovery records exist. Put dates, scope, and compatibility details inside the chooser. Use one history icon on the command and plain selectable rows in the list.
- Use one row per record, newest first. A muted subtitle can distinguish records by time and scope. Keep an out-of-date draft selectable for confirmed discard when the host supports it, with a reason recovery is unavailable.
- Use existing edit details to distinguish entries. If timestamps collide, distinguish those rows in both the list and confirmation. When the selected revision changes, ask the user to select again before acting.
- Show one artwork preview for the selected revision. Add small thumbnails for multiple choices and prioritize the list in short embeds. Use local time alone for today and a short date with local time for older entries. Add seconds only when they distinguish choices.
- Source previews from the exact stored revision. Keep the record usable without one. A preview can show one representative artwork frame and does not replace the record's scope or status.
- Opening the chooser acknowledges the displayed recovery notifications. Any recover action must revalidate its exact record and protect current work. Standalone storage and embedded storage remain app-owned.
- Use a hollow badge on Main and Recover work for eligible, unseen drafts. A passive notice can lead directly to the chooser once per editor opening. Opening Main or dismissing the notice leaves the badge visible. Use the ordinary unsaved dot when automatically restored work is already on the canvas.
- A focused record selects work. Recover and Discard require their own action. Host Back and Escape cancel confirmation first and leave pending actions visible until they settle.

## Review every change

For each row, record its current and proposed path, position and neighbors, exact effect and target, and availability. Challenge the label without reading its tooltip. Challenge the placement by asking where a first-time user would look and whether a second entry saves meaningful work. Confirm the printed shortcut invokes the same action in the context it advertises. Document focus-sensitive bindings in the shortcut sheet.

Walk the resulting groups in a wide editor, a narrow touch layout, and a restricted embed. Include fresh and edited drawings, one and several layers or frames, active selections, playback, and unavailable actions. Give a first-time user tasks in their own words, ask where they would look first and what they expect to happen, and use wrong turns and wrong predictions to revisit the labels or grouping. Update the shipped menu inventory and shortcut help with the implementation. For the current proposal, see [Pixiful menu review](menu-review.md).

See [Apple menu guidance](https://developer.apple.com/design/human-interface-guidelines/menus), [GNOME menu guidance](https://developer.gnome.org/hig/patterns/controls/menus.html), the [WAI-ARIA menu and menubar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/), and [W3C guidance on indicating a new tab or window](https://www.w3.org/WAI/WCAG21/Techniques/general/G201).
