# 3D train model: why it was dropped

This records why the 3D GLB train model was removed from the map, so it can be revisited later without repeating the same work.

## What was tried

- The original brief asked for a React Three Fiber component that renders `train-a.glb` and `train-b.glb` with damping, track alignment, and a debug helper.
- Those filenames did not exist. The assets in `frontend/public/models/` were `modern-passenger-train-coach.glb` and `your-model.glb`.
- Because the map is MapLibre, the models were rendered as a MapLibre custom layer using a `THREE.WebGLRenderer` on the map's WebGL context. This used `GLTFLoader`, not `useGLTF`.
- The layer normalised each model by baking its scale, axis, and origin into the geometry. Each model had a `forwardAxis` and a `lengthMeters` setting.

## What went wrong

- **Trains were hidden.** Extruded 3D buildings covered the trains. The buildings were removed, but the models were still not clearly visible.
- **Models looked poor.** In a `?train=glb` test with a RoomEnvironment light setup, the models looked grey and spiky. This did not match the clean look the user wanted.
- **Orientation was never confirmed.** The `forwardAxis` values (`+Z` for the coach, `+X` for the other model) were guesses from the bounding boxes. They were never checked against a rendered view, so nose direction was unknown.
- **Unclear assets.** `your-model.glb` is a thin shape (about 0.99 × 0.12 × 0.07 units). It was never confirmed to be a train.
- **Scale was assumed.** Both models were set to 25 m long. The real size of the source files was not checked.
- **Performance cost.** The render loop called `map.triggerRepaint()` every frame, so the map repainted at 60 fps even with no trains on screen.
- **Colour tinting was skipped.** Route-colour tinting of the models was not built. Only a grey tint for stale trains was planned.
- **Verification was limited.** Headless WebGL rendered black, so the models could not be checked visually in automated tests.

The user reviewed the result and asked for it to be scrapped. They chose a clear circle per train and a small route-coloured pin per stop. The circle approach is what ships now.

## Code that was removed

- `frontend/src/map/trainModelLayer.ts` (the GLB custom layer)
- `frontend/src/map/trainGlbModel.ts` and `frontend/src/map/trainCar.ts` (the Three.js helpers)
- The `three` and `@types/three` dependencies, removed with `npm uninstall`.

The old files are still in git history (`git show HEAD:<path>`) if they are needed.

## Assets kept

`frontend/public/models/modern-passenger-train-coach.glb` and `your-model.glb` were not deleted. Remove them only if the 3D idea is dropped for good.

## If this is revisited

1. Confirm the assets are trains and check their real size and nose direction in a standalone viewer (for example, a plain `GLTFLoader` scene outside the map). Don't rely on bounding-box guesses.
2. Decide the render approach before building. Options:
   - A MapLibre custom layer, as before. This must avoid the map repainting every frame.
   - A separate Three.js canvas placed over the map. Keeping the camera in sync with MapLibre adds work.
3. Keep the models hidden under the 3D buildings in mind. Either disable buildings in 3D or show the models above them.
4. Test in a real browser with WebGL enabled. Headless WebGL may render black.
5. Keep the circle markers as a fallback until the model is confirmed visually.
