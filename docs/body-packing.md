# Packing the match bodies

Keep a dense build as the reference for a change to the packer. The last
step of the body builders is `scripts/pack_body.py`. It reads dense,
embedded glTF 2.0 data. Run it before measuring the shipment and before
deriving a light mesh. No runtime decoder or animation repair is involved.

## Reproduce the packed files

For this revision the exact inputs are the final exports at `9e34d72b`.
They include the fitted light meshes and the three textured props that
have no editable sources here. Keep their names. From the project root,
with `OUT` set to a fresh external directory, run the following in Bash
with Node 22 on PATH. The image build used Python 3, Pillow 12.1.1 and
libjpeg-turbo 3.1.3. Use the same encoder for byte comparisons.

```sh
set -eu
mkdir -p "$OUT/base" "$OUT/packed"
for path in public/models/champions/{ashvyn,dain,dain_lite,elowen,korrath,korrath_lite,korrath_maul,korrath_shield,maera,nisk,nisk_blowgun,ostrand,ostrand_blade,rhoka,sylra,torv,vesk,vesk_lite,vesk_rifle,ysmer,ysmer_lantern,ysmer_lite}.glb public/models/creatures/{pyrefang,voidmaul}.glb
do
  file=${path##*/}
  git show "9e34d72b:$path" > "$OUT/base/$file"
  python3 scripts/pack_body.py "$OUT/base/$file" "$OUT/packed/$file"
  cmp "$OUT/packed/$file" "$path"
done
BODY_BASELINE="$OUT/base" pnpm exec vitest run tests/body_packing.test.ts
```

With a fresh art source use the individual model note's build instead.
The automatic calls cover the common rig export, the Korrath and Vesk
writer, the painted bodies, the Armory, the casters, Ashvyn's export
and both finishing passes, light meshes and both creature exports.
Keep the named dense inputs for the pose repairs. In particular
`finish_casters.py` takes the original files from `6e74d71c`. Feeding a
packed file to a repair that indexes dense keys would lose its inputs.
For the creature reports take `size_bytes` from the finished GLB and
Voidmaul's texture dimensions from the final image.

Dain and Ysmer use `build_body_rungs.py --only` on their packed bodies.
Korrath and Vesk each rebuild the paired meshes from their own retained
inputs. Repeating a generic decimation would change their fitted skin.
The light meshes contain no animation or pictures. Sylra's and Elowen's also
store their weights on a byte and their texture coordinates on two.

## What stays in the file

- Compare every translation, rotation and scale key with the node's
  authored local transform, including glTF defaults and both signs of a
  quaternion. The absolute component limit is 0.000001 on champions and
  0.0000001 on the creatures because of their larger scene scale.
- Keep a constant pose away from rest at both ends of its interval.
  Constancy uses exact equality. Keep moving samples, clocks and
  interpolation. Preserve the first and last times of the clip even when
  a discarded channel owned an endpoint. Reject an entirely empty clip.
- Only a base colour map reaches the renderer. Preserve a visible mask,
  including Pyrefang's 512 square transparent flame. Opaque paint uses
  core glTF JPEG with full chroma resolution. Korrath keeps 1024 square
  at quality 87, Pyrefang keeps 1024 at 79 and Voidmaul takes a 2 by 2
  box reduction to 2048 at 85. Repacking the result keeps its bytes.
- Keep the order of the surviving records. Rebuild references before
  discarding unused data. Keep each vertex, index, joint, weight, morph
  target and inverse bind accessor's contents intact.

## Gates

The regular test follows manifest bodies, props and light files, and
enumerates creature files. With `BODY_BASELINE` it also compares clip
order, endpoints and every joint matrix at 60 Hz and the final frame,
then fades from idle through travel and the attack back to idle. The
absolute limit of 0.00001 applies before and after uniform scaling.
Check raw bytes, `gzip -9 < file.glb | wc -c`, JSON bytes and track count
separately. A repeated key can cost little on the wire and still cost a
binding on every instance.

Compare eight headings with the same camera and light on both sides.
At 900 pixels of projection height use the match zoom of 0.85 and the
nearest zoom of 0.65 on the Ascendant at 1.35 times the holder scale.
Voidmaul spanned up to 448 and 1011 pixels respectively, Pyrefang 574
and 1155. Include the champion pick stage for Korrath. Take mean
absolute differences over the union of foreground pixels for each RGB
channel, under 1 at match size and under 2 close up, out of 255.
The highest channel means in this pass were 0.292 and 0.635 for
Korrath, 0.633 and 1.837 for Voidmaul, 0.785 and 1.480 for Pyrefang.

## Reading a packed action in Blender

The shared importer in `own_body.py` fills missing pose channels that a
different action keys. Assigning a Blender action directly otherwise
leaves the previous action's last value behind. After Dain's Death, W
started with a sole 0.026 source units under the floor in that reader.
Selecting W from rest gave the original clearance. The defaults exist
only in the Blender session. The Three.js mixer restores an unkeyed
property as the old action fades out.
