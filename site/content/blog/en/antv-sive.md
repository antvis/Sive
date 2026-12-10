> “Which sales channel performs best? Is it still the best after refunds?”

It takes one sentence to ask, but answering can take much longer: open the orders table, check the field definitions, group sales by channel, and bring in refunds for comparison. Then choose a chart, write up the findings, and add them to the weekly report.

Sive aims to shorten the distance between “I want to know” and “Here is a finding we can discuss.” It is an open-source AI desktop workbench for data analysis, built by the AntV team on AVA and running on your computer.

Ask a question in plain language. Sive calls tools to work with files and databases, then produces SQL query results, charts, and an analysis process you can reproduce.

## Why Sive?

The most time-consuming parts of analysis are often moving data between tools, checking metric definitions, and keeping findings for later. Sive is built around these everyday needs.

**Beyond data management, into analysis.** Sive helps you manage and query data while bringing together AntV’s open-source AI technology to analyze it.

![AVA capabilities for data access, analysis execution, and visualization](/assets/blog/antv-sive/ava-analysis.png)

**Open source and local first.** The code is open, so you can inspect how queries run. The desktop app runs on your computer and queries local files or connected databases using a model service you configure. When you use a remote model, your questions and the context needed for analysis are sent to that service. This may include data structures, queries, and results.

**Questions, results, verification, and saved findings in one place.** Conversations help you explore; SQL gives you precise control. Findings, data, and the analysis process sit side by side. Behind each chart, you can inspect the fields, groupings, and returned data, so everyone discusses the same result. Save useful analyses as cards with their sources, ready to revisit next week.

![Data, conversations, and analysis results in the Sive Desktop workspace](/assets/blog/antv-sive/workbench.png)

## From a question to an insight card

### Step 1: Connect your data

A business review often starts with an Excel file in your Downloads folder. Open that orders table in Sive Desktop and query it on your computer. Analysis history and insight cards stay in your local workspace.

![Managing files and databases on Sive’s data sources page](/assets/blog/antv-sive/data-sources.png)

### Step 2: Ask your question

“Compare net sales and refund rates by channel. Which channels need attention?” Just ask—no code required. If you are unsure where to begin, start with a suggested question for your data source. Ask a follow-up to explore the results from another angle.

![A summary and key metrics generated from a natural-language question](/assets/blog/antv-sive/analysis-results.png)

### Step 3: Ask how the result was calculated

“How did you calculate net sales here?” Open the findings, data, SQL, and process for the same analysis. The fields, grouping choices, and returned data are all together, and the side panel can show results alongside the conversation. Business users start with the question; analysts check the definitions. Both work from the same evidence.

![Checking SQL and the calculation of net sales in an analysis result](/assets/blog/antv-sive/analysis-evidence.png)

### Step 4: Adjust the query yourself

If you work with SQL, the query workspace lets you write it directly or describe what you need and ask AI to generate a query. Review it, run it, and save frequently used queries for later. Switch the results to a chart: bar charts for rankings, line charts for changes over time, and scatter plots for relationships between two numerical fields.

![Editing SQL and viewing query results as a chart in the query workspace](/assets/blog/antv-sive/sql-workspace.png)

### Step 5: Share the finding

“This chart is useful. Can I put it in the weekly report?” Save the analysis as an insight Snippet, with findings, key metrics, and charts on one card. Edit the content or switch its display template. Use Share and Export to copy an image or save a PNG for reports, presentations, and team discussions. The card keeps its analysis source so you can return to the original context.

![Different insight Snippet templates for findings and charts](/assets/blog/antv-sive/insight-snippets.png)

The end of one analysis can become the starting point for the next discussion.

## Why did we build it?

Many analysis tools, including [Sive Web](https://sive.antv.antgroup.com/), require you to upload data to their cloud before analyzing it. We wanted to offer another option for people working with Parquet files on a laptop, local MySQL databases, or specific data security requirements.

Drawing on feedback from Sive Web users, the desktop app runs the application and its tasks on your computer and calls the model service you configure. Original files, analysis history, and insight cards stay local; the context needed for model calls goes to your chosen provider. Local first does not mean fully offline. Choose your model service and analysis data according to your data handling requirements.

## Download and get started

If you regularly investigate numbers in spreadsheets, prepare materials for a business review, or want to query and verify results yourself alongside AI analysis:

1. Download the desktop app from [GitHub Releases](https://github.com/antvis/Sive/releases) and configure a model service.
2. Import a file or connect an existing data source.
3. Ask a clear question, save useful findings as cards, and export them as PNG images for your next report.

![Selecting a data source and asking a question in Sive Desktop](/assets/blog/antv-sive/getting-started.png)

Sive Desktop is open source. Try it with a real use case, and if you find it useful, give the project a [star on GitHub ⭐](https://github.com/antvis/Sive).

Quick links:

- [GitHub](https://github.com/antvis/Sive)
- [Website](https://sive.antv.vision/)
- [Issues and feedback](https://github.com/antvis/Sive/issues)
