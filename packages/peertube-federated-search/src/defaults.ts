/**
 * Curated default public PeerTube instances verified for CORS (`Access-Control-Allow-Origin: *`),
 * healthy `/api/v1/videos` responses, and broad SFW content diversity.
 *
 * Applications and users should always be allowed to override this list.
 */
export const DEFAULT_SEPIA_SEARCH_URL = 'https://sepiasearch.org';

export const DEFAULT_FEDERATION_INSTANCES: readonly string[] = [
  'tilvids.com',
  'framatube.org',
  'video.blender.org',
  'makertube.net',
  'peertube.tv',
  'dalek.zone',
] as const;

export function normalizeInstanceHost(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const withoutProtocol = trimmed.replace(/^https?:\/\//i, '');
  return withoutProtocol.split('/')[0].toLowerCase();
}
