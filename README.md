# Minik Dünya

A little piece of nature that lives in your browser. **[Open the world](https://gorkemedizozpekmezci-del.github.io/minik-dunya/)** · English | [Türkçe](README.tr.md)

Rabbits and deer look for grass, foxes and wolves hunt, families grow and herds stay together. You watch,
follow a single animal through its life, or shape the land and see what happens.

_Minik Dünya_ is Turkish for "tiny world".

![A meadow by a lake with rabbits and deer, and a card about the rabbit that is followed](docs/world-en.png)

- **Animals that decide for themselves.** They eat, drink, sleep, hunt, flee, find mates and raise young.
- **Four worlds to start with:** a lakeside, a forest, islands, and an empty land where animals arrive over
  time.
- **Brushes** for lakes, woods, bushes, beaches and rocks, and for adding animals or taking them away, with an
  undo.
- **Rain, drought and fire.** Fire stops at water, sand and rocks, animals run from it, and rain puts it out.
- **A world log** of births, losses, fires and arrivals. Click an entry, and the map goes there.
- **A population chart** from the first day until now, and six settings of nature.
- **Your worlds are saved** while you play, and can be downloaded as files or shared as links.
- **Turkish and English,** on computers and phones, with the mouse, by touch or with the keyboard.

![A forest fire in a drought, stopped by a lake that was drawn, with the world log](docs/fire-en.png)

| How the species have changed, and the settings                                           | On a phone                                                                                         |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ![The population chart next to the settings of nature on the islands](docs/chart-en.png) | <img src="docs/phone-en.png" width="220" alt="A narrow screen with a rabbit and what it is doing"> |

## Controls

| What you want to do               | Mouse                                | Touch                  | Keyboard, with the map focused          |
| --------------------------------- | ------------------------------------ | ---------------------- | --------------------------------------- |
| Move the map                      | Drag                                 | Drag                   | Arrow keys                              |
| Zoom                              | Wheel                                | Two fingers            | `+` and `-`                             |
| Follow an animal                  | Click it                             | Tap it                 | `N`, and `Shift+N` for the previous one |
| Pause                             | The button                           | The button             | Space                                   |
| Paint with a brush                | Drag; the right button moves the map | Drag; two fingers zoom | Arrow keys, `Enter`, `Shift`+arrow      |
| Undo a stroke                     | The button                           | The button             | `Ctrl+Z`                                |
| Put the brush away, close a panel | The button                           | The button             | `Escape`                                |

## Saving and sharing

- **In the browser:** the open world is saved every ten seconds, and when you leave the page. There is room for
  40 worlds. A world that you leave within twenty seconds without having changed it is not kept.
- **As a file:** the complete world as it is now, with the names that you gave to animals. This is your backup.
- **As a link:** only how the world began: its map, its seed and its settings. The same link starts the same
  world for everyone. If you have painted on the map, you can share it as it is now instead.

Undo ends when a world is closed: strokes from before cannot be taken back after it was opened again.

## Privacy

There is no account, no server and no tracking, and the app loads nothing from anywhere else. Worlds stay in
your browser. A link holds its world in the part after `#`, which browsers do not send to the server.

## Limits

- This is a simplified model. It does not predict real nature. A year in the game takes a minute.
- A species can die out. In an automated check of 80 worlds over an hour each, all species lived on in 77.
- A world has room for 600 animals.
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
| `npm run lint` / `npm run typecheck`   | Static checks; the engine may not use `Math.random`, dates   |

The tests also run in `edge`, `firefox` and `webkit`. The last two have to be downloaded first, with
`npx playwright install firefox webkit`.

| Folder       | Content                                                                 |
| ------------ | ----------------------------------------------------------------------- |
| `src/sim`    | The engine: whole numbers only, no DOM, no chance, no clock             |
| `src/worlds` | The maps to start with                                                  |
| `src/live`   | The worker that runs a world, and what it sends to the screen           |
| `src/view`   | Pixel art, ground, camera and motion on a canvas. All drawings are code |
| `src/app`    | The controls around the map, and the worlds in the browser              |
| `src/share`  | Worlds as links and files, read strictly                                |
| `src/i18n`   | Turkish and English                                                     |

The same seed and the same map always give the same world, in every browser: the tests compare a fingerprint
of the opening world. What a user does is an action between two ticks, so the same actions after the same
ticks lead to the same world again. A saved world is a snapshot of its state, and goes on exactly as it would
have without being saved. Links and files are checked against a strict schema and by the engine; whatever does
not fit is rejected, and never touches a saved world.

## License

[MIT](LICENSE). The fonts are under the SIL Open Font License, see `public/licenses`.
