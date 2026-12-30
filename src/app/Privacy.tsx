const journalFolder = String.raw`%LOCALAPPDATA%\app.atrium.desktop`;
const machineKey = String.raw`HKLM\SOFTWARE\Atrium\Recovery`;

export function Privacy() {
  return (
    <>
      <p>
        Atrium has no accounts, analytics or telemetry. It reads hardware and
        driver information, game locations, supported settings and running game
        names on this PC. It uses them to prepare your plan and avoid changing
        open games. None of it leaves this PC.
      </p>
      <p>
        Atrium goes online for updates only. When it starts, it asks GitHub
        whether there is a newer version. You can switch that off in Settings.
        Checking for updates and installing one also contact GitHub. Like any
        website, GitHub sees your internet address. Atrium sends its name and
        nothing else about you or this PC. If you install a browser on the
        Playbook page, Windows downloads it from its maker.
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
        local files when you ask. Review them before you share them.
        Recommendations from a technician are imported from disk.
      </p>
    </>
  );
}
