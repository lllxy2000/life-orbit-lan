# Life Orbit

[简体中文](README.md) · **English**

**Play through forty years of life with friends, one turn at a time.** From age 20 to 60, choose a career, make investments, start a family and find a way back from setbacks. Can you cover your expenses with passive income and save enough for a trip around the world before the final bell?

**2–6 players** · **Solo play with computer opponents** · **40 minutes by default** · **Join in a browser on the same Wi-Fi**

[Get started](#get-started) · [Invite friends](#invite-friends) · [How to play](#how-to-play) · [Build the Mac app](#build-the-mac-app) · [FAQ](#faq) · [Contribute](#contribute)

<p align="center">
  <img src="docs/board-en.png" width="76%" alt="Desktop board with a 20-year-old product manager at the harbor, a map and a personal financial summary">
  <img src="docs/mobile-en.png" width="21.2%" alt="The same turn on a phone, with controls to roll or rest">
</p>

[Home screen](docs/home-en.png) · [Desktop](docs/board-en.png) · [Mobile](docs/mobile-en.png) · Screenshots show a simulated local game in English.

## Get started

One player hosts on a Mac. Friends join on a phone, tablet or computer connected to the same Wi-Fi. Guests need only a browser. **Solo and multiplayer games work with captions out of the box, without an account or a service key.**

Choose **EN** in the game header for English or **中文** for Simplified Chinese. Each browser remembers its own choice. Players can use different languages at the same table. Nova's voice follows the host's game language and requires a compatible service for English speech.

### If you already have the Mac app

Keep `Life Orbit.app` beside the `牌库` folder. Double-click the app to open the [room setup page](#invite-friends) in your browser. Leave the host window open while playing.

### Run from source

Use **Node.js 24** and **npm**. The repository contains the source. You can also [build the Mac app](#build-the-mac-app) yourself. Wi-Fi hosting and app packaging target macOS.

Clone the repository in Terminal. If you downloaded the ZIP from **Code**, extract it and open Terminal in the folder containing `package.json`. Skip directly to installing dependencies.

```bash
git clone https://github.com/lllxy2000/life-orbit-lan.git
cd life-orbit-lan
```

Install dependencies once. On later launches, run only the second command.

```bash
npm install
npm start
```

Open the full address printed in Terminal in a browser on the same Mac. When the Life Orbit home screen appears, you can host a game. Press `Ctrl+C` in Terminal to stop the host after playing.

> **Keep the host address private.** It contains the credential that controls the room. Share only the invite link from the lobby.

## Invite friends

Start a room from the home screen, enter a nickname and choose a room type.

| Game | Host setup | Joining |
| --- | --- | --- |
| Solo | Choose local play with computer opponents | Set the seat count. Computer players fill empty seats. |
| With friends | Choose the same Wi-Fi option | Copy the lobby invite. Friends open it on the same network, enter a nickname and join. The Mac app also offers a QR code. |

Use a trusted Wi-Fi network that allows devices to reach each other. Nicknames, invitation credentials and game data travel unencrypted over the local network. Send invitations only to the players at your table. Guests play using the controls on their own devices and can talk in person.

Everyone picks an avatar, career and dream. The host sets the number of seats, duration and difficulty, then starts the game. Players who skip the optional tutorial wait for others to finish.

## How to play

1. **Balance your budget.** Each Payday pays total monthly income minus expenses. Salaries and side gigs bring in cash. To move from Standard to Freedom, your passive income alone must exceed monthly expenses.
2. **Invest together.** When a stock appears, everyone can trade or pass. Split the cost and returns of a side gig or business with partners. Each player pays their own energy cost.
3. **Prepare for setbacks.** An Opportunity may reveal Protection. Activate it when the matching Adversity card appears. Marriage, children and job loss can also change the household budget.
4. **Reach your dream.** Before age 60, land on a Dream space in Freedom, pay the full price of your original dream in cash and stay financially free to win.

[Player guide](Player-guide.md) · [Cards and protection](Card-guide.md) · [Edit the decks](work/v7/cards/Editing.en.md)

## Build the Mac app

Use an Apple silicon Mac with macOS 13.5 or later, Xcode Command Line Tools and the arm64 build of Node.js. After running `npm install` in the project root, run the following command.

```bash
npm run build:mac
```

The first build creates `outputs/Life Orbit/` with `Life Orbit.app` and the `牌库` folder. Later builds use new directories. Check Terminal for the exact path. The app is signed locally and has not been notarized by Apple.

## FAQ

**Why can't a friend open the link?** Keep the host running. Both devices must be on the same subnet and able to communicate. Send a new invitation after changing room types.

**Why do I only see captions?** Captions are the default. The host can [configure a voice service](docs/Multiplayer-and-voice.md#voice-host) for narration or speech input. Only the host device can talk to Nova. Local guest pages do not support microphones, voice input or cameras.

**Can I close the host after starting?** Keep the Mac awake on its original network. Leave the game page and Terminal or app window open. Stopping the host ends the room.

## Contribute

| Location | Purpose |
| --- | --- |
| [Game server](work/v7/server.mjs) · [Rules](work/v7/game.mjs) | Room synchronization, turns, paydays and events |
| [Browser app](work/v7/app.js) · [Board](work/v7/board.js) | Character selection, controls and the game board |
| [Decks](work/v7/cards) | JSON data for careers, dreams and events |
| [Voice adapter](work/v7/voice-provider.mjs) | Narration, conversation and speech input |
| [Mac host](work/native7) · [Tests](work/v7/tests) | App packaging and automated checks |

Open an issue with the problem, reproduction steps and expected behavior before making changes. Include test results in your pull request. For visual changes, use screenshots from a simulated game. Keep real credentials, room links and personal logs out of the repository.

Run `npm test` from the project root to check game rules, rooms and simulated speech. Tests require no live voice service.

<details>
<summary>Run browser integration tests</summary>

Build the Mac app first. Set `ORBIT_BROWSER` to the full path of the Chrome or Chromium executable. Tests use separate browser profiles and simulated data. Run on trusted Wi-Fi because `verify-link.mjs` briefly listens on a local network address to test joining.

```bash
node work/verify-host.mjs --bundle --mock-api
node work/verify-link.mjs
node work/verify7.mjs --bundle
```

</details>

## License and acknowledgments

Life Orbit has no designated open-source license. Thanks to Node.js and ws for the runtime and networking tools. See the [included notices](work/licenses) and the license files in each package for third-party terms.
