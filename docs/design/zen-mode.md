# Zen mode

Status: decided 2026-12-06, revised the same day after hands-on review (edges too hard to hit, controls leaving too fast, an empty right edge, a hint too short to read). Replaces "Hide controls" (F), which hid every floating group and left a File + "Show controls" capsule.

Zen mode hides the controls so the artwork fills the editor, but keeps them within reach: each control group comes back when you reach for its edge, then leaves again. Nothing about the artwork moves while you peek.

## Research summary

Two passes of online research (desktop and touch, December 2026). Sources are listed at the end.

| App | Name | Enter | Reach hidden controls without leaving | Exit |
|---|---|---|---|---|
| VS Code | Zen Mode | Ctrl+K Z | none; also goes full screen by default | Esc Esc |
| JetBrains | Zen / Distraction-free | menu | hover the top of the screen shows the menu | menu |
| Photoshop | Screen modes, Tab hides panels | F, Tab | "Auto-show hidden panels": rest the pointer on a window edge | Tab, Esc |
| Krita | Canvas Only | Tab, four-finger tap | pop-up palette | Tab |
| Excalidraw | Zen mode | Alt+Z | none | persistent "Exit zen mode" button |
| tldraw | Focus mode | Ctrl+. | none | corner button |
| Figma | Hide UI | Ctrl+\ | none ("no menu left to undo it") | Ctrl+\ |
| Blender 5 | Focus Mode | Ctrl+Alt+Space | hover a corner shows the return icon | same key |
| Pixelorama | Zen mode | F10 | unverified | F10 |
| Word | Focus | View tab | move to the top shows the ribbon | Esc |
| macOS full screen | Full Screen | green button | pointer at top shows menu bar and toolbar; at the Dock edge, the Dock | green button |
| Procreate | Full Screen | four-finger tap | none | four-finger tap or top-left indicator |
| Infinite Painter | Hide interface | four-finger tap | widgets stay | four-finger tap or corner icon |
| Concepts | Compact / hidden | swipe a menu tab | tap the edge tab | edge tab |
| Sketchbook | Hide UI / Rapid UI | button | side trigger opens brush, color, layers | button |

Findings that shaped the design:

1. **Name.** "Zen mode" is the most common name for this mode (VS Code, JetBrains, Excalidraw, Pixelorama, and the NN/g article). "Focus mode" is rising (tldraw, Word, Blender 5) but collides with keyboard focus and the operating systems' Focus features. "Full screen" means the browser or OS full screen everywhere and stays a separate command.
2. **Edge reveal is the desktop standard.** macOS, JetBrains, Word and Photoshop bring hidden chrome back when the pointer reaches an edge. The overlay covers the content and does not push it. NN/g timing guidance: about 0.3 s of dwell before showing, and hide only after the pointer has been away from both the trigger and the content for more than 0.5 s.
3. **Edges in a web page are soft.** An embedded editor or a windowed browser has no wall to stop the pointer, so the trigger zone must be wider than on a real screen edge (Photoshop users report overshooting windowed edges).
4. **Never reveal mid-stroke.** Photoshop users report panels misbehaving during Hand drags. Reveal waits until no button is pressed, and the pointer has to leave and come back after a stroke.
5. **Touch has no hover, and edges belong to the system.** iOS uses the bottom edge (home indicator) and the top corners. Android uses the side edges for back, and web pages cannot claim them. Edge swipes would fight the system, so touch uses small tap targets instead: Concepts' edge tab and Sketchbook's trigger.
6. **Four-finger tap is the touch convention** (Procreate, Infinite Painter, Krita). Pixiful already follows Procreate's two-finger undo and three-finger redo. It cannot be discovered alone: Krita users got stuck in Canvas Only. Every app that does this well keeps a visible exit.
7. **Accessibility.** WCAG 2.5.1 requires a single-pointer alternative to multi-finger taps. WCAG 1.4.13 requires revealed content to be hoverable, to persist while hovered, and to be dismissible with Esc. Shortcuts must keep working in the mode. Motion must respect reduced-motion.
8. **Shortcut: F stays** (reviewed 2026-12-07). No key is shared across apps: desktop painting apps use Tab (Photoshop, Krita, GIMP, Clip Studio Paint), design and writing apps use a modified key (Figma Ctrl+\, tldraw Ctrl+., Excalidraw Alt+Z, VS Code Ctrl+K Z), and Pixelorama uses F10. Tab is ruled out in a web page, where it moves keyboard focus (WCAG 2.1.1, 2.4.3). Ctrl+\ is missing or moved on many keyboard layouts and password managers take Cmd+\ on Mac. Alt+Z clashes with Alt, which holds the Picker, and on a Mac Option types a character. F10 opens the browser menu bar in some browsers. F matches Photoshop's screen-mode key, the nearest painting-app equivalent, and is free in Pixiful: no tool uses it (B, E, G, I, M, U and V pick tools), Ctrl+F still reaches the browser's Find, and F11 stays the browser's full screen. Like every single-key shortcut here, it works only while the editor has focus, which meets WCAG 2.1.4 without a setting. A host tool that claims F takes it first; the toggle and View → Zen mode still work.

## Design

**Entering and leaving**

- F, the Screen button right of the Main menu, and View → Screen → Zen mode. On touch, a four-finger tap toggles it. The Screen button opens the same menu as View → Screen: Zen mode (a lotus), then Enter or Exit full screen. Both are occasional, so they share one button rather than taking two places on screen. The button stays in zen mode, so full screen can be added without leaving; leaving zen mode from it takes two clicks, while F and Esc leave in one. Its scan-corners icon now honestly includes full screen. Where full screen is unavailable (iPhone Safari, `fullscreen: false`, iframes without the permission) the menu would hold one row, so the button toggles zen mode itself, drawn for what it does next: a lotus, then a slashed lotus (the eye / eye-off convention), and View lists Zen mode directly. The button never shows a pressed state. The Panels button lists only the panels, like View → Panels. Where the top bars are tight it is the first control to yield outside zen mode; F and the menus still reach it.
- Esc leaves when nothing else is in progress (stroke, floating paste, selection, open peek).
- On entering, a toast says how to bring controls back and how to leave: "Zen mode. Point at any edge for controls. F or Esc to exit." On touch: "Zen mode. Tap or swipe a handle for controls. Four-finger tap to exit." It stays for 6 s, like an error, and leaves early on the first peek, on any press, or on leaving the mode.

**What stays.** The Main menu button and the Screen button stay top-left, as Hide controls did. The toggle sits right after the Main menu, so a top peek that brings Undo and Redo back never moves it. It moves left once on entering, as the Main menu shrinks to its icon. Pointing at a control that stays never triggers a peek, even inside the edge strip, so reaching for Exit or Save only ever finds Exit or Save. With minimal host chrome, Exit sits at the top centre where Tool options dock, so in zen mode Tool options peek one row lower. Save, a host's Close, host selectors and the host timeline selector stay. Zen mode keeps panel choices: a bar turned off in View → Panels stays off, so with Quick actions off neither the top-right bar nor the Save in it return, just as outside zen mode. A host's Close has its own capsule and stays either way. These quiet down to low opacity while idle or drawing, and return on any pointer movement.

**Peek on desktop (mouse, pen hover).** Rest the pointer on an editor edge and the groups for that edge appear over the artwork:

- left: Tools
- top: the Main menu bar, Tool options, Panels and Export
- right: Layers and any other side panel. With no side panel open, the corner groups touching the right edge answer it instead (Panels and Export, and Zoom), so no edge is ever dead, and Panels → Layers is one click away.
- bottom: Colors, Animate and Zoom (and Tools on phones, where they dock at the bottom)

A corner reveals both of its edges.

- **Reaching the edge.** The trigger strip is 32 px deep. A browser window, the desktop app's browser pane, or a host page rarely ends at a real wall, so the pointer overshoots a thin strip. Only in true full screen, where the screen edge stops the pointer, is the strip 8 px.
- **Overshoot.** If the pointer leaves the editor through an edge and comes back in through it within 1 s (within 48 px of it), the edge reveals at once, without the rest. Leaving alone reveals nothing, so heading for browser tabs or another app does not flash the controls.
- **Revealing.** A rest of 250 ms (400 ms for a hovering pen, which jitters) reveals the edge. No reveal while a button is down, and none until the pointer leaves the strip after a stroke. For 150 ms after a reveal the new groups ignore presses, so a click racing the reveal draws instead of picking a control.
- **Staying.** A shown edge keeps a band along its whole length, from the edge to 32 px past its deepest group, capped at half the editor. The groups stay while the pointer is anywhere in that band, so drifting just past the rail onto zoomed-in artwork, or sliding along the edge, does not send them away. They also stay while a menu they opened is open, and while keyboard focus is in one of them after keyboard input.
- **Leaving.** Each edge leaves 600 ms after the pointer leaves its band, on its own timer, so a corner peek can drop one edge and keep the other. Pressing on the artwork or Esc closes every peek at once (the stroke still draws); a middle-button pan keeps it, like a two-finger pan on touch. A pointer that leaves the editor from inside a band holds that edge until it comes back.
- **Keyboard.** Each edge's handle is in the Tab order after the artwork, unseen until it has keyboard focus. Enter or Space opens the edge and moves focus to its first hidden control (never the Main menu or Exit, which are already on screen). The edge stays while focus is in it and leaves once focus moves on; Esc closes it.

The band is the owner's proposal ("hide only once the pointer is past the controls on the inward side") made robust: a margin past the controls instead of their exact edge, the deepest group instead of a jagged per-group line, the whole edge length instead of only the groups' span, and the usual grace instead of an instant hide.

**Turning a panel on.** A panel turned on while its group is hidden (Main › Panels, the Panels button, a shortcut, or a document that opens with layers or frames) shows on its edge at once, stays while the menu is open and for 1.2 s after it closes, then leaves like any peek. Otherwise the change happens out of sight and looks like nothing happened.

**Peek on touch.** A handle sits inside each edge that has groups docked along it, clear of the system's gesture areas:

- 96 × 48 px hit area (48 × 96 on the sides), above Apple's 44 pt and Material's 48 dp, with a 36 × 5 px pill at 55 % opacity and a halo so it shows over any artwork. Side handles start 8 px inside the edge, clear of most of Android's back swipe. They pulse once on entering the mode (not with reduced motion).
- Tap a handle, or drag it 16 px inward, to bring its edge in. The open handle rides just past its groups; tap it, or drag it back out, to close only that edge.
- The groups stay while you use them (picking a tool then a color takes no extra taps) and leave when one finger touches the artwork; that touch still draws. A pinch, a pan, or a two-finger undo keeps them: a second finger within 180 ms cancels the close. No timer hides them.
- A touch that lands while another finger is down, or during a stroke, never toggles a handle, and handles fade out during a stroke.
- Handles appear wherever any coarse pointer exists, so touch laptops get them; a mouse there still peeks by hover, and each edge remembers how it opened: a mouse peek leaving never closes an edge a handle opened.

**Forward compatible.** Nothing is wired per panel. After every layout, each visible floating group is assigned the edges it touches and lies along: a wide bar belongs to the top or bottom, a tall panel to a side, and a small square in a corner to both. A group that touches none is assigned the nearest edge it lies along, so stacked rows still map. Any panel registered later docks somewhere and is revealed from that edge. An edge with nothing docked along it borrows the corner groups touching it, for the pointer only. Handles appear only for edges that groups dock along.

**Layout.** The groups keep their normal docked positions while hidden, so a peek shows them exactly where they live outside the mode. The artwork fits only around the controls that stay. A peek overlays the artwork and never refits it.

**Full screen** stays a separate View command (browser full screen). The two combine freely: Zen mode inside full screen gives the canvas the whole display, and only there are the screen edges true walls for the peek.

## Rejected

- **Edge swipes on touch.** They conflict with the system gestures listed above.
- **Tap empty space to toggle the controls** (reader and photo apps). A tap draws a pixel, and zoomed-in artwork leaves no empty space.
- **Entering full screen automatically** (VS Code's default). Embedded editors and iPhone Safari cannot go full screen, and leaving full screen with Esc would make the two modes fight.
- **Peeking with Tab** (Photoshop, Krita, GIMP). Tab is keyboard navigation in a web component.
- **Hold a key to peek.** Worth revisiting. Every revealed control already has a shortcut or is one Esc and F away.
- **A strip of 48 px or more.** Hovering to draw near the edge of zoomed-in artwork would keep opening peeks.
- **Revealing when the pointer leaves through an edge.** Flashes controls whenever someone heads for browser tabs, another app or the host page; the quick return covers overshoot instead.
- **Detecting the screen edge from `screenX` and `outerWidth`.** Breaks with several monitors, display scaling, browser zoom and embedded panes; full screen is the only reliable wall.
- **The right edge opening Layers.** It would change the panel choices behind the user's back.
- **Hiding touch peeks on a timer.** People read and compare swatches; WCAG 2.2.1.
- **A drawer that follows the finger.** The groups are separate floats; the threshold and fade are enough.

## Sources

- VS Code: https://code.visualstudio.com/docs/configure/custom-layout
- JetBrains viewing modes: https://www.jetbrains.com/help/idea/ide-viewing-modes.html
- Photoshop auto-show hidden panels: https://community.adobe.com/t5/photoshop/turn-off-autohide/td-p/11780855
- Krita Canvas Only: https://docs.krita.org/en/reference_manual/preferences/canvas_only_mode.html; stuck users: https://krita-artists.org/t/cant-exit-canvas-only-in-tablet/52349
- Excalidraw zen mode: https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/actions/actionToggleZenMode.tsx
- tldraw focus mode: https://tldraw.dev/examples/focus-mode
- Figma hide UI: https://help.figma.com/hc/en-us/articles/41414918021271-Hide-or-minimize-the-UI
- Pixelorama shortcuts: https://github.com/Orama-Interactive/Pixelorama/blob/master/project.godot
- macOS full screen: https://support.apple.com/guide/mac-help/mchl9c21d2be/mac
- Procreate gestures: https://help.procreate.com/procreate/handbook/interface-gestures/gestures
- Infinite Painter gestures: https://docs.infinitestudio.art/painter/studio/gestures/
- Concepts UI: https://tophatch.helpshift.com/hc/en/3-concepts/faq/116-how-do-i-hide-retrieve-the-user-interface
- Sketchbook: https://help.sketchbook.com/docs/hiding-the-ui-while-you-draw
- Apple HIG, Going full screen: https://developer.apple.com/design/human-interface-guidelines/going-full-screen
- Android immersive mode: https://developer.android.com/develop/ui/views/layout/immersive; gesture navigation: https://developer.android.com/training/gestures/gesturenav
- NN/g timing: https://www.nngroup.com/articles/timing-exposing-content/; zen mode: https://www.nngroup.com/articles/zen-mode/; Fitts' law: https://www.nngroup.com/articles/fitts-law/
- WCAG 2.2: https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html, https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html
- Shortcut review: WCAG 2.1.4 https://www.w3.org/WAI/WCAG21/Understanding/character-key-shortcuts; Figma Hide UI and its layout and password-manager clashes https://help.figma.com/hc/en-us/articles/41414918021271-Hide-or-minimize-the-UI, https://forum.figma.com/archive-21/show-hide-ui-shortcut-is-different-to-displayed-22325; Krita Canvas Only https://docs.krita.org/en/reference_manual/preferences/canvas_only_mode.html
