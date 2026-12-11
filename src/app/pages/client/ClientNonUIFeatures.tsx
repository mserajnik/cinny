/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useNavigate } from 'react-router-dom';
import { ClientEventWithoutRoomId, MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { useSetting } from '../../state/hooks/settings';
import { RoomToNotifications, roomToNotificationsAtom } from '../../state/room/roomToNotifications';
import { notificationPermission, setFavicon, tryNotify } from '../../utils/dom';
import LogoSVG from '../../../../public/res/svg/cinny.svg';
import LogoUnreadSVG from '../../../../public/res/svg/cinny-unread.svg';
import LogoHighlightSVG from '../../../../public/res/svg/cinny-highlight.svg';
import {
  getRoomsTotalNotifications,
  getRoomTotalNotifications,
} from '../../state/hooks/roomNotifications';
import { useClient } from '../../hooks/useClient';
import { getInboxInvitesPath, getInboxNotificationsPath } from '../pathUtils';
import InviteSound from '../../../../public/sound/invite.ogg';
import NotificationSound from '../../../../public/sound/notification.ogg';
import { useSound } from '../../hooks/useSound';
import { useRoomHeroes } from '../../hooks/storage/useRoomHeros';
import { useGetRoomName } from '../../hooks/storage/useGetRoomName';
import { useGetRoomAvatar } from '../../hooks/storage/useGetRoomAvatar';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { mxcToHttp } from '../../../client/mxcToHttp';
import { ClientContext } from '../../../client/context';
import { SyncValue } from '../../../client/sync';
import { useObservableValueListener } from '../../hooks/useObservableValue';
import { getJoinRoomMemberId } from '../../../client/storage/collections';
import { getMxIdLocalPart } from '../../utils/matrix';
import { roomMemberContentDisplayname } from '../../utils/room';
import { getNotificationBody } from '../../utils/notification';
import { MessageEvent } from '../../../types/matrix/room';
import { EventDecryptionSuccess } from '../../../client/decryption/EncryptedEvent';

function SystemEmojiFeature() {
  const [twitterEmoji] = useSetting('twitterEmoji');

  if (twitterEmoji) {
    document.documentElement.style.setProperty('--font-emoji', 'Twemoji');
  } else {
    document.documentElement.style.setProperty('--font-emoji', 'Twemoji_DISABLED');
  }

  return null;
}

function PageZoomFeature() {
  const [pageZoom] = useSetting('pageZoom');

  if (pageZoom === 100) {
    document.documentElement.style.removeProperty('font-size');
  } else {
    document.documentElement.style.setProperty('font-size', `calc(1em * ${pageZoom / 100})`);
  }

  return null;
}

function EmoteSizeFeature() {
  const [emoteSize] = useSetting('emoteSize');

  document.documentElement.style.setProperty('--emoticon-size', emoteSize);

  return null;
}

function StandaloneEmoteSizeFeature() {
  const [standaloneEmoteSize] = useSetting('standaloneEmoteSize');

  document.documentElement.style.setProperty('--standalone-emoticon-size', standaloneEmoteSize);

  return null;
}

function FaviconUpdater() {
  const roomToNotifications = useAtomValue(roomToNotificationsAtom);

  const notificaitonCount = useMemo(() => {
    const total = getRoomsTotalNotifications(roomToNotifications);
    return total;
  }, [roomToNotifications]);

  useEffect(() => {
    if (notificaitonCount.count > 0) {
      setFavicon(notificaitonCount.highlight ? LogoHighlightSVG : LogoUnreadSVG);
    } else {
      setFavicon(LogoSVG);
    }
  }, [notificaitonCount]);

  return null;
}

function InviteNotifications() {
  const ct = useClient();
  const navigate = useNavigate();

  const { play } = useSound(InviteSound);

  const prevInviteCount = useRef(ct.rooms.invite.read.length);

  const [showNotifications] = useSetting('showNotifications');
  const [notificationSound] = useSetting('isNotificationSounds');

  const notify = useCallback(
    (count: number) => {
      const noti = new window.Notification('Invitation', {
        icon: LogoSVG,
        badge: LogoSVG,
        body: `You have ${count} new invitation request.`,
        silent: true,
      });

      noti.onclick = () => {
        if (!window.closed) navigate(getInboxInvitesPath());
        noti.close();
      };
    },
    [navigate]
  );

  useEffect(() => {
    const handleInvite = (invites: string[]) => {
      const prevCount = prevInviteCount.current;

      if (invites.length > prevCount) {
        if (showNotifications && notificationPermission('granted')) {
          tryNotify(() => notify(invites.length - prevCount));
        }

        if (notificationSound) {
          play();
        }
      }

      prevInviteCount.current = invites.length;
    };
    const unsub = ct.rooms.invite.subscribe(handleInvite);

    return unsub;
  }, [ct, showNotifications, notificationSound, notify, play]);

  return null;
}

type RoomToLatestEvent = Map<string, MessageEventWithoutRoomId>;

// The latest event seen at a room's last count change, the sync it was seen in, and the highest
// count recorded while it was the latest event.
type SeenEvent = { eventId: string; sync?: number; count: number };
type RoomToSeenEvent = Map<string, SeenEvent>;

const getRoomToSeenEvent = (roomToLatestEvent: RoomToLatestEvent): RoomToSeenEvent => {
  const roomToSeenEvent: RoomToSeenEvent = new Map();
  roomToLatestEvent.forEach((event, roomId) =>
    roomToSeenEvent.set(roomId, { eventId: event.event_id, count: 0 })
  );
  return roomToSeenEvent;
};

type CountIncrease = {
  // False when every rising room only returns to a count it already had for the same event.
  hasNewNotification: boolean;
  // The room to preview: the newest latest event among the rooms with a new one.
  previewRoomId?: string;
};

/**
 * Classifies the rooms whose notification count increased. A room whose latest event is
 * unchanged since its last count change in an earlier sync gets no preview, and if its count also
 * only returns to the highest count recorded for that event, the rise is a bounce: marking a room
 * as read clears its count locally, and a sync sent before the server saw the receipt restores
 * it. One sync writes room and thread counts separately, so an event first seen in the current
 * sync still counts as new.
 */
const getCountIncrease = (
  currentSync: number,
  roomToLatestEvent: RoomToLatestEvent,
  roomToSeenEvent: RoomToSeenEvent,
  prevRoomToNotifications: RoomToNotifications,
  roomToNotifications: RoomToNotifications
): CountIncrease => {
  const increase: CountIncrease = { hasNewNotification: false };
  let newestTs = -1;

  roomToNotifications.forEach((notifications, roomId) => {
    const { count } = getRoomTotalNotifications(notifications);
    const prevCount = getRoomTotalNotifications(prevRoomToNotifications.get(roomId)).count;
    if (count <= prevCount) return;

    const latestEvent = roomToLatestEvent.get(roomId);
    const seen = roomToSeenEvent.get(roomId);
    const seenBefore =
      latestEvent !== undefined &&
      latestEvent.event_id === seen?.eventId &&
      seen.sync !== currentSync;
    if (seenBefore && count <= seen.count) return;

    increase.hasNewNotification = true;
    if (!latestEvent || seenBefore) return;

    const ts = latestEvent.origin_server_ts;
    if (ts > newestTs) {
      newestTs = ts;
      increase.previewRoomId = roomId;
    }
  });

  return increase;
};

/**
 * Records the latest event of every room whose notification count changed, so an increase in a
 * later sync is only previewed with a newer event.
 */
const updateSeenEvents = (
  currentSync: number,
  roomToSeenEvent: RoomToSeenEvent,
  roomToLatestEvent: RoomToLatestEvent,
  prevRoomToNotifications: RoomToNotifications,
  roomToNotifications: RoomToNotifications
) => {
  const roomIds = new Set([...prevRoomToNotifications.keys(), ...roomToNotifications.keys()]);
  roomIds.forEach((roomId) => {
    const { count } = getRoomTotalNotifications(roomToNotifications.get(roomId));
    const prevCount = getRoomTotalNotifications(prevRoomToNotifications.get(roomId)).count;
    if (count === prevCount) return;

    const latestEvent = roomToLatestEvent.get(roomId);
    if (!latestEvent) return;
    const seen = roomToSeenEvent.get(roomId);
    if (seen?.eventId === latestEvent.event_id) {
      // Keep the sync the event was first seen in, so a later count write of that sync matches
      // it. A count the server reports as zero is a confirmed read, which resets the recorded
      // count; a locally cleared count (no entry) keeps it, as the server may still restore it.
      const confirmedRead = roomToNotifications.has(roomId) && count === 0;
      seen.count = confirmedRead ? 0 : Math.max(seen.count, count);
      return;
    }
    roomToSeenEvent.set(roomId, { eventId: latestEvent.event_id, sync: currentSync, count });
  });
};

type MessagePreview = {
  roomName: string;
  roomAvatar?: string;
  username: string;
  messageBody: string;
};

const DECRYPTION_WAIT_MS = 10000;

/**
 * Decrypts an event for the preview. A room key can arrive after its message (for example over
 * federation), so this waits for a retried decryption before giving up and returning the event
 * still encrypted.
 */
const decryptForPreview = async (
  ct: ClientContext,
  roomId: string,
  event: MessageEventWithoutRoomId
): Promise<ClientEventWithoutRoomId> => {
  if (event.type !== MessageEvent.RoomMessageEncrypted) return event;

  const encryptedEvent = ct.decryption.decryptableMessageEvent(roomId, event);
  await encryptedEvent.decrypt();
  const decryption = encryptedEvent.decryption.read;
  if (decryption instanceof EventDecryptionSuccess) return decryption.event;

  return new Promise((resolve) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const handleRetry = (retried: typeof decryption) => {
      if (!(retried instanceof EventDecryptionSuccess)) return;
      clearTimeout(timeout);
      encryptedEvent.decryption.unsubscribe(handleRetry);
      resolve(retried.event);
    };
    encryptedEvent.decryption.subscribe(handleRetry);
    timeout = setTimeout(() => {
      encryptedEvent.decryption.unsubscribe(handleRetry);
      resolve(event);
    }, DECRYPTION_WAIT_MS);
  });
};

const getMessagePreview = async (
  ct: ClientContext,
  roomId: string,
  getRoomName: (roomId: string) => string | undefined,
  getRoomAvatar: (roomId: string) => string | undefined,
  useAuthentication: boolean
): Promise<MessagePreview | undefined> => {
  const latestEvent = ct.roomToLatestEvent.read.get(roomId);
  if (!latestEvent || latestEvent.sender === ct.session.userId) return undefined;

  const event = await decryptForPreview(ct, roomId, latestEvent);
  const messageBody = getNotificationBody(event);
  if (!messageBody) return undefined;

  const { sender } = latestEvent;
  const memberObj = await ct.storage.joinRoomMember.read.get(getJoinRoomMemberId(roomId, sender));
  const username =
    (memberObj && roomMemberContentDisplayname(memberObj.event.content)?.trim()) ||
    getMxIdLocalPart(sender) ||
    sender;

  const avatarMxc = getRoomAvatar(roomId);

  return {
    roomName: getRoomName(roomId) ?? 'Unknown',
    roomAvatar: avatarMxc
      ? mxcToHttp(ct.session.baseUrl, avatarMxc, useAuthentication).thumbnail({
          width: 96,
          height: 96,
          method: 'crop',
        })
      : undefined,
    username,
    messageBody,
  };
};

function MessageNotifications() {
  const ct = useClient();
  const navigate = useNavigate();
  const notifRef = useRef<Notification>();
  const useAuthentication = useMediaAuthentication();
  const getRoomHeroes = useRoomHeroes();
  const getRoomName = useGetRoomName(getRoomHeroes);
  const getRoomAvatar = useGetRoomAvatar(getRoomHeroes);

  const { play } = useSound(NotificationSound);

  const roomToNotifications = useAtomValue(roomToNotificationsAtom);

  const notifications = useMemo(
    () => getRoomsTotalNotifications(roomToNotifications),
    [roomToNotifications]
  );

  const prevNotificationCount = useRef(notifications.count);
  const prevRoomToNotifications = useRef(roomToNotifications);
  const [roomToSeenEvent] = useState(() => getRoomToSeenEvent(ct.roomToLatestEvent.read));
  const syncCount = useRef(0);
  useObservableValueListener(
    ct.sync.observable,
    useCallback((syncValue: SyncValue) => {
      if (syncValue?.[1]) syncCount.current += 1;
    }, [])
  );
  const latestRequestId = useRef(0);

  useEffect(
    () => () => {
      // Drop a preview still being built when the client unmounts, for example on account switch.
      latestRequestId.current += 1;
    },
    []
  );

  const [showNotifications] = useSetting('showNotifications');
  const [notificationSound] = useSetting('isNotificationSounds');
  const [notificationBodyPreview] = useSetting('notificationBodyPreview');

  const notify = useCallback(
    (total: number, preview?: MessagePreview) => {
      const title = total === 1 ? 'New message' : `${total} new messages`;
      const noti = new window.Notification(preview?.roomName ?? title, {
        icon: preview?.roomAvatar ?? LogoSVG,
        badge: preview?.roomAvatar ?? LogoSVG,
        body: preview
          ? `${preview.username}: ${preview.messageBody}`
          : 'You have unread notifications in Cinny.',
        silent: true,
        tag: 'cinny-messages',
      });

      noti.onclick = () => {
        if (!window.closed) navigate(getInboxNotificationsPath());
        noti.close();
        notifRef.current = undefined;
      };

      notifRef.current?.close();
      notifRef.current = noti;
    },
    [navigate]
  );

  useEffect(() => {
    const previousCount = prevNotificationCount.current;
    const previousRoomToNotifications = prevRoomToNotifications.current;
    const roomToLatestEvent = ct.roomToLatestEvent.read;
    const { hasNewNotification, previewRoomId } = getCountIncrease(
      syncCount.current,
      roomToLatestEvent,
      roomToSeenEvent,
      previousRoomToNotifications,
      roomToNotifications
    );
    updateSeenEvents(
      syncCount.current,
      roomToSeenEvent,
      roomToLatestEvent,
      previousRoomToNotifications,
      roomToNotifications
    );
    prevNotificationCount.current = notifications.count;
    prevRoomToNotifications.current = roomToNotifications;

    if (document.hasFocus()) return;

    if (notifications.count > previousCount && hasNewNotification) {
      if (notificationSound) {
        play();
      }

      if (showNotifications && notificationPermission('granted')) {
        latestRequestId.current += 1;
        const requestId = latestRequestId.current;

        if (notificationBodyPreview && previewRoomId) {
          getMessagePreview(ct, previewRoomId, getRoomName, getRoomAvatar, useAuthentication)
            .catch((e) => {
              console.error(e);
              return undefined;
            })
            .then((preview) => {
              // A newer notification replaced this one while the preview was built.
              if (requestId !== latestRequestId.current) return;
              tryNotify(() => notify(notifications.count, preview));
            });
        } else {
          tryNotify(() => notify(notifications.count));
        }
      }
    }
  }, [
    notifications,
    roomToNotifications,
    notificationSound,
    showNotifications,
    notificationBodyPreview,
    ct,
    notify,
    play,
    getRoomName,
    getRoomAvatar,
    useAuthentication,
    roomToSeenEvent,
  ]);

  return null;
}

export function ClientNonUIFeatures() {
  return (
    <>
      <SystemEmojiFeature />
      <PageZoomFeature />
      <EmoteSizeFeature />
      <StandaloneEmoteSizeFeature />
      <FaviconUpdater />
      <InviteNotifications />
      <MessageNotifications />
    </>
  );
}
