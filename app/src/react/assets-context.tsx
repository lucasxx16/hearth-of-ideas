import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { AssetSourceId } from '../assets/asset-sources';
import type { AssetLoader, SourceInfo } from '../assets/loader';
import type { SlotValidity } from '../assets/manifest-validate';
import type { SourceLookup } from '../assets/resolve';

interface AssetContextValue {
  loader: AssetLoader;
  validity: ReadonlyMap<string, SlotValidity>;
}

const AssetContext = createContext<AssetContextValue | null>(null);

export function AssetProvider(props: { loader: AssetLoader; validity: ReadonlyMap<string, SlotValidity>; children: ReactNode }) {
  const value = useMemo(() => ({ loader: props.loader, validity: props.validity }), [props.loader, props.validity]);
  return <AssetContext.Provider value={value}>{props.children}</AssetContext.Provider>;
}

function useAssetContext(): AssetContextValue {
  const v = useContext(AssetContext);
  if (!v) throw new Error('AssetProvider missing');
  return v;
}

/** 请求加载给定的源（第一次进入渲染时开始加载），并在加载状态变化时重渲染。 */
export function useAssets(ids: readonly AssetSourceId[]): { lookup: SourceLookup; validity: ReadonlyMap<string, SlotValidity> } {
  const { loader, validity } = useAssetContext();
  const key = ids.join('|');
  useEffect(() => {
    for (const id of ids) loader.request(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loader, key]);
  const version = useSyncExternalStore(loader.subscribe, loader.getVersion, loader.getVersion);
  const lookup = useMemo<SourceLookup>(
    () => (id: AssetSourceId): SourceInfo | undefined => loader.get(id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loader, version],
  );
  return { lookup, validity };
}
