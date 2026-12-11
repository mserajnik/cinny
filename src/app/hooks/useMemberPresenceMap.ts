/*
Cinny Project
Copyright 2025-present Michael Serajnik
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useMemo, useRef } from 'react';
import { useClient } from './useClient';
import { useObservableValuePromise } from './useObservableValue';
import { getUserPresence, UserPresence } from './useUserPresence';
import { JoinRoomMemberObject } from '../../client/storage/collections';

/**
 * Creates a map of userId to presence for the given members and keeps it updated when any
 * member's presence changes. Reads no presence while disabled.
 */
export const useMemberPresenceMap = (
  members: JoinRoomMemberObject[],
  enabled: boolean
): Map<string, UserPresence> => {
  const ct = useClient();

  // Key the read on the user IDs, so a member event that keeps the same members reads nothing.
  const userIdsKey = useMemo(
    () => (enabled ? members.map((m) => m.userId).join('\n') : ''),
    [members, enabled]
  );
  const presencePromise = useMemo(
    () => ct.storage.presence.observableRead.getMultiple(userIdsKey ? userIdsKey.split('\n') : []),
    [ct, userIdsKey]
  );
  const presenceResult = useObservableValuePromise(presencePromise);
  const presenceObjects = presenceResult.value;

  // Keep the previous map while a new read is pending, so the sort order does not jump.
  const lastMapRef = useRef(new Map<string, UserPresence>());
  return useMemo(() => {
    if (!presenceObjects) return lastMapRef.current;

    const map = new Map<string, UserPresence>();
    presenceObjects.forEach((presenceObj) => {
      if (presenceObj) map.set(presenceObj.id, getUserPresence(presenceObj));
    });
    lastMapRef.current = map;
    return map;
  }, [presenceObjects]);
};
