# Story scene models

3D models for the landing page's "Before / Now" section (`src/components/QueueStory.tsx`).

All from [Poly Haven](https://polyhaven.com), licensed **CC0** (public domain, no attribution required):
`plastic_monobloc_chair_01`, `painted_wooden_bench`, `metal_office_desk`, `wall_clock`, `ceiling_fan`,
`medical_box`, `potted_plant_02`, `wheelchair_01`.

Each was downloaded at 1k resolution and optimised with:

```bash
npx @gltf-transform/cli@4.1.1 optimize <model>.gltf <model>.glb \
  --texture-compress webp --texture-size 512 --compress meshopt
# wall_clock also: --join false --flatten false --instance false (keeps the hands separate so they can turn)
# potted_plant_02 and wheelchair_01 also: --simplify true --simplify-ratio 0.35 --simplify-error 0.002
```

Meshopt-compressed files need `MeshoptDecoder` on the GLTFLoader (already set in `QueueStory.tsx`).
