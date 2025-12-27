/*
Cinny Project
Copyright 2025-present Michael Serajnik
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { createContext, useContext } from 'react';
import { CollapsedSidebarSectionsAtom } from '../collapsedSidebarSections';

const CollapsedSidebarSectionsAtomContext = createContext<CollapsedSidebarSectionsAtom | null>(
  null
);
export const CollapsedSidebarSectionsProvider = CollapsedSidebarSectionsAtomContext.Provider;

export const useCollapsedSidebarSectionsAtom = (): CollapsedSidebarSectionsAtom => {
  const anAtom = useContext(CollapsedSidebarSectionsAtomContext);

  if (!anAtom) {
    throw new Error('CollapsedSidebarSectionsAtom is not provided!');
  }

  return anAtom;
};
