import { useEffect, useState } from 'react';
import { getVoyageClient, type VideoItem } from '../api/voyageClient';
import type { VoyageSettings } from '../settings';

/**
 * Lazily hydrates a video from its origin PeerTube instance when list payloads
 * omit or truncate fields (e.g. Direct Federation `/api/v1/videos` truncates
 * descriptions to 250 chars and omits `tags`).
 *
 * When a search payload already includes full details (e.g. Sepia Search),
 * no redundant request is made.
 */
export function useVideoDetails(
  video: VideoItem,
  settings: VoyageSettings,
): VideoItem {
  const [enriched, setEnriched] = useState<VideoItem>(video);

  useEffect(() => {
    setEnriched(video);

    const needsHydration =
      video.source !== 'peerseek' &&
      (video.descriptionTruncated ||
        !video.enriched ||
        video.likes === null ||
        video.comments === null);

    if (!needsHydration) return;

    const controller = new AbortController();
    const client = getVoyageClient(settings);

    client
      .enrichVideo(video, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setEnriched(next);
        }
      })
      .catch(() => {
        // Keep un-enriched video payload silently on error
      });

    return () => controller.abort();
  }, [video, settings]);

  return enriched;
}
