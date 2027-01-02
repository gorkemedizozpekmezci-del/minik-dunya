# Minik Dünya

A little piece of nature that lives in your browser. **[Open the world](https://gorkemedizozpekmezci-del.github.io/minik-dunya/)** · English | [Türkçe](README.tr.md)

Rabbits and deer graze, squirrels hide nuts, foxes and wolves hunt, hawks glide above the meadows, ducks swim
on the lake, and bears sleep through the winter. You watch, follow a single animal through its life, or shape the land and see what
happens.

_Minik Dünya_ is Turkish for "tiny world".

![A meadow with rabbits, deer and boars, and a card about the rabbit that is followed](docs/world-en.png)

- **Animals that decide for themselves.** They eat, drink, sleep, hunt, flee, find mates and raise young.
- **Thirteen species that need each other,** on land, in the air and in the water. Nuts that squirrels forget become trees, also where a wood has burnt.
  Flowers come up where boars have dug. Squirrels are safe on trees, and only young boars are hunted.
- **Birds and water animals.** Songbirds spread flowers and bushes. Hawks hunt by day and owls by night. Bears
  catch fish, and frogs live where there are reeds. A flock of birds or a shoal of fish counts as one animal.
- **Families.** The young take the color, the marks and the size of their fur from both parents. That is only how
  they look. A card shows the generation of an animal, and how many young it has had.
- **Six wide worlds to start with:** a lakeside, a forest, islands, a wide valley, a great wilderness, and an empty
  land where animals arrive over time.
- **Brushes** for lakes, woods, bushes, beaches and rocks, and for adding animals or taking them away, with an
  undo.
- **Seasons, days and nights.** Grass thrives in spring, leaves fall in autumn, and in winter there is snow, and
  shallow water freezes. Animals can walk on it, and go ashore when it melts.
- **Rain, snow, drought, wind and fire.** Wind drives a fire along. Water, sand and rocks stop it, rain and snow
  put it out, and animals run from it.
- **Storms with lightning, blizzards, floods, tornados and earthquakes.** They come by themselves from time to
  time, or when you call them. You can end them, undo them or turn them off. They frighten animals and make them
  hungry, but only fire kills directly. Lightning is a soft light that never flashes.
- **Sounds of nature:** wind, water, rain, fire, crickets, thunder, and a voice for each of the thirteen species.
  There are no sound files: code makes all of them. It is silent until you switch it on, and the closer you
  are, the clearer it gets.
- **Cinema mode and photos:** `H` hides all the controls, and only the world is left. Download what you see as
  a PNG.
- **A world log** of births, losses, fires, disasters and arrivals. Click an entry, and the map goes there.
- **A population chart** for land, air and water, from the first day until now, and seven settings of nature.
- **A minimap** with all animals, fires and disasters. Click it to go there.
- **Light:** golden when the sun rises and sets, and deep blue at night. A fire lights up the ground, the trees
  and the animals around it, and fireflies glow in summer nights. Lights come and go softly and never flicker.
- **A land with many details:** six kinds of trees, shadows that follow the sun, water that gets darker away from
  the shore, footprints in snow and sand, butterflies and falling leaves. All of them are still if you prefer less
  motion.
- **Fast drawing with WebGL2**, and a simple view for devices where that does not work, without swaying trees
  and moving shadows, and with a glow around fires instead of real light. The map switches by itself if the graphics card is lost.
- **Two kinds of worlds:** _My World_ is only yours and never uses the network. _Our World_ is a single one that
  everybody shapes together, under a name that you choose. A log tells who did what, and a click leads there.
- **Your worlds are saved** while you play, and can be downloaded as files or shared as links.
- **Turkish and English,** on computers and phones, with the mouse, by touch or with the keyboard.

| Winter                                                                        | Autumn                                                                                        |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ![Snow on the meadow, ice on the lake, trees without leaves](docs/winter.png) | ![Yellow and red trees in the evening sun, with deer and a boar at the lake](docs/autumn.png) |

![Fireflies in a summer night, sleeping animals, and three wolves on the hunt](docs/night.png)

These three are photos from the cinema mode.

![A forest fire at night that lights up the shore of a lake, with the world log](docs/fire-en.png)

| How the species have changed, and the settings                                           | On a phone                                                                                         |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ![The population chart next to the settings of nature on the islands](docs/chart-en.png) | <img src="docs/phone-en.png" width="220" alt="A narrow screen with a rabbit and what it is doing"> |

## Our World

![Rain over Our World: someone draws a lake that can be seen before it is there, next to the log of the visitors](docs/shared-en.png)

One world for everybody, at [/#toplu](https://gorkemedizozpekmezci-del.github.io/minik-dunya/#toplu). You need a name, but no account. It goes on as long as someone is there, and
rests when all have left.

- **You can** draw on the land, put animals down or take them away, change the weather and call disasters. What you
  draw can be seen at once, and becomes real when the server agrees. If not, a sentence tells why.
- **Patience:** five strokes in a row, and then one every six seconds. The weather can change every 45 seconds. There
  are five minutes between two disasters for all, and fifteen for each visitor. The brushes show how long it takes.
- **Nobody can ruin it:** there is always enough water, woods and green land, and no visitor can take the last
  animals of a species away.
- **Undo** takes back your own last stroke for two minutes, but not a fire.
- **Only for all together:** the speed is always the same, and there are no settings. You can freeze the picture, but not
  the world.
- **There is room for 100 visitors,** five from the same address. It runs on a free plan. If a day has used that up, the
  world closes until midnight UTC, and _My World_ is still there.

<img src="docs/entrance-en.png" width="480" alt="The first screen asks for a name, and whether to go to My World or Our World">

## Controls

| What you want to do               | Mouse                                | Touch                  | Keyboard, with the map focused          |
| --------------------------------- | ------------------------------------ | ---------------------- | --------------------------------------- |
| Move the map                      | Drag                                 | Drag                   | Arrow keys                              |
| Zoom                              | Wheel                                | Two fingers            | `+` and `-`                             |
| Follow an animal                  | Click it                             | Tap it                 | `N`, and `Shift+N` for the previous one |
| Pause                             | The button                           | The button             | Space                                   |
| Paint with a brush                | Drag; the right button moves the map | Drag; two fingers zoom | Arrow keys, `Enter`, `Shift`+arrow      |
| Undo a stroke                     | The button                           | The button             | `Ctrl+Z`                                |
| See nothing but the world         | The button                           | The button             | `H`; `H` or `Escape` to go back         |
| Put the brush away, close a panel | The button                           | The button             | `Escape`                                |

## Saving and sharing

- **In the browser:** the open world is saved every ten seconds, and when you leave the page. There is room for
  40 worlds. A world that you leave within twenty seconds without having changed it is not kept.
- **As a file:** the complete world as it is now, with the names that you gave to animals. This is your backup.
- **As a link:** only how the world began: its map, its seed and its settings. The same link starts the same
  world for everyone. If you have painted on the map, you can share it as it is now instead.

Undo ends when a world is closed: strokes from before cannot be taken back after it was opened again.

## Privacy

There is no account, no tracking and no advertising. The first screen uses no network, and neither does _My World_:
those worlds stay in your browser. A link holds its world in the part after `#`, which browsers do not send to
the server, and always opens in _My World_.

_Our World_ needs a connection, and only begins when you choose it. Then others see the name that you wrote and
what you do. Cloudflare carries the connection and sees your IP address, as any host does. The game does not
save it: it only has it in memory for a while, to stop too many connections from one place. Your name stays next to what
you did for a week, and then it only says "a visitor".

## Limits

- The animal voices are imitations, not recordings. In silent mode, an iPhone or iPad may not play any sound.
- An undo of a disaster brings back the land, but not the animals that died in the meantime.
- This is a simplified model. It does not predict real nature. In the game, a day takes two
  minutes and a year takes 16.
- A species can die out. In an automated check of 84 worlds, all species were there after an hour, because animals of a
  lost species can arrive again. Without arrivals, 4 of 84 worlds had lost one. Squirrels need trees, so none come
  to the empty land by themselves.
- A world has room for 600 animals, and the three largest for 900. Worlds from older versions keep their size and
  their own limits.
- If you delete the data of your browser, your worlds are gone. Some browsers, such as Safari, may also delete
  it when you have not visited a page for some time. Download the worlds that matter to you.
- The tests run in Chrome, Edge, Firefox and WebKit, the engine of Safari. The app has not been tested on real
  phones, in Safari itself or with real screen readers.

## Development

You need Node.js 22.18 or later.

    npm install
    npm run dev

| Command                                | What it does                                                 |
| -------------------------------------- | ------------------------------------------------------------ |
| `npm test`                             | Unit and property tests                                      |
| `npm run test:balance`                 | Do all species live on? `--seeds`, `--minutes`, `--disaster` |
| `npm run test:e2e -- --project=chrome` | Tests the production build in a browser                      |
| `npm run server`                       | The shared world on this computer, with nothing kept         |
| `npm run test:load`                    | A hundred visitors and some attackers on that server         |
| `npm run lint` / `npm run typecheck`   | Static checks; the engine may not use `Math.random`, dates   |

To see the page with that server, start it with `VITE_WORLD_URL=ws://localhost:4175/world`. The owner of the real
one can stop it, set it back to a safe point or delete the notes with `server/scripts/owner.ts`.

`server` has packages of its own, which only its owner needs: `npm ci --ignore-scripts` in that folder, after the
`npm install` above, and then
`npm run check` builds the server without publishing it.

The tests also run in `edge`, `firefox` and `webkit`. The last two have to be downloaded first, with
`npx playwright install firefox webkit`.

| Folder         | Content                                                                     |
| -------------- | --------------------------------------------------------------------------- |
| `src/sim`      | The engine: whole numbers only, no DOM, no chance, no clock                 |
| `src/worlds`   | The maps to start with                                                      |
| `src/live`     | The worker that runs a world, and what it sends to the screen               |
| `src/view`     | Pixel art, ground, camera and motion, painted with WebGL2 or a plain canvas |
| `src/sound`    | All sounds, made by code, and what decides which of them are heard          |
| `src/together` | What the server and the pages of a shared world have in common              |
| `src/online`   | The worker that visits the shared world                                     |
| `server`       | The shared world itself, for a Cloudflare Durable Object                    |
| `src/app`      | The controls around the map, and the worlds in the browser                  |
| `src/share`    | Worlds as links and files, read strictly                                    |
| `src/i18n`     | Turkish and English                                                         |

The same seed and the same map always give the same world, in every browser: the tests compare a fingerprint
of the opening world. What a user does is an action between two ticks, so the same actions after the same
ticks lead to the same world again. A saved world is a snapshot of its state, and goes on exactly as it would
have without being saved. Links and files are checked against a strict schema and by the engine; whatever does
not fit is rejected, and never touches a saved world.

## License

[MIT](LICENSE). The fonts are under the SIL Open Font License, see `public/licenses`.
