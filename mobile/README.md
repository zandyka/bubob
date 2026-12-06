# Bubob for Android

The phone companion of the Bubob desktop notch (Flutter, package `nexo_remote`).

## Layout

```text
lib/
  main.dart                 runApp(BubobApp)
  app/                      app shell: BubobApp + AppGate, HomeShell (dock, offline banner,
                            live capsules), theme + tokens, AppPrefs, ConnectionChip
  core/
    models/hub_models.dart  HubSnapshot and every payload model (pure Dart)
    services/               RemoteController (REST + WS + relay), PhoneMicService (native channels)
    relay/                  Bubob Relay v1 (pure Dart, mirrors desktop/electron/services/relay)
  ui/                       shared components: page, section/rows, buttons, sheets, toasts,
                            states (empty / notice / skeleton), segmented, fields, Bubob face
  features/
    onboarding/             welcome -> pairing (QR / manual) -> done
    pulse/ control/ deck/ files/ more/      the five dock tabs
    agents/ launch/ timers/ briefs/ monev/ tools/ settings/ screen/   pages opened from More
```

## Checks

```bash
flutter analyze
flutter test
```

`test/models_test.dart` and `test/relay_test.dart` only use pure Dart code.
