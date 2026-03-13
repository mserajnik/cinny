/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { clearCallPreferenceStore } from '../app/state/callPreferences';
import { clearClosedLobbyCategoriesStore } from '../app/state/closedLobbyCategories';
import { clearClosedNavCategoriesStore } from '../app/state/closedNavCategories';
import { clearCollapsedSidebarSectionsStore } from '../app/state/collapsedSidebarSections';
import { clearNavToActivePathStore } from '../app/state/navToActivePath';
import { clearOpenedSidebarFolderStore } from '../app/state/openedSidebarFolder';
import { clearSettingsStore } from '../app/state/settings';
import { clearEmoteUsageStore } from '../app/utils/emoteAutocompleteUsage';

export const getLocalStorageItem = <T>(key: string, defaultValue: T): T => {
  const item = window.localStorage.getItem(key);
  if (item === null) return defaultValue;
  if (item === 'undefined') return undefined as T;
  try {
    return JSON.parse(item) as T;
  } catch {
    return defaultValue;
  }
};

export const setLocalStorageItem = <T>(key: string, value: T) => {
  window.localStorage.setItem(key, JSON.stringify(value));
};

export const clearUserLocalStorage = (userId: string) => {
  clearClosedNavCategoriesStore(userId);
  clearClosedLobbyCategoriesStore(userId);
  clearNavToActivePathStore(userId);
  clearCollapsedSidebarSectionsStore(userId);
  clearOpenedSidebarFolderStore(userId);
  clearCallPreferenceStore(userId);
  clearSettingsStore(userId);
  clearEmoteUsageStore(userId);
};
