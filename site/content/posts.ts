export const posts = [
  {
    slug: 'feedback-rewards',
    title: { zh: '🎁 AntV Sive 反馈有礼', en: '🎁 Share Your Sive Feedback and Earn Rewards' },
    description: {
      zh: '让数据开口，让建议有回响。体验 Sive，分享真实感受，优质反馈有机会获得小米手环或手机支架。',
      en: 'Try Sive and share your experience. Thoughtful feedback could earn you a Xiaomi Smart Band or a phone stand.',
    },
    category: { zh: '社区活动', en: 'Community' },
    date: '2026-12-09',
    author: { zh: 'Sive 项目', en: 'Sive Team' },
    cover: 'assets/blog/antv-sive/getting-started.png',
    coverAlt: {
      zh: '在 Sive Desktop 中选择数据源并开始提问',
      en: 'Selecting a data source and asking a question in Sive Desktop',
    },
    coverWidth: 2574,
    coverHeight: 1652,
  },
  {
    slug: 'antv-sive',
    title: { zh: 'AntV Sive 开源了', en: 'AntV Sive Is Now Open Source' },
    description: {
      zh: '从一句提问到一张洞察卡片，了解 Sive 如何把数据接入、自然语言分析、SQL 核验与分享导出带到桌面。',
      en: 'From a question to a shareable insight: connect data, analyze it in natural language, verify the SQL, and export your findings on the desktop.',
    },
    category: { zh: '产品介绍', en: 'Product' },
    date: '2026-12-09',
    author: { zh: 'Sive 项目', en: 'Sive Team' },
    cover: 'assets/blog/antv-sive/workbench.png',
    coverAlt: {
      zh: 'Sive Desktop 的数据、对话与分析结果工作台',
      en: 'Data, conversations, and analysis results in the Sive Desktop workspace',
    },
    coverWidth: 3072,
    coverHeight: 1924,
  },
] as const;
