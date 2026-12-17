/*
 * This file is part of WPPConnect.
 *
 * WPPConnect is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * WPPConnect is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public License
 * along with WPPConnect.  If not, see <https://www.gnu.org/licenses/>.
 */

import * as assert from 'assert';
import { runInNewContext } from 'vm';

import { GroupLayer } from '../api/layers/group.layer';

class FakeWPPError extends Error {
  constructor(
    readonly code: string,
    message: string,
    extra: { [key: string]: any } = {}
  ) {
    super(message);
    Object.assign(this, extra);
  }
}

/**
 * Builds a GroupLayer whose page runs the evaluated code against a fake WPP
 */
function groupLayer(sendHistory: (...args: any[]) => any) {
  const layer = Object.assign(Object.create(GroupLayer.prototype), {
    page: {
      async evaluate(
        callback: string | ((...args: any[]) => any),
        ...args: any[]
      ) {
        if (typeof callback === 'string') {
          return runInNewContext(callback, {
            WPP: { group: { sendHistory } },
          });
        }
        return runInNewContext(`(${callback.toString()})(...args)`, {
          WPP: { group: { sendHistory } },
          args,
        });
      },
    },
  }) as GroupLayer;
  return layer;
}

describe('GroupLayer.sendGroupHistory', function () {
  it('passes group, participant and options to WA-JS and returns the result', async function () {
    const calls: any[] = [];
    const layer = groupLayer(async (...args: any[]) => {
      calls.push(args);
      return true;
    });

    const result = await layer.sendGroupHistory('123@g.us', '456@lid', {
      force: true,
      surface: 'ContactCard',
    });

    assert.strictEqual(result, true);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(calls)), [
      ['123@g.us', '456@lid', { force: true, surface: 'ContactCard' }],
    ]);
  });

  it('forwards without options when omitted', async function () {
    let received: any = 'not-called';
    const layer = groupLayer(
      async (_groupId: string, _participantId: string, options?: any) => {
        received = options;
        return true;
      }
    );

    assert.strictEqual(
      await layer.sendGroupHistory('123@g.us', '456@lid'),
      true
    );
    assert.strictEqual(received, undefined);
  });

  it('keeps the native WA-JS error code and fields', async function () {
    const layer = groupLayer(async () => {
      throw new FakeWPPError(
        'group_history_already_sent',
        'Participant already received the group history',
        { state: 3 }
      );
    });

    await assert.rejects(
      layer.sendGroupHistory('123@g.us', '456@lid'),
      (error: any) => {
        assert.strictEqual(
          Object.prototype.toString.call(error),
          '[object Error]'
        );
        assert.strictEqual(
          error.message,
          'Participant already received the group history'
        );
        assert.strictEqual(error.code, 'group_history_already_sent');
        assert.strictEqual(error.state, 3);
        return true;
      }
    );
  });
});
