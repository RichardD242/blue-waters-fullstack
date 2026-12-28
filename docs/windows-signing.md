# signing the windows app: findings

State on 28 December 2026. Nothing here is set up: no service, no certificate, no licence change. Each option needs a decision first.

## what is unsigned

| file | where it comes from | signed |
| --- | --- | --- |
| `Fjord Ranger.exe` | Electron's program, renamed and given our icon by electron-builder | no |
| `resources/atlas/bin/pmtiles.exe` | go-pmtiles 1.31.2, exactly as Protomaps publishes it (sha-256 pinned) | no |

## two different windows checks

- **SmartScreen** warns about downloaded files that few people have run. The user can choose "More info", then "Run anyway".
- **Smart App Control** decides about every program that starts. It asks Microsoft's cloud about the program first. If the cloud isn't sure, a valid signature is needed; an unsigned program is blocked. There is no "run anyway", and unzipping differently doesn't help.

## what was blocked on the test PC

From the Windows code integrity log (event 3077, policy `VerifiedAndReputableDesktop`, which is Smart App Control):

| program | blocked |
| --- | --- |
| `Fjord Ranger.exe` 1.1.0-beta.1, from the public zip | yes, 26 December, several times |
| `Fjord Ranger.exe` from an earlier published build | yes, 25 December |
| `Fjord Ranger 1.0.0.exe` and `Fjord Ranger Setup 1.0.0.exe` | yes, 24 December |
| `pmtiles.exe` | no block in the log. That isn't proof it's allowed: blocked apps never got as far as starting it |

On 28 December Smart App Control was off on this PC. So 1.1.1 has been tested on Windows, but **not with Smart App Control on**. Expect it to block 1.1.1 like 1.1.0.

If Windows refuses to start only `pmtiles.exe`, Atlas says so in plain words, keeps nothing half-made, and maps already saved keep working. This was tested by denying execution through Windows file permissions.

## options

| option | cost | fits today? |
| --- | --- | --- |
| [SignPath Foundation](https://signpath.org/terms.html) | free for open source | not yet, see below |
| [Microsoft Store as MSIX](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) | free; Microsoft signs the package | possible, but a different package format, a Store account and review. Atlas and the profile folder would need testing inside MSIX |
| Azure Artifact Signing | about $9.99 a month | individuals only in the USA and Canada; organisations also in the EU and UK |
| certificate from a CA (OV) | about $150 to 300 a year | yes, worldwide |

A signature that chains to a trusted CA satisfies Smart App Control. It doesn't silence SmartScreen at once: that reputation grows with each release signed by the same publisher. EV certificates no longer skip this.

### signpath foundation: what is missing

- **An open source licence.** The repository has no licence file. SignPath requires an OSI-approved licence for every component, with no proprietary parts. The logos, banners and photos need clear terms too.
- **A "code signing policy"** on the project's page, naming who reviews and who approves releases, and a privacy statement.
- **Multi-factor authentication** for everyone on GitHub and SignPath, and a manual approval for each release.
- The certificate names **SignPath Foundation** as the publisher, not Fjord Ranger.

### pmtiles.exe

- SignPath only signs what the project builds from its own source. Unsigned upstream programs may be included in a signed package, but we may not sign them as ours. SignPath reserves the right to change that.
- So a signed `Fjord Ranger.exe` can still meet a blocked `pmtiles.exe` under Smart App Control. The clean fix is to ask Protomaps to sign its releases; SignPath suggests the same.
- **Watch out:** as soon as a certificate is configured, electron-builder signs every `.exe` in the package, `pmtiles.exe` included. That changes its bytes, so Atlas's checksum would no longer match and Atlas would refuse to run it. Exclude it (`win.signExts`) before any signing is switched on.

## suggested order

1. Decide on a licence for the code and terms for the artwork.
2. Ask Protomaps about signed go-pmtiles releases.
3. Apply to SignPath Foundation, with `pmtiles.exe` excluded from signing.

Until then the release stays an unsigned zip with a published `SHA256SUMS.txt`.
