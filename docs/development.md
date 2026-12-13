# Developing MeteoDial

The Electron main process starts the data service on a loopback port. The renderer, service and bundled case studies all work from the installed payload. Forecasts and current maps require a network connection. City selections and window preferences are stored in the local user profile.

| Command | Result |
|---|---|
| `npm ci` | Install the dependencies pinned in the lockfile |
| `npm start` | Start Electron and its local service |
| `npm test` | Check the data, archives, preferences and release identities |
| `npm run service` | Start just the web interface and data service |
| `npm run build:app` | Build an unpacked Windows x64 application |
| `npm run package` or `npm run dist` | Build the native installer in `installers/` |
| `node scripts/check-archive.mjs` | Verify default comparison fields, point readings and profiles at every archived event focus time offline |
| `node scripts/check-desktop.cjs` | Exercise the hidden desktop app with a temporary profile, including search, forecasts, case playback and archived tracks |

`PORT` sets the standalone service port. `GUANXIANG_CACHE` sets its cache directory. `GUANXIANG_DATA_SERVICE` can point the desktop app to a shared HTTPS data service. The interface and bundled cases still load locally. When proxying to the service, use its listening loopback host and port as the upstream `Host`.

The packaging scripts accept `INNOSETUP_ISCC` for Inno Setup 7.1.0 and `CINNA_ZIG` for Zig 0.15.2. Set `GUANXIANG_TEST_EXE` to run the desktop check against a built executable. The existing `GUANXIANG_` environment variables and Windows application ID also work with MeteoDial. [Windows identity and upgrades](./cinna-windows.md)

## The home screen and time

The home screen and detailed forecast share a weather session for the selected place. Station and forecast requests refresh independently. A new selection cancels the previous session. When a window resumes, the forecast is sliced at the current hour and daily totals use Beijing dates. Overlapping precipitation windows are counted only once. Missing intervals have no inferred amount.

A map opens paused. Forecast and observation controls remember their own selection while the window is open. The map's selected time and the original source time remain separate from the loading target. The typhoon timeline uses actual fix intervals. Returning to an archived event keeps the selected layer, point and view for that session.

The repository includes both approved icon sets. `npm run assets` verifies the PNG and ICO checksums and regenerates the application manifest offline. The optional design-time tools `scripts/cinna-icons.mjs --from <light-dir> <dark-dir>` and `scripts/import-symbols.mjs <asset-dir>` update the approved assets when run with Node.js. The installed app does not contact the asset repository.

## Weather maps and case sources

The live timeline advances hourly through forecast hour 120 and every three hours from 123 to 240. Intermediate hours use the NOAA GFS 0.25° product. Three-hourly slots use GFS 1°, ECMWF IFS 0.25° or the GEFS 0.5° control member. The server checks the inventory, initialization and valid time before accepting a GRIB field. Wind components and the surface pressure used to mask terrain come from the same forecast. All sources share a 1° display grid. When a reference model already places a cell underground, switching models preserves that mask. The client sends the index of the selected display cell.

The upper-air preset starts with the first of 500, 400 and 300 hPa at or below 72% of model surface pressure. The transport preset starts at 850 hPa and requires pressure at or below 90% of surface pressure. The near-surface preset uses 925 hPa from 950 hPa surface pressure upwards and 10 m wind elsewhere. If the preferred field is unavailable at the point across sources, automatic mode tries the next eligible level, or 10 m for near-surface wind. Manual mode keeps the requested level. The source line identifies model substitutions and automatic level changes. Historical case replays keep their original sources.

All 352 disaster overviews cover the full calendar interval in `assets/data/disasters.json` at four-hour steps on Beijing time. Maps, the slider and the reference-point time series use the same UTC instant. NCEP CFSR and CFSv2 provide archived hourly analyses and short forecasts. Each precipitation field sums four consecutive one-hour amounts ending at the displayed time. A separate CPC rain-gauge map retains the source observation date.

Rebuild the national fields with Python, NumPy and the ECMWF ecCodes Python package. Run `python scripts/cfs_archive.py CACHE` to acquire the CFS subsets, then `python scripts/pack-subdaily-disasters.py CACHE` to create the shared month files and per-event evidence. The acquisition can resume from its cache. `--reader dap` uses the public OPeNDAP service without ecCodes. Run `python scripts/pack-cpc-reference.py CPC_CACHE` to build the separate daily observations. The installed app reads a compressed day at a time from the local month files. [CFSR archive](https://gdex.ucar.edu/datasets/d093001/) · [CFSv2 archive](https://gdex.ucar.edu/datasets/d094001/)

The Henan GFS chapter retains hourly forecasts around the peak. The 2008 and 2016 chapters sample hourly ERA5 fields from WeatherBench 2. To rebuild the nine detailed chapters, run `node scripts/prepare-cases.cjs`, `python scripts/prepare-reanalysis.py` and `python scripts/prepare-covers.py`. These Python scripts use NumPy, numcodecs and Pillow. Terra/MODIS composites retain their UTC observation day.

The historical grids and national MODIS images share the extent in `assets/data/archive-domain.json`. Dated local MODIS images retain their original bounds for close-up views and covers. To rebuild the offline basemap, install pyshp and Shapely 2 or later and run `python scripts/prepare-boundaries.py`. It uses the pinned NMC boundary linework and the Natural Earth 1:50m land and coastline files. The separate coastline layer keeps polygon edges at the date line and poles out of the visible shorelines.

The desktop renderer reads the three boundary layers from `basemap-v1.bin`, which the same script generates with the original coordinates at four decimal places and each line's bounds. The case viewer loads regional MODIS detail when the view intersects its footprint at close range. On a new multi-panel layout, fields for one valid time can appear as they arrive. Playback and scrubbing still publish all panels together.

On a cold GFS lookup, a slow inventory request can overlap a second small index from another mirror of the same product. The chosen mirror supplies its own offsets and GRIB ranges. A dedicated Node worker verifies and decodes the GRIB messages while the local HTTP service continues serving the interface and case files.

Run `python scripts/pack-disaster-columns.py CACHE` after building the base CFS archive. It writes the supplemental CFS fields and extends each event's reference-point series. Install NumPy, ecCodes and numcodecs for archive preparation. Next run `python scripts/prepare-pressure-analysis.py ERA_CACHE --workers 12` to add the ERA5 fields and finish the event series. Run `node scripts/prepare-case-profiles.cjs PROFILE_CACHE` to bundle each event's focus-hour ERA5 column. Build caches are local to the maintainer. All national case-map fields and the focus columns ship with the installer. Every original time in each of the nine detailed chapters also has an offline source column at its own reference point.

The time on each panel is the source valid time. The reader checks native coordinates, pressure, units and terrain. The input for the ERA5T period is identified by the published ARCO availability dates, and each monthly file retains its analysis label and source resolution. Auxiliary day blocks use lossless Zstandard compression after quantization. The desktop loads one compressed day at a time. [ERA5 pressure data](https://doi.org/10.24381/cds.bd0915c6) · [ARCO archive](https://github.com/google-research/arco-era5)

Live temperature columns use paired same-cycle model temperature and specific humidity. Above-ground levels depend on the local model surface pressure. Historical detail is read at one 0.25° ERA5 grid cell. The published focus column is bundled; other dates or points can show the offline CFS samples while fetching a finer profile. The parcel calculation retains raw supersaturation in reported relative humidity and bounds wet-bulb temperature at saturation. Vertical gaps over 80 hPa are marked in the display and suppress a numerical zero-crossing depth across that gap. [MetPy wet-bulb reference](https://unidata.github.io/MetPy/latest/api/generated/metpy.calc.wet_bulb_temperature.html)

## Project layout

| Path | Contents |
|---|---|
| `desktop/` | Electron window, tray, preferences and native lifecycle |
| `server/` | Forecasts, station reports, model grids, satellite, radar and cyclone data |
| `ui/` | Local weather, linked map viewer and case studies |
| `assets/data/` | Place index, coastline and case catalogue |
| `assets/cases/` | Historical model grids and satellite observations shipped with the app |
| `installer/inno/` | Cinna installer, artwork, upgrade handling and isolated installer tests |
| `scripts/` | Build, packaging and preparation of the weather archives |

## 本地服务与安装包

独立服务的端口由 `PORT` 设置，缓存目录由 `GUANXIANG_CACHE` 设置。桌面端可通过 `GUANXIANG_DATA_SERVICE` 连接维护者部署的 HTTPS 服务，本机继续提供界面与离线案例。

打包时可用 `INNOSETUP_ISCC` 和 `CINNA_ZIG` 指定已有工具链。`GUANXIANG_TEST_EXE` 可指定需要验证的桌面程序。安装包保存在 `installers/`，内部构建记录位于 `.packaging/`。旧版本的环境变量、Windows 应用标识和用户资料位置仍可用于 MeteoDial。
