/*
Cinny Project
Copyright 2025-present Michael Serajnik
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { ClientEventWithoutRoomId } from 'neurone/lib/api/types';
import { MsgType } from '../../types/matrix/common';
import { MessageEvent } from '../../types/matrix/room';
import { trimReplyFromBody } from './room';

const MAX_BODY_LENGTH = 100;

/**
 * Collapses whitespace and truncates text to a maximum number of characters, adding an ellipsis
 * when it truncates.
 */
function truncateText(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  // Count code points, so truncation never splits a surrogate pair.
  const chars = Array.from(normalized);

  if (chars.length <= maxLength) {
    return normalized;
  }

  return `${chars.slice(0, maxLength).join('')}...`;
}

/**
 * Extracts a notification body from a decrypted Matrix event: an excerpt for text messages and a
 * label for other message types.
 *
 * @returns The body, or null if the event has no previewable text
 */
export function getNotificationBody(event: ClientEventWithoutRoomId): string | null {
  if (event.type === MessageEvent.Sticker) {
    return 'Sticker';
  }

  if (event.type !== MessageEvent.RoomMessage) {
    return null;
  }

  const { msgtype, body: rawBody } = event.content as { msgtype?: unknown; body?: unknown };
  // Redacted or malformed content has no msgtype.
  if (typeof msgtype !== 'string') {
    return null;
  }
  const body = typeof rawBody === 'string' ? trimReplyFromBody(rawBody) : '';

  switch (msgtype) {
    case MsgType.Image:
      return 'Image';
    case MsgType.Video:
      return 'Video';
    case MsgType.Audio:
      return 'Audio';
    case MsgType.File:
      return 'File';
    case MsgType.Location:
      return 'Location';
    default:
      return truncateText(body, MAX_BODY_LENGTH) || null;
  }
}
