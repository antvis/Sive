export const locales = ['en', 'zh'] as const;

export type Locale = (typeof locales)[number];

export function getLocale(path: string): Locale {
  return /^\/zh(?:\/|$)/.test(path) ? 'zh' : 'en';
}

export function localeHref(path: string, locale: Locale): string {
  const bare = path.replace(/^\/zh(?=\/|$)/, '') || '/';
  return locale === 'zh' ? `/zh${bare}` : bare;
}

export const messages = {
  en: {
    home: 'AntV Sive homepage',
    navigation: 'Main navigation',
    footerNavigation: 'Footer navigation',
    switchLanguage: '切换到中文',
    skip: 'Skip to main content',
    product: 'Product',
    blog: 'Blog',
    download: 'Download',
    downloadSive: 'Download Sive',
    brand: 'AntV’s open-source AI desktop workbench for data management and analysis',
    powered: 'Powered by AVA',
    connect: 'Connect data',
    ask: 'Conversational analysis',
    analyze: 'Traceable analysis',
    insight: 'Data visualization',
    project: 'Project',
    overview: 'Overview',
    releases: 'Releases',
    license: 'License',
    community: 'Community',
    feedback: 'Issues and feedback',
    contributing: 'Contributing',
    ecosystem: 'AntV ecosystem',
    blogDescription: 'Practical guides, technical notes, and product updates from Sive.',
    latest: 'Latest articles',
    contents: 'On this page',
    related: 'Keep reading',
    back: 'Back to the blog',
    read: 'Read article',
    homeBlogTitle: 'Meet Sive. Share your experience.',
    homeBlogDescription:
      'Explore the product, learn how to use it, and help shape its next steps with your feedback.',
    browse: 'Browse the blog',
  },
  zh: {
    home: 'AntV Sive 首页',
    navigation: '主导航',
    footerNavigation: '页脚导航',
    switchLanguage: 'Switch to English',
    skip: '跳至主要内容',
    product: '产品',
    blog: '博客',
    download: '下载',
    downloadSive: '下载 Sive',
    brand: 'AntV 开源 AI 数据管理与分析桌面工作台',
    powered: '由 AVA 驱动',
    connect: '连接数据',
    ask: '对话分析',
    analyze: '分析溯源',
    insight: '图表洞察',
    project: '项目',
    overview: '项目介绍',
    releases: '版本更新',
    license: '开源协议',
    community: '社区',
    feedback: '问题与建议',
    contributing: '参与贡献',
    ecosystem: 'AntV 生态',
    blogDescription: '记录 Sive 的应用实践、技术思考与产品进展。',
    latest: '最新文章',
    contents: '本文内容',
    related: '继续阅读',
    back: '返回博客',
    read: '阅读全文',
    homeBlogTitle: '认识 Sive，分享你的体验',
    homeBlogDescription: '了解产品与使用方法，参与社区活动，让每一条建议推动 Sive 改进。',
    browse: '浏览博客',
  },
};
