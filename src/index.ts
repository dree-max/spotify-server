#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import SpotifyWebApi from 'spotify-web-api-node';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const spotifyApi = new SpotifyWebApi({
  clientId: process.env.SPOTIFY_CLIENT_ID,
  clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
  redirectUri: process.env.SPOTIFY_REDIRECT_URI
});

if (process.env.SPOTIFY_REFRESH_TOKEN) {
  spotifyApi.setRefreshToken(process.env.SPOTIFY_REFRESH_TOKEN);
}

async function ensureAccessToken(): Promise<void> {
  try {
    if (process.env.SPOTIFY_REFRESH_TOKEN) {
      const data = await spotifyApi.refreshAccessToken();
      const accessToken = data.body.access_token;
      spotifyApi.setAccessToken(accessToken);
    }
  } catch (error) {
    throw new Error(`Failed to refresh Spotify access token: ${String((error as any)?.message || error)}`);
  }
}

const server = new Server(
  { name: "Unc Spotify Agent", version: "0.2.0" },
  { capabilities: { resources: {}, tools: {}, prompts: {} } }
);

// Resources: expose user playlists as resources with spotify://playlist/{id}
server.setRequestHandler(ListResourcesRequestSchema, async () => {
  await ensureAccessToken();
  const playlists = await spotifyApi.getUserPlaylists();
  const items = playlists.body.items || [];
  return {
    resources: items.map((p: any) => ({
      uri: `spotify://playlist/${p.id}`,
      mimeType: "text/plain",
      name: p.name,
      description: `Playlist by ${p.owner?.display_name || 'unknown'} (${p.tracks?.total || 0} tracks)`
    }))
  };
});

// Read resource: if playlist URI, list its tracks
server.setRequestHandler(ReadResourceRequestSchema, async (request: any) => {
  await ensureAccessToken();
  const url = new URL(request.params.uri.replace('spotify://', 'https://spotify.local/'));
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'playlist' && parts[1]) {
    const playlistId = parts[1];
    const tracks = await spotifyApi.getPlaylistTracks(playlistId, { limit: 100 });
    const items = tracks.body.items || [];
    const text = items
      .map((it: any, idx: number) => {
        const t: any = it.track;
        if (!t) return '';
        const artists = (t.artists || []).map((a: any) => a.name).join(', ');
        return `${idx + 1}. ${t.name} — ${artists} | uri=${t.uri}`;
      })
      .filter((line: string) => Boolean(line))
      .join('\n');
    return { contents: [{ uri: request.params.uri, mimeType: 'text/plain', text }] };
  }
  throw new Error('Unsupported resource URI');
});

// Tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "search_tracks",
        description: "Search Spotify tracks by query text",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query, e.g. artist and song" },
            limit: { type: "number", description: "Max results to return", default: 5 }
          },
          required: ["query"]
        }
      },
      {
        name: "play_track",
        description: "Start playback of a specific track URI on the active device",
        inputSchema: {
          type: "object",
          properties: {
            uri: { type: "string", description: "Spotify track URI (e.g., spotify:track:...)" },
            deviceId: { type: "string", description: "Optional device ID to target" }
          },
          required: ["uri"]
        }
      },
      { name: "pause_playback", description: "Pause current Spotify playback", inputSchema: { type: "object", properties: {} } },
      { name: "next_track", description: "Skip to next track", inputSchema: { type: "object", properties: {} } },
      {
        name: "add_to_playlist",
        description: "Add one or more track URIs to a playlist",
        inputSchema: {
          type: "object",
          properties: {
            playlistId: { type: "string", description: "Spotify playlist ID" },
            uris: { type: "array", items: { type: "string" }, description: "Array of track URIs" }
          },
          required: ["playlistId", "uris"]
        }
      },
      { name: "list_devices", description: "List available Spotify devices", inputSchema: { type: "object", properties: {} } },
      { name: "list_playlists", description: "List current user's playlists", inputSchema: { type: "object", properties: {} } },
      {
        name: "list_playlist_tracks",
        description: "List tracks in a playlist",
        inputSchema: { type: "object", properties: { playlistId: { type: "string" } }, required: ["playlistId"] }
      },
      { name: "current_playback", description: "Show current playback state", inputSchema: { type: "object", properties: {} } }
    ]
  };
});

type CallToolRequest = z.infer<typeof CallToolRequestSchema>;
server.setRequestHandler(CallToolRequestSchema, async (request: CallToolRequest) => {
  const parsedRequest = CallToolRequestSchema.parse(request);
  switch (parsedRequest.params.name) {
    case "search_tracks": {
      const query = String(parsedRequest.params.arguments?.query || "");
      const limitVal = parsedRequest.params.arguments?.limit;
      const limit = typeof limitVal === 'number' ? limitVal : 5;
      if (!query) throw new Error("query is required");
      await ensureAccessToken();
      const result = await spotifyApi.searchTracks(query, { limit });
      const items: any[] = result.body.tracks?.items || [];
      const lines = items.map((t: any, idx: number) => `${idx + 1}. ${t.name} — ${(t.artists || []).map((a: any) => a.name).join(', ')} | uri=${t.uri}`);
      return { content: [{ type: "text", text: lines.join('\n') || "No results" }] };
    }
    case "play_track": {
      const uri = String(parsedRequest.params.arguments?.uri || "");
      const deviceId = parsedRequest.params.arguments?.deviceId ? String(parsedRequest.params.arguments?.deviceId) : undefined;
      if (!uri) throw new Error("uri is required");
      await ensureAccessToken();
      await spotifyApi.play({ device_id: deviceId, uris: [uri] });
      return { content: [{ type: "text", text: `Playing ${uri}` }] };
    }
    case "pause_playback": {
      await ensureAccessToken();
      await spotifyApi.pause();
      return { content: [{ type: "text", text: "Playback paused" }] };
    }
    case "next_track": {
      await ensureAccessToken();
      await spotifyApi.skipToNext();
      return { content: [{ type: "text", text: "Skipped to next track" }] };
    }
    case "add_to_playlist": {
      const playlistId = String(parsedRequest.params.arguments?.playlistId || "");
      const urisArg = parsedRequest.params.arguments?.uris as unknown;
      const uris = Array.isArray(urisArg) ? urisArg.map(String) : [];
      if (!playlistId || uris.length === 0) throw new Error("playlistId and uris[] are required");
      await ensureAccessToken();
      await spotifyApi.addTracksToPlaylist(playlistId, uris);
      return { content: [{ type: "text", text: `Added ${uris.length} tracks to playlist ${playlistId}` }] };
    }
    case "list_devices": {
      await ensureAccessToken();
      const res = await spotifyApi.getMyDevices();
      const devices: any[] = res.body.devices || [];
      const lines = devices.map((d: any) => `${d.name} (id=${d.id}) — type=${d.type} — active=${d.is_active}`);
      return { content: [{ type: "text", text: lines.join('\n') || "No devices" }] };
    }
    case "list_playlists": {
      await ensureAccessToken();
      const res = await spotifyApi.getUserPlaylists();
      const items: any[] = res.body.items || [];
      const lines = items.map((p: any) => `${p.name} (id=${p.id}) — ${p.tracks?.total || 0} tracks`);
      return { content: [{ type: "text", text: lines.join('\n') || "No playlists" }] };
    }
    case "list_playlist_tracks": {
      const playlistId = String(parsedRequest.params.arguments?.playlistId || "");
      if (!playlistId) throw new Error("playlistId is required");
      await ensureAccessToken();
      const tracks = await spotifyApi.getPlaylistTracks(playlistId, { limit: 100 });
      const items: any[] = tracks.body.items || [];
      const lines = items.map((it: any, idx: number) => {
        const t: any = it.track;
        if (!t) return '';
        const artists = (t.artists || []).map((a: any) => a.name).join(', ');
        return `${idx + 1}. ${t.name} — ${artists} | uri=${t.uri}`;
      }).filter((line: string) => Boolean(line));
      return { content: [{ type: "text", text: lines.join('\n') || "No tracks" }] };
    }
    case "current_playback": {
      await ensureAccessToken();
      const res = await spotifyApi.getMyCurrentPlaybackState();
      const item: any = res.body.item as any;
      if (!item) return { content: [{ type: "text", text: "Nothing is playing" }] };
      const artists = (item.artists || []).map((a: any) => a.name).join(', ');
      const text = `Now playing: ${item.name} — ${artists} | uri=${item.uri}`;
      return { content: [{ type: "text", text }] };
    }
    default:
      throw new Error("Unknown tool");
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
