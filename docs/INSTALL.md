Pick the file for your computer:

| Computer | File |
| --- | --- |
| Windows 10 or 11 | `windows-setup.exe` |
| Mac, Apple silicon or Intel | `mac.dmg` |
| Ubuntu 22.04 or later, Debian 12 or later | `linux.deb` |
| Other Linux from 2022 or later | `linux.AppImage` |

The installers aren't signed with a paid certificate, so Windows and Mac warn you
the first time. Only go past the warning for a file you downloaded from this page.

**Windows.** Open the file. If Windows says it protected your PC, choose More
info, then Run anyway. It installs for your user only and needs no administrator
password.

**Mac.** Open the file and drag money map to Applications. Open it once and close
the warning. Then go to System Settings, Privacy & Security, scroll to Security
and choose Open Anyway. That button is there for about an hour after you try to
open the app.

**Linux.** Install the package with `sudo apt install ./money-map-*-linux.deb`. Or
make the AppImage executable with `chmod +x money-map-*-linux.AppImage` and open
it.

To check a download, compare it with `SHA256SUMS.txt` using `sha256sum` on Linux,
`shasum -a 256` on Mac or `Get-FileHash` in PowerShell.

Your data is a separate file that you choose where to keep, so installing a new
version or removing the app leaves it alone. The app doesn't update itself.
