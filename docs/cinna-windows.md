# Cinna Windows conventions

MeteoDial follows the Windows shell used by NetworkToolbox and LanDrop. The project keeps its window metrics in `desktop/window-shell.json`. The 44 DIP title bar links back to the home screen and reserves space for the native window buttons. The three main entries open weather maps, typhoon monitoring and disaster replays. The map workspace has its own top toolbar. Weather maps keep their scientific colour scales and show the source and valid time.

The pressure dial and cloud mark uses the 05 light and 08 dark application icons. The title bar, window and tray follow the selected theme. Windows shortcuts point at a versioned light ICO. The character portrait appears in Settings. `installer/inno/ui` contains the native installer interface. Inno Setup 7.1.0 handles file installation, cancellation and rollback.

## Windows upgrades

MeteoDial was named Guanxiang through version 0.2.0. The installer keeps the application ID `org.guanxiang.weather`, the executable name `Guanxiang.exe` and the user profile under `%APPDATA%\观象`. New installations use a MeteoDial program folder. An upgrade follows the registered installation directory and the user's shortcut choices.

0.1.0 used an NSIS uninstall entry and a Chinese Start menu link. 0.2.0 used the Inno entry and Guanxiang links. The installer verifies the old directory and link targets before migrating an owned shortcut. A successful installation writes the new entries. Cancelling an upgrade restores replaced program files through the Inno transaction and rollback journal.

## 系列约定与历史版本

窗口尺寸由 `desktop/window-shell.json` 统一维护。首页以时次表盘为中心，窗口与托盘使用成对的浅色、深色图标。气压计角色图保留在设置页。安装程序沿用系列的原生场景、安装设置抽屉和事务回退流程。

从 Guanxiang 0.2.0 或更早版本升级时，安装器沿用登记目录、应用标识与用户资料，按原来的选项迁移快捷方式。全新安装使用 MeteoDial 文件夹。内部可执行文件沿用 `Guanxiang.exe`，便于已有启动入口和维护命令继续工作。

[主窗实图](./previews/weather-home.png) · [安装界面预览](./previews/installer-home.png)（使用示例目录）
