# Asset sources for `search_assets.py`

This covers what each API is good for on this channel: Egyptian history, people, places and b-roll. "Key" says
whether the source needs an environment variable. The licence is what its results usually carry. Always check the
licence on the item's own page before publishing.

**Pexels** (`PEXELS_KEY`, free at pexels.com/api). Modern, well-shot stock: Cairo streets, the Nile, desert,
hands, faces and texture shots. It is the best source of clean b-roll and has many vertical (9:16) clips. It has
almost nothing historical. Everything is under the **Pexels License**: free for commercial use with no attribution
required. You may not sell the footage unaltered, and identifiable people must not be shown in a bad light.

**Pixabay** (`PIXABAY_KEY`, free at pixabay.com/api/docs). Similar to Pexels, with more illustrations and a smaller,
more uneven video library. It is useful as a second source for generic b-roll (sand, smoke, old paper, crowds). It
uses the **Pixabay Content License**: commercial use is allowed and attribution is not required. The same limits on
selling unaltered copies and on depicting people apply. Pixabay asks clients to cache results for 24 hours, which the
tool does.

**Openverse** (no key; anonymous use allows about 100 requests a minute and 1,000 a day). A WordPress-run index of
openly licensed images, mostly from Flickr, Wikimedia and museums. It is good for travel photos of real places
(Khan el-Khalili, Islamic Cairo, Alexandria) that stock sites don't have. Images only, no video. Licences are mixed
CC: CC BY, CC BY-SA, **CC BY-NC / NC-ND**, CC0 and PDM. Use `--commercial-only` to drop the NC/ND ones, which are a
risk on a monetised channel.

**Wikimedia Commons** (no key; the tool sends a User-Agent and makes one request per second). The richest source for
Egyptian history: photos of kings, politicians, artists and singers, old Cairo postcards, maps, documents, newsreels
and Orientalist paintings. Licences are **Public domain** (old photos, US government works, expired copyright),
**CC BY** and **CC BY-SA**. CC BY and CC BY-SA require credit; CC BY-SA also requires that adaptations carry the same
licence. Copyright status of very old Egyptian photos can be unclear, so read the file page.

**Internet Archive** (no key). Old films, newsreels, documentaries, home movies and government footage. It is the
place to look for real moving images of 20th-century Egypt. The tool only keeps items with a `licenseurl` and skips
the TV-news archive. **The licence is chosen by the uploader and not verified**, so check the item, especially
re-uploads of TV or film material. Common licences: Public Domain Mark, CC0, CC BY, and some CC BY-NC.

**NASA Image and Video Library** (no key). Satellite and space-station views of Egypt, the Nile, the Delta and Sinai.
Good for establishing shots and "Egypt from space" openers. Results have no licence field. NASA media is generally
**not copyrighted** under NASA's media guidelines, so the tool tags that and drops items whose text mentions
"copyright" or "©". The NASA logo and identifiable astronauts may not be used to imply endorsement.

**Smithsonian Open Access** (`SI_KEY`, a free api.data.gov key). About 5 million CC0 images from the Smithsonian
museums: Egyptian artefacts, old photographs, maps, prints and natural history. Search often matches places of
collection (for example a bird specimen collected at Giza), so expect noise. The tool keeps only media marked **CC0**
(public domain dedication, no attribution needed).

**The Met** (no key; the documentation allows 80 requests a second). Paintings, photographs and objects. Department 10
is Egyptian Art: statues, papyri and jewellery, plus 19th-century photos and Orientalist paintings of Cairo and Giza.
Images only. The tool uses **Collection API v1.1 search**: `v1/search` was retired on 2026-10-01, and v1.1 pages with
`limit`/`offset`. It then reads each object with `v1/objects/{id}` and keeps only `isPublicDomain` objects, which are
**CC0** under Met Open Access. Image size is not returned, so the size column shows `?`.
