# AirNormies — a touchless Normies suite

A hands-free arcade & creative suite built for the **[Normies Hackathon](https://hackathon.normies.art/)**.
Start your webcam **once**, then everything is controlled in the air with your hand — **no mouse, no keyboard**. Built on the official **[Normies API](https://api.normies.art/)**.

## How it works
- **One tap** to start the camera (browser requirement). After that it stays on across every tool.
- **Index finger** = cursor. **Hold** the cursor over a tile (dwell) to activate it.
- **Thumb + index** = draw / act / grab · **Thumb + middle** = erase (in Paint).
- Every tool has a **Sens** tile that cycles movement sensitivity: PRECISE → NORMAL → FAST.
- A few tools use **two hands** (e.g. the Drums pad machine).
- The camera auto-adjusts brightness/contrast for reliable tracking in strong or weak light.

## Modules
| Module | What it is |
|---|---|
| **Paint** | Draw a Normie on a 69×69 grid. Symmetry, Trace-your-face, Undo, 5 local save slots + autosave, PNG/SVG/GIF export. |
| **Normie Maker** | Browse **real Normies** from the official API (bitmap + traits) and send one to Paint to remix. |
| **Whack-a-Normie** | Pinch real Normies before they vanish. |
| **Normie Slice** | Swipe fast to slice flying real Normies. |
| **Air Catch** | Slide a basket to catch falling Normies. |
| **Air Hoops** | Pinch the Normie ball and flick to shoot it through the hoop. |
| **Air Tennis** | Pong-style tennis vs a CPU. |
| **Rock Paper Scissors** | Hand-pose game vs CPU. |
| **Air Simon** | Watch the sequence of pads light up, then repeat it. |
| **Copy the Normie** | Match the requested hand pose before time runs out. |
| **Air Theremin** | Move ⇄ for pitch, ↕ for volume — a hands-free instrument. |
| **Air Drums** | A 2-hand pad machine with echo FX and local record/replay. |

## Official Normies API usage
- `GET /normie/:id/pixels` — 40×40 bitmap used as real sprites in Whack / Slice / Catch and in the Maker.
- `GET /normie/:id/traits` — shown in the Normie Maker.
- Free, no key, rate-limited to 60 req/min — the suite caches and shares a small sprite pool to stay well under it.

## Run locally
The app uses ES modules, so it must be served (and `.js` needs a JavaScript MIME type — plain `python -m http.server` serves `.js` as `text/plain` on Windows and breaks module loading). Use the bundled server:

```bash
python serve.py        # → http://localhost:8000
```

Open `http://localhost:8000`, allow camera access, tap **Start**.

## Deploy (public demo URL)
The app is fully static — any HTTPS static host works (camera requires HTTPS or `localhost`). No build step.

- **Netlify** (drag-and-drop the folder, or connect the repo): `netlify.toml` is included (publish `.`, no build).
- **Vercel**: import the repo, Framework Preset = **Other**, no build command, output dir = `.` (`vercel.json` included).
- **GitHub Pages**: push to a repo, enable Pages on the branch root. `.nojekyll` is included so all files are served as-is.

After deploy, use the live URL as the **Demo URL** in the hackathon submission.

## Tech
- Hand tracking: MediaPipe Tasks Vision **HandLandmarker** (CDN).
- One-Euro filtering for a steady cursor; dwell-to-click for touchless UI.
- Vanilla JS ES-module SPA (`engine.js` + `screens/*`), no build step.
- Style: official Normies palette (monochrome) + the **Robotastic** brand font + pixel UI.

## License
MIT — see [LICENSE](LICENSE).
