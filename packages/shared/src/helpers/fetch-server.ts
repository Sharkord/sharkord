export type TSavedServer = {
  id: string;
  name: string;
  url: string;
  iconUrl: string | null;
};

type TFetchedServerInfo = {
  serverId: string;
  name: string;
  logo: { name: string; _accessToken?: string } | null;
};

const FETCH_TIMEOUT_MS = 5_000;

export type TFetch = (url: string, init?: RequestInit) => Promise<Response>;

const getIconUrl = (origin: string, logo: TFetchedServerInfo['logo']) => {
  if (!logo) {
    return null;
  }

  const name = encodeURIComponent(logo.name);
  const url = `${origin}/public/${name}`;

  if (!logo._accessToken) {
    return url;
  }

  return `${url}?accessToken=${encodeURIComponent(logo._accessToken)}`;
};

export const fetchServer = async (
  origin: string,
  fetchUrl: TFetch
): Promise<TSavedServer | null> => {
  try {
    const response = await fetchUrl(`${origin}/info`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });

    if (!response.ok) {
      return null;
    }

    const info = (await response.json()) as Partial<TFetchedServerInfo>;

    if (typeof info.serverId !== 'string' || typeof info.name !== 'string') {
      return null;
    }

    return {
      id: info.serverId,
      name: info.name,
      url: origin,
      iconUrl: getIconUrl(origin, info.logo ?? null)
    };
  } catch {
    return null;
  }
};
