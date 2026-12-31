# Voyage

A web client for PeerTube, licensed under AGPL-3.0-or-later.

## Architecture

- **Search & browse:** Uses Framasoft's open-source [Sepia Search](https://sepiasearch.org) by default via [`packages/peertube-federated-search/`](./packages/peertube-federated-search/).
- **Direct Federation:** Optional toggles in **Settings → Search backend** query a configurable list of PeerTube instances directly for browsing, search, or both, with client-side merging and relevance ranking.
- **Custom endpoint:** Search can also target any self-hosted PeerTube instance or Sepia Search index.
- **Playback & metadata:** Streams, chapters, storyboards, channel details, and comments are fetched directly from each video's origin instance.

## Development

```bash
npm install
npm run dev
npm run build
```

## Documentation

- [Brand & Logo Catalog](./docs/branding.md)

## Attribution

- **Sidebar icons:** [Google Material Symbols](https://fonts.google.com/icons), licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

## License

GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`). See [`LICENSE`](./LICENSE).
