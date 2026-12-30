#!/usr/bin/env bash
# Everything made from the whole collection: the picture link previews show, and
# a full-resolution zip published as a GitHub Release asset, at the stable URL
# the site's "Download all" links to (params.collectedWorksZip in
# hugo/hugo.toml). Run this whenever the paintings change; the build fails while
# the zip's painting count differs from the site's.
# Needs `gh` auth, and Python with Pillow.
#
# The zip is built in a temp dir, never committed (it is far over GitHub's 100MB
# per-file limit; Release assets allow up to 2GB, which is why we use a Release).
set -euo pipefail
cd "$(dirname "$0")"

TAG="paintings"
ASSET="gregorio-undurraga-collected-works.zip"
SRC="images/gundurraga/download"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
ZIP="$TMP/$ASSET"

./strip-location.sh
./share-image.py

echo "==> Zipping $SRC ..."
# -j flattens (just the .jpg files, no directory nesting); -X drops extra metadata.
( cd "$SRC" && zip -q -j -X "$ZIP" ./*.jpg )
COUNT=$(unzip -l "$ZIP" | tail -1 | awk '{print $2}')
SIZE=$(du -h "$ZIP" | cut -f1)
echo "    $ASSET: $COUNT files, $SIZE"

echo "==> Publishing GitHub Release asset ($TAG) ..."
if gh release view "$TAG" >/dev/null 2>&1; then
  gh release upload "$TAG" "$ZIP" --clobber
else
  gh release create "$TAG" "$ZIP" \
    --title "All paintings, full resolution" \
    --notes "Every painting by Gregorio Undurraga at full resolution. Public domain (CC0), free to use and download. Rebuilt whenever the collection changes."
fi

# The "Download all" dialog states what the visitor is about to get.
cat > hugo/data/download.yaml <<EOF_DATA
# Written by build-paintings-zip.sh from the published zip. Do not edit by hand.
paintings: $COUNT
bytes: $(wc -c < "$ZIP" | tr -d ' ')
EOF_DATA
echo "    Wrote hugo/data/download.yaml, deploy to update the site."
echo "    Then rebuild the card on paintingstack.com: python3 painting-mosaic.py in its repo."

echo "==> Done: https://github.com/gundurraga/gregorioundurraga.com/releases/latest/download/$ASSET"
