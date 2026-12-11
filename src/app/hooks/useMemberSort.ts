/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useCallback, useMemo } from 'react';
import { Presence } from 'neurone/lib/api/types';
import { JoinRoomMemberObject } from '../../client/storage/collections';
import { GetRoomMemberNameCallback } from './useRoomMembers';
import { UserPresence } from './useUserPresence';

const presencePriority: Record<Presence, number> = {
  online: 0,
  unavailable: 1,
  offline: 2,
};

export const MEMBER_SORT_PRESENCE_INDEX = 2;

export const getMemberSort = (getName: GetRoomMemberNameCallback) => ({
  Ascending: (a: JoinRoomMemberObject, b: JoinRoomMemberObject) =>
    getName(a.userId).toLowerCase() < getName(b.userId).toLowerCase() ? -1 : 1,
  Descending: (a: JoinRoomMemberObject, b: JoinRoomMemberObject) =>
    getName(a.userId).toLowerCase() > getName(b.userId).toLowerCase() ? -1 : 1,
  NewestFirst: (a: JoinRoomMemberObject, b: JoinRoomMemberObject) =>
    b.event.origin_server_ts - a.event.origin_server_ts,
  Oldest: (a: JoinRoomMemberObject, b: JoinRoomMemberObject) =>
    a.event.origin_server_ts - b.event.origin_server_ts,
});

export type MemberSortFn = (a: JoinRoomMemberObject, b: JoinRoomMemberObject) => number;

const getMemberPresenceSort =
  (byName: MemberSortFn, presenceMap?: Map<string, UserPresence>): MemberSortFn =>
  (a, b) => {
    const priorityA = presencePriority[presenceMap?.get(a.userId)?.presence ?? 'offline'] ?? 2;
    const priorityB = presencePriority[presenceMap?.get(b.userId)?.presence ?? 'offline'] ?? 2;
    if (priorityA !== priorityB) return priorityA - priorityB;

    return byName(a, b);
  };

export type MemberSortItem = {
  name: string;
  sortFn: MemberSortFn;
};

export const useMemberSortMenu = (
  getName: GetRoomMemberNameCallback,
  presenceMap?: Map<string, UserPresence>
): MemberSortItem[] => {
  const sortFun = useMemo(() => getMemberSort(getName), [getName]);

  // Keep the other items stable, so presence updates only re-sort with the presence sort.
  const items = useMemo(
    () => ({
      ascending: { name: 'A to Z', sortFn: sortFun.Ascending },
      descending: { name: 'Z to A', sortFn: sortFun.Descending },
      newest: { name: 'Newest', sortFn: sortFun.NewestFirst },
      oldest: { name: 'Oldest', sortFn: sortFun.Oldest },
    }),
    [sortFun]
  );
  const presenceItem = useMemo(
    () => ({ name: 'Presence', sortFn: getMemberPresenceSort(sortFun.Ascending, presenceMap) }),
    [sortFun, presenceMap]
  );

  // The Presence item sits at MEMBER_SORT_PRESENCE_INDEX.
  return useMemo(
    () => [items.ascending, items.descending, presenceItem, items.newest, items.oldest],
    [items, presenceItem]
  );
};

export const useMemberSort = (index: number, memberSort: MemberSortItem[]): MemberSortItem => {
  const item = memberSort[index] ?? memberSort[0];
  return item;
};

export const useMemberPowerSort = (
  creators: Set<string> | undefined,
  getPowerLevel: (userId: string) => number
): MemberSortFn => {
  const sort: MemberSortFn = useCallback(
    (a, b) => {
      if (creators?.has(a.userId) && creators?.has(b.userId)) {
        return 0;
      }
      if (creators?.has(a.userId)) return -1;
      if (creators?.has(b.userId)) return 1;

      return getPowerLevel(b.userId) - getPowerLevel(a.userId);
    },
    [creators, getPowerLevel]
  );

  return sort;
};
