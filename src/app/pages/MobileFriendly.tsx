/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { ReactNode } from 'react';
import { useMatch } from 'react-router-dom';
import { useAtomValue } from 'jotai';
import { ScreenSize, useScreenSizeContext } from '../hooks/useScreenSize';
import { DIRECT_PATH, EXPLORE_PATH, HOME_PATH, INBOX_PATH, SPACE_PATH } from './paths';
import { useCollapsedSidebarSectionsAtom } from '../state/hooks/collapsedSidebarSections';
import { useNavToActivePathMapper } from '../hooks/useNavToActivePathMapper';

type MobileFriendlyClientNavProps = {
  children: ReactNode;
};
export function MobileFriendlyClientNav({ children }: MobileFriendlyClientNavProps) {
  const screenSize = useScreenSizeContext();
  const homeMatch = useMatch({ path: HOME_PATH, caseSensitive: true, end: true });
  const directMatch = useMatch({ path: DIRECT_PATH, caseSensitive: true, end: true });
  const spaceMatch = useMatch({ path: SPACE_PATH, caseSensitive: true, end: true });
  const exploreMatch = useMatch({ path: EXPLORE_PATH, caseSensitive: true, end: true });
  const inboxMatch = useMatch({ path: INBOX_PATH, caseSensitive: true, end: true });

  if (
    screenSize === ScreenSize.Mobile &&
    !(homeMatch || directMatch || spaceMatch || exploreMatch || inboxMatch)
  ) {
    return null;
  }

  return children;
}

const PATH_TO_SECTION_ID: Record<string, string> = {
  [HOME_PATH]: 'home',
  [DIRECT_PATH]: 'direct',
  [EXPLORE_PATH]: 'explore',
  [INBOX_PATH]: 'inbox',
};

// Records the active path for a collapsed nav, which normally records it itself.
function NavToActivePathMapper({ navId }: { navId: string }) {
  useNavToActivePathMapper(navId);
  return null;
}

type MobileFriendlyPageNavProps = {
  path: string;
  children: ReactNode;
};
export function MobileFriendlyPageNav({ path, children }: MobileFriendlyPageNavProps) {
  const screenSize = useScreenSizeContext();
  const collapsedSections = useAtomValue(useCollapsedSidebarSectionsAtom());
  const exactPath = useMatch({
    path,
    caseSensitive: true,
    end: true,
  });

  if (screenSize === ScreenSize.Mobile) {
    return exactPath ? children : null;
  }

  const sectionId = PATH_TO_SECTION_ID[path];
  if (sectionId && collapsedSections.has(sectionId)) {
    return <NavToActivePathMapper navId={sectionId} />;
  }

  return children;
}
