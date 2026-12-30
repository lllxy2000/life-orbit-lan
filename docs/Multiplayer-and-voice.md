# Multiplayer and voice

[简体中文](联机与语音.md) · **English**

[Home](../README.en.md) · [Player guide](../Player-guide.md)

Captions are the default. Local and same-Wi-Fi games work without an external service. The host can optionally [give Nova a voice](#voice-host).

## Solo and same-Wi-Fi play

[Launch Life Orbit](../README.en.md#get-started) on the host Mac. Start a room, enter a nickname and choose a room type.

- **Solo.** Select local play with computer opponents. Set the number of seats. Computer players fill the remaining seats at the start.
- **With friends.** Select the same Wi-Fi option and copy the invite link. Friends connect to the same Wi-Fi, open the invitation in a browser, enter a nickname and join. The Mac app also provides a QR code.

Keep the host awake on its original network. If guests cannot connect, check that both devices are on the same subnet and allowed to communicate. Stopping the host or switching room types invalidates the old invitation.

Local HTTP and WebSocket connections carry nicknames, invite credentials and game state in plain text. Use trusted networks. Keep the host address private and send the lobby invitation only to your table. Guests use manual controls. Their pages do not support microphones, speech input or cameras. Players can talk in person and listen to Nova through the host device.

## Voice host

Each browser can display a different language. Nova's voice follows the host's game language. English speech output and recognition require a compatible provider.

Keep `voice.json` outside the repository and restart the host after editing. The default location is `~/Library/Application Support/LifeOrbit/voice.json`. Set `ORBIT_VOICE_CONFIG` at launch to use another file. Use a regular file owned by the current user with permissions set to `600`. Without valid settings, you can still play using manual controls.

| Adapter | Connection | Features |
| --- | --- | --- |
| `websocket` | The seated host enables conversation and confirms | Game events, two-way audio, captions and presenter video |
| `realtime` | Connects on startup and begins guiding once the host takes a seat | Live speech, single-utterance recognition, board and camera frames, turn guidance |

### WebSocket service

Set `adapter` to `websocket` and `url` to the service endpoint. Use WSS for remote connections. Local testing may use WS on the IPv4 loopback address. The URL must contain no credentials, query or fragment. An optional `token` is sent only as a Bearer credential in the handshake header.

The [adapter](../work/v7/presenter.mjs) exchanges JSON text messages.

| Direction | Message type | Fields |
| --- | --- | --- |
| Game to service | `game` | `data.language` gives the host’s language (`zh` or `en`). `data` also includes turn, age, seat, card and simulated asset information |
| Game to service | `audio` | `seat` identifies the speaker's seat and `pcm` carries authorized audio frames |
| Service to game | `audio`, `subtitle`, `video` | `pcm`, `text` or `jpeg` respectively |

Audio is 16 kHz mono signed 16-bit little-endian PCM, in 40 ms frames of 1,280 bytes each. Encode audio and JPEG data in Base64. This adapter does not provide single-utterance recognition or automatic turn guidance.

### Real-time service

| Setting | Purpose |
| --- | --- |
| `adapter` | Set to `realtime` |
| `authUrl` | HTTPS endpoint that issues temporary connection credentials |
| `url` | WSS endpoint that receives a temporary connection credential |
| `token` | Server token kept on the host only |
| `serviceCode`, `voice` | Optional service identifier and voice |
| `logSessions` | Optional. Only the boolean `true` enables session logs. |

The host makes a POST request to `authUrl` with a Bearer authorization header. If configured, the request body includes `service_code`. The host reads `client_secret.value` from the response and supplies it as the `token` query parameter when opening the WSS connection. Keep request URLs and authorization headers out of proxy logs.

The service can receive game information, nicknames used for announcements, the title image and the shared board. Charges may accrue while connected. The host's microphone and camera are off by default. Voice or occasional camera frames are sent only after the host enables and approves that input. The game stores no conversations, recordings or camera footage. When enabled, logs contain only start and end times, session IDs and error codes in `~/Library/Logs/LifeOrbit/` on the host Mac.

## Other protocols

For a compatible service, change the local settings. To add another message format, start at the [voice adapter](../work/v7/voice-provider.mjs). See [live narration](../work/v7/realtime.mjs), [turn guidance](../work/v7/narration.mjs) and [speech input](../work/v7/asr.mjs) for the relevant capabilities. Use the [local mock tests](../work/v7/tests/voice-provider.test.mjs) before connecting a live service.
