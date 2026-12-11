/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo } from 'react';
import { Editor } from 'slate';
import { Box, MenuItem, Text, toRem } from 'folds';
import { AutocompleteQuery } from './autocompleteQuery';
import { AutocompleteMenu } from './AutocompleteMenu';
import { UseAsyncSearchOptions, useAsyncSearch } from '../../../hooks/useAsyncSearch';
import { onTabPress } from '../../../utils/keyboard';
import { createEmoticonElement, moveCursor, replaceWithElement } from '../utils';
import { useRelevantImagePacks } from '../../../hooks/useImagePacks';
import { useKeyDown } from '../../../hooks/useKeyDown';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { ImageUsage, PackImageReader } from '../../../plugins/custom-emoji';
import { getEmoticonSearchStr } from '../../../plugins/utils';
import { mxcToHttp } from '../../../../client/mxcToHttp';
import { useClient } from '../../../hooks/useClient';
import { useSetting } from '../../../state/hooks/settings';
import { getEmoteUsageStore, incrementEmoteUsage } from '../../../utils/emoteAutocompleteUsage';

type EmoticonSearchItem = PackImageReader;
type EmoticonCompleteHandler = (emoticon: EmoticonSearchItem) => void;

const getEmoteUsageId = (emoticon: EmoticonSearchItem): string =>
  `mxc:${emoticon.url}:${emoticon.shortcode}`;

type EmoticonAutocompleteProps = {
  imagePackRooms: string[];
  editor: Editor;
  query: AutocompleteQuery<string>;
  requestClose: () => void;
};

const SEARCH_OPTIONS: UseAsyncSearchOptions = {
  matchOptions: {
    contain: true,
  },
};

export function EmoticonAutocomplete({
  imagePackRooms,
  editor,
  query,
  requestClose,
}: EmoticonAutocompleteProps) {
  const ct = useClient();
  const useAuthentication = useMediaAuthentication();
  const [emoteAutocompleteAmount] = useSetting('emoteAutocompleteAmount');
  const [emoteAutocompleteSortByUsage] = useSetting('emoteAutocompleteSortByUsage');
  const { userId } = ct.session;

  const [imagePacks] = useRelevantImagePacks(ImageUsage.Emoticon, imagePackRooms);

  // Keep only the first pack's emote per (case-sensitive) shortcode; packs come in
  // `useRelevantImagePacks` order.
  const searchList = useMemo(() => {
    const shortcodes = new Set<string>();
    return imagePacks
      .flatMap((pack) => pack.getImages(ImageUsage.Emoticon))
      .filter((emoticon) => {
        if (shortcodes.has(emoticon.shortcode)) return false;
        shortcodes.add(emoticon.shortcode);
        return true;
      });
  }, [imagePacks]);

  const [result, search, resetSearch] = useAsyncSearch(
    searchList,
    getEmoticonSearchStr,
    SEARCH_OPTIONS
  );
  const usageStore = useMemo(
    () => (emoteAutocompleteSortByUsage ? getEmoteUsageStore(userId) : {}),
    [emoteAutocompleteSortByUsage, userId]
  );

  const orderedEmoticon = useMemo(() => {
    const baseList = result ? result.items : searchList;
    if (!emoteAutocompleteSortByUsage) return baseList;

    const withUsage = baseList.map((item, index) => ({
      item,
      index,
      usage: usageStore[getEmoteUsageId(item)] ?? 0,
    }));

    withUsage.sort((a, b) => {
      if (a.usage !== b.usage) return b.usage - a.usage;
      return a.index - b.index;
    });

    return withUsage.map(({ item }) => item);
  }, [result, searchList, emoteAutocompleteSortByUsage, usageStore]);

  const autoCompleteEmoticon = orderedEmoticon.slice(0, emoteAutocompleteAmount);

  useEffect(() => {
    if (query.text) search(query.text);
    else resetSearch();
  }, [query.text, search, resetSearch]);

  const handleAutocomplete: EmoticonCompleteHandler = (emoticon) => {
    if (emoteAutocompleteSortByUsage) {
      incrementEmoteUsage(userId, getEmoteUsageId(emoticon));
    }
    const emoticonEl = createEmoticonElement(emoticon.url, emoticon.shortcode);
    replaceWithElement(editor, query.range, emoticonEl);
    moveCursor(editor, true);
    requestClose();
  };

  useKeyDown(window, (evt: KeyboardEvent) => {
    // A focused menu item already handled this Tab press.
    if (evt.defaultPrevented) return;
    onTabPress(evt, () => {
      if (autoCompleteEmoticon.length === 0) return;
      handleAutocomplete(autoCompleteEmoticon[0]);
    });
  });

  return autoCompleteEmoticon.length === 0 ? null : (
    <AutocompleteMenu headerContent={<Text size="L400">Emotes</Text>} requestClose={requestClose}>
      {autoCompleteEmoticon.map((emoticon: EmoticonSearchItem) => {
        const key = emoticon.url;

        return (
          <MenuItem
            key={emoticon.shortcode + key}
            as="button"
            radii="300"
            onKeyDown={(evt: ReactKeyboardEvent<HTMLButtonElement>) =>
              onTabPress(evt, () => handleAutocomplete(emoticon))
            }
            onClick={() => handleAutocomplete(emoticon)}
            before={
              <Box
                shrink="No"
                as="img"
                src={mxcToHttp(ct.session.baseUrl, key, useAuthentication).url() || key}
                alt={emoticon.shortcode}
                style={{ width: toRem(24), height: toRem(24), objectFit: 'contain' }}
              />
            }
          >
            <Text style={{ flexGrow: 1 }} size="B400" truncate>
              :{emoticon.shortcode}:
            </Text>
          </MenuItem>
        );
      })}
    </AutocompleteMenu>
  );
}
