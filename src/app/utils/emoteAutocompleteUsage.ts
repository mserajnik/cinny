/*
Cinny Project
Copyright 2026-present Michael Serajnik
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { getLocalStorageItem, setLocalStorageItem } from '../../client/localStorage';

const EMOTE_AUTOCOMPLETE_USAGE_KEY = 'emoteAutocompleteUsage';

export type EmoteUsageStore = Record<string, number>;

export const getEmoteUsageStoreKey = (userId: string): string =>
  `${EMOTE_AUTOCOMPLETE_USAGE_KEY}:${userId}`;

const readEmoteUsageStore = (storeKey: string): EmoteUsageStore => {
  const store = getLocalStorageItem<unknown>(storeKey, {});
  if (typeof store !== 'object' || store === null || Array.isArray(store)) return {};
  return store as EmoteUsageStore;
};

export const getEmoteUsageStore = (userId?: string): EmoteUsageStore => {
  if (!userId) return {};
  return readEmoteUsageStore(getEmoteUsageStoreKey(userId));
};

const MAX_STORE_SIZE = 500;

// Keeps the entry just used, then the most used entries; on equal counts the more recently added.
const capEmoteUsageStore = (store: EmoteUsageStore, usedId: string): EmoteUsageStore => {
  const entries = Object.entries(store);
  if (entries.length <= MAX_STORE_SIZE) return store;

  const isUsed = (entry: [string, number]) => Number(entry[0] === usedId);
  const kept = entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) => isUsed(b.entry) - isUsed(a.entry) || b.entry[1] - a.entry[1] || b.index - a.index
    )
    .slice(0, MAX_STORE_SIZE)
    .sort((a, b) => a.index - b.index)
    .map(({ entry }) => entry);
  return Object.fromEntries(kept);
};

// Counting is best-effort: a failed write (for example a full storage) must not block insertion.
export const incrementEmoteUsage = (userId: string | undefined, emoteId: string) => {
  if (!userId) return;
  const storeKey = getEmoteUsageStoreKey(userId);
  const store = readEmoteUsageStore(storeKey);
  const nextValue = (store[emoteId] ?? 0) + 1;
  try {
    setLocalStorageItem(storeKey, capEmoteUsageStore({ ...store, [emoteId]: nextValue }, emoteId));
  } catch (e) {
    console.error(e);
  }
};

export const clearEmoteUsageStore = (userId: string | undefined) => {
  if (!userId) return;
  localStorage.removeItem(getEmoteUsageStoreKey(userId));
};
