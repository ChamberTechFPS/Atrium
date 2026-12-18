# Atrium Windows settings

Start with **Gaming & input**. Add only settings you want to try, review them together, and use **Recovery** to restore saved values. Test one group at a time so you can tell what helped. The app does not measure FPS gains.

A **Caution** entry requires an extra confirmation. **Admin** applies across accounts. **Guide only** entries have no Apply button. Restoring settings cannot recover lost work or data removed by Windows.

The catalog combines [Playbook](https://github.com/ChamberTechFPS/Playbook/tree/dc42205f176bbd24033012e12439ea95b829db65) and [GameOptimizer](https://github.com/ChamberTechFPS/GameOptimizer/tree/b545e8719572d82b19a6312f84648dc86e89614f) by ChamberTechFPS. Each entry identifies the source of its settings. Availability varies with Windows, drivers and permissions.

## Gaming & input

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Windows Game Mode | Ask Windows to prioritize games while you play. | Background work may take longer. Gains depend on the game. | Your account · Next game | GameOptimizer + Playbook |
| Automatic Game Mode detection | Allow Windows to recognize games and use Game Mode automatically. | Some games may still need to be identified by Windows. | Your account · Next game | Playbook · 4-registry.yml |
| Windowed game optimizations | Lower display delay for supported DirectX 10 and 11 games in a window or borderless mode. | Some older games may flicker. This leaves your HDR and variable refresh choices alone. | Your account · Next game | Playbook · Enable-WindowedGameOptimizations.ps1 |
| GPU scheduling | Let a supported graphics card manage more of its own work. Some frame generation features need this. | An unsupported driver can ignore it. Check for stutter or instability after restarting. | Admin · Restart | GameOptimizer + Playbook |
| Game scheduling priority | Give games that use Windows multimedia scheduling more CPU priority. | Background audio or streaming may suffer. Games that skip this scheduler may see no change. | Admin · Restart | GameOptimizer + Playbook |
| Foreground CPU boost | Favor the active window when Windows shares CPU time. | Streaming, voice chat or other background apps may become less responsive. | Admin · Restart | GameOptimizer + Playbook |
| Disable mouse acceleration | Make pointer movement more predictable in Windows and games that use its pointer settings. | Your desktop aim will feel different. Games using raw mouse input may be unaffected. | Your account · Sign out | GameOptimizer + Playbook |
| Disable Game Bar recording | Avoid recording overhead if you never save Windows gameplay clips. | You lose background clips for this account. Keep recording if you use it. | Your account · Next game | GameOptimizer + Playbook |
| Block game recording for all users **△ Caution** | Prevent Windows game recording across accounts on a shared PC. | Other users also lose Game Bar recording. Leave this off to keep their preferences. | Admin · Restart | GameOptimizer + Playbook |
| Disable the Game Bar controller shortcut | Avoid opening the overlay when you press the controller’s Xbox button. | That button no longer opens Game Bar. | Your account · Sign out | Playbook · 4-registry.yml |

## Desktop & input

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Instant menus | Open submenus as soon as you hover over them. | Accidental hovers can open menus. This changes desktop behavior only. | Your account · Sign out | GameOptimizer + Playbook |
| Reduce window animations | Skip the animation when you minimize or restore a window. | The transition may feel abrupt. This has no direct effect on game FPS. | Your account · Sign out | Playbook · 4-registry.yml |
| Simplify Windows effects | Reduce desktop animations and visual effects. | Changes several visual preferences together, including cues you may rely on. | Your account · Sign out | Playbook · 4-registry.yml |
| Align taskbar to the left | Put Start and pinned apps at the left edge. | Changes where you reach for icons. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Hide Task View on the taskbar | Make room for pinned games by hiding this shortcut. | Use Win + Tab to switch desktops. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Hide Search on the taskbar | Make room for pinned games by hiding this shortcut. | Press the Windows key and type to search. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Hide Widgets on the taskbar | Make room for pinned games by hiding this shortcut. | Glanceable widgets disappear from the taskbar. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Hide Chat on the taskbar | Make room for pinned games by hiding this shortcut. | Open messaging from Start instead. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Hide Copilot on the taskbar | Make room for pinned games by hiding this shortcut. | The app may still be installed. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Show file extensions | See the difference between a settings file and an executable. | Renaming the extension can change how the file opens. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Show hidden files | Find hidden game configuration folders more easily. | You may see files normally hidden to prevent accidental edits. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Open Explorer at This PC | Get straight to your drives when looking for game folders. | Home and recent files take an extra click. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Classic right-click menu | Reach older Explorer commands without an extra click. | Newer shell commands can disappear. Windows updates may ignore this setting. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Skip the decorative lock screen | Show the sign-in prompt sooner on supported editions. | Hides lock screen widgets and images for all accounts. Sign-in is still required. | Admin · Restart | Playbook · 8-configure-windows.yml |
| Disable Sticky Keys shortcut **△ Caution** | Avoid prompts triggered by pressing Shift five times while playing. | Resets other preferences for Sticky Keys. Keep your settings if you rely on this feature. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Disable Toggle Keys shortcut **△ Caution** | Avoid prompts triggered by holding Num Lock while playing. | Resets other preferences for Toggle Keys. Keep your settings if you rely on this feature. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Disable Filter Keys shortcut **△ Caution** | Avoid prompts triggered by holding right Shift while playing. | Resets other preferences for Filter Keys. Keep your settings if you rely on this feature. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Windows dark mode | Use a darker interface for Windows and supported apps. | Some apps ignore the theme or become harder to read. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Disable transparency | Use solid backgrounds for easier reading. | The desktop loses its translucent effects. | Your account · Sign out | Playbook · 8-configure-windows.yml |
| Disable Snap Assist | Avoid suggestions after placing a window beside a game. | You will need to arrange neighboring windows yourself. | Your account · Sign out | Playbook · 8-configure-windows.yml |

## Privacy & suggestions

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Limit Windows diagnostic data | Request the lowest diagnostic level allowed by this Windows edition. | Required diagnostics may still be sent. Support has less data for troubleshooting. | Admin · Restart | Playbook · 5-privacy.yml |
| Reduce diagnostic logging | Stop two Windows telemetry logging sessions from starting at boot. | Reduces information available to troubleshoot issues. | Admin · Restart | Playbook · 5-privacy.yml |
| Turn off the advertising ID | Limit personalized ads based on this Windows account. | Ads can still appear. | Your account · Sign out | Playbook · 5-privacy.yml |
| Stop tracking app launches | Limit the app usage history Windows uses for suggestions. | Frequently used apps may be harder to find. | Your account · Sign out | Playbook · 5-privacy.yml |
| Limit activity history | Turn off the activity feed and publishing of activity records. | Cross-device activity features may stop working. | Admin · Restart | Playbook · 5-privacy.yml |
| Disable legacy Copilot for all users | Apply the Windows Copilot policy across this PC. | May not affect the standalone Copilot app. Other accounts lose the integrated feature. | Admin · Restart | Playbook · 5-privacy.yml |
| Disable legacy Copilot for this account | Hide the integrated assistant where the policy is supported. | Newer standalone Copilot apps may ignore this policy. | Your account · Sign out | Playbook · 5-privacy.yml |
| Disable Recall snapshots **△ Caution** | Prevent Recall from saving screen snapshots on compatible PCs. | You cannot search past screen activity. Existing snapshots may be removed by Windows. | Admin · Restart | Playbook · 5-privacy.yml |
| Disable Click to Do | Remove screen-based AI quick actions on supported devices. | Text and image shortcuts from Click to Do become unavailable. | Admin · Restart | Playbook · 5-privacy.yml |
| Hide web suggestions in Start | Keep Windows search focused on local results. | You may need to search the web separately. | Your account · Sign out | Playbook · 5-privacy.yml |
| Hide Start recommendations | Reduce promotional suggestions in Start. | You may miss useful recommendations. | Your account · Sign out | Playbook · 5-privacy.yml |
| Reduce Start account prompts | Show fewer account notifications in the Start menu. | Some account reminders may be less visible. | Your account · Sign out | Playbook · 5-privacy.yml |
| Block apps from using Windows AI models | Limit access to system text and image generation features. | Apps relying on these models may lose features. | Admin · Restart | Playbook · 5-privacy.yml |
| Limit typing personalization | Restrict learning from typed words, handwriting and contacts. | Suggestions and handwriting recognition may be less accurate. | Your account · Sign out | Playbook · 5-privacy.yml |
| Disable device search history | Keep recent queries out of personalized search. | You lose recent search suggestions. | Your account · Sign out | Playbook · 5-privacy.yml |
| Disable cloud search | Exclude Microsoft and work account results from Windows Search. | Online files and work results may be harder to find. | Your account · Sign out | Playbook · 5-privacy.yml |
| Stop suggested apps | Reduce suggested apps and silent promotional installs. | You may miss app recommendations. | Your account · Sign out | Playbook · 5-privacy.yml |
| Reduce Windows tips and ads | Cut down on setup suggestions, promotions and tips. | New Windows features may be less discoverable. | Your account · Sign out | Playbook · 5-privacy.yml |
| Hide lock screen tips | Reduce promotional overlays on the lock screen. | You lose Spotlight tips and information. | Your account · Sign out | Playbook · 5-privacy.yml |
| Block telemetry programs | The Playbook attempts to prevent three diagnostic programs from running. | This can disrupt compatibility checks. Atrium leaves executable redirection untouched. | Guide only | Playbook · 5-privacy.yml |
| Telemetry domain block list | The Playbook blocks six diagnostic domains using the hosts file. | Shared endpoints may also serve troubleshooting tools. Atrium does not edit the hosts file. | Guide only | Playbook · Update-HostsTelemetryBlocks.ps1 |

## Power & performance

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Disable power throttling | Let background processes use more of the CPU when busy. | Battery drain, temperatures and competition with games can increase. | Admin · Restart | Playbook · 1-power.yml |
| Clear the old USB suspend override | Return global USB power behavior to the active plan. | Some USB devices may sleep again. | Admin · Restart | Playbook · 1-power.yml |
| Keep more system code in memory **△ Caution** | Reduce paging of some Windows components on systems with at least 8 GB of memory. | Leaves less memory available for games and can worsen memory pressure. | Admin · Restart | Playbook · 4-registry.yml |
| Keep USB devices awake | Avoid idle power transitions for USB devices. | Connected devices can draw more power. | Admin · Current plan | Playbook · Set-ChamberPowerPlan.ps1 |
| Reduce PCI Express power saving | Avoid power transitions on the graphics and expansion bus. | Can increase idle heat and power draw. | Admin · Current plan | Playbook · Set-ChamberPowerPlan.ps1 |
| Performance CPU limits | Request full minimum and maximum CPU performance and keep cores available on AC power. | Can increase heat and fan noise. Skipped on multi-chip X3D processors with more than eight cores. | Admin · Current plan | Playbook · Set-ChamberPowerPlan.ps1 |
| Keep the screen awake | Avoid screen blanking while plugged in. | Static images increase OLED wear. This conflicts with the five-minute OLED option. | Admin · Current plan | Playbook · Set-ChamberPowerPlan.ps1 |
| Prevent automatic sleep | Keep long downloads and unattended tasks running on AC power. | The computer stays awake until you put it to sleep. | Admin · Current plan | Playbook · Set-ChamberPowerPlan.ps1 |
| Keep disks awake | Avoid spin-up delays on hard drives while plugged in. | Increases energy use. SSDs may see little benefit. | Admin · Current plan | Playbook · Set-ChamberPowerPlan.ps1 |
| Five-minute OLED timeout | Turn the screen off after five idle minutes on AC and battery to reduce static image exposure. | The screen may turn off while reading. This conflicts with keeping the screen awake. | Admin · Current plan | Playbook · 8-configure-windows.yml |
| Auto-hide the taskbar | Reduce static elements on OLED screens. | Move the pointer to the screen edge to see pinned apps. | Your account · Immediate | Playbook · Enable-OledSafety.ps1 |
| Disable Fast Startup | Allow a fresh driver start after shutdown while retaining hibernation. | Booting after shutdown can take longer. | Admin · Shutdown | Playbook · Set-ChamberPowerPlan.ps1 |
| Chamber power plan and hibernation | The setup script creates a separate power plan and turns off hibernation on desktops. | Replacing an existing plan could erase custom settings. Atrium adjusts the active plan above and keeps hibernation available. | Guide only | Playbook · Set-ChamberPowerPlan.ps1 |
| Boot options | The Playbook changes how processors keep time at startup, hides the boot animation and skips the boot menu delay. | These settings can complicate recovery or choosing another operating system. Atrium leaves the boot configuration intact. | Guide only | Playbook · 2-bcd.yml |
| Last-access timestamps | The Playbook reduces file metadata updates on NTFS drives. | Tools relying on access dates can lose information that undo cannot reconstruct. | Guide only | Playbook · 4-registry.yml |
| Shorter service shutdown **△ Caution** | Wait 1.5 seconds for services at shutdown. | Services may have insufficient time to save data. | Admin · Restart | Playbook · 4-registry.yml |
| Earlier frozen app detection | Mark apps as unresponsive after two seconds. | Busy apps can look frozen when they are still working. | Your account · Sign out | Playbook · 4-registry.yml |
| Shorter app shutdown **△ Caution** | Wait two seconds for apps at sign-out. | Slow apps may not finish saving. | Your account · Sign out | Playbook · 4-registry.yml |
| Auto-close unresponsive apps **△ Caution** | Reduce shutdown prompts for stuck apps. | Unsaved work may be lost. Restoring the setting cannot recover lost work. | Your account · Sign out | Playbook · 4-registry.yml |

## Network & updates

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Remove multimedia network throttling | Lift the Windows multimedia packet cap where it applies. | CPU load can rise under heavy traffic. Lower ping is not guaranteed. | Admin · Restart | GameOptimizer + Playbook |
| Clear legacy TCP delay overrides | Remove two global overrides that can interfere with Windows defaults. | Existing custom network tuning will change. | Admin · Restart | Playbook · 4-registry.yml |
| Reset socket buffer overrides | Allow Windows to choose send and receive buffer sizes. | Network behavior may change for tuned applications. | Admin · Restart | Playbook · 4-registry.yml |
| Disable peer update sharing | Download updates without sharing update data with other PCs. | Other devices may need to download more data directly. | Admin · Restart | Playbook · 5-privacy.yml |
| Limit automatic driver searches **△ Caution** | Reduce unwanted driver replacements where Windows honors this option. | You may need to find drivers yourself. This does not block every driver update. | Admin · Restart | Playbook · 4-registry.yml |
| Restore automatic maintenance | Remove the old setting that prevents Windows maintenance. | Background maintenance may use resources when the PC is idle. | Admin · Restart | Playbook · 4-registry.yml |
| Restore TCP auto-tuning | Let Windows adjust how much data it receives at once. This may help downloads on fast connections. | Overrides custom network tuning. Older routers may struggle with larger transfers. | Admin · New connections | Playbook · 9-network.yml |
| Disable TCP congestion notifications | May help connections through older network equipment that mishandles these signals. | Compatible networks lose an early warning when busy. Lower ping is not guaranteed. | Admin · New connections | Playbook · 9-network.yml |
| Automatic Windows updates | The optional Playbook policy stops automatic updates so you can choose when to install them. | Missing patches can expose the PC. Use Windows Update to schedule a restart instead. | Guide only | Playbook · 7-security.yml |

## Background apps

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Limit background Store apps | Reduce activity from closed Store apps. | Mail, Phone Link and other apps can stop syncing or sending notifications. | Admin · Restart | Playbook · 5-privacy.yml |
| Disable Edge startup boost | Avoid preloading Edge when you sign in. | Edge can open more slowly and show a managed settings notice. | Admin · Next launch | Playbook · 5-privacy.yml |
| Close Edge background processes | Reduce Edge activity after its last window closes. | Extensions and notifications may stop until you reopen Edge. | Admin · Next launch | Playbook · 5-privacy.yml |
| Lower search indexing priority | Let other work go first while Windows builds its search index. | Search results may take longer to update. | Admin · Restart | Playbook · 9-network.yml |
| Restore shell process priorities | Remove old priority overrides for the Windows interface and app broker. | Custom priorities for those processes will be lost until restored. | Admin · Restart | Playbook · 9-network.yml |
| Lower compatibility check priority | Give foreground tasks priority over the compatibility scan. | Windows compatibility checks may take longer to finish. | Admin · Restart | Playbook · 9-network.yml |
| Lower crash reporting priority | Let other work go first while Windows handles an app crash. | Crash reporting can take longer. | Admin · Restart | Playbook · 9-network.yml |
| OneDrive removal and setup | The Playbook removes OneDrive and its setup startup entry. | Cloud-only files can become inaccessible locally. Check sync and backups before using Installed apps to uninstall. | Guide only | Playbook · 6-debloat.yml |
| Preinstalled app cleanup | Use Installed apps to remove unused apps from the Playbook list. This can free storage. | App data may be lost. Reinstallation can require the Store. Review each app before uninstalling. | Guide only | Playbook · Invoke-BalancedDebloat.ps1 |
| Xbox app cleanup | The optional Xbox list removes the launcher and overlay components. | Game Pass, sign-in, recording and cloud saves may stop working. Reinstallation may require the Store. | Guide only | Playbook · Invoke-BalancedDebloat.ps1 |

### Preinstalled app cleanup

- Outlook for Windows
- Solitaire and casual games
- Microsoft Teams consumer app
- Clipchamp
- Microsoft Copilot app
- Widgets and web experience
- Phone Link
- Bing and MSN apps
- Feedback Hub and Get Help
- Media apps
- Family, People, and To Do
- Power Automate, Whiteboard, and Maps
- Office hub and extra productivity apps
- Spotify
- Dev Home
- LinkedIn and Skype
- Cortana and Mixed Reality Portal
- Sticky Notes
- Alarms and Clock
- Quick Assist

### Xbox app cleanup

- Xbox app and Game Pass app
- Xbox overlays and identity providers

## Services

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Disable Diagnostic tracking **△ Caution** | Reduce background diagnostics. | Windows support will have less usage data. | Admin · Restart | Playbook · 3-services.yml |
| Disable Windows error reporting **△ Caution** | Reduce activity after application crashes. | You lose automatic error reports and some troubleshooting information. | Admin · Restart | Playbook · 3-services.yml |
| Disable Diagnostics collector **△ Caution** | Avoid background diagnostic collection. | Developer profiling tools may stop working. | Admin · Restart | Playbook · 3-services.yml |
| Disable Device management messaging **△ Caution** | Skip work or school device messages on a personal PC. | Workplace or school management may break. | Admin · Restart | Playbook · 3-services.yml |
| Disable Windows Insider **△ Caution** | Skip Insider preview support. | You may stop receiving Insider preview builds. | Admin · Restart | Playbook · 3-services.yml |
| Disable Windows Search **△ Caution** | Reduce disk usage from indexing. | File and Outlook searches may slow down or miss results. | Admin · Restart | Playbook · 3-services.yml |
| Disable SysMain **△ Caution** | Avoid preloading apps you rarely use. | Frequently used apps may load more slowly. | Admin · Restart | Playbook · 3-services.yml |
| Disable Media sharing **△ Caution** | Stop legacy media library sharing. | Other devices may no longer see your media. | Admin · Restart | Playbook · 3-services.yml |
| Disable Touch keyboard and handwriting **△ Caution** | Skip input components on desktops without touch. | Touch, pen and on-screen input can stop working. | Admin · Restart | Playbook · 3-services.yml |
| Disable Downloaded maps **△ Caution** | Prevent offline map maintenance. | Offline maps may become outdated or unavailable. | Admin · Restart | Playbook · 3-services.yml |
| Disable Program compatibility assistant **△ Caution** | Avoid background checks for older programs. | Older games may lose automatic compatibility fixes. | Admin · Restart | Playbook · 3-services.yml |
| Disable Remote Registry **△ Caution** | Limit remote registry administration. | Remote IT tools may stop working. | Admin · Restart | Playbook · 3-services.yml |
| Disable Telephony **△ Caution** | Avoid legacy phone support. | Some calling software or VPN connections may fail. | Admin · Restart | Playbook · 3-services.yml |
| Disable Fax **△ Caution** | Skip unused fax support. | Windows fax features stop working. | Admin · Restart | Playbook · 3-services.yml |
| Disable Retail demo **△ Caution** | Prevent retail demonstration features. | Retail demo mode will not work. | Admin · Restart | Playbook · 3-services.yml |
| Disable Xbox sign-in **△ Caution** | Avoid Xbox sign-in activity if you never use Xbox services. | Xbox and Game Pass sign-in can fail. | Admin · Restart | Playbook · 3-services.yml |
| Disable Xbox game saves **△ Caution** | Avoid background syncing when you don’t play Xbox games. | Cloud saves may fall out of date. | Admin · Restart | Playbook · 3-services.yml |
| Disable Xbox networking **△ Caution** | Stop Xbox networking support. | Xbox multiplayer and party chat may fail. | Admin · Restart | Playbook · 3-services.yml |
| Disable Xbox accessory management **△ Caution** | Avoid Xbox accessory background activity. | Controller configuration and firmware updates may fail. | Admin · Restart | Playbook · 3-services.yml |
| Disable Gaming Services **△ Caution** | Keep Game Pass services from starting if you only play outside the Microsoft Store. | Store and Game Pass games may stop launching. | Admin · Restart | Playbook · 3-services.yml |

## Scheduled tasks

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Disable Compatibility appraiser | Reduce scheduled app compatibility scans. | Windows may miss upgrade or app compatibility issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable Program inventory | Avoid inventory refreshes for installed software. | Windows may miss upgrade or app compatibility issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable Compatibility patch database | Reduce scheduled searches for compatibility fixes. | Windows may miss upgrade or app compatibility issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable Compatibility backup | Avoid this scheduled application backup task. | Windows may miss upgrade or app compatibility issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable Experience improvement reports | Reduce background usage reports. | Windows will receive less information for diagnosing issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable USB experience reports | Limit collection of USB usage data. | Windows will receive less information for diagnosing issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable Disk diagnostic data collection | Reduce scheduled reports on drive behavior. | Less drive information is available when investigating faults. | Admin · Next run | Playbook · 3-services.yml |
| Disable Windows feedback prompts | Reduce Windows requests for feedback. | Windows will receive less information for diagnosing issues. | Admin · Next run | Playbook · 3-services.yml |
| Disable Scenario feedback prompts | Skip extra feedback requests after feature changes. | Windows will receive less information for diagnosing issues. | Admin · Next run | Playbook · 3-services.yml |

## Windows security

| Setting | Benefit | Risk or limitation | Scope and timing | Source |
| --- | --- | --- | --- | --- |
| Enable virtualization-based security **△ Caution** | Ask Windows to isolate sensitive system functions using virtualization. | Requires compatible firmware and hardware. Some drivers or older virtual machines may conflict. | Admin · Restart | GameOptimizer |
| Enable Memory Integrity **△ Caution** | Ask Windows to check kernel code in an isolated environment. | Incompatible drivers can stop devices or Windows from starting. Check Windows Security for incompatible drivers first. | Admin · Restart | GameOptimizer |
| Disable virtualization protections | The optional Playbook setting targets legacy driver compatibility. | Reduces kernel protection and can prevent some competitive games from launching. Atrium keeps these protections in place. | Guide only | Playbook · 7-security.yml |
| Turn off Smart App Control | The Playbook option allows more unfamiliar applications to run. | This removes an application safety check and can be hard to reverse. Atrium leaves it untouched. | Guide only | Playbook · 7-security.yml |
| Restore Windows antivirus policies | The Playbook removes older policy overrides intended to turn off protection. | These policies can be managed or protected. Inspect protection status in Windows Security. | Guide only | Playbook · 7-security.yml |
| Turn off device encryption | The setup option simplifies access when moving a disk between machines. | Files on a lost or stolen drive may be exposed. Atrium does not decrypt disks. | Guide only | Playbook · 7-security.yml |
