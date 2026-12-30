# The House

A short paranormal VR horror walkthrough built with WebXR and Three.js, aimed at the Meta Quest 3S and playable on a desktop browser. Everything is self-contained: Three.js and the model loader are vendored, and the living room uses CC0 models and textures stored in assets/. Sounds are generated in the browser. There are no paid assets and no CDN. See CREDITS.md.

You start in the front garden. Inside, the house wants three things finished: one in a bedroom upstairs, one in the kitchen, and one in the attic. Finishing all three leaves a riddle. The riddle points down to the cellar without naming the hiding place. After the riddle the house gets worse, and you have about five minutes to find the key and unlock the back door. If you take too long, a short possession sequence plays and the house restarts from the front garden.

## Play it

The game uses ES modules, so it must be served over HTTP. Opening `index.html` directly from disk will not work.

Locally, from this folder:

```bash
python3 -m http.server 8765
```

Then open `http://localhost:8765/`.

### GitHub Pages

1. Create a GitHub repository and upload the contents of this folder (not `node_modules`).
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose the branch (usually `main` or `master`) and the folder `/ (root)`, then save.
4. After a minute, GitHub shows the site address, usually `https://<your-name>.github.io/<repository>/`.

All paths in the game are relative, so it works from a project subpath like that. On the Quest, open that address in the Meta Quest Browser and choose **Enter VR**. WebXR needs HTTPS, which GitHub Pages provides.

## Controls

**Quest**

- Left stick: move. You stay physically still.
- Right stick: snap turn.
- Trigger: interact with whatever the controller ray is pointing at (doors, the torch, dolls, jars, dials, the locker, the key).
- Grip: switch the torch on or off. The left grip drops a jar you are carrying.

**Desktop**

- WASD or arrow keys: move. Left and right arrows also turn.
- Mouse: look. Click the view to capture the mouse.
- E, Enter, or left click: interact with whatever is under the centre crosshair.
- F or right click: torch on or off.
- Q: drop a held jar.

The start screen carries the content warning: gore, jumpscares and flashing lights.

## What is in the house

Front garden, living room, dining room, kitchen, bathroom, hallway, two bedrooms, upstairs landing, attic, cellar, and back garden. Notes on the walls explain each task. The torch is on the sideboard by the living-room window.

Developer notes, which spoil the puzzles:

- Bedroom: touch the four dolls in the order the bedroom note describes (window, bed, chair, shelf). A wrong doll resets the sequence. The music box then opens.
- Kitchen: open the fridge and the cupboard, then put the three jars in the pot in the order on the recipe (salt, pepper, herbs). A wrong jar puts them all back.
- Attic: set the three trunk dials to 4, 3 and 8, using the letter in the attic, then open the trunk.
- After the riddle, the padlocked locker in the cellar opens. The toolbox on the bench is a decoy. Take the key to the back door and walk out into the back garden.

## Timing

`DEFAULT_TIMING` in `src/intensity.js` sets the possession timer. It defaults to 300 seconds after the riddle. Warning stages begin at 50%, 70% and 85% of that time. Mind-trick room shifts last 5 to 10 seconds and start about 22 seconds after the riddle, then recur more often as the warnings rise.

## Project layout

```
index.html          start screen, content warning, import map
style.css           start screen styling
src/main.js         renderer, XR and desktop input, interaction, game flow
src/rooms.js        house geometry, rooms, doors, props, notes, interactables
src/movement.js     stick and keyboard movement, wall collision, stairs
src/doors.js        door open, close and lock state
src/flashlight.js   torch pickup, toggle and flicker
src/tasks.js        the three tasks, the riddle flag, the key and the locker
src/intensity.js    calm and hunt phases, scares, mind-trick shifts, warnings
src/audio.js        procedural spatial audio
src/textures.js     canvas textures, including notes and the riddle panels
vendor/             Three.js (MIT licence in vendor/THREE-LICENSE.txt)
tools/              Playwright checks used while building; not needed to play
```

`tools/` expects a local server and Google Chrome. Those scripts are development aids. The published game does not load them.

## Adding things later

### A room

1. Add an entry to `ROOMS` in `src/rooms.js` with an id, a name, a floor box `[minX, maxX, minZ, maxZ]`, a height range, and a spawn `[x, y, z, yawDegrees]`.
2. In `buildHouse()`, add its walls with the `wall` helper, its floor with `flat`, and any stairs with `stairs` plus `ramp`. Solid furniture goes through `solid`, which also adds a collider. Decoration that should not block you goes through `decor`.
3. If the new room needs a doorway, cut the opening in the wall and add a `door(...)`.
4. Leave a gap in the floor surfaces wherever stairs pass through, otherwise the player can be held on the floor below.

A whole new location can follow the same pattern: build it in its own module that returns the same lists (`colliders`, `surfaces`, `doors`, `interactables`, panels) and call it from `main.js`.

### A task

1. Add an entry to `TASKS` in `src/tasks.js` with an `id`, the `room` it belongs to, a journal `label`, and a `hint`.
2. Place the props in `src/rooms.js` and register each one in `interactables` with an `id` and a `kind`.
3. Handle that `kind` in `TaskSystem.handle()`. Call `this.complete(id)` when the task is solved. The riddle is shown automatically once every task in `TASKS` is done.
4. Put the clue for the task on a wall panel with `panel(...)`.

### A sound

Version 1 sounds are procedural generators registered in `AudioSystem.registerProcedural()` in `src/audio.js`. Add another generator there, or call `audio.register(name, generator)` from elsewhere, then play it with `audio.play(name, { position: [x, y, z] })`.

To use a recorded file later, such as a Suno track or a free sound effect, load it after audio has started (the start button counts as the user gesture):

```js
await audio.load('theme', './assets/audio/theme.mp3');
audio.play('theme', { position: [0, 1.5, 0] });
audio.loop('theme');
```

A loaded file replaces a procedural sound of the same name, so game code that already calls `audio.play('whisper')` does not need to change.

## Licence

Three.js is MIT licensed. See `vendor/THREE-LICENSE.txt`. The game code and the generated textures and sounds are part of this project.


## Living room pilot

The living room is the first room upgraded with real assets. It uses CC0 Poly Haven furniture and 1K PBR textures, stored locally as WebP because a KTX2 compressor was not available. The sofa, coffee table, sideboard, grandfather clock and picture frames are real models. Skirting, door trim and window trim were added, and the front window is a real opening with a moonlit exterior behind it. The fireplace is detailed geometry.

The shared scare figure is a CC0 Quaternius posed human, darkened so it reads as a gaunt shadow. It replaces the old bowling-pin figure and the flat gore face.

If a model or texture fails to load, the game keeps running and a small note says that some room details could not load.

Lighting does not use Three.js layers 1 or 2, because WebXR uses those for the left and right eyes. Indoor materials reduce the moon and sky in the shader instead.

## Tests

The useful checks are in tools/: launch.js, loop.js, walk.js, stairs.js, possession.js, xr.js and regression.js. They expect the game at http://127.0.0.1:8765/house/index.html when this folder is served as /house/.
