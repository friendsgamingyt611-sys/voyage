# Voyage

An open-source, customizable web frontend for **PeerTube**, licensed under **AGPL-3.0-or-later**.

## Backends & Open-Source Architecture

Voyage defaults to **zero proprietary backend dependencies**:

- **Search and browsing** default to Framasoft's open-source **Sepia Search** (`https://sepiasearch.org`, AGPLv3) across 1,600+ public PeerTube instances.
- **Direct Federation for browsing** (optional toggle in **Backend** settings) merges `/api/v1/videos` directly from a curated, user-editable list of public PeerTube instances with no indexer involved.
- **Channel avatars, comments, and watch-page metadata enrichment** talk directly to each video's origin PeerTube instance.
- All backend logic lives in the standalone, zero-dependency, reusable package [`packages/peertube-federated-search/`](./packages/peertube-federated-search/).

Click **Backend** in the header to toggle between the **Open-Source Adapter** (default) and opt-in **PeerSeek (Legacy)**, toggle **Direct Federation for browsing**, point search at a **Custom PeerTube / Sepia Search URL**, or edit your browsing instance list.

## Development

```bash
npm install
npm run dev
npm run build
```

## License

Licensed under the **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)**.
See [`LICENSE`](./LICENSE).
