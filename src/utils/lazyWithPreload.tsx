import React, { lazy } from 'react';

export type PreloadableComponent<T extends React.ComponentType<any>> =
  React.FC<React.ComponentProps<T>> & {
    preload: () => Promise<void>;
  };

export function lazyWithPreload<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): PreloadableComponent<T> {
  let Loaded: T | null = null;
  let pending: Promise<{ default: T }> | null = null;

  const load = () => {
    if (!pending) {
      pending = factory().then((m) => {
        Loaded = m.default;
        return m;
      });
      pending.catch(() => {
        pending = null;
      });
    }
    return pending;
  };

  const LazyInner = lazy(load);
  const Component = ((props: React.ComponentProps<T>) =>
    Loaded ? (
      <Loaded {...props} />
    ) : (
      <LazyInner {...props} />
    )) as PreloadableComponent<T>;

  Component.preload = () => load().then(() => undefined);
  return Component;
}
