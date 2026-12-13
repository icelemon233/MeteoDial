<p align="center"><img src="./assets/brand/app-icon-256.png" width="88" alt="MeteoDial"></p>

<h1 align="center">MeteoDial</h1>
<p align="center">English | <a href="./README.zh-CN.md">简体中文</a></p>

MeteoDial (观象) is a Windows weather app by Cinna. Check a local station reading, turn the 24-hour dial to a forecast hour, then open a weather map for that time. The app also includes historical typhoon tracks and offline replays of major weather events in China.

[Download for Windows x64](https://github.com/icelemon233/MeteoDial/releases/latest) · [Run from source](#run-from-source)

<img src="./docs/previews/weather-home.png" width="960" alt="MeteoDial showing a station reading, an hourly forecast and the time dial">

The Windows x64 installer includes the historical archive. Download both parts of the same release to one folder and open `.7z.001` in 7-Zip. Extract the installer before running it. Upgrades retain the registered folder, shortcuts and preferences.

## Local weather

Press **Ctrl+K** to search 3,641 cities, counties and districts by name or pinyin. **使用我的位置** (Use my location) matches coordinates against the bundled directory on your device. Click the station name for the source, distance and observation time. If a national station report is missing, MeteoDial checks the official city observation for the same station ID and then nearby aviation reports. The city product shows its update time. When no suitable report is available, the temperature is labeled as a grid forecast.

Choose an hour below the temperature or drag the dial. **回到现在** returns to the current hour. **详细预报** shows up to 48 hours of data and a ten-day outlook. Click a point on a chart or select a day and an hour to open the corresponding map. When the exact frame is unavailable, the map identifies the nearest published time.

## Weather maps and replays

**天气图** opens with a 16:9 map of China. Switch between model forecasts and observed imagery at the top. The map stays on the selected frame until you start playback. Switch to two or four panels to compare upper-air patterns, lower-level transport and near-surface wind at the same valid time. Forecasts advance hourly through day five and every three hours through day ten. The speed selector at the right of the timeline remembers your choice from 0.25× to 4×. Drag to pause and preview the map, release for full detail, or use the arrow keys to step through individual frames. At three-hourly slots, ECMWF IFS and the NOAA GEFS control forecast can fill a missing GFS field at the same initialization and valid time. Each panel identifies its field and source. Gray cells mark a pressure surface at or below model terrain.

Choose **分层联读** to place circulation, transport wind, humidity and surface temperature side by side. Selecting a point on a plateau recalculates the pressure levels for that grid cell and time. **温湿廓线** shows the temperature and wet-bulb profiles above terrain, including resolvable warm and cold layers. Every disaster includes the surface-to-300 hPa ERA5 column at its reference point and focus hour. All nine detailed chapters include this column at every original time step. At other overview points and times, opening a profile displays the offline CFS samples and fetches a finer ERA5 column when connected.

**台风监测** shows current and recent cyclones. Use the time slider to follow the reported positions, or switch to **历史最佳路径** to replay an archived track by year and storm. Forecast positions are shown at the latest applicable fix.

**重大灾害分析** covers 352 events in China since 2001. Select **含专题** to find events with detailed chapters. The offline national replay advances in continuous four-hour steps on Beijing time. Select a date and hour to compare the fields and the four-hour model precipitation ending at that time. The reference-point chart and the description of local atmospheric conditions follow the displayed frame. A separate map shows daily gauge-based precipitation. The 2021 Henan flood chapter also has hourly forecasts around the peak.

<img src="./docs/previews/henan-replay.png" width="960" alt="Four fields in the Henan rainstorm replay at the same valid time">

## Run from source

The interface is in Simplified Chinese. The desktop installer includes Electron and targets Windows x64, starting with Windows 10 build 19041. For development, install Node.js 24 or later and run the following commands in the project directory.

```sh
npm ci
npm start
```

`npm test` runs the tests. `npm run service` starts the local web app at `http://127.0.0.1:4173`. `npm run package` builds the Cinna Windows installer with Inno Setup 7.1.0 and Zig 0.15.2. Optional service and build settings are documented in the [development notes](./docs/development.md).

MET Norway supplies the hourly forecast. The local weather page also shows CMA city observations and day/night forecasts, provincial warning bulletins, and recent national-station reports from CMA WIS2 and Q-Weather.info. Weather maps include original NMC radar mosaics and individual radar images, Fengyun-4B cloud imagery, and surface and upper-air analyses. [Data sources and attribution](./assets/NOTICE.txt)
