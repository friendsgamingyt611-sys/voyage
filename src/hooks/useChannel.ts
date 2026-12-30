import { useEffect, useState } from 'react';
import { getChannelInfo } from '../cache/channelCache';

export type ChannelStatus = 'loading' | 'ready' | 'failed';

export interface UseChannelResult {
  avatarUrl: string | null;
  followersCount: number | null;
  status: ChannelStatus;
}

export function useChannel(instance: string, handle: string): UseChannelResult {
  const [state, setState] = useState<UseChannelResult>({
    avatarUrl: null,
    followersCount: null,
    status: 'loading',
  });

  useEffect(() => {
    let active = true;
    setState({ avatarUrl: null, followersCount: null, status: 'loading' });

    getChannelInfo(instance, handle).then((info) => {
      if (!active) return;
      if (!info) {
        setState({ avatarUrl: null, followersCount: null, status: 'failed' });
        return;
      }
      setState({
        avatarUrl: info.avatarUrl,
        followersCount: info.followersCount,
        status: 'ready',
      });
    });

    return () => {
      active = false;
    };
  }, [instance, handle]);

  return state;
}
