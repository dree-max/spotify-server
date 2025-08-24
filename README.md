# Unc's Spotify Agent MCP Server

My Personal Spotify music agent playing whatever I want.

This is a TypeScript-based MCP server focused on Spotify. It exposes:

- Resources for your Spotify playlists (as `spotify://playlist/{id}` URIs)
- Tools for Spotify search and playback control

## Features

### Resources
- List your playlists (as resources)
- Read a playlist resource to list its tracks

### Tools
- `search_tracks` — Search Spotify for tracks by query
  - Args: `query` (string), `limit` (number, default 5)
- `play_track` — Start playback of a track URI
  - Args: `uri` (string), `deviceId` (string, optional)
- `pause_playback` — Pause current playback
- `next_track` — Skip to next track
- `add_to_playlist` — Add URIs to a playlist
  - Args: `playlistId` (string), `uris` (string[])
- `list_devices` — List available devices
- `list_playlists` — List your playlists
- `list_playlist_tracks` — List tracks in a playlist
- `current_playback` — Show current playback state

## Environment setup
Create a `.env` file in this directory with:

```
SPOTIFY_CLIENT_ID=your_spotify_app_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_app_client_secret
SPOTIFY_REDIRECT_URI=http://localhost
# After you obtain it
SPOTIFY_REFRESH_TOKEN=your_refresh_token
```

## Obtain a refresh token
Use the helper script in the `spotify` folder:

1. In `spotify/.env` set `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `SPOTIFY_REDIRECT_URI`.
2. Run:
```
cd ../spotify
npm install dotenv
node get-refresh-token.js
```
3. Approve in browser, paste the redirected URL back to the prompt.
4. Copy the printed refresh token and set `SPOTIFY_REFRESH_TOKEN` in this server's `.env`.

## Development

Install dependencies:
```bash
npm install
```

Build the server:
```bash
npm run build
```

For development with auto-rebuild:
```bash
npm run watch
```

## Installation

To use with Claude Desktop, add the server config:

On MacOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
On Windows: `%APPDATA%/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "Unc Spotify Agent": {
      "command": "/path/to/Unc Spotify Agent/build/index.js"
    }
  }
}
```

### Debugging

Since MCP servers communicate over stdio, debugging can be challenging. We recommend using the [MCP Inspector](https://github.com/modelcontextprotocol/inspector), which is available as a package script:

```bash
npm run inspector
```

The Inspector will provide a URL to access debugging tools in your browser.
## NOTE
One thing to note is that the Spotify API has a rate limit of 50 requests per hour per user. If you exceed this limit, you will receive a 429 error.To avoid this, you can use the `setTimeout` function to wait for a certain amount of time before making another request. plus you can use the `setInterval` function to make requests at a regular interval.

Finally, Spotify MCP server needs you have a premium account to use the API.