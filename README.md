# soho34k

LOOPOUT: a 3D e-bike trick game for the browser. Wheelies, vamp walks, flips and grinds at a hydro dam, strung together into combos. 33 riders to dress, 18 bikes, one big level, all of it original.

## Play

```
npm install
npm run dev        # http://localhost:5173
```

`npm run build` writes a version for any static web host to `dist/`.

| Key | |
| --- | --- |
| W S A D | Throttle, brake, steer. In the air A and D spin |
| Space | Hold and let go to hop |
| Shift, V | Wheelie, vamp walk |
| Q E R | Backflip, frontflip, tailwhip |
| Z X C | Flick, style and turn tricks, each with four more on W A S D |
| F | Grind |
| G | Boost |
| T, O, Esc | Reset, full screen, pause |

The Controls page in the game lists every trick. Gamepads and touch screens work too.

## Work on it

- `npm test` rides the real simulation without a screen and checks that everything the game promises can be done. `BIKE=sunday npm test` does it on another bike.
- `npm run bake` recomputes the light. Needed after any change to the level, takes about five minutes.
- `/tools/studio.html` on the dev server draws riders, bikes and tricks for a closer look. `stamps('faces')` and `stamps('bikes')` in its console return the picture sheets the locker shows (`src/ui/faces.webp` and `bikes.webp`, at half size).

| Where | What |
| --- | --- |
| `src/game` | Riding, tricks, scoring. Knows nothing about graphics |
| `src/actors` | Riders and their wardrobe (`look.ts`), bikes (`garage.ts`, `models.ts`), poses |
| `src/world` | The dam, collision, light |
| `src/fx`, `src/ui` | Camera, sound, particles; input, menus, the locker |
