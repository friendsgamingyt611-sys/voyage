const captionsCache = new Map<string, Promise<boolean>>();

/**
 * Checks whether a PeerTube video has captions on its host instance.
 * Results are cached per `${host}/${uuid}` for the session; failures are
 * evicted so transient network errors do not permanently hide the badge.
 */
export function hasCaptions(host: string, uuid: string): Promise<boolean> {
  const key = `${host}/${uuid}`;
  if (!captionsCache.has(key)) {
    const req = fetch(
      `https://${encodeURIComponent(host)}/api/v1/videos/${encodeURIComponent(uuid)}/captions`,
    )
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: { total?: number }) => (data?.total ?? 0) > 0)
      .catch(() => {
        captionsCache.delete(key);
        return false;
      });
    captionsCache.set(key, req);
  }
  return captionsCache.get(key)!;
}
