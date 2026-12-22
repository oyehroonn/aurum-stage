# AURUM Stage

I wanted the album cover on my wallpaper, with a little wave around it.

Anyway, there's a fourth dimension now.

<p align="center">
  <img src="docs/chamber.gif" width="100%" alt="Holo Chamber projecting a record cover above two rows of pink and blue spectrum bars">
</p>
<p align="center">
  <img src="docs/halo.gif" width="49%" alt="Cover Halo in Wave mode tracing the music around a spinning record">
  <img src="docs/tesseract.gif" width="49%" alt="A blue 4D Hypercube folding through itself on the beat">
</p>

AURUM is a music visualizer for macOS and Windows. The cover, lyrics, meters and slightly unreasonable amount of lighting each get their own transparent window. Drag them around, lock them in place and carry on using your desktop.

I recorded all three windows with the same synth loop playing. GitHub gets the silent disco version.

## Give it a spin

You'll need Node.js 22.12 or newer and npm. I use Node 24 for CI.

```sh
git clone https://github.com/oyehroonn/aurum-stage.git
cd aurum-stage
npm ci
npm start
```

The little floating controller is the **deck**. A fresh install starts with *Velvet Encore*, a silent demo with its own cover and timed lyrics. Your speakers are fine.

1. Play something. In **Sound**, choose **This Mac** on macOS or **System** on Windows. You can also pick a microphone or loop a local audio file.
2. Open **Scenes** and try **Holo Chamber**. For the blue cube above, pick **4D** and then **Colour → Glacier**.
3. For the wavy record, add **Cover Halo** under **Scenes → Pieces** and pick **Motion → Cover Halo → Wave**.
4. Hit **Arrange**, drag a piece, resize it from the corner or switch it from wallpaper to floating. Hit **Done** and your clicks go through again.

If you accidentally turn a spreadsheet into a nightclub, **⌥ ⌘ ⇧ X** on Mac or **Ctrl Alt Shift X** on Windows hides every effect. Press it again to bring the pieces back. The edge lights stay off until you switch them on.

## How it knows what's playing

There are two separate inputs. This is worth knowing if the title is right but the bass is doing its own thing.

- **Sound** feeds the spectrum and beat detector. System audio and microphone capture may prompt for permission. File playback loops until you switch sources.
- **Track info** comes from Spotify or Apple Music on macOS, or the Windows media session. On Mac, allow Automation for the player you use. Play, pause and skip control that player.
- **Words** lets you search by artist and title. Click **It starts now** on the first beat. Use the half-second buttons if the lyrics are early or late.

Audio analysis runs locally. Track details go to [LRCLIB](https://lrclib.net/) for lyrics and, when needed, Apple's iTunes Search API for artwork and metadata. Covers can also come from the player.

**Listen and identify** sends a seven-second audio clip to [AudD](https://audd.io/) using your token. **Keep listening** can repeat that automatically. Both are optional. The token lives in local settings or browser storage in plain text, so keep those out of bug reports.

## Keyboard shortcuts

| Action | macOS | Windows |
| --- | --- | --- |
| Show or hide the deck | ⌥ ⌘ A | Ctrl Alt A |
| Arrange pieces | ⌥ ⌘ E | Ctrl Alt E |
| Toggle edge lights | ⌥ ⌘ L | Ctrl Alt L |
| Next palette | ⌥ ⌘ P | Ctrl Alt P |
| Identify a song | ⌥ ⌘ I | Ctrl Alt I |
| Hide all effects | ⌥ ⌘ ⇧ X | Ctrl Alt Shift X |

Lost the deck? Click the AURUM icon in the menu bar or system tray. Right-click for the menu.

## If you're here for the code

Electron owns the windows. One hidden renderer handles Web Audio, so adding another piece doesn't open another microphone. The pieces get the same spectrum and clock. Three.js, GLSL, Canvas and a bit of CSS do the drawing.

My favourite file is [tesseract.js](src/holo/tesseract.js). There are 16 vertices, 32 edges and six planes of rotation. Every fourth beat, the cube takes a 90° turn through one of the three planes that involve W. That's the bit where it looks like it ate itself.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the unit tests without opening any windows |
| `npm run test:desktop` | Opens the app with a temporary profile and checks the windows, lights, watchdog and browser build |
| `npm run build` | Builds the desktop renderers and the standalone HTML file |
| `npm run build:web` | Writes `dist-web/AURUM-Stage.html` with the fonts and scripts embedded |
| `npm run dist:mac` | Builds a universal DMG and ZIP on macOS |
| `npm run dist:win` | Builds the Windows installer and a portable x64 EXE on Windows |

The browser version runs inside one page. Open the HTML file, drop in a wallpaper image and press **E** to arrange or **F** for fullscreen. Desktop player detection and global shortcuts live in Electron.

Installers land in `release/`. The [build workflow](.github/workflows/build.yml) can also produce unsigned packages on the native runners. The workflow runs tests on every push to `main` and on pull requests.

If something breaks, open an issue with your OS, the layout, the sound source and what you clicked. If the cube looks inside out, that's working.

[MIT](LICENSE) · The orb uses [Ashima Arts' simplex noise](https://github.com/ashima/webgl-noise). Font and library notices ship with the builds.
