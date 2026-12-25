const journalFolder = String.raw`%LOCALAPPDATA%\app.atrium.desktop`;
const machineKey = String.raw`HKLM\SOFTWARE\Atrium\Recovery`;

export function Privacy() {
  return (
    <>
      <p>
        Atrium runs offline without accounts, analytics or telemetry. It reads
        hardware and driver information, game locations, supported settings and
        running game names on this PC. It uses them to prepare your plan and
        avoid changing open games.
      </p>
      <p>
        The setup scan includes your device type. The Monitor page reads
        installed desktop apps, startup entries, driver versions and the names
        of known companion apps. Saved benchmarks and trusted sessions can
        include hardware details, game settings and notes. Atrium saves your
        profile choices, display preference and game detection setting locally.
      </p>
      <p>
        Recovery records in <code>{journalFolder}</code> can include local paths
        and complete copies of the game files Atrium changed. Atrium keeps your
        original settings and the last ten sessions. Removing these files can
        prevent recovery. Changes for every account also save the earlier
        Windows values in <code>{machineKey}</code>. They stay there after an
        undo so earlier backups can still be verified.
      </p>
      <p>
        Atrium exports profiles, benchmarks, snapshots and support reports to
        local files when you ask. Review them before you share them. Signed
        catalogs and recommendations are imported from disk.
      </p>
    </>
  );
}
