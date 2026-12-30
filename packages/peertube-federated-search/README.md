# peertube-federated-search

Zero-dependency, framework-agnostic federated search and origin-metadata enrichment adapter for **PeerTube**, **Sepia Search**, and direct instance feeds.

Licensed under **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)** — matching PeerTube and Sepia Search.

## Features

- **Framework & runtime agnostic**: pure TypeScript + standard `fetch` + `AbortSignal` (works in browsers, Node 18+, Deno, Bun, and workers).
- **Sepia Search provider** (`peertube-federated-search/sepia`): full query, sort, category, language, host, duration, date, live, and NSFW filter mapping against `/api/v1/search/videos`.
- **Direct Federation provider** (`peertube-federated-search/federation`): merges `/api/v1/videos` across multiple PeerTube instances client-side with `isLocal=true`, UUID deduplication, round-robin trending interleaving, and partial-failure resilience.
- **Single-instance provider** (`peertube-federated-search/instance`): target any PeerTube instance or self-hosted `search-index`.
- **Lazy origin enrichment** (`peertube-federated-search/enrich`): fills truncated descriptions, tags, likes, comment counts, and optional captions from `https://{instance}/api/v1/videos/{uuid}` with rate limiting, in-flight deduplication, negative caching, and pluggable cache adapters.
- **Isolated legacy adapter** (`peertube-federated-search/peerseek`): optional opt-in subpath export so FOSS-only builds never bundle proprietary endpoints.

## Quick Start

```ts
import {
  createDirectFederationProvider,
  createSearchClient,
  createSepiaSearchProvider,
} from 'peertube-federated-search';

const client = createSearchClient({
  // Query 1,600+ PeerTube instances via open-source Sepia Search
  searchProvider: createSepiaSearchProvider(),
  // Browse Home / Latest / Categories directly from PeerTube instances
  browseProvider: createDirectFederationProvider(),
});

// Keyword search -> Sepia Search
const results = await client.search({ q: 'linux', sort: 'relevance', size: 24 });

// Empty query -> Direct Federation
const home = await client.search({ sort: 'trending', size: 24 });

// Hydrate full description, tags, likes, and optional captions from origin instance
const fullVideo = await client.enrichVideo(home.videos[0]);
```

## Subpath Exports

- `peertube-federated-search` — core client, types, categories, normalizer, enricher, and FOSS providers
- `peertube-federated-search/sepia` — Sepia Search provider only
- `peertube-federated-search/federation` — Direct Federation provider only
- `peertube-federated-search/instance` — single PeerTube instance provider only
- `peertube-federated-search/enrich` — standalone origin video enricher
- `peertube-federated-search/peerseek` — opt-in legacy PeerSeek adapter
