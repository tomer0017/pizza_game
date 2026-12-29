# Dough District production artwork

Generated individually with the built-in image generation tool, guided by the four supplied reference images. Original artwork uses warm upper-left light, dimensional walnut, deep green enamel/felt, ivory, and gold. No music or game rules are changed.

## Delivery

- `source/`: original high-resolution generated PNGs, retained for future reprocessing.
- `masters/`: individual transparent PNG assets, typically 1024 px, with larger registered pizza and UI masters.
- `webp/`: optimized exports with full-quality alpha.
- `manifest.json`: dimensions, category, hashes, runtime IDs, and pizza registration metadata.
- `previews/index.html`: local visual inventory; open in a browser.
- `previews/*.png`: labeled category sheets and full-size pizza composites for QA only. Labels are not part of the assets.
- `qa-report.json`: missing-file, transparent-border, and composite checks.
- `prompts.json`, `additional-prompts.json`, `revisions.json`: creation specifications and revised prompts.

Transparent images use straight alpha in sRGB. Keep alpha on import; do not flatten onto white. Source margins are intentional. PNG masters are the delivery source of truth; WebP files are optimized copies, not replacements for the masters.

## Pizza registration

Every pizza layer is **1536 × 1128**, anchored at **768, 564**. Never independently trim layers. Scale the whole stack uniformly. The camera matches the existing game's approximately 40-degree elevation.

Stack order: wooden serving board → raw dough (or optional baked crust) → tomato sauce → melted cheese → any of the nine independent topping overlays. Sauce and cheese have a slight vertical offset for the raised dough surface. Each topping overlay contains only its named ingredient. The extra `topping-pieces/` assets support the game's existing animated scatter renderer.

```tsx
<div style={{ position: 'relative', width: 480, aspectRatio: '1536 / 1128' }}>
  {layers.map((name) => (
    <img key={name} src={`/art/pizza-layers/${name}.webp`} alt=""
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
  ))}
</div>
```

The live game keeps its existing procedural placement, animation, and recipe logic. The exporter writes the generated isolated topping pieces into the established 4-column sprite atlas. The reusable full-canvas overlays are also included in the delivery pack.

## Characters and interface

24 distinct customers and 12 distinct selectable player avatars. Portraits are neutral-to-cheerful busts. Existing calm/happy runtime filenames share each character's new portrait; separate expression variants are not claimed.

All interface art is blank. Render titles, labels, quantities, prices, and dice pips dynamically. `logo-emblem` is a text-free plaque; the React `Logo` component overlays an accessible editable title. `dice-blank` is a text-free three-quarter-view die for dynamic face decoration. Card frames have empty centers. Buttons and player panels should preserve their outer rim when scaled; crop transparent padding before configuring nine-slice regions for another renderer.

## Rebuilding

With the generated source directory available, run `node assets/dough-district/build.mjs` under Node 24. The script cleans isolated alpha specks, normalizes canvases, registers pizza layers, exports WebP files, updates the existing React asset mappings, and produces QA previews. `--partial` is for inspecting an unfinished generation batch only and is not a release build.

Run `node assets/dough-district/verify.mjs` to check image hashes, WebP decoding, common pizza dimensions, and containment of all 512 topping combinations. Run `python3 assets/dough-district/package.py` after visual inspection to produce the ZIP. The ZIP, source PNGs, and uncompressed delivery folders stay local to avoid putting large master binaries into Git. Optimized runtime assets, manifests, prompts, and build instructions are versioned.
