# Rendering and resolution

Updated 2026-12-01. This change affects rendering only; existing movement speed, attack reach, health, respawn, animation settings, and room rules are preserved in world units.

## Coordinate and rendering contract

- Simulation uses a fixed 1920 × 1080 world. Movement bounds are x=56…1864, y=56…956.
- The existing Firebase and PeerJS protocol remains 960 × 540: positions and strikes are converted by WIRE_SCALE=2 exactly once at send/receive boundaries. Existing database validation rules do not change.
- Camera zoom contains the entire reference world in every viewport, in ordinary and expanded mode. Additional view area on wide/tall displays is decorative and does not extend movement bounds.
- Background images cover the visible camera area using a single uniform scale and LINEAR filtering. Background edge cropping is decorative; no gameplay elements are attached to background pixels.
- Sprite textures use NEAREST filtering. A near-integer physical sprite scale is snapped within 0.015 pixels; other scales preserve the authored world size instead of making players different sizes on different displays.
- Canvas backing size is rounded CSS viewport size × devicePixelRatio. Camera zoom is computed in backing pixels; CSS only maps the backing canvas back to its measured viewport. Resize and DPR changes never move a player or publish a new position.
- Nicknames and hearts use a separate DOM overlay, black text outlines and screen-pixel-aligned positions. Their anchors are projected from world positions, with hearts based on the current frame's alpha bounds.
- Shared custom sprites prefer a version 2 atlas with unscaled source pixels and explicit scale. Existing version 1 atlases remain readable; the existing size-limited fallback remains for larger uploads.

## Verification

Run: `node --test tests/rendering.test.mjs`

Eight regression tests pass:
1. Whole play area and covering background for eight viewport sizes × DPR 1, 1.25 and 1.5.
2. View-independent protocol positions, three-hit death, revival and movement clamps.
3. Resize/expanded-mode changes preserve world position and do not publish movement.
4. Integer-scale tolerance.
5. Alpha-based heart anchors.
6. Two simulated clients with different viewport/DPR move at the same speed and serialize identical positions.
7. Attack boundaries and both directions across every viewport/DPR.
8. Native atlas copy dimensions and backward-compatible version 1 decoding.

Browser checks against the deployed GitHub Pages site:
- Expanded public plaza: 1280×720, 1366×768, 1920×1080, 2560×1440, 3840×2160, 2560×1080 and 3440×1440. Canvas backing and CSS dimensions agree at DPR 1 after resize settles.
- Ordinary mode: 683×384 and 452×254 game views. Expanded portrait view: 545×711. No black bars observed; sprite aspect ratios preserved.
- Two public-plaza clients connected simultaneously from different viewport sizes; both names and three-heart labels appeared on both clients.
- Lobby, plaza and private-room backgrounds and ordinary/expanded transitions checked. No console errors/warnings captured during the rendering checks.
- GitHub Pages deployment run 46611455533 completed successfully.

Limits of this verification:
- DPR 1.25/1.5 are automated geometry/behavior checks. Physical Windows display scaling at 125%/150% and two separate PCs were not available for hands-on testing.
- Keyboard-held movement/combat were checked through the regression harness; live automated key input did not drive the Phaser scene reliably in the background browser.
- Private-room host creation and rendering worked, but the second WebRTC client timed out. End-to-end private-room peer synchronization remains unverified in this environment; its network implementation was not changed.
