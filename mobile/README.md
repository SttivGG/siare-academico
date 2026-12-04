SIARE Académico — mobile client (Expo SDK 58, React Native, TypeScript).

## Prerequisites

- Node.js `^22.13.0 || ^24.3.0 || >=26.0.0` (the project uses 24.22.2).
- Android device or emulator, plus `adb` for `adb reverse tcp:8180 tcp:8180`.

## Setup

```bash
cd mobile
npm install
cp .env.example .env        # then adjust EXPO_PUBLIC_API_URL
npm start
```

`EXPO_PUBLIC_*` values are inlined in the JavaScript bundle. Never put secrets,
tokens or credentials in `.env`. Plain HTTP is accepted only for loopback hosts.

## Checks

```bash
npm run lint
npm run typecheck
```

## Structure

- `src/app/` — Expo Router screens (the only place routes are declared).
- `src/features/auth/` — session provider and authentication state.
- `src/lib/api/` — HTTP client, token storage, error model and wire types.
- `src/components/`, `src/constants/` — UI kit and design tokens mirrored from
  the web client.

See `docs/MOBILE_IMPLEMENTACION.md` at the repository root for the full
implementation and delivery guide.

## Licenses

The Urbanist font is bundled under the SIL Open Font License 1.1; see
`assets/fonts/OFL-Urbanist.txt`.
