# Original portfolio refinement

This release refines the original portfolio rather than replacing its design. The violet nebula, authored portrait and imagery, six project slabs, skills, timeline, and existing contact structure remain. All 22 original identity asset hashes are checked by the fidelity suite.

## What changed

- Native vertical page scroll drives the original six-plane project Vortex on mobile. The first, middle and last cards are reachable in both directions, without manual carousel controls or an internal scroll trap. Reduced motion, constrained conditions and short screens have a readable project list.
- Short-height and landscape phone layouts balance the portrait, name, calls to action, navigation and original sections; skills, timeline, glass surfaces, readable text, contact address and form align to consistent responsive gutters.
- Existing WebGL effects retain source-derived still fallbacks until a successful draw; renderer and other decorative work pause when offscreen or hidden. Chapter loading respects intent and constrained connections. Native mobile scroll remains authoritative and the maintained Lenis engine is demand-driven on desktop.
- Contact validates requests, protects the existing owner-notification route and retains unsent-draft fallback when provider delivery is disabled. It never claims actual inbox delivery from an acknowledgement. Read the separate [contact delivery setup](CONTACT-DELIVERY.md) before enabling production delivery.

## Reproduce the verified checks

```bash
npm ci
npm test
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

Local deterministic and browser QA were performed on the V9 source used for this release. Independent clean extraction also passed 346/346 automated tests, the lint/TypeScript/production build and an npm vulnerability audit without reported findings at the time of testing. The final browser checks covered native Vortex interaction (55/55), geometry (42/42), semantics and keyboard (26/26), ten policy modes (71/71), preference changes (7/7), and missing project-chunk recovery (3/3). The standard and short viewport matrix plus detailed phone alignment review found no remaining tested clipping/alignment defects.

The final 390 × 844 long-lived Chromium document completed **24 of 24** planned cycles before the owner requested stopping, over **5h 45m 17.072s** of observed elapsed time. All **528** actual assertions passed, with no findings, interruptions, captured browser/harness errors, DOM node-count drift or settled geometry drift. It exercised section anchors, a skills disclosure, keyboard focus, native scroll to first/middle/last/reverse project cards, the readable list and Contact's decoded poster. No external contact message was sent. This is local, programmatic DOM observation, not JS heap, GPU memory, power-use or physical-phone certification.

## Limits

Cloud Chromium did not expose a working WebGL context; its visual fallback was exercised and original shader-derived assets are retained. Physical Safari/iOS, real hardware GPU, enterprise ingress and actual email-provider delivery require separate verification; no actual provider message was sent or delivered. Public hosting must follow the documented deployment prerequisites. No fixed frame-rate or accessibility-compliance certification is claimed.
