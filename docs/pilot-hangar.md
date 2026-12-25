# Pilot profile and private hangar

The home page is not a game session. It reads browser-local profile and recent-room data, but it never loads Phaser, gets a simulation lease, or creates a WebRTC or BroadcastChannel room. The game loads from a separate flight page only after an explicit flight action or a valid room link.

```mermaid
flowchart LR
  Home["Home"] --> Profile["Create or read local pilot"]
  Profile --> Hangar["Private hangar — no simulation"]
  Hangar -->|"Play"| Game["Celdas flight, alone or shared"]
  Hangar -->|"Create private server"| Server["New managed room; first pilot can fly solo"]
  Hangar -->|"Paste link / reopen recent server"| Resume["Enter the linked room or resume a local copy"]
  Invite["Permanent room link"] -->|"No pilot yet"| Onboarding["Create pilot; retain requested room"]
  Invite -->|"Pilot already exists"| Resume
  Onboarding --> Resume
  Server -->|"Save and leave"| Hangar
  Resume -->|"Save and leave"| Hangar
```

## Boundaries

- A browser stores one pilot UUID plus a display name. Renaming does not change the UUID. The name is rendered as text and is not transmitted to peers.
- Pilot UUID is not a credential. Existing site sign-in and room device enrollment still control access. The release does not enroll the same pilot on several devices or change site sharing.
- The hangar is a local screen, not a second multiplayer world. **Jugar** opens a Celdas flight; links to the retired single-player mode open the same page.
- A shared invitation retains the requested room throughout onboarding. A copy of a private link is not permission to bypass the existing account policy or in-game admission.
- The per-device room checkpoints are unchanged. Pilot recovery on another device and a shared reward ledger are future work.

_This describes the private Phaser deployment; the public game snapshot may be older._
