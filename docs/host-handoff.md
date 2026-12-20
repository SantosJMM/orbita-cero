# Agreed host handoff

This design note describes the first handoff milestone in the hosted Phaser
prototype. The public source snapshot documented in [the index](README.md)
predates this change.

The player who creates a room does not keep control forever. Game simulation
still has one authority at a time. The host may explicitly give the role to
the connected pilot, without changing the room ID. This does not make lobby
signaling decentralized.

```mermaid
sequenceDiagram
    participant H as Current host
    participant G as Connected pilot
    participant L as Lobby
    H->>H: Freeze simulation and take checkpoint
    H->>G: Send checkpoint and proposed lease over WebRTC
    G->>G: Save inactive replica locally
    G-->>H: Confirm local save
    H->>L: Rotate room lease to confirmed pilot
    L-->>H: Acknowledge rotation
    G->>L: Verify new lease
    G->>G: Activate replica and resume the same room
```

- The lobby changes the device authorized to open and renew the room. It
  does not receive the checkpoint. Only the new lease holder resumes.
- The prepared replica is separate from playable saves until promotion.
  If the guest cannot save, the transfer is not submitted. If the lobby
  response is lost after submission, the previous host must not resume
  its copy; the candidate checks the result for the proposed lease.
- The previous host can return as a guest. The remaining pilot retains
  their original seat, sector, score, and any cargo they were carrying.
- This milestone is for explicit handoff in a managed network room. Closing
  a tab, an unexpected network cut, or manual signaling do not promote a
  successor automatically.

Validation: exercise a transferred checkpoint with a core aboard and verify
exactly one delivery. Check that an old lease cannot open, close, or renew the
room after rotation. On two physical devices, repeat through the menu and
verify that re-entry uses the same link.

**Not implemented:** independent authorities per sector, cross-sector
coordination between authorities, automatic leader election after failure,
or continuous replica checkpoints on both peers. Those require a separate
design and acceptance pass.
