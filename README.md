<img src="https://gw.alipayobjects.com/zos/antfincdn/R8sN%24GNdh6/language.svg" width="18"> English | [中文](https://github.com/antvis/Sive/blob/main/README.zh-CN.md)

<p align="center">
  <a href="https://sive.antv.vision">
    <img width="128" src="./assets/sive.svg">
  </a>
</p>

<h1 align="center">🪼 Sive, See it Live, Share it Real.</h1>

<div align="center">

[![Website](https://img.shields.io/badge/website-sive.antv.vision-1f6feb)](https://sive.antv.vision)
[![Download](https://img.shields.io/badge/download-Releases-2ea44f)](https://github.com/antvis/Sive/releases)
[![build](https://github.com/antvis/Sive/actions/workflows/build.yml/badge.svg)](https://github.com/antvis/Sive/actions/workflows/build.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

An AI-powered **desktop workbench** for data management and analysis, built by the [AntV](https://github.com/antvis) team at Ant Group on top of [AVA](https://github.com/antvis/AVA). With local storage, 15+ data sources, and natural language conversations, it takes you from data understanding and analysis to chart visualization — making every insight instantly visible.

<p align="center">
  <img width="900" src="./assets/sive-app.jpg" alt="Sive desktop workbench">
</p>

## ✨ Core Features

<table width="100%">
  <tr>
    <td width="33%" valign="top">
      <h3>🔌 Multi-source Analysis</h3>
      <p>Join data from files and databases in a <strong>single query</strong>.</p>
      <a href="https://ava.antv.vision/zh/documentation/data/sources/#connect-multiple-sources">Connect multiple sources →</a>
    </td>
    <td width="33%" valign="top">
      <h3>🔎 Traceable Analysis</h3>
      <p>Inspect the <strong>query and execution result</strong> behind every answer.</p>
      <a href="https://ava.antv.vision/zh/documentation/analysis/overview/">Trustworthy analysis →</a>
    </td>
    <td width="33%" valign="top">
      <h3>📊 Smart Visualization</h3>
      <p>Generate charts that fit your <strong>question and data</strong>.</p>
      <a href="https://ava.antv.vision/zh/documentation/visualization/overview/">Visualization →</a>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <h3>💻 Secure Local Execution</h3>
      <p>Choose where analysis runs and which model service to use. Everything executes locally, with no data leakage.</p>
      <a href="https://ava.antv.vision/zh/documentation/engines/overview/">Execution engines →</a>
    </td>
    <td width="33%" valign="top">
      <h3>🎯 Public Benchmarks</h3>
      <p>Measure accuracy against <strong>reference answers</strong> under publicly documented test conditions.</p>
      <a href="https://ava.antv.vision/zh/documentation/reference/benchmarks/">Benchmarks →</a>
    </td>
    <td width="33%" valign="top">
      <h3>🤖 Agent Integration</h3>
      <p>Agents handle reasoning; <strong>AVA executes</strong> the data analysis workflow.</p>
      <a href="https://ava.antv.vision/zh/documentation/agent-skill/">Agent integration →</a>
    </td>
  </tr>
</table>

## 🔌 Connect Your Data

Sive's data sources are provided entirely by AVA v4. The following data sources are currently supported, and contributions are welcome.

<table width="100%">
  <tr>
    <td align="center" width="12.5%"><img src="./assets/logos/csv.svg" width="32" height="32" alt="CSV" /><br />CSV</td>
    <td align="center" width="12.5%"><img src="./assets/logos/json.svg" width="32" height="32" alt="JSON" /><br />JSON</td>
    <td align="center" width="12.5%"><img src="./assets/logos/parquet.svg" width="32" height="32" alt="Parquet" /><br />Parquet</td>
    <td align="center" width="12.5%"><img src="./assets/logos/excel.svg" width="32" height="32" alt="Excel" /><br />Excel</td>
    <td align="center" width="12.5%"><img src="./assets/logos/text.svg" width="32" height="32" alt="Text" /><br />Text</td>
    <td align="center" width="12.5%"><img src="./assets/logos/feishu-bitable.svg" width="32" height="32" alt="Feishu Bitable" /><br />Feishu Bitable</td>
    <td align="center" width="12.5%"><img src="./assets/logos/tencent-docs.svg" width="32" height="32" alt="Tencent Docs" /><br />Tencent Docs</td>
    <td align="center" width="12.5%"><img src="./assets/logos/github.svg" width="32" height="32" alt="GitHub" /><br />GitHub</td>
  </tr>
  <tr>
    <td align="center"><img src="./assets/logos/sqlite.svg" width="32" height="32" alt="SQLite" /><br />SQLite</td>
    <td align="center"><img src="./assets/logos/mysql.svg" width="32" height="32" alt="MySQL" /><br />MySQL</td>
    <td align="center"><img src="./assets/logos/postgresql.svg" width="32" height="32" alt="PostgreSQL" /><br />PostgreSQL</td>
    <td align="center"><img src="./assets/logos/sql-server.svg" width="32" height="32" alt="SQL Server" /><br />SQL Server</td>
    <td align="center"><img src="./assets/logos/mongodb.svg" width="32" height="32" alt="MongoDB" /><br />MongoDB</td>
    <td align="center"><img src="./assets/logos/supabase.svg" width="32" height="32" alt="Supabase" /><br />Supabase</td>
    <td align="center"><img src="./assets/logos/clickhouse.svg" width="32" height="32" alt="ClickHouse" /><br />ClickHouse</td>
    <td align="center"><img src="./assets/logos/snowflake.svg" width="32" height="32" alt="Snowflake" /><br />Snowflake</td>
  </tr>
  <tr>
    <td align="center" width="12.5%"><img src="./assets/logos/seekdb.png" width="32" height="32" alt="seekdb" /><br />seekdb</td>
    <td align="center" width="12.5%"><img src="./assets/logos/mcp.svg" width="32" height="32" alt="MCP" /><br />MCP</td>
  </tr>
</table>

> [!TIP]
> **Missing a data source you need? 💡🛠️**
>
> **[💬 Open an Issue](https://github.com/antvis/AVA/issues/new/choose)** · **[🛠️ Submit a Pull Request](https://github.com/antvis/AVA/compare)**

## 📥 Download and Use

1. Open [GitHub Releases](https://github.com/antvis/Sive/releases) and expand **Assets** for the latest release.
2. Download the installer for your operating system and processor:

   | Platform | Installer | Installation |
   | --- | --- | --- |
   | macOS (Apple Silicon, arm64) | `Sive-<version>-macOS-arm64.dmg` | Open the disk image and drag Sive to Applications. |
   | Windows (x64) | `Sive-<version>-Windows-x64-Setup.exe` | Run the installer and follow the setup instructions. |


## 💻 Contributing

Requirements: Node.js >= 22.14.0, pnpm 10.

```bash
pnpm install
pnpm electron:install   # Install the Electron binary (China mirror preconfigured)
pnpm dev                # Start the development environment
pnpm dev:agent          # Start with agent tracing instead (test data only)
pnpm exec devtools      # In a second terminal, serve http://localhost:4983
```

Desktop releases are built by GitHub Actions when a version tag is pushed.

Built with Electron, React 19, TypeScript, and Tailwind CSS. The main process handles AI (AVA) and SQLite persistence, while the renderer communicates with it through `window.workbench`. See [AGENTS.md](./AGENTS.md) for details.

## License

[MIT](./LICENSE) © AntV AI Visualization Team
