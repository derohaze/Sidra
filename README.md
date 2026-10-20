<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/static/marketing/branding/logo-white.svg">
    <img src="./assets/static/marketing/branding/logo-color.svg" alt="Sidra logo" width="400">
  </picture>
</p>

<p align="center">
  <a href="https://onsidra.com/download">
    <img src="https://img.shields.io/badge/Download-onsidra.com-4641D9" alt="Download" /></a>
  <a href="https://docs.onsidra.com">
    <img src="https://img.shields.io/badge/Docs-docs.onsidra.com-blue" alt="Documentation" /></a>
  <a href="https://onsidra.com/donate">
    <img src="https://img.shields.io/badge/Donate-onsidra.com%2Fdonate-brightgreen" alt="Donate" /></a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-AGPLv3-purple" alt="AGPLv3 License" /></a>
</p>

<p align="center">
  <a href="https://flathub.org/apps/com.onsidra.Sidra">
    <img src="https://dl.flathub.org/assets/badges/flathub-badge-en.svg" alt="Get it on Flathub" height="60" /></a>
</p>

# Sidra

> [!IMPORTANT]
> Bug reports and feature requests have moved to [feedback.onsidra.com](https://feedback.onsidra.com). Sign in with your Sidra account to post, vote and follow updates. GitHub Issues and Discussions are closed. Report security vulnerabilities privately through [onsidra.com/security](https://onsidra.com/security).

Sidra is a free and open source instant messaging and VoIP chat app built for friends, groups, and communities.

<p align="center">
  <img src="https://onsidra.com/static/img/screenshots-desktop-readme-1920w.70cb6ce340007e0a.png" alt="Sidra running side by side on a desktop monitor and a phone" width="640">
</p>

## Download

| Windows | macOS | Linux | Android | iOS |
| --- | --- | --- | --- | --- |
| [Installer (x64)][win-setup-x64] | [Disk image][mac-dmg] | [Flathub][flathub] | [Google Play (beta)][android-play] | [TestFlight][ios-testflight] |
| [Installer (ARM64)][win-setup-arm64] | | [deb (x64)][linux-deb-x64] | [APK (beta)][android-apk] | |
| [Portable (x64)][win-portable-x64] | | [deb (ARM64)][linux-deb-arm64] | [Obtainium (beta)][obtainium] | |
| [Portable (ARM64)][win-portable-arm64] | | [rpm (x64)][linux-rpm-x64] | | |
| | | [rpm (ARM64)][linux-rpm-arm64] | | |
| | | [AppImage (x64)][linux-appimage-x64] | | |
| | | [AppImage (ARM64)][linux-appimage-arm64] | | |
| | | [tar.gz (x64)][linux-targz-x64] | | |
| | | [tar.gz (ARM64)][linux-targz-arm64] | | |

The macOS disk image runs on both Apple silicon and Intel. Windows and Linux need the build matching your processor.

On Linux, prefer a repository over a single file so Sidra updates with the rest of your system.

## Linux package repositories

The package is `sidra` for stable and `sidra-canary` for canary. apt and dnf subscribe to one channel per entry file. pacman and Flatpak serve both from one repository.

### Flatpak

Stable is on [Flathub][flathub], the easiest route on most desktops:

```sh
flatpak install flathub com.onsidra.Sidra
```

Flathub has stable only. To use Sidra's own repository, open [the stable][flatpak-ref] or [the canary][flatpak-canary-ref] reference file and your software manager takes over. Some desktops also accept `flatpak+https://pkgs.onsidra.com/flatpak/sidra.flatpakref` in the address bar.

From a terminal:

```sh
flatpak install https://pkgs.onsidra.com/flatpak/sidra.flatpakref
```

### Debian and Ubuntu

```sh
sudo install -d -m 0755 /etc/apt/keyrings
sudo curl -fsSL -o /etc/apt/keyrings/sidra-archive-keyring.gpg https://pkgs.onsidra.com/keys/sidra-archive-keyring.gpg
sudo curl -fsSL -o /etc/apt/sources.list.d/sidra.sources https://pkgs.onsidra.com/deb/sidra.sources
sudo apt update && sudo apt install sidra
```

For canary, use the canary entry file and package.

```sh
sudo curl -fsSL -o /etc/apt/sources.list.d/sidra-canary.sources https://pkgs.onsidra.com/deb/sidra-canary.sources
sudo apt update && sudo apt install sidra-canary
```

A `.deb` installed from a download only updates once its channel's entry is added.

### Fedora and RHEL

```sh
sudo curl -fsSL -o /etc/yum.repos.d/sidra.repo https://pkgs.onsidra.com/rpm/sidra.repo
sudo dnf install sidra
```

For canary, use the canary entry file and package.

```sh
sudo curl -fsSL -o /etc/yum.repos.d/sidra-canary.repo https://pkgs.onsidra.com/rpm/sidra-canary.repo
sudo dnf install sidra-canary
```

RHEL, Rocky, Alma and CentOS Stream need `sudo dnf install epel-release` first, because their base repositories lack `libXScrnSaver`. Fedora does not.

### Arch Linux

The repository is signed, so pacman needs the key once:

```sh
sudo pacman-key --init
curl -fsSL -o /tmp/sidra-archive-keyring.asc https://pkgs.onsidra.com/keys/sidra-archive-keyring.asc
sudo pacman-key --add /tmp/sidra-archive-keyring.asc
sudo pacman-key --lsign-key 09D01339EE128925F75E675C855C5BDE34D205D2
```

`--lsign-key` is what makes pacman trust it. Then add the repository:

```sh
sudo tee -a /etc/pacman.conf >/dev/null <<'REPO'

[sidra]
SigLevel = Required TrustedOnly
Server = https://pkgs.onsidra.com/arch/$repo/os/$arch
REPO
sudo pacman -Syu sidra
```

Write `$repo` and `$arch` literally. Both are pacman variables, not shell ones, hence the quoted heredoc.

Full setup notes, including canary, are in the [Linux repositories documentation][docs-linux].

## Other ways to run it

- [Open Sidra in a browser](https://web.onsidra.com), no install needed.
- [Host your own instance][docs-selfhost] from this repository.

## Documentation

- [Documentation home][docs]
- [Downloads][docs-downloads]
- [Self-hosting][docs-selfhost]

## License

The source is licensed under the [AGPL-3.0-or-later](./LICENSE) license.

Sidra artwork, such as the logo, icons, badges and default avatars, is
licensed under [CC BY-SA 4.0](./assets/static/LICENSE). Third-party material
keeps its own terms, listed in
[assets/static/THIRD_PARTY_LICENSES.md](./assets/static/THIRD_PARTY_LICENSES.md).

Use of the Sidra name and logo is covered by the
[name and marks policy](./.github/GOVERNANCE.md#name-and-marks).

[win-setup-x64]: https://pkgs.onsidra.com/desktop/stable/win32/x64/latest/setup
[win-setup-arm64]: https://pkgs.onsidra.com/desktop/stable/win32/arm64/latest/setup
[win-portable-x64]: https://pkgs.onsidra.com/desktop/stable/win32/x64/latest/portable
[win-portable-arm64]: https://pkgs.onsidra.com/desktop/stable/win32/arm64/latest/portable
[mac-dmg]: https://pkgs.onsidra.com/desktop/stable/darwin/arm64/latest/dmg
[linux-deb-x64]: https://pkgs.onsidra.com/desktop/stable/linux/x64/latest/deb
[linux-deb-arm64]: https://pkgs.onsidra.com/desktop/stable/linux/arm64/latest/deb
[linux-rpm-x64]: https://pkgs.onsidra.com/desktop/stable/linux/x64/latest/rpm
[linux-rpm-arm64]: https://pkgs.onsidra.com/desktop/stable/linux/arm64/latest/rpm
[linux-appimage-x64]: https://pkgs.onsidra.com/desktop/stable/linux/x64/latest/appimage
[linux-appimage-arm64]: https://pkgs.onsidra.com/desktop/stable/linux/arm64/latest/appimage
[linux-targz-x64]: https://pkgs.onsidra.com/desktop/stable/linux/x64/latest/tar_gz
[linux-targz-arm64]: https://pkgs.onsidra.com/desktop/stable/linux/arm64/latest/tar_gz
[flatpak-ref]: https://pkgs.onsidra.com/flatpak/sidra.flatpakref
[flatpak-canary-ref]: https://pkgs.onsidra.com/flatpak/sidra-canary.flatpakref
[flathub]: https://flathub.org/apps/com.onsidra.Sidra
[android-play]: https://play.google.com/store/apps/details?id=com.onsidra.sidra
[android-apk]: https://github.com/onsidra/flutter_client/releases
[obtainium]: https://obtainium.imranr.dev/
[ios-testflight]: https://testflight.apple.com/join/PKZR6pK9
[docs]: https://docs.onsidra.com
[docs-downloads]: https://docs.onsidra.com/downloads/overview/
[docs-linux]: https://docs.onsidra.com/downloads/linux-repositories/
[docs-selfhost]: https://docs.onsidra.com/operator/get-started/
