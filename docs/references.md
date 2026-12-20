# References

## Platform documentation

| Topic | Reference | Why it matters here |
| --- | --- | --- |
| Rendering | [Phaser scenes](https://docs.phaser.io/phaser/concepts/scenes) | Separate scene responsibilities for the sky, arena, and radar. The vendored runtime is Phaser 4.3.0; see its [license](../dist/vendor/phaser-LICENSE.md). |
| Unified pointer input | [W3C Pointer Events](https://www.w3.org/TR/pointerevents3/) | Input events, capture, and `touch-action` underlie the click, tap, and hold interactions. |
| Direct networking | [W3C WebRTC](https://www.w3.org/TR/webrtc/) | `RTCPeerConnection` negotiates transport and `RTCDataChannel` carries game messages. The offer/answer exchange is implemented separately. |
| Tab messaging | [WHATWG HTML: BroadcastChannel](https://html.spec.whatwg.org/multipage/web-messaging.html#broadcasting-to-other-browsing-contexts) | Same-origin room messages and manual response handoff. |
| Tab authority | [Web Locks API specification](https://www.w3.org/TR/web-locks/) | The exclusive lock decides which tab simulates the local room. |
| Lobby storage | [Cloudflare D1 Worker binding API](https://developers.cloudflare.com/d1/worker-api/d1-database/) | The hosted Worker uses the `DB` binding for presence and pairing. |
| Diagrams | [GitHub: Creating diagrams](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) | Mermaid diagrams are maintained as text alongside the source. |

## Project evidence

- The [architecture overview](architecture.md) links the main runtime files.
- The [test suite](../tests/) captures rule and protocol behavior. Browser and
  hardware checks are tracked separately from Node tests.
- [DarkOrbit Controls FAQ](https://board-en.darkorbit.com/threads/controls-faq.2210/)
  is a design reference for control layout and navigation, not a source of
  game assets.
