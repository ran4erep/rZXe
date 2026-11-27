import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addZxArtSearchHistory,
  createTouchKeyboardViewportState,
  evaluateTouchKeyboardResize,
  isAllowedZxArtDownloadUrl,
  shouldCommitHistoryOnSearchBlur,
} from './zxartCatalog';
import {
  buildZxArtProxyUrl,
  downloadZxArtFileSmart,
  resetProxyDiscoveryForTests,
} from './zxartDirectApi';

test('addZxArtSearchHistory deduplicates case-insensitively and returns same reference when already first', () => {
  const first = addZxArtSearchHistory([], 'Dizzy');
  assert.deepEqual(first, ['Dizzy']);

  // Exact match already at index 0 returns identical reference (avoids React state churn & storage writes)
  const unchanged = addZxArtSearchHistory(first, '  Dizzy  ');
  assert.equal(unchanged, first);

  const second = addZxArtSearchHistory(first, 'Saboteur');
  assert.deepEqual(second, ['Saboteur', 'Dizzy']);

  const promoted = addZxArtSearchHistory(second, 'dizzy');
  assert.deepEqual(promoted, ['dizzy', 'Saboteur']);
});

test('evaluateTouchKeyboardResize detects docked touch keyboard open and close transitions accurately', () => {
  const state = createTouchKeyboardViewportState(390, 844);

  // Minor browser address bar shift (< 100px) must not mark keyboard open
  assert.equal(evaluateTouchKeyboardResize(state, 390, 790), false);
  assert.equal(state.keyboardOpen, false);

  // Virtual keyboard slides up (height drops by 324px)
  assert.equal(evaluateTouchKeyboardResize(state, 390, 520), false);
  assert.equal(state.keyboardOpen, true);
  assert.equal(state.minKeyboardHeight, 520);

  // Extra suggestion/emoji strip shrinks viewport slightly more -> still open
  assert.equal(evaluateTouchKeyboardResize(state, 390, 480), false);
  assert.equal(state.keyboardOpen, true);
  assert.equal(state.minKeyboardHeight, 480);

  // User presses Android Hide Keyboard / Back -> height returns to 844 -> signals keyboard closed!
  assert.equal(evaluateTouchKeyboardResize(state, 390, 844), true);
  assert.equal(state.keyboardOpen, false);

  // Further resize without re-opening keyboard must not fire close again
  assert.equal(evaluateTouchKeyboardResize(state, 390, 844), false);
});

test('evaluateTouchKeyboardResize ignores screen orientation changes', () => {
  const state = createTouchKeyboardViewportState(390, 844);
  assert.equal(evaluateTouchKeyboardResize(state, 390, 500), false);
  assert.equal(state.keyboardOpen, true);

  // Rotating portrait -> landscape changes width by > 80px -> resets baseline without false close
  assert.equal(evaluateTouchKeyboardResize(state, 844, 390), false);
  assert.equal(state.keyboardOpen, false);
  assert.equal(state.baselineWidth, 844);
  assert.equal(state.baselineHeight, 390);
});

test('shouldCommitHistoryOnSearchBlur commits ONLY for real touch keyboard dismissal, never desktop blur', () => {
  // Desktop blur (clicking away, tabbing out, etc.) must NEVER commit
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: 'dizzy',
      focusedViaTouch: false,
      keyboardOpen: false,
      suppressed: false,
      alreadyCommitted: false,
      windowLostFocus: false,
    }),
    false
  );

  // Mobile docked keyboard dismissal via blur -> MUST commit
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: 'dizzy',
      focusedViaTouch: true,
      keyboardOpen: true,
      suppressed: false,
      alreadyCommitted: false,
      windowLostFocus: false,
    }),
    true
  );

  // Mobile floating keyboard dismissal (no viewport shrink, focused via touch) -> MUST commit
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: 'dizzy',
      focusedViaTouch: true,
      keyboardOpen: false,
      suppressed: false,
      alreadyCommitted: false,
      windowLostFocus: false,
    }),
    true
  );

  // Suppressed controls (Clear button, History item, Select dropdown, Modal close) -> NEVER commit
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: 'diz',
      focusedViaTouch: true,
      keyboardOpen: true,
      suppressed: true,
      alreadyCommitted: false,
      windowLostFocus: false,
    }),
    false
  );

  // Already committed (Enter or visualViewport resize) -> NEVER duplicate commit
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: 'dizzy',
      focusedViaTouch: true,
      keyboardOpen: true,
      suppressed: false,
      alreadyCommitted: true,
      windowLostFocus: false,
    }),
    false
  );

  // App backgrounded / tab switched -> NEVER commit unfinished text
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: 'diz',
      focusedViaTouch: true,
      keyboardOpen: true,
      suppressed: false,
      alreadyCommitted: false,
      windowLostFocus: true,
    }),
    false
  );

  // Blank/whitespace query -> NEVER commit
  assert.equal(
    shouldCommitHistoryOnSearchBlur({
      query: '   ',
      focusedViaTouch: true,
      keyboardOpen: true,
      suppressed: false,
      alreadyCommitted: false,
      windowLostFocus: false,
    }),
    false
  );
});

test('isAllowedZxArtDownloadUrl accepts only HTTPS zxart.ee release paths and buildZxArtProxyUrl targets rzxe-proxy', () => {
  assert.equal(
    isAllowedZxArtDownloadUrl('https://zxart.ee/releasefile/id:325412/ValleyOfRains.tap.zip'),
    true
  );
  assert.equal(isAllowedZxArtDownloadUrl('https://zxart.ee/release/id:325412/'), true);
  assert.equal(isAllowedZxArtDownloadUrl('http://zxart.ee/releasefile/id:325412/file.tap'), false);
  assert.equal(isAllowedZxArtDownloadUrl('https://evil.example/releasefile/id:1/file.tap'), false);
  assert.equal(isAllowedZxArtDownloadUrl('https://zxart.ee/api/something'), false);

  assert.equal(
    buildZxArtProxyUrl('https://zxart.ee/releasefile/id:10/My Game.tap'),
    'https://rzxe-proxy.vercel.app/?url=https%3A%2F%2Fzxart.ee%2Freleasefile%2Fid%3A10%2FMy%2520Game.tap'
  );
  assert.equal(
    buildZxArtProxyUrl('https://zxart.ee/api/export:zxProd/limit:10/'),
    'https://rzxe-proxy.vercel.app/?url=https%3A%2F%2Fzxart.ee%2Fapi%2Fexport%3AzxProd%2Flimit%3A10%2F'
  );
});

test('downloadZxArtFileSmart uses strictly rzxe-proxy.vercel.app and retries canonical ID URL on failure', async () => {
  const origFetch = globalThis.fetch;
  const calls: string[] = [];

  resetProxyDiscoveryForTests();

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (!url.startsWith('https://rzxe-proxy.vercel.app/?url=')) {
        throw new Error(`Unexpected non-rzxe-proxy URL: ${url}`);
      }
      if (url.includes('Bad%2520Name.tap')) {
        return new Response('{"error":"Not found"}', {
          status: 404,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]), {
        status: 200,
        headers: { 'content-type': 'application/zip' },
      });
    }) as typeof fetch;

    const okBytes = await downloadZxArtFileSmart(
      'https://zxart.ee/releasefile/id:99001/Test.zip'
    );
    assert.deepEqual(Array.from(okBytes), [0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0],
      'https://rzxe-proxy.vercel.app/?url=https%3A%2F%2Fzxart.ee%2Freleasefile%2Fid%3A99001%2FTest.zip'
    );

    // Canonical id:<id>/ fallback when full filename URL fails
    calls.length = 0;
    const canonBytes = await downloadZxArtFileSmart(
      'https://zxart.ee/releasefile/id:99002/Bad Name.tap'
    );
    assert.deepEqual(Array.from(canonBytes), [0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]);
    assert.equal(calls.length, 2);
    assert.equal(
      calls[1],
      'https://rzxe-proxy.vercel.app/?url=https%3A%2F%2Fzxart.ee%2Freleasefile%2Fid%3A99002%2F'
    );
  } finally {
    resetProxyDiscoveryForTests();
    globalThis.fetch = origFetch;
  }
});
