# Life Orbit player guide

[简体中文](启动说明.md) · **English**

One player hosts from source or from the Mac app. Friends join in a browser on the same Wi-Fi using a phone, tablet or computer. Start with [installation](README.en.md#get-started) if this is your first game. Captions work without registration or a voice service.

## Set up a room

Use **EN** or **中文** in the game header to change languages. Each browser remembers its own choice. The Mac host window follows the system language.

1. **Launch the game.** From source, run `npm start` and open the host address printed in Terminal. With the Mac app, double-click `Life Orbit.app` to open the browser. Keep the `牌库` folder beside the app.
2. **Choose how to play.** Start a room and enter a nickname. Pick the same Wi-Fi option for friends or a local game for computer opponents. If macOS asks for local network access or incoming connections, grant access only on a trusted network.
3. **Seat your friends.** Copy the lobby invite and send it to your table. Include `#join=` and everything after it. Friends open the link in a browser, enter a nickname and join. The Mac app also displays a QR code in the lobby. Keep the host's own management link private.
4. **Check the roster.** Each player chooses an avatar, a career and a dream on their own device. The host checks who's present, sets 2–6 seats, chooses a duration and difficulty, then starts. Computer opponents fill vacant seats. New players must wait until the next game.
5. **Stay connected.** Leave Terminal or the host window open along with the host's browser page. Keep the Mac awake on the original network. Disbanding the room or quitting the host invalidates the invitation.

Guests use their own screen controls and can talk in person. The invitation page does not support microphones, speech input or cameras. If the host enables Nova's voice, everyone can listen on the host device.

## Optional tutorial

After the host starts, every human player chooses whether to take the tutorial. Four short steps use your opening budget to explain income, the three tracks, movement and energy. Practice costs no cash and uses no turns.

**If you finish early or skip the tutorial, you can see the others' progress on the waiting screen.** The clock starts at age 20 once all human players have finished or skipped. Computer players skip automatically.

## Choose a career and a dream

- Browse 120 careers across 12 industries to compare pay and starting resources. Browse 144 dreams across 11 themes. Browsing a category leaves your selection unchanged until you choose an item. A random draw uses the entire deck.
- For a bigger challenge, filter for dreams costing at least CNY 500,000. There are 33 in the default decks. Traveling around the world costs CNY 800,000. Feeding every child costs CNY 3,000,000. All amounts are game values.
- Five difficulty levels adjust starting cash, living costs, project income and losses from setbacks. Standard uses the original values.

## Read your budget and map

**Monthly cash flow = salary income + side gig income + passive income − total monthly expenses.** Salary income includes your own pay and your spouse's. Your share of side gigs counts as side gig income. Financial investments, property, businesses and stock dividends generate passive income.

Your board rotates only for your own moves. Open the map at the top right to see each player's track, position and space name by seat. A white ring marks you. A gold triangle marks the active player.

| Track | How it works |
| --- | --- |
| Middle · Standard | Start here at 20. Enter Freedom when passive monthly income **exceeds** total monthly expenses. Salary and side gigs help your cash balance but do not count toward this threshold. |
| Outer · Freedom | The top left shows how much more cash you need. Before 60, pay for your original dream in full on any Dream space and stay financially free to win. If passive income falls to or below expenses, return to Standard. |
| Inner · Adversity | Resolve setbacks along a separate route until you reach Restart. Activate matching Protection when you have it. |

## Take a turn

Watch Nova's captions or listen for your name, then roll to move. Confirm any Payday you pass first. When a space calls for a card, tap the deck to turn over the top card. Check costs, income, expenses and changes to your attributes. You can discuss the options with friends. **Tap an option to make your decision.** Review the outcome later in your draw history.

On a Marriage space, flip a card to meet a potential spouse. Only you see the candidate profile. Accept to combine household finances and announce your marriage to the table using your nickname. Pass to decline. A timeout after revealing the card counts as a polite decline. A timeout before revealing it means you missed the encounter. Married players celebrate an anniversary here instead.

## Time, energy and Payday

Games last 16, 24, 40, 60 or 90 minutes. The longest mode can extend to 105 or 115 minutes. In a standard 40-minute game, five real minutes represent five years. Every three bells add five years. Play ends at 60 or earlier if every human player has won or been eliminated.

Careers start with 3–5 energy. The maximum is 10. At −2 you are eliminated. Every Payday you cross counts as one month of cash flow. If a move crosses several, settle them together and apply any one-time adjustment just once.

| When | Choice | Cost and effect |
| --- | --- | --- |
| Before rolling | Sit out this turn | Stay put and recover 2 energy. The first two rests are free. Each later rest costs 10% of total monthly income. |
| Passing Payday | Confirm payment | Settle cash flow only. No energy recovery. |
| Landing on Payday | Settle and roll for energy | Pay 10% of total monthly income and roll one die to recover 1–6 energy without moving again. |

Both recovery fees round up to the nearest whole yuan. Skills and contacts help you qualify for projects. Contacts can also secure help in Adversity. Investing and other actions consume energy. Happiness tracks your life experiences.

## Invest together

- **Draw an investment.** On Opportunity, choose investment and pay the research fee for an equal chance of a stock or another financial project. Only the initiating player pays. A Market card is free and updates prices when revealed.
- **Trade as a table.** A Stock or Market card names one stock. Each person may make one purchase, one sale or pass at the shared price. Each lot contains 100 shares. Choose lots, check your balance and dividends, then confirm. Play resumes after all participating online human players confirm. The screen shows who's pending. Disconnected players have 30 seconds to return. The game ends at age 60.
- **Track holdings.** The right panel lists your stocks and side gigs. Your financial statement shows holdings, cost and gains or losses. Dividends count as passive income. Sell shares to convert their value into cash. Only the player who drew a Market card applies its effects to non-stock projects.
- **Check the adjustment.** A project income increase of 5% takes a CNY 1,000 monthly return to CNY 1,050. Your other projects, wages and stock dividends stay unchanged.
- **Partner up or take over.** Run a side gig or business yourself or invite partners. Split cash costs and monthly income equally. Each participant pays the full energy cost. If the original player passes, online human players with enough cash, energy, skill and contacts have 15 seconds to take over. The first to confirm takes the whole project and pays its full cost without a second research fee.

## Use protection

Each Opportunity space has a 20% chance of offering Protection by default. The draw is free. Buy that one item or pass. You pay only on confirmation and cannot buy it later without drawing it again. You will not draw protection you already hold. Open the protection panel at the bottom right to check purchases and remaining uses.

Of the 24 default items, 19 expire after one use and five last throughout the game. Medical insurance costs CNY 1,200 and covers one illness. A CNY 1,600 home ramp can cover repeated accessibility events involving ramps and handrails. Other draws include transfer training, trip interruption insurance and home mobility equipment.

After revealing an Adversity card, open your protection list and activate the matching item. Once you pick another option or time runs out, it's too late. Protection at the entrance keeps you on the original track. Once inside Adversity, it prevents only the current loss. Your history records purchases and uses.

## Talk to Nova

Voice is optional. You can finish a game with captions and manual controls alone. The host can [configure a voice service](docs/Multiplayer-and-voice.md#voice-host). Spoken guidance follows the host's game language. English voice features require a provider that supports English.

- With `realtime`, the host connects automatically. Once Nova is online, use the conversation control and grant microphone access to talk.
- With `websocket`, the host enables and confirms conversation in the room, then grants access as prompted.

Confirm each microphone purpose separately on first use. Moving the page to the background, disconnecting or leaving turns the microphone off. When automatic narration is available, Nova calls human players by name and asks about their options. Age announcements at 25, 30, 35, 40, 45, 50, 55 and 60 take priority over player speech. Keep the host page in front and allow audio playback.

## Troubleshooting

- **An invite won't open.** Check that both devices share the same Wi-Fi and subnet and can reach each other. Guest networks, hotels and public hotspots may isolate devices. Paste the complete invitation into a regular browser and check local network and firewall permissions. Leave the firewall on. No router port forwarding is needed.
- **The network changed.** Rejoin the original Wi-Fi. If no guest has joined yet, the host can change room type, reopen the room and send a fresh invitation.
- **You lost your seat.** Refresh the original tab to try to reconnect. If the nickname screen appears, use the rejoin option.
- **Nova won't connect.** Open the status panel for details. Check service settings, connectivity and remaining credits, then reconnect. Resume playback if you hear nothing. Caption-only guidance means automatic narration is unavailable on this connection. You may still be able to start a conversation.

## Network and privacy

Local HTTP and WebSocket connections carry nicknames, invite credentials and game state in plain text. Play on trusted networks and share invites only with your table.

When a voice service is enabled, the host sends it game information. The `realtime` adapter also shares the title image, nicknames for announcements and the board. Use game nicknames. The host microphone and camera start off. Voice commands, conversation and occasional camera frames are sent only after the host actively enables and approves the relevant input. A connection may incur ongoing charges. The host can turn conversation off in the room.

The game saves no audio or camera footage. Only `realtime` with `logSessions` explicitly set to `true` records connection start and end times, platform and model session IDs and error codes on the host Mac. Logs exclude conversations, transcripts, nicknames and credentials.

## Host requirements and custom decks

The Mac app requires Apple silicon and macOS 13.5 or later. It is signed locally and has not been notarized by Apple. Quit the app before editing cards. See [Editing the decks](work/v7/cards/Editing.en.md) or the guide in the `牌库` folder. Change protection odds in `机会.json` and costs or covered events in `逆流.json`.
