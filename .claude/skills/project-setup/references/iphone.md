# The iPhone part

What `--parts ios` expects of the app, how to turn each piece on, and what it was worth.

## What the app needs first

| Needed | Why |
| --- | --- |
| `apps/ios/project.yml` (XcodeGen) with the app's target and scheme named exactly like `app` in the setup file | Every command builds `-scheme <app>`. |
| No `.xcodeproj` in git | It is generated, and a committed one conflicts on every branch. |
| `configFiles` in `project.yml` pointing Debug and Release at `Config/Base.xcconfig` | The version, team and signing live there. The version check reads it. Remove the same settings from `project.yml`. |
| A unit test target `<app>Tests` in `Tests/` and a UI test target `<app>UITests` in `UITests/`, both in the scheme | `bun ios:test` and the nightly find classes there. |
| Optional: a Swift package `Packages/<app>Kit` | Logic tested without a simulator. `bun ios:kit` and the premerge check start working once it exists. |
| Every bundle id (app, widgets, watch) registered in the Apple team and listed in `REGISTERED_BUNDLE_IDS` in `scripts/ios-release.ts` | An archive fails to sign without it. A test compares the list with `project.yml`. |
| Xcode, XcodeGen and Bun on the Mac, and the Mac awake | It does the building. |

## Turning it on

1. `bun ios:compile`, then `bun ios:test` on the Mac. `bun ios:status` should show every lane free afterwards.
2. App Store Connect API key: the owner makes one in App Store Connect and runs `scripts/apple-key.sh save <key id> <issuer id> <file>` on the Mac, once for all apps of the team, then deletes the file. It stays in the login keychain, and `scripts/apple-key.sh check` says whether it is there. Any program of that Mac user can ask for it, so only the owner's own account has it.
3. `bun ios:archive` once by hand, with no upload. Fix signing here, not in the agent.
4. TestFlight: make a second clone at `~/<checkout>-release`, run `bun ios:testflight install` in it, merge a small iPhone change and check `bun scripts/testflight-lag.ts 0.5`. Internal testers only.
5. With `runner: self-hosted`: `bun ios:runner install`, start `ios-ui.yml` once by hand, then let the nightly run.
6. `bun mac:cleanup --dry-run`, show the owner the list, then `bun mac:cleanup install`.

## Public repository or private

- **Private:** use the Mac's own runners (`runner: self-hosted`). They cost nothing, and GitHub's macOS minutes are billed.
- **Public:** the installer refuses self-hosted runners, because a stranger's pull request could run code on the Mac. Run the iPhone commands in a session on the Mac. TestFlight still works: the agent looks every ten minutes. Check GitHub's current pricing before using its macOS machines.

## Several projects on one Mac

Each project has its own lanes, so two or three of them together can start far more than the Mac can do: on a Mac with 18 processors, nine jobs at once pushed the load past 900 and made tests fail at random. `scripts/mac-slots.ts` is the one line they all stand in. The first job installs it for the whole Mac, and an older copy never replaces a newer one.

- An app set up with this part is in the line already.
- An app with a queue of its own copies `scripts/mac-slots.ts` and its test, then calls `takeSlot({ project, job })` right after it has its lane: lane first, slot second, in every project, so two jobs never wait for each other. A nightly suite calls `waitTurn` before its lane, so it holds nothing while it waits. A shell script uses `mac-slots run … -- <command>`.
- It only helps with every project in it. Jobs outside still count, since it measures how busy the processors are, but they never wait their turn.
- `person` is for a job somebody waits on and for TestFlight, `quick` for about a minute's work, `later` for what can wait for the night.
- `bun scripts/mac-slots.ts set --floor 2 --max 6` changes the numbers for everybody. Measure before raising them.

## "PosterBoard quit unexpectedly"

PosterBoard draws iOS's wallpaper. When a simulator's saved wallpapers get damaged, it crashes several times a minute and the Mac shows a window each time, while the tests still pass. The queue notices that at the end of a run and erases that simulator. It only erases simulators it made for the lane the run holds. This covers iPhone simulators: a Watch one doesn't log PosterBoard. An app with a queue of its own copies `apps/ios/scripts/looping-simulator.ts` and calls `wallpaperLoops(udid)` before it shuts a simulator down. The simulator must still be on, and xcodebuild shuts down one it started itself, so start it first (`simctl bootstatus <udid> -b`).

## What made it fast

Measured on the app this came from, December 2026:

| | Before | After |
| --- | --- | --- |
| Merge to TestFlight, median of 12 builds | 16.4 min | 8.6 min |
| First commit to merged, 16 pull requests | 15.5 min | 6.9 min |
| Merge checks for an iPhone screen change | about 3.5 min | 8 s |
| Merge checks when everything changed | about 6.5 min | 5 min |

In order of effect:

1. Checks that already passed on the same files aren't run again.
2. The TestFlight agent is an Interactive process, and the merge wakes it.
3. Each lane keeps one warm checkout, so Xcode rebuilds only what changed.
4. Logic lives in a Swift package tested without a simulator.
5. Render tests take the review pictures instead of UI test tours.
6. An iPhone-only merge builds nothing on the web host.
