# Push-up / Handstand Calisthenics Bars: project handoff

This file holds everything decided so far. To carry on in a new Claude Code session, paste it in or point the session to it.

---

## 1. Project brief (from the original PDF)

**Product:** 3D-printed push-up / handstand bars (parallettes) for calisthenics.

**Must do:**
- Stay stable in a handstand.
- Take push-ups from a user of up to about **120 kg**.

**Extra functions:**
- Camera POV mount
- Laptop stand
- Phone stand
- Easy to take apart, portable, yet durable

**Special edition:**
- Custom grip
- "Zwang" engraving

---

## 2. Material decision

**Use PETG for every load-bearing part. Use PLA only for accessories.**

Why not PLA for the structure:
- It is brittle and cracks along a layer line with no warning. In a handstand, that means falling onto your head or wrists.
- It softens at about 55–60 °C (a car, a sunny room) and slowly sags under constant load.
- Its threads and joints wear and crack when the bars are taken apart again and again.

| | PLA | PETG |
|---|---|---|
| Stiffness | Higher | Slightly lower |
| Toughness / impact | Brittle, snaps | Tough, bends before breaking |
| Layer bonding | Weaker | Stronger |
| Heat resistance | ~55–60 °C | ~75–80 °C |
| Sag under constant load | Worse | Better |
| Threads / repeated assembly | Wears and cracks | Holds up much better |
| Detail (engraving) | Sharper | Good, slightly stringy |

**Material for each part:**

| Part | Material |
|---|---|
| Grip bar | PETG, or a Ø25 × 2 mm steel tube core inside a PETG shell (safest) |
| Bases / feet / joints | PETG, plus TPU or rubber anti-slip pads |
| Connectors for taking it apart | PETG with metal threaded inserts and bolts (M8) |
| Camera, phone and laptop mounts | PLA is fine |
| Engraving | PLA or PETG, multicolour if possible |

---

## 3. Design load

- The user weighs 120 kg, but kick-ups, shifting weight and dropping into push-ups add impact, and in a handstand most of the weight can land on one hand.
- **Design load: 240 kg (≈ 2,350 N) on a single bar.** This works out to roughly a 2× safety factor.
- Allowable stress in printed PETG: it breaks at about 35–45 MPa along the layers, so **aim for 20 MPa or less**.
- Repeated use (fatigue) roughly halves long-term strength. Print quality varies (a wet spool or a cold nozzle can cost 30–50 % of strength).

---

## 4. Bending check (bar treated as a beam supported at both ends, load in the middle)

Bending moment = force × span ÷ 4. Stress = bending moment ÷ section modulus (a measure of how well the cross-section resists bending). For a solid round bar, section modulus = π × diameter³ ÷ 32.

| Cross-section | Stress at 200 mm span | Stress at 150 mm span | Verdict |
|---|---|---|---|
| Cylinder Ø32, solid | 36.5 MPa | 27.4 MPa | ❌ At the breaking limit |
| Cylinder Ø40, 6 walls + 40 % infill | ~35–42 MPa | — | ❌ Infill barely helps |
| Cylinder Ø40, solid | 18.7 MPa | 14.0 MPa | ✅ OK |
| Cylinder Ø40, 2 mm flat on the bottom | 19.7 MPa | 14.7 MPa | ✅ OK |
| **Oval 38 W × 42 H, flat bottom, solid** | **17.0 MPa** | **12.8 MPa** | ✅✅ Recommended (PETG only) |
| Same oval with a Ø25 hole for the steel core (PETG only) | 19.3 MPa | 14.5 MPa | — |
| Steel tube Ø25 × 2 alone | 153 MPa | 115 MPa | ✅✅✅ Structural steel takes 235–355 MPa |

Pressing straight down on a 30 × 30 mm upright gives only about 2.6 MPa. Sliding (shear) stress inside the bar is about 1–2 MPa. Both are trivial. **The critical part is the bar in bending, followed by the bar-to-upright joints.**

What matters most, in order:
1. **Shorter span.** Halving the span halves the stress.
2. **Thicker bar.** Strength grows with diameter cubed: going from 32 to 40 mm roughly doubles it.
3. **Walls rather than infill.** Bending stress is highest at the outer skin, which is where the walls are.
4. **Print orientation.** Lay the bar flat so the filament runs along its length.
5. **Curved fillets** at the joints, and **metal fasteners**.

---

## 5. Recommended bar design: flat-bottomed oval

**Is a perfect cylinder good enough?** It is strong enough at Ø40, but it needs supports, comes out with a rough underside and spins in its socket. The oval fixes all three and is about 10 % stronger.

| | Perfect cylinder Ø40 | Flat-bottomed oval 38 × 42 |
|---|---|---|
| Strength (200 mm span) | 18.7 MPa | 17.0 MPa (about 10 % better) |
| Printing lying flat | Needs supports | No supports |
| Spinning in the upright | Spins unless keyed | Square end plugs lock it |
| Hand feel | Rolls in the palm | Palm settles in one spot, neutral wrist |
| Side load | Same in all directions | Slightly weaker sideways (side loads are small) |
| Design effort | Simplest | A little more CAD work |

**Dimensions:**

| Feature | Size |
|---|---|
| Grip cross-section | Oval 38 mm wide × 42 mm tall (ellipse with 19 / 22 mm half-widths, cut 20 mm below centre), with a flat strip about 16 mm wide underneath |
| Clear span between uprights | 150 mm |
| End flare (fillet) | R8, flaring to about 58 mm tall at the upright |
| End plugs | 24 × 24 mm square, 25 mm deep into each upright |
| Fastening | One M8 bolt per end into a brass or steel threaded insert |
| Optional core | Ø25 × 2 mm steel tube, about 280 mm long, running through both uprights |
| Grip surface | 0.4 mm ridges, or a TPU sleeve (custom-grip edition) |
| Engraving | "ZWANG", 0.6 mm deep, **side faces only** (the underside is under tension, where a cut can start a crack) |
| Uprights | About 40 mm wide, with TPU or rubber feet |

---

## 6. PETG print settings

- Print the bar lying flat, flat side down, so the filament runs along its length.
- 100 % infill or 10+ walls for an all-PETG bar.
- With the steel core: 6 walls and 40 % gyroid infill is enough.
- 0.2 mm layers, nozzle 240–250 °C, bed 80 °C, cooling 30–50 %.
- Dry the filament first (65 °C for 4–6 h). Wet PETG is noticeably weaker.
- Round off all inside corners (fillets of 5 mm or more).

---

## 7. Testing before use

1. Print one spare bar with the same settings and break it on purpose by loading the middle. Write down the load at which it fails.
2. Load each real bar to **240 kg** (sandbags or weight plates) and hold for 5 minutes. Check for whitening or cracks, especially at the fillets.
3. Re-check monthly. Retire any bar that shows whitening, cracks or a permanent bend.

All stress figures here are hand estimates, not test results. Load testing is required.

---

## 8. Files and links

- Design sheet (side view, cross-sections, stress bars, specs): https://claude.ai/artifact/JoP1p7zkmpoJ7uoDzV9FP4. It is private to the owner's Claude account.

---

## 9. Next steps (not done yet)

- [ ] Parametric OpenSCAD (or similar) model of the bar: oval section, R8 flares, square plugs, M8 insert holes, optional Ø25 core channel, side engraving.
- [ ] Upright / base design: stable footprint for handstands, TPU feet, bar socket, easy to take apart.
- [ ] Accessory mounts: camera POV, phone stand, laptop stand (PLA).
- [ ] Custom grip sleeve (TPU) for the special edition.
- [ ] Export STLs, print a test bar, run the break test.
