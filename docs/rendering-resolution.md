# DOT IT spaces, camera and combat

Coordinates are feet positions in a 1920×1080 map. Network coordinates retain the existing factor of two and Firebase bounds; refresh both clients after deployment so they use the same foot-anchor interpretation.

The camera uses uniform cover zoom, follows the local player and clamps inside the map. The background has a fixed uniform world transform. Movement polygons, furniture, characters, the dummy and RIP markers use that same transform. The DOM labels project through the current camera. The view toolbar occupies a separate row above the canvas in ordinary and expanded modes.

Edit js/spaces.js to adjust floor polygons and furniture. Each furniture entry has its own walkable flag. All vertices use reference-image map coordinates, independent of viewport and DPR. Movement uses feet only and substeps to prevent crossing a blocked object between frames. Remote interpolation uses the same masks. These are client movement constraints; this change does not introduce server-authoritative collision or combat.

J and a left pointer press on the canvas call requestAttack and share a 450ms cooldown. Form/contenteditable input blocks game keys; UI clicks do not attack. K is no longer registered. R revives a dead player immediately with three hearts.

Actual HP loss triggers the configured damage animation, or a 200ms alternating red tint if absent. At zero HP, the death animation plays once, then the sprite is hidden and the supplied RIP artwork persists. Missing death animation goes straight to RIP. Revive removes the marker, shows the character and restores controls. Receivers infer hit/death/revive from ordered HP changes, so they also support missing animation clips and late arrivals to an existing RIP state.

The public plaza dummy is fixed at (1450,720), has no HP or movement collision, and uses the same directional attack test. Its white texture is generated with source-in compositing from the supplied transparent PNG, preserving silhouette alpha. Hits reset a 150ms timer. Shared strikes trigger the same effect for other clients.

Public-plaza combat transitions are queued immediately, in addition to the existing position heartbeat, to preserve rapid death/revive ordering. No Firebase rule changes are required. Private rooms now exchange validated HP, actions and strikes with a v2 PeerJS room prefix; both peers must refresh. They use the same rendering/combat receiver as the public plaza.

Run node --test tests/rendering.test.mjs tests/spaces-combat.test.mjs. Thirteen tests cover room/furniture permissions, no-tunneling movement, all requested resolutions/DPR geometry, anchors, cooldown and input isolation, K removal, fallback tint, death with/without clips, persistent and late-join RIP, revive, two-client pose transitions, repeated shared dummy hits, and native appearance compatibility.

Physical Windows 125%/150% display settings and two separate physical PCs require hands-on verification; automated geometry checks cover DPR 1, 1.25 and 1.5.
