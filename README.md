# Photo pipeline

Turns the photos in a folder into K-Findy puzzles. It runs once, on a computer, and its output
(photos, edit sheets and `src/content/photos.json`) is what the game ships. The game itself needs
no AI, no server and no API key.

For each photo it finds separate objects, skips anything on a person, and makes three versions of
each object: **missing** (background painted back in), **a different colour**, and **an obviously
different size** (1.6× bigger, or 0.6× when there is no room to grow). Every version is checked by
eye before it ships.

## Setup

```
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
pip install segment-anything==1.0 opencv-python numpy pillow
mkdir models
curl -L -o models/sam_vit_b.pth https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth
curl -L -o models/big-lama.pt https://github.com/Sanster/models/releases/download/add_big_lama/big-lama.pt
export KFINDY_MODELS=$PWD/models
```

Models: Segment Anything (Meta, Apache 2.0) finds objects; Mask R-CNN (torchvision) finds people to
keep them out; LaMa (Apache 2.0) paints in the background where an object is removed.

## Steps

```
python make_puzzles.py segment <photos_dir> work   # find objects (about 2 minutes a photo on a laptop CPU)
python make_puzzles.py edit work                   # make missing / colour / size versions
python make_puzzles.py review work                 # proof sheets: work/review-<photo>.jpg
python make_puzzles.py pack work ../../public/photos ../../src/content/photos.json
```

Look at each review sheet (original, then missing, colour, size). Add anything that looks wrong to
`rejects.json`, either a single version (`"o03-remove"`) or a whole object (`"o03"`), then run `pack`
again. To add a photo, drop it in the folder and rerun the steps; finished photos are skipped.

Every photo needs at least 8 good objects so 7-spot games always work (the tests check this).

**Crowded photo, too few objects?** Rerun just that photo in thorough mode (move its `work/<photo>`
folder aside first):

```
KF_CROWD=1 KF_POINTS=40 KF_MINAREA=0.00035 KF_LIMIT=26 KF_ONLY=<photo> python make_puzzles.py segment <photos_dir> work
```

**Still missing an obvious object** (a big ball, a scoreboard number)? Point at it, using pixel
positions in the original photo. Join points with `+` for one object; add `:0`, `:1` or `:2` to take a
smaller or larger outline. New objects are added at the end, so existing ids in `rejects.json` stay valid.

```
python make_puzzles.py add work <photo> 199,473 663,83 202,161+269,161+336,161
KF_ONLY=<photo> python make_puzzles.py edit work && KF_ONLY=<photo> python make_puzzles.py review work
```
